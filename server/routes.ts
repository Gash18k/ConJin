import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  calculateAge,
  computeCompatibility,
  normalizeCity,
  rankAndFilterCandidates,
  type CompatibilityCandidateInput,
} from '../src/shared/matching';
import {
  detectImageMime,
  maskMobileNumber,
  normalizeMobileNumber,
  validateMessageBody,
  validateMobileNumber,
  validateOtpCode,
  validateProfileUpdateInput,
  validateRegistrationInput,
  validateReportInput,
} from '../src/shared/validation';
import type {
  AccountStatus,
  AdminOverview,
  AdminReportRow,
  AdminUserRow,
  AuthUser,
  ConnectionItem,
  ConnectionRequestItem,
  Interest,
  MessageItem,
  NotificationItem,
  PublicProfile,
  ReportStatus,
  UserRole,
  VisibilityMode,
} from '../src/shared/types';
import {
  ADMIN_PASSWORD_LOCKED_MESSAGE,
  canSetupAdmin,
  getAdminLockStatus,
  isAdminConfiguredViaEnv,
} from './adminPolicy';
import { UPLOAD_DIR } from './db';
import { dispatchMobileNotification } from './notifications';
import { emitToUser } from './realtime';
import {
  deriveNtfyTopic,
  getNtfyPrefix,
  getNtfyUrl,
  resolveSmsProvider,
  sendMobileMessage,
} from './smsProviders';
import {
  clearSessionCookie,
  createRateLimiter,
  csrfProtection,
  extractTokenFromRequest,
  hashOtpCode,
  hashPassword,
  setSessionCookie,
  signOtpVerificationToken,
  signSessionToken,
  verifyConstantTimeSecret,
  verifyOtpCodeHash,
  verifyOtpVerificationToken,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
} from './security';

interface AuthedRequest extends Request {
  auth?: SessionPayload;
}

function getInterestsForUser(db: DatabaseSync, userId: number): Interest[] {
  return db
    .prepare(
      `SELECT i.id, i.name, i.category
       FROM interests i
       INNER JOIN user_interests ui ON ui.interest_id = i.id
       WHERE ui.user_id = ?
       ORDER BY i.category ASC, i.name ASC`
    )
    .all(userId) as unknown as Interest[];
}

function getAuthUserById(db: DatabaseSync, userId: number): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.mobile_number, u.mobile_verified, u.mobile_alerts_enabled, u.role, u.status, u.created_at,
              p.display_name, p.avatar_url, p.age, p.city, p.bio, p.visibility,
              pr.min_age, pr.max_age, pr.preferred_city, pr.prioritize_shared_interests
       FROM users u
       INNER JOIN profiles p ON p.user_id = u.id
       INNER JOIN preferences pr ON pr.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as
    | {
        id: number;
        mobile_number: string;
        mobile_verified: number;
        mobile_alerts_enabled: number;
        role: UserRole;
        status: AccountStatus;
        created_at: string;
        display_name: string;
        avatar_url: string | null;
        age: number;
        city: string;
        bio: string;
        visibility: VisibilityMode;
        min_age: number;
        max_age: number;
        preferred_city: string;
        prioritize_shared_interests: number;
      }
    | undefined;

  if (!row) return null;

  return {
    id: row.id,
    mobileNumber: row.mobile_number,
    mobileVerified: Boolean(row.mobile_verified),
    mobileAlertsEnabled: Boolean(row.mobile_alerts_enabled),
    ntfyTopic: deriveNtfyTopic(getNtfyPrefix(), row.mobile_number),
    role: row.role,
    status: row.status,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    age: row.age,
    city: row.city,
    bio: row.bio,
    visibility: row.visibility,
    interests: getInterestsForUser(db, row.id),
    preferences: {
      minAge: row.min_age,
      maxAge: row.max_age,
      preferredCity: row.preferred_city,
      prioritizeSharedInterests: Boolean(row.prioritize_shared_interests),
    },
    createdAt: row.created_at,
  };
}

function getBlockedSet(db: DatabaseSync, userId: number): Set<number> {
  const rows = db
    .prepare(
      `SELECT blocked_id AS other_id FROM blocked_users WHERE blocker_id = ?
       UNION
       SELECT blocker_id AS other_id FROM blocked_users WHERE blocked_id = ?`
    )
    .all(userId, userId) as Array<{ other_id: number }>;
  return new Set(rows.map((r) => r.other_id));
}

function getConnectionBetween(
  db: DatabaseSync,
  userOneId: number,
  userTwoId: number
): { id: number; user_a_id: number; user_b_id: number; created_at: string } | undefined {
  const [a, b] = userOneId < userTwoId ? [userOneId, userTwoId] : [userTwoId, userOneId];
  return db
    .prepare('SELECT id, user_a_id, user_b_id, created_at FROM connections WHERE user_a_id = ? AND user_b_id = ?')
    .get(a, b) as { id: number; user_a_id: number; user_b_id: number; created_at: string } | undefined;
}

function loadAllCandidates(db: DatabaseSync): CompatibilityCandidateInput[] {
  const rows = db
    .prepare(
      `SELECT u.id AS user_id, u.status, p.display_name, p.avatar_url, p.age, p.city, p.bio, p.visibility
       FROM users u
       INNER JOIN profiles p ON p.user_id = u.id`
    )
    .all() as Array<{
    user_id: number;
    status: AccountStatus;
    display_name: string;
    avatar_url: string | null;
    age: number;
    city: string;
    bio: string;
    visibility: VisibilityMode;
  }>;

  const interestMap = new Map<number, Interest[]>();
  const allUserInterests = db
    .prepare(
      `SELECT ui.user_id, i.id, i.name, i.category
       FROM user_interests ui
       INNER JOIN interests i ON i.id = ui.interest_id
       ORDER BY i.category ASC, i.name ASC`
    )
    .all() as Array<{ user_id: number; id: number; name: string; category: string }>;

  for (const item of allUserInterests) {
    const list = interestMap.get(item.user_id) ?? [];
    list.push({ id: item.id, name: item.name, category: item.category });
    interestMap.set(item.user_id, list);
  }

  return rows.map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    age: r.age,
    city: r.city,
    bio: r.bio,
    visibility: r.visibility,
    status: r.status,
    interests: interestMap.get(r.user_id) ?? [],
  }));
}

export function createApiRouter(db: DatabaseSync): express.Router {
  const router = express.Router();

  const otpSendLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: 12 });
  const authRateLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });
  const writeRateLimiter = createRateLimiter({ windowMs: 60_000, max: 90 });

  router.use(csrfProtection);

  function attachOptionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
    const { token } = extractTokenFromRequest(req);
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        req.auth = payload;
      }
    }
    next();
  }

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
    const { token } = extractTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    // Check live DB status for regular users (admin session with userId 0 is operator session)
    if (payload.userId > 0) {
      const statusRow = db.prepare('SELECT status FROM users WHERE id = ?').get(payload.userId) as
        | { status: AccountStatus }
        | undefined;
      if (!statusRow || statusRow.status !== 'active') {
        res.status(403).json({ error: 'This account is suspended or unavailable.' });
        return;
      }
    }
    req.auth = payload;
    next();
  }

  function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
    requireAuth(req, res, () => {
      if (!req.auth || req.auth.role !== 'admin') {
        res.status(403).json({ error: 'Administrator privileges required.' });
        return;
      }
      next();
    });
  }

  router.get('/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({ status: 'ok', service: 'conjin', database: 'connected' });
    } catch {
      res.status(503).json({ status: 'error', service: 'conjin', database: 'unavailable' });
    }
  });

  // Safe static avatar serving with strict path confinement
  router.get('/avatars/:filename', (req, res) => {
    const filename = path.basename(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid avatar filename.' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, filename);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Avatar not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  router.get('/interests', (_req, res) => {
    const interests = db.prepare('SELECT id, name, category FROM interests ORDER BY category ASC, name ASC').all();
    res.json({ interests });
  });

  // Mobile OTP Verification routes
  router.post('/auth/otp/send', otpSendLimiter, async (req, res) => {
    const mobileNumber = normalizeMobileNumber(String(req.body?.mobileNumber ?? ''));
    const purpose = String(req.body?.purpose ?? 'register');

    const mobileErr = validateMobileNumber(mobileNumber);
    if (mobileErr) {
      res.status(400).json({ error: mobileErr });
      return;
    }

    if (purpose === 'register') {
      const existing = db.prepare('SELECT id FROM users WHERE mobile_number = ?').get(mobileNumber);
      if (existing) {
        res.status(409).json({ error: 'An account with this mobile number already exists.' });
        return;
      }
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = hashOtpCode(mobileNumber, code);
    const expiresAt = Math.floor(Date.now() / 1000) + 600;

    // Clear previous unverified codes for this number
    db.prepare('DELETE FROM mobile_otps WHERE mobile_number = ? AND verified_at IS NULL').run(mobileNumber);
    db.prepare(
      'INSERT INTO mobile_otps (mobile_number, code_hash, attempts, expires_at) VALUES (?, ?, 0, ?)'
    ).run(mobileNumber, codeHash, expiresAt);

    const provider = resolveSmsProvider();
    if (provider !== 'preview') {
      const result = await sendMobileMessage({
        to: mobileNumber,
        title: 'ConJin Verification Code',
        message: `Your ConJin verification code is ${code}. It expires in 10 minutes.`,
        priority: 'high',
        tags: 'lock',
      });
      if (!result.ok) {
        res.status(502).json({
          error: result.error || `Unable to dispatch OTP via ${provider}. Please try again.`,
        });
        return;
      }
      const ntfyTopic = result.topic;
      res.json({
        ok: true,
        deliveryChannel: provider === 'ntfy' ? 'ntfy' : 'sms',
        maskedNumber: maskMobileNumber(mobileNumber),
        ntfyTopic,
        ntfyUrl: ntfyTopic ? getNtfyUrl(ntfyTopic) : undefined,
        expiresInSeconds: 600,
      });
      return;
    }

    res.json({
      ok: true,
      deliveryChannel: 'preview',
      maskedNumber: maskMobileNumber(mobileNumber),
      expiresInSeconds: 600,
      previewCode: code,
    });
  });

  router.post('/auth/otp/verify', authRateLimiter, (req, res) => {
    const mobileNumber = normalizeMobileNumber(String(req.body?.mobileNumber ?? ''));
    const code = String(req.body?.code ?? '').trim();

    const mobileErr = validateMobileNumber(mobileNumber);
    if (mobileErr) {
      res.status(400).json({ error: mobileErr });
      return;
    }
    const otpErr = validateOtpCode(code);
    if (otpErr) {
      res.status(400).json({ error: otpErr });
      return;
    }

    const row = db
      .prepare(
        `SELECT id, code_hash, attempts, expires_at
         FROM mobile_otps
         WHERE mobile_number = ? AND verified_at IS NULL
         ORDER BY id DESC LIMIT 1`
      )
      .get(mobileNumber) as
      | { id: number; code_hash: string; attempts: number; expires_at: number }
      | undefined;

    if (!row) {
      res.status(400).json({ error: 'No active verification code found. Request a new OTP.' });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (row.expires_at < nowSec) {
      res.status(400).json({ error: 'Verification code expired. Please request a new OTP.' });
      return;
    }

    if (row.attempts >= 5) {
      res.status(429).json({ error: 'Too many invalid attempts. Request a new verification code.' });
      return;
    }

    if (!verifyOtpCodeHash(mobileNumber, code, row.code_hash)) {
      db.prepare('UPDATE mobile_otps SET attempts = attempts + 1 WHERE id = ?').run(row.id);
      res.status(400).json({ error: 'Incorrect 6-digit verification code.' });
      return;
    }

    db.prepare("UPDATE mobile_otps SET verified_at = datetime('now') WHERE id = ?").run(row.id);
    const otpVerificationToken = signOtpVerificationToken(mobileNumber);
    res.json({ ok: true, otpVerificationToken });
  });

  // Auth routes
  router.post('/auth/register', authRateLimiter, (req, res) => {
    const body = req.body ?? {};
    const mobileNumber = normalizeMobileNumber(String(body.mobileNumber ?? ''));
    const password = String(body.password ?? '');
    const otpVerificationToken = String(body.otpVerificationToken ?? '');
    const displayName = String(body.displayName ?? '').trim();
    const birthDate = String(body.birthDate ?? '').trim();
    const city = normalizeCity(String(body.city ?? ''));
    const bio = String(body.bio ?? '').trim().slice(0, 400);
    const interestIds: number[] = Array.isArray(body.interestIds)
      ? body.interestIds.map((id: unknown) => Number(id)).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];

    const err = validateRegistrationInput({ mobileNumber, password, displayName, birthDate, city });
    if (err) {
      res.status(400).json({ error: err });
      return;
    }

    if (!verifyOtpVerificationToken(otpVerificationToken, mobileNumber)) {
      res.status(400).json({ error: 'Please verify your mobile number with the 6-digit OTP first.' });
      return;
    }

    const age = calculateAge(birthDate);
    if (age === null || age < 18) {
      res.status(400).json({ error: 'You must be at least 18 years old to join ConJin.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE mobile_number = ?').get(mobileNumber);
    if (existing) {
      res.status(409).json({ error: 'An account with this mobile number already exists.' });
      return;
    }

    const passwordHash = hashPassword(password);

    // Platform rule: profiles are private by default
    const userInsert = db
      .prepare(
        "INSERT INTO users (mobile_number, mobile_verified, mobile_alerts_enabled, password_hash, role, status, birth_date) VALUES (?, 1, 1, ?, 'user', 'active', ?)"
      )
      .run(mobileNumber, passwordHash, birthDate);
    const userId = Number(userInsert.lastInsertRowid);

    db.prepare(
      "INSERT INTO profiles (user_id, display_name, avatar_url, age, city, bio, visibility) VALUES (?, ?, NULL, ?, ?, ?, 'private')"
    ).run(userId, displayName, age, city, bio);

    db.prepare(
      'INSERT INTO preferences (user_id, min_age, max_age, preferred_city, prioritize_shared_interests) VALUES (?, 18, 65, ?, 1)'
    ).run(userId, city);

    const insertInterest = db.prepare('INSERT OR IGNORE INTO user_interests (user_id, interest_id) VALUES (?, ?)');
    for (const iid of interestIds.slice(0, 10)) {
      insertInterest.run(userId, iid);
    }

    dispatchMobileNotification(db, {
      userId,
      type: 'welcome',
      title: 'Mobile alerts enabled',
      body: `Verified alerts for matches and chats will go to ${mobileNumber}.`,
    });

    const user = getAuthUserById(db, userId);
    const token = signSessionToken(userId, 'user');
    setSessionCookie(res, req, token);
    res.status(201).json({ user, token });
  });

  router.post('/auth/login', authRateLimiter, (req, res) => {
    const mobileNumber = normalizeMobileNumber(String(req.body?.mobileNumber ?? ''));
    const password = String(req.body?.password ?? '');

    if (!mobileNumber || !password) {
      res.status(400).json({ error: 'Mobile number and password are required.' });
      return;
    }

    const row = db
      .prepare('SELECT id, password_hash, role, status FROM users WHERE mobile_number = ?')
      .get(mobileNumber) as { id: number; password_hash: string; role: UserRole; status: AccountStatus } | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid mobile number or password.' });
      return;
    }

    if (row.status === 'suspended') {
      res.status(403).json({ error: 'This account has been suspended by moderation.' });
      return;
    }

    const user = getAuthUserById(db, row.id);
    const token = signSessionToken(row.id, row.role);
    setSessionCookie(res, req, token);
    res.json({ user, token });
  });

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  router.get('/auth/me', attachOptionalAuth, (req: AuthedRequest, res) => {
    if (!req.auth) {
      res.json({ user: null, isAdminSession: false, token: null });
      return;
    }
    if (req.auth.userId === 0 && req.auth.role === 'admin') {
      const token = signSessionToken(0, 'admin');
      res.json({ user: null, isAdminSession: true, token });
      return;
    }
    const user = getAuthUserById(db, req.auth.userId);
    if (!user || user.status !== 'active') {
      res.json({ user: null, isAdminSession: false, token: null });
      return;
    }
    const token = signSessionToken(user.id, req.auth.role);
    res.json({ user, isAdminSession: req.auth.role === 'admin', token });
  });

  // Profile & Preferences
  router.get('/profile', requireAuth, (req: AuthedRequest, res) => {
    const user = getAuthUserById(db, req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    res.json({ profile: user });
  });

  router.put('/profile', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const userId = req.auth!.userId;
    if (userId <= 0) {
      res.status(400).json({ error: 'Operator session has no member profile.' });
      return;
    }

    const body = req.body ?? {};
    const displayName = String(body.displayName ?? '').trim();
    const city = normalizeCity(String(body.city ?? ''));
    const bio = String(body.bio ?? '').trim();
    const visibility = String(body.visibility ?? 'private') as VisibilityMode;
    const interestIds: number[] = Array.isArray(body.interestIds)
      ? Array.from(new Set(body.interestIds.map((id: unknown) => Number(id)).filter((n: number) => Number.isInteger(n) && n > 0)))
      : [];

    const err = validateProfileUpdateInput({ displayName, city, bio, visibility, interestIds });
    if (err) {
      res.status(400).json({ error: err });
      return;
    }

    db.prepare(
      "UPDATE profiles SET display_name = ?, city = ?, bio = ?, visibility = ?, updated_at = datetime('now') WHERE user_id = ?"
    ).run(displayName, city, bio, visibility, userId);

    db.prepare('DELETE FROM user_interests WHERE user_id = ?').run(userId);
    const insertInterest = db.prepare('INSERT OR IGNORE INTO user_interests (user_id, interest_id) VALUES (?, ?)');
    for (const iid of interestIds) {
      insertInterest.run(userId, iid);
    }

    const updated = getAuthUserById(db, userId);
    res.json({ user: updated });
  });

  router.put('/preferences', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const userId = req.auth!.userId;
    if (userId <= 0) {
      res.status(400).json({ error: 'Operator session has no member preferences.' });
      return;
    }
    const minAge = Math.max(18, Math.min(99, Number(req.body?.minAge ?? 18)));
    const maxAge = Math.max(minAge, Math.min(100, Number(req.body?.maxAge ?? 65)));
    const preferredCity = normalizeCity(String(req.body?.preferredCity ?? ''));
    const prioritizeSharedInterests = req.body?.prioritizeSharedInterests === false ? 0 : 1;

    db.prepare(
      'UPDATE preferences SET min_age = ?, max_age = ?, preferred_city = ?, prioritize_shared_interests = ? WHERE user_id = ?'
    ).run(minAge, maxAge, preferredCity, prioritizeSharedInterests, userId);

    const updated = getAuthUserById(db, userId);
    res.json({ user: updated });
  });

  router.put('/profile/alerts', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const userId = req.auth!.userId;
    if (userId <= 0) {
      res.status(400).json({ error: 'Operator session has no alert settings.' });
      return;
    }
    const enabled = req.body?.mobileAlertsEnabled !== false ? 1 : 0;
    db.prepare('UPDATE users SET mobile_alerts_enabled = ? WHERE id = ?').run(enabled, userId);
    const updated = getAuthUserById(db, userId);
    res.json({ user: updated });
  });

  router.post('/profile/avatar', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const userId = req.auth!.userId;
    if (userId <= 0) {
      res.status(400).json({ error: 'Operator session has no profile.' });
      return;
    }
    const dataUrl = String(req.body?.dataUrl ?? '');
    const commaIdx = dataUrl.indexOf(',');
    if (!dataUrl.startsWith('data:image/') || commaIdx === -1) {
      res.status(400).json({ error: 'Invalid image payload.' });
      return;
    }
    const base64Part = dataUrl.slice(commaIdx + 1);
    const buffer = Buffer.from(base64Part, 'base64');
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'Avatar image must be under 2 MB.' });
      return;
    }

    const mime = detectImageMime(new Uint8Array(buffer));
    if (!mime) {
      res.status(400).json({ error: 'Unsupported or invalid image file. Use PNG, JPEG, or WebP.' });
      return;
    }

    const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp';
    const filename = `avatar_${userId}_${crypto.randomUUID()}.${ext}`;
    const destPath = path.resolve(UPLOAD_DIR, filename);
    if (!destPath.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(403).json({ error: 'Invalid upload destination.' });
      return;
    }

    fs.writeFileSync(destPath, buffer);
    const avatarUrl = `/api/avatars/${filename}`;
    db.prepare("UPDATE profiles SET avatar_url = ?, updated_at = datetime('now') WHERE user_id = ?").run(
      avatarUrl,
      userId
    );

    const updated = getAuthUserById(db, userId);
    res.json({ avatarUrl, user: updated });
  });

  // Discovery & Matching
  router.get('/discover', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.auth!.userId;
    const viewer = getAuthUserById(db, userId);
    if (!viewer) {
      res.status(404).json({ error: 'Viewer profile not found.' });
      return;
    }

    const blockedUserIds = getBlockedSet(db, userId);

    const connRows = db
      .prepare('SELECT user_a_id, user_b_id FROM connections WHERE user_a_id = ? OR user_b_id = ?')
      .all(userId, userId) as Array<{ user_a_id: number; user_b_id: number }>;
    const connectedUserIds = new Set(connRows.map((r) => (r.user_a_id === userId ? r.user_b_id : r.user_a_id)));

    const sentRows = db
      .prepare("SELECT id, receiver_id FROM connection_requests WHERE sender_id = ? AND status = 'pending'")
      .all(userId) as Array<{ id: number; receiver_id: number }>;
    const pendingSentMap = new Map(sentRows.map((r) => [r.receiver_id, r.id]));

    const receivedRows = db
      .prepare("SELECT id, sender_id FROM connection_requests WHERE receiver_id = ? AND status = 'pending'")
      .all(userId) as Array<{ id: number; sender_id: number }>;
    const pendingReceivedMap = new Map(receivedRows.map((r) => [r.sender_id, r.id]));

    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const interest = typeof req.query.interest === 'string' ? req.query.interest : '';
    const minAge = req.query.minAge ? Math.max(18, Number(req.query.minAge)) : viewer.preferences.minAge;
    const maxAge = req.query.maxAge ? Math.min(100, Number(req.query.maxAge)) : viewer.preferences.maxAge;
    const cityOnly = req.query.cityOnly === 'true';

    const candidates = loadAllCandidates(db);
    const matches = rankAndFilterCandidates(
      {
        userId: viewer.id,
        city: viewer.city,
        interests: viewer.interests,
        preferences: viewer.preferences,
      },
      candidates,
      {
        query: q,
        interestFilter: interest,
        minAge,
        maxAge,
        cityOnly,
        blockedUserIds,
        connectedUserIds,
        pendingSentMap,
        pendingReceivedMap,
      }
    );

    res.json({ matches });
  });

  router.get('/users/:id', requireAuth, (req: AuthedRequest, res) => {
    const viewerId = req.auth!.userId;
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const blocked = getBlockedSet(db, viewerId);
    if (blocked.has(targetId)) {
      res.status(404).json({ error: 'Profile unavailable.' });
      return;
    }

    const target = getAuthUserById(db, targetId);
    if (!target || target.status !== 'active') {
      res.status(404).json({ error: 'Profile unavailable.' });
      return;
    }

    const isConnected = Boolean(getConnectionBetween(db, viewerId, targetId));
    if (target.visibility === 'private' && targetId !== viewerId && !isConnected) {
      res.status(403).json({ error: 'This profile is private.' });
      return;
    }

    const safeProfile: PublicProfile = {
      id: target.id,
      displayName: target.displayName,
      avatarUrl: target.avatarUrl,
      age: target.age,
      city: target.city,
      bio: target.bio,
      visibility: target.visibility,
      interests: target.interests,
      preferences: target.preferences,
    };

    res.json({ profile: safeProfile });
  });

  // Connections & Connection Requests
  router.get('/connections', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.auth!.userId;
    const viewer = getAuthUserById(db, userId);
    if (!viewer) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const blocked = getBlockedSet(db, userId);
    const candidates = loadAllCandidates(db);
    const candidateMap = new Map(candidates.map((c) => [c.userId, c]));

    const incomingRows = db
      .prepare(
        `SELECT id, sender_id, receiver_id, status, note, created_at
         FROM connection_requests
         WHERE receiver_id = ? AND status = 'pending'
         ORDER BY created_at DESC`
      )
      .all(userId) as Array<{
      id: number;
      sender_id: number;
      receiver_id: number;
      status: 'pending';
      note: string;
      created_at: string;
    }>;

    const sentRows = db
      .prepare(
        `SELECT id, sender_id, receiver_id, status, note, created_at
         FROM connection_requests
         WHERE sender_id = ? AND status = 'pending'
         ORDER BY created_at DESC`
      )
      .all(userId) as Array<{
      id: number;
      sender_id: number;
      receiver_id: number;
      status: 'pending';
      note: string;
      created_at: string;
    }>;

    const formatRequest = (
      row: { id: number; sender_id: number; receiver_id: number; status: 'pending'; note: string; created_at: string },
      otherId: number
    ): ConnectionRequestItem | null => {
      if (blocked.has(otherId)) return null;
      const cand = candidateMap.get(otherId);
      if (!cand || cand.status !== 'active') return null;
      const compat = computeCompatibility(
        { userId: viewer.id, city: viewer.city, interests: viewer.interests, preferences: viewer.preferences },
        cand
      );
      return {
        id: row.id,
        senderId: row.sender_id,
        receiverId: row.receiver_id,
        status: row.status,
        note: row.note,
        createdAt: row.created_at,
        otherUser: {
          id: cand.userId,
          displayName: cand.displayName,
          avatarUrl: cand.avatarUrl,
          age: cand.age,
          city: cand.city,
          interests: cand.interests,
          compatibilityScore: compat.score,
        },
      };
    };

    const incoming = incomingRows
      .map((r) => formatRequest(r, r.sender_id))
      .filter((x): x is ConnectionRequestItem => x !== null);
    const sent = sentRows
      .map((r) => formatRequest(r, r.receiver_id))
      .filter((x): x is ConnectionRequestItem => x !== null);

    const connRows = db
      .prepare(
        `SELECT id, user_a_id, user_b_id, created_at
         FROM connections
         WHERE user_a_id = ? OR user_b_id = ?
         ORDER BY created_at DESC`
      )
      .all(userId, userId) as Array<{ id: number; user_a_id: number; user_b_id: number; created_at: string }>;

    const accepted: ConnectionItem[] = [];
    for (const c of connRows) {
      const otherId = c.user_a_id === userId ? c.user_b_id : c.user_a_id;
      if (blocked.has(otherId)) continue;
      const cand = candidateMap.get(otherId);
      if (!cand || cand.status !== 'active') continue;

      const lastMsg = db
        .prepare('SELECT body, created_at, sender_id FROM messages WHERE connection_id = ? ORDER BY id DESC LIMIT 1')
        .get(c.id) as { body: string; created_at: string; sender_id: number } | undefined;

      const unread = db
        .prepare('SELECT COUNT(*) AS cnt FROM messages WHERE connection_id = ? AND receiver_id = ? AND is_read = 0')
        .get(c.id, userId) as { cnt: number };

      accepted.push({
        connectionId: c.id,
        userId: cand.userId,
        displayName: cand.displayName,
        avatarUrl: cand.avatarUrl,
        age: cand.age,
        city: cand.city,
        bio: cand.bio,
        interests: cand.interests,
        connectedAt: c.created_at,
        lastMessage: lastMsg
          ? { body: lastMsg.body, createdAt: lastMsg.created_at, senderId: lastMsg.sender_id }
          : null,
        unreadCount: unread.cnt,
      });
    }

    res.json({ incoming, sent, accepted });
  });

  router.post('/connections/request', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const senderId = req.auth!.userId;
    const receiverId = Number(req.body?.receiverId);
    const note = String(req.body?.note ?? '').trim().slice(0, 240);

    if (!Number.isInteger(receiverId) || receiverId <= 0 || receiverId === senderId) {
      res.status(400).json({ error: 'Invalid recipient user.' });
      return;
    }

    const blocked = getBlockedSet(db, senderId);
    if (blocked.has(receiverId)) {
      res.status(403).json({ error: 'Cannot send connection request to this user.' });
      return;
    }

    const target = getAuthUserById(db, receiverId);
    if (!target || target.status !== 'active' || target.visibility === 'private') {
      res.status(404).json({ error: 'Member is not available for connection requests.' });
      return;
    }

    if (getConnectionBetween(db, senderId, receiverId)) {
      res.status(409).json({ error: 'You are already connected with this member.' });
      return;
    }

    const existingPending = db
      .prepare(
        `SELECT id, sender_id FROM connection_requests
         WHERE status = 'pending' AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))`
      )
      .get(senderId, receiverId, receiverId, senderId) as { id: number; sender_id: number } | undefined;

    if (existingPending) {
      res.status(409).json({ error: 'A pending connection request already exists.' });
      return;
    }

    const ins = db
      .prepare("INSERT INTO connection_requests (sender_id, receiver_id, status, note) VALUES (?, ?, 'pending', ?)")
      .run(senderId, receiverId, note);
    const requestId = Number(ins.lastInsertRowid);

    const sender = getAuthUserById(db, senderId);
    if (sender) {
      dispatchMobileNotification(db, {
        userId: receiverId,
        type: 'connection_request',
        title: 'New match request',
        body: `${sender.displayName} wants to connect with you on ConJin.`,
      });

      emitToUser(receiverId, 'connection:request', {
        requestId,
        senderName: sender.displayName,
      });
    }

    res.status(201).json({ requestId });
  });

  router.post('/connections/requests/:id/respond', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const userId = req.auth!.userId;
    const requestId = Number(req.params.id);
    const action = String(req.body?.action ?? '');

    if (!Number.isInteger(requestId) || !['accept', 'decline', 'cancel'].includes(action)) {
      res.status(400).json({ error: 'Invalid request response.' });
      return;
    }

    const reqRow = db
      .prepare("SELECT id, sender_id, receiver_id, status FROM connection_requests WHERE id = ? AND status = 'pending'")
      .get(requestId) as { id: number; sender_id: number; receiver_id: number; status: string } | undefined;

    if (!reqRow) {
      res.status(404).json({ error: 'Pending connection request not found.' });
      return;
    }

    if (action === 'cancel') {
      if (reqRow.sender_id !== userId) {
        res.status(403).json({ error: 'Only the sender can cancel a pending request.' });
        return;
      }
      db.prepare("UPDATE connection_requests SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(
        requestId
      );
      res.json({ status: 'cancelled' });
      return;
    }

    if (reqRow.receiver_id !== userId) {
      res.status(403).json({ error: 'Only the recipient can accept or decline this request.' });
      return;
    }

    if (action === 'decline') {
      db.prepare("UPDATE connection_requests SET status = 'declined', updated_at = datetime('now') WHERE id = ?").run(
        requestId
      );
      res.json({ status: 'declined' });
      return;
    }

    // Accept: check block first
    const blocked = getBlockedSet(db, userId);
    if (blocked.has(reqRow.sender_id)) {
      res.status(403).json({ error: 'Cannot accept request from a blocked user.' });
      return;
    }

    db.prepare("UPDATE connection_requests SET status = 'accepted', updated_at = datetime('now') WHERE id = ?").run(
      requestId
    );
    const [a, b] = reqRow.sender_id < reqRow.receiver_id ? [reqRow.sender_id, reqRow.receiver_id] : [reqRow.receiver_id, reqRow.sender_id];
    db.prepare('INSERT OR IGNORE INTO connections (user_a_id, user_b_id) VALUES (?, ?)').run(a, b);

    const acceptor = getAuthUserById(db, userId);
    if (acceptor) {
      dispatchMobileNotification(db, {
        userId: reqRow.sender_id,
        type: 'connection_accepted',
        title: 'It is a match!',
        body: `${acceptor.displayName} accepted your request. Start chatting now.`,
      });

      emitToUser(reqRow.sender_id, 'connection:accepted', {
        userId,
        displayName: acceptor.displayName,
      });
    }

    res.json({ status: 'accepted' });
  });

  router.delete('/connections/:userId', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const viewerId = req.auth!.userId;
    const otherId = Number(req.params.userId);
    const conn = getConnectionBetween(db, viewerId, otherId);
    if (!conn) {
      res.status(404).json({ error: 'Connection not found.' });
      return;
    }
    db.prepare('DELETE FROM connections WHERE id = ?').run(conn.id);
    res.json({ ok: true });
  });

  // Connection-only Messaging
  router.get('/messages/:userId', requireAuth, (req: AuthedRequest, res) => {
    const viewerId = req.auth!.userId;
    const otherId = Number(req.params.userId);
    if (!Number.isInteger(otherId) || otherId <= 0) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const blocked = getBlockedSet(db, viewerId);
    if (blocked.has(otherId)) {
      res.status(403).json({ error: 'Messaging is unavailable with this account.' });
      return;
    }

    const conn = getConnectionBetween(db, viewerId, otherId);
    if (!conn) {
      res.status(403).json({ error: 'Mutual connection is required before messaging.' });
      return;
    }

    db.prepare('UPDATE messages SET is_read = 1 WHERE connection_id = ? AND receiver_id = ? AND is_read = 0').run(
      conn.id,
      viewerId
    );

    const rows = db
      .prepare(
        `SELECT id, connection_id, sender_id, receiver_id, body, is_read, created_at
         FROM messages
         WHERE connection_id = ?
         ORDER BY id ASC`
      )
      .all(conn.id) as Array<{
      id: number;
      connection_id: number;
      sender_id: number;
      receiver_id: number;
      body: string;
      is_read: number;
      created_at: string;
    }>;

    const messages: MessageItem[] = rows.map((r) => ({
      id: r.id,
      connectionId: r.connection_id,
      senderId: r.sender_id,
      receiverId: r.receiver_id,
      body: r.body,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
    }));

    res.json({ connectionId: conn.id, messages });
  });

  router.post('/messages/:userId', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const senderId = req.auth!.userId;
    const receiverId = Number(req.params.userId);
    const bodyText = String(req.body?.body ?? '').trim();

    if (!Number.isInteger(receiverId) || receiverId <= 0) {
      res.status(400).json({ error: 'Invalid recipient.' });
      return;
    }

    const msgErr = validateMessageBody(bodyText);
    if (msgErr) {
      res.status(400).json({ error: msgErr });
      return;
    }

    const blocked = getBlockedSet(db, senderId);
    if (blocked.has(receiverId)) {
      res.status(403).json({ error: 'Messaging is unavailable with this user.' });
      return;
    }

    const target = getAuthUserById(db, receiverId);
    if (!target || target.status !== 'active') {
      res.status(404).json({ error: 'Recipient account is unavailable.' });
      return;
    }

    const conn = getConnectionBetween(db, senderId, receiverId);
    if (!conn) {
      res.status(403).json({ error: 'Mutual connection acceptance is required before messaging.' });
      return;
    }

    const ins = db
      .prepare('INSERT INTO messages (connection_id, sender_id, receiver_id, body, is_read) VALUES (?, ?, ?, ?, 0)')
      .run(conn.id, senderId, receiverId, bodyText);
    const msgId = Number(ins.lastInsertRowid);

    const saved = db
      .prepare('SELECT id, connection_id, sender_id, receiver_id, body, is_read, created_at FROM messages WHERE id = ?')
      .get(msgId) as {
      id: number;
      connection_id: number;
      sender_id: number;
      receiver_id: number;
      body: string;
      is_read: number;
      created_at: string;
    };

    const message: MessageItem = {
      id: saved.id,
      connectionId: saved.connection_id,
      senderId: saved.sender_id,
      receiverId: saved.receiver_id,
      body: saved.body,
      isRead: Boolean(saved.is_read),
      createdAt: saved.created_at,
    };

    const sender = getAuthUserById(db, senderId);
    if (sender) {
      dispatchMobileNotification(db, {
        userId: receiverId,
        type: 'message',
        title: `New message from ${sender.displayName}`,
        body: bodyText.slice(0, 100),
      });
    }

    emitToUser(receiverId, 'message:new', message);
    emitToUser(senderId, 'message:new', message);

    res.status(201).json({ message });
  });

  // Mobile Notifications
  router.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.auth!.userId;
    const rows = db
      .prepare(
        `SELECT id, type, title, body, target_mobile, channel, delivery_status, is_read, created_at
         FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30`
      )
      .all(userId) as Array<{
      id: number;
      type: NotificationItem['type'];
      title: string;
      body: string;
      target_mobile: string;
      channel: NotificationItem['channel'];
      delivery_status: NotificationItem['deliveryStatus'];
      is_read: number;
      created_at: string;
    }>;

    res.json({
      notifications: rows.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        body: r.body,
        targetMobile: r.target_mobile,
        channel: r.channel,
        deliveryStatus: r.delivery_status,
        isRead: Boolean(r.is_read),
        createdAt: r.created_at,
      })),
    });
  });

  router.post('/notifications/read', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.auth!.userId);
    res.json({ ok: true });
  });

  router.post('/notifications/test', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const userId = req.auth!.userId;
    const viewer = getAuthUserById(db, userId);
    if (!viewer) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const item = dispatchMobileNotification(db, {
      userId,
      type: 'test',
      title: 'ConJin test alert',
      body: `Delivered to ${viewer.mobileNumber}.`,
    });
    res.status(201).json({ notification: item });
  });

  // Safety: Block & Report
  router.get('/safety/blocks', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT b.blocked_id AS userId, p.display_name AS displayName, p.city, b.created_at AS createdAt
         FROM blocked_users b
         INNER JOIN profiles p ON p.user_id = b.blocked_id
         WHERE b.blocker_id = ?
         ORDER BY b.created_at DESC`
      )
      .all(req.auth!.userId);
    res.json({ blockedUsers: rows });
  });

  router.post('/safety/block', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const blockerId = req.auth!.userId;
    const blockedId = Number(req.body?.userId);
    if (!Number.isInteger(blockedId) || blockedId <= 0 || blockedId === blockerId) {
      res.status(400).json({ error: 'Invalid user to block.' });
      return;
    }

    db.prepare('INSERT OR IGNORE INTO blocked_users (blocker_id, blocked_id) VALUES (?, ?)').run(blockerId, blockedId);
    // Clean up pending requests and active connection between users
    db.prepare(
      "UPDATE connection_requests SET status = 'cancelled' WHERE status = 'pending' AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))"
    ).run(blockerId, blockedId, blockedId, blockerId);

    const [a, b] = blockerId < blockedId ? [blockerId, blockedId] : [blockedId, blockerId];
    db.prepare('DELETE FROM connections WHERE user_a_id = ? AND user_b_id = ?').run(a, b);

    res.json({ ok: true });
  });

  router.delete('/safety/block/:userId', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const blockerId = req.auth!.userId;
    const blockedId = Number(req.params.userId);
    db.prepare('DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?').run(blockerId, blockedId);
    res.json({ ok: true });
  });

  router.post('/safety/report', requireAuth, writeRateLimiter, (req: AuthedRequest, res) => {
    const reporterId = req.auth!.userId;
    const reportedUserId = Number(req.body?.reportedUserId);
    const reason = String(req.body?.reason ?? '').trim();
    const details = String(req.body?.details ?? '').trim();

    if (!Number.isInteger(reportedUserId) || reportedUserId <= 0 || reportedUserId === reporterId) {
      res.status(400).json({ error: 'Invalid reported user.' });
      return;
    }

    const err = validateReportInput({ reason, details });
    if (err) {
      res.status(400).json({ error: err });
      return;
    }

    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(reportedUserId);
    if (!target) {
      res.status(404).json({ error: 'Reported user does not exist.' });
      return;
    }

    const ins = db
      .prepare("INSERT INTO reports (reporter_id, reported_user_id, reason, details, status) VALUES (?, ?, ?, ?, 'open')")
      .run(reporterId, reportedUserId, reason, details);

    res.status(201).json({ reportId: Number(ins.lastInsertRowid) });
  });

  // Admin Access & Moderation Dashboard (write-once immutable admin password)
  router.get('/admin/status', attachOptionalAuth, (req: AuthedRequest, res) => {
    const configuredViaEnv = isAdminConfiguredViaEnv();
    const adminRow = db.prepare('SELECT id FROM admin_config WHERE id = 1').get();
    const lockStatus = getAdminLockStatus({
      configuredViaEnv,
      claimed: Boolean(adminRow),
    });
    res.json({
      ...lockStatus,
      isAdminSession: req.auth?.role === 'admin',
    });
  });

  router.post('/admin/setup', authRateLimiter, attachOptionalAuth, (req: AuthedRequest, res) => {
    const configuredViaEnv = isAdminConfiguredViaEnv();
    const existing = db.prepare('SELECT id FROM admin_config WHERE id = 1').get();
    if (!canSetupAdmin({ configuredViaEnv, claimed: Boolean(existing) })) {
      res.status(409).json({ error: ADMIN_PASSWORD_LOCKED_MESSAGE, passwordLocked: true });
      return;
    }

    const password = String(req.body?.password ?? '');
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Admin password must be between 8 and 128 characters.' });
      return;
    }

    const hash = hashPassword(password);
    try {
      db.prepare('INSERT INTO admin_config (id, passcode_hash, is_locked) VALUES (1, ?, 1)').run(hash);
    } catch {
      res.status(409).json({ error: ADMIN_PASSWORD_LOCKED_MESSAGE, passwordLocked: true });
      return;
    }

    const sessionUserId = req.auth?.userId ?? 0;
    const token = signSessionToken(sessionUserId, 'admin');
    setSessionCookie(res, req, token);
    res.status(201).json({ isAdminSession: true, token, passwordLocked: true });
  });

  // Explicitly block any attempt to modify, reset, or remove the admin password
  const rejectAdminPasswordChange = (_req: Request, res: Response): void => {
    res.status(403).json({ error: ADMIN_PASSWORD_LOCKED_MESSAGE, passwordLocked: true });
  };
  router.all('/admin/password', rejectAdminPasswordChange);
  router.all('/admin/reset', rejectAdminPasswordChange);
  router.put('/admin/setup', rejectAdminPasswordChange);
  router.patch('/admin/setup', rejectAdminPasswordChange);
  router.delete('/admin/setup', rejectAdminPasswordChange);

  router.post('/admin/login', authRateLimiter, attachOptionalAuth, (req: AuthedRequest, res) => {
    const passcode = String(req.body?.passcode ?? '');
    if (!passcode) {
      res.status(400).json({ error: 'Admin passcode is required.' });
      return;
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    let valid = false;

    if (envPasscode.length > 0) {
      valid = verifyConstantTimeSecret(passcode, envPasscode);
    } else {
      const adminRow = db.prepare('SELECT passcode_hash FROM admin_config WHERE id = 1').get() as
        | { passcode_hash: string }
        | undefined;
      if (!adminRow) {
        res.status(409).json({ error: 'Admin credentials are not set up yet.' });
        return;
      }
      valid = verifyPassword(passcode, adminRow.passcode_hash);
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid admin passcode.' });
      return;
    }

    const sessionUserId = req.auth?.userId ?? 0;
    const token = signSessionToken(sessionUserId, 'admin');
    setSessionCookie(res, req, token);
    res.json({ isAdminSession: true, token });
  });

  router.get('/admin/overview', requireAdmin, (_req, res) => {
    const totalUsers = (db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }).cnt;
    const activeUsers = (db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE status = 'active'").get() as { cnt: number }).cnt;
    const suspendedUsers = (db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE status = 'suspended'").get() as { cnt: number }).cnt;
    const totalConnections = (db.prepare('SELECT COUNT(*) AS cnt FROM connections').get() as { cnt: number }).cnt;
    const totalMessages = (db.prepare('SELECT COUNT(*) AS cnt FROM messages').get() as { cnt: number }).cnt;
    const openReports = (db.prepare("SELECT COUNT(*) AS cnt FROM reports WHERE status IN ('open', 'reviewed')").get() as { cnt: number }).cnt;

    const overview: AdminOverview = {
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalConnections,
      totalMessages,
      openReports,
    };
    res.json({ overview });
  });

  router.get('/admin/users', requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.mobile_number AS mobileNumber, u.role, u.status, u.created_at AS createdAt,
                p.display_name AS displayName, p.city, p.age, p.visibility,
                (SELECT COUNT(*) FROM reports r WHERE r.reported_user_id = u.id) AS reportCount
         FROM users u
         INNER JOIN profiles p ON p.user_id = u.id
         ORDER BY u.id DESC`
      )
      .all() as unknown as AdminUserRow[];

    res.json({ users: rows });
  });

  router.patch('/admin/users/:id/status', requireAdmin, (req, res) => {
    const targetId = Number(req.params.id);
    const status = String(req.body?.status ?? '') as AccountStatus;
    if (!Number.isInteger(targetId) || !['active', 'suspended'].includes(status)) {
      res.status(400).json({ error: 'Invalid user status update.' });
      return;
    }

    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, targetId);
    res.json({ ok: true, status });
  });

  router.get('/admin/reports', requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT r.id, r.reporter_id AS reporterId, rp.display_name AS reporterName,
                r.reported_user_id AS reportedUserId, rpd.display_name AS reportedUserName,
                ru.status AS reportedUserStatus,
                r.reason, r.details, r.status, r.admin_notes AS adminNotes, r.created_at AS createdAt
         FROM reports r
         INNER JOIN profiles rp ON rp.user_id = r.reporter_id
         INNER JOIN profiles rpd ON rpd.user_id = r.reported_user_id
         INNER JOIN users ru ON ru.id = r.reported_user_id
         ORDER BY CASE r.status WHEN 'open' THEN 0 WHEN 'reviewed' THEN 1 ELSE 2 END, r.id DESC`
      )
      .all() as unknown as AdminReportRow[];

    res.json({ reports: rows });
  });

  router.patch('/admin/reports/:id', requireAdmin, (req, res) => {
    const reportId = Number(req.params.id);
    const status = String(req.body?.status ?? '') as ReportStatus;
    const adminNotes = String(req.body?.adminNotes ?? '').trim().slice(0, 500);
    const suspendUser = Boolean(req.body?.suspendUser);

    if (!Number.isInteger(reportId) || !['open', 'reviewed', 'resolved', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'Invalid report update.' });
      return;
    }

    const report = db.prepare('SELECT reported_user_id FROM reports WHERE id = ?').get(reportId) as
      | { reported_user_id: number }
      | undefined;
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    db.prepare('UPDATE reports SET status = ?, admin_notes = ? WHERE id = ?').run(status, adminNotes, reportId);
    if (suspendUser) {
      db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(report.reported_user_id);
    }

    res.json({ ok: true });
  });

  return router;
}
