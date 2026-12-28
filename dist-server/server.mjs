// server.ts
import "dotenv/config";
import express2 from "express";
import http from "node:http";
import path3 from "node:path";

// server/db.ts
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
var INSTANCE_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(process.cwd(), "instance");
var UPLOAD_DIR = path.join(INSTANCE_DIR, "uploads");
var DB_PATH = path.join(INSTANCE_DIR, "conjin.db");
var dbInstance = null;
function closeDb() {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
    }
    dbInstance = null;
  }
}
function getDb() {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(INSTANCE_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  createSchema(db);
  seedDatabase(db);
  dbInstance = db;
  return db;
}
function createSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile_number TEXT NOT NULL UNIQUE,
      mobile_verified INTEGER NOT NULL DEFAULT 0,
      mobile_alerts_enabled INTEGER NOT NULL DEFAULT 1,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      birth_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      avatar_url TEXT,
      age INTEGER NOT NULL,
      city TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'members', 'public')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS interests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_interests (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      interest_id INTEGER NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, interest_id)
    );

    CREATE TABLE IF NOT EXISTS preferences (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      min_age INTEGER NOT NULL DEFAULT 18,
      max_age INTEGER NOT NULL DEFAULT 65,
      preferred_city TEXT NOT NULL DEFAULT '',
      prioritize_shared_interests INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS connection_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS connections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_a_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_b_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_a_id, user_b_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      connection_id INTEGER NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reported_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved', 'dismissed')),
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blocked_users (
      blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      target_mobile TEXT NOT NULL DEFAULT '',
      channel TEXT NOT NULL DEFAULT 'mobile_push',
      delivery_status TEXT NOT NULL DEFAULT 'delivered',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      passcode_hash TEXT NOT NULL,
      is_locked INTEGER NOT NULL DEFAULT 1 CHECK (is_locked = 1),
      claimed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TRIGGER IF NOT EXISTS prevent_admin_password_update
    BEFORE UPDATE ON admin_config
    BEGIN
      SELECT RAISE(ABORT, 'Admin password is permanently locked and cannot be changed');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_admin_password_delete
    BEFORE DELETE ON admin_config
    BEGIN
      SELECT RAISE(ABORT, 'Admin password is permanently locked and cannot be deleted');
    END;

    CREATE TABLE IF NOT EXISTS mobile_otps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile_number TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const userCols = db.prepare("PRAGMA table_info(users)").all();
  if (!userCols.some((c) => c.name === "mobile_verified")) {
    db.exec("ALTER TABLE users ADD COLUMN mobile_verified INTEGER NOT NULL DEFAULT 0");
  }
  const adminCols = db.prepare("PRAGMA table_info(admin_config)").all();
  if (!adminCols.some((c) => c.name === "is_locked")) {
    db.exec("ALTER TABLE admin_config ADD COLUMN is_locked INTEGER NOT NULL DEFAULT 1");
  }
}
function seedDatabase(db) {
  const existingInterests = db.prepare("SELECT COUNT(*) as count FROM interests").get();
  if (existingInterests.count === 0) {
    const interestsSeed = [
      ["Analog Photography", "Creative Arts"],
      ["Architecture", "Creative Arts"],
      ["Electronic Music", "Creative Arts"],
      ["Ceramics", "Creative Arts"],
      ["Product Design", "Technology & Craft"],
      ["Creative Coding", "Technology & Craft"],
      ["Acoustic Engineering", "Technology & Craft"],
      ["Open Hardware", "Technology & Craft"],
      ["Trail Running", "Outdoors & Wellness"],
      ["Alpine Climbing", "Outdoors & Wellness"],
      ["Cycling", "Outdoors & Wellness"],
      ["Urban Gardening", "Outdoors & Wellness"],
      ["Specialty Coffee", "Culture & Dialogue"],
      ["Indie Cinema", "Culture & Dialogue"],
      ["Literary Fiction", "Culture & Dialogue"],
      ["Culinary Arts", "Culture & Dialogue"]
    ];
    const insertInterest = db.prepare("INSERT INTO interests (name, category) VALUES (?, ?)");
    for (const [name, category] of interestsSeed) {
      insertInterest.run(name, category);
    }
  }
}

// server/realtime.ts
import { WebSocket, WebSocketServer } from "ws";

// server/security.ts
import crypto from "node:crypto";
var SESSION_COOKIE_NAME = "conjin_session";
var SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
var RUNTIME_SIGNING_KEY = process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16 ? process.env.SESSION_SECRET.trim() : crypto.randomBytes(32).toString("hex");
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
function verifyConstantTimeSecret(candidate, expected) {
  const a = crypto.createHash("sha256").update(candidate).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}
function signSessionToken(userId, role) {
  const payload = {
    userId,
    role,
    exp: Math.floor(Date.now() / 1e3) + SESSION_TTL_SECONDS
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", RUNTIME_SIGNING_KEY).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${sig}`;
}
function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const encodedPayload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encodedPayload || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", RUNTIME_SIGNING_KEY).update(encodedPayload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (typeof parsed.userId !== "number" || parsed.role !== "user" && parsed.role !== "admin" || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1e3)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function hashOtpCode(mobileNumber, code) {
  return crypto.createHmac("sha256", RUNTIME_SIGNING_KEY).update(`otp:${mobileNumber}:${code}`).digest("hex");
}
function verifyOtpCodeHash(mobileNumber, code, storedHash) {
  const candidate = hashOtpCode(mobileNumber, code);
  const a = Buffer.from(candidate, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
function signOtpVerificationToken(mobileNumber) {
  const payload = {
    purpose: "mobile_otp",
    mobileNumber,
    exp: Math.floor(Date.now() / 1e3) + 15 * 60
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", RUNTIME_SIGNING_KEY).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${sig}`;
}
function verifyOtpVerificationToken(token, expectedMobileNumber) {
  if (!token || typeof token !== "string") return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;
  const encodedPayload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encodedPayload || !sig) return false;
  const expectedSig = crypto.createHmac("sha256", RUNTIME_SIGNING_KEY).update(encodedPayload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (parsed.purpose !== "mobile_otp" || parsed.mobileNumber !== expectedMobileNumber || typeof parsed.exp !== "number") {
      return false;
    }
    return parsed.exp >= Math.floor(Date.now() / 1e3);
  } catch {
    return false;
  }
}
function parseCookies(cookieHeader) {
  if (!cookieHeader) return {};
  const result = {};
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}
function extractTokenFromRequest(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}
function getFirstHeaderValue(header) {
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return "";
  return raw.split(",")[0].trim();
}
function setSessionCookie(res, req, token) {
  const forwardedProto = getFirstHeaderValue(req.headers["x-forwarded-proto"]).toLowerCase();
  const isHttps = req.secure || forwardedProto === "https";
  const isLocalhost = req.hostname === "localhost" || req.hostname === "127.0.0.1";
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${SESSION_TTL_SECONDS}`
  ];
  if (isHttps || isLocalhost) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(res, req) {
  const forwardedProto = getFirstHeaderValue(req.headers["x-forwarded-proto"]).toLowerCase();
  const isHttps = req.secure || forwardedProto === "https";
  const isLocalhost = req.hostname === "localhost" || req.hostname === "127.0.0.1";
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "Max-Age=0"
  ];
  if (isHttps || isLocalhost) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}
function csrfProtection(req, res, next) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = getFirstHeaderValue(req.headers["x-forwarded-host"]) || getFirstHeaderValue(req.headers.host);
  const requestedWith = req.headers["x-requested-with"];
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
    }
  }
  if (requestedWith === "ConJin-Client" || requestedWith === "Connectly-Client") {
    next();
    return;
  }
  if (!req.headers.cookie && req.headers.authorization?.startsWith("Bearer ")) {
    next();
    return;
  }
  res.status(403).json({ error: "Cross-origin request verification failed." });
}
function createRateLimiter(options) {
  const hits = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const windowStart = now - options.windowMs;
    const recent = (hits.get(key) ?? []).filter((ts) => ts > windowStart);
    if (recent.length >= options.max) {
      res.status(429).json({ error: "Too many requests. Please wait a moment and try again." });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

// server/realtime.ts
var wss = new WebSocketServer({ noServer: true });
var clientsByUser = /* @__PURE__ */ new Map();
function attachWebSocketUpgrade(handleUpgrade) {
  handleUpgrade((req, socket, head) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname !== "/ws") {
      socket.destroy();
      return;
    }
    const token = url.searchParams.get("token") || "";
    const session = verifySessionToken(token);
    if (!session) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      let userSockets = clientsByUser.get(session.userId);
      if (!userSockets) {
        userSockets = /* @__PURE__ */ new Set();
        clientsByUser.set(session.userId, userSockets);
      }
      userSockets.add(ws);
      ws.send(JSON.stringify({ event: "ws:connected", payload: { userId: session.userId } }));
      ws.on("close", () => {
        const set = clientsByUser.get(session.userId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            clientsByUser.delete(session.userId);
          }
        }
      });
      ws.on("error", () => {
        ws.close();
      });
    });
  });
}
function emitToUser(userId, event, payload) {
  const sockets = clientsByUser.get(userId);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify({ event, payload });
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

// server/routes.ts
import crypto3 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
import express from "express";

// src/shared/matching.ts
var MINIMUM_ELIGIBLE_AGE = 18;
var MAXIMUM_PLAUSIBLE_AGE = 120;
function calculateAge(birthDateIso, now = /* @__PURE__ */ new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateIso)) {
    return null;
  }
  const [yStr, mStr, dStr] = birthDateIso.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(parsed.getTime()) || parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    return null;
  }
  const todayYear = now.getUTCFullYear();
  const todayMonth = now.getUTCMonth() + 1;
  const todayDay = now.getUTCDate();
  let age = todayYear - year;
  if (todayMonth < month || todayMonth === month && todayDay < day) {
    age -= 1;
  }
  return age;
}
function isEligibleAge(birthDateIso, minAge = MINIMUM_ELIGIBLE_AGE, now = /* @__PURE__ */ new Date()) {
  const age = calculateAge(birthDateIso, now);
  if (age === null) return false;
  return age >= minAge && age <= MAXIMUM_PLAUSIBLE_AGE;
}
function normalizeCity(rawCity) {
  const cleaned = rawCity.replace(/\d{3,}/g, "").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, 80);
}
function computeCompatibility(viewer, candidate) {
  const viewerInterestIds = new Set(viewer.interests.map((i) => i.id));
  const sharedInterests = candidate.interests.filter((i) => viewerInterestIds.has(i.id));
  const unionCount = (/* @__PURE__ */ new Set([
    ...viewer.interests.map((i) => i.id),
    ...candidate.interests.map((i) => i.id)
  ])).size;
  const interestRatio = unionCount > 0 ? sharedInterests.length / Math.min(Math.max(viewer.interests.length, 1), 5) : 0;
  const clampedInterestRatio = Math.min(1, interestRatio);
  const interestWeight = viewer.preferences.prioritizeSharedInterests ? 70 : 55;
  const interestPoints = Math.round(clampedInterestRatio * interestWeight);
  const ageWeight = viewer.preferences.prioritizeSharedInterests ? 15 : 25;
  let agePoints = 0;
  if (candidate.age >= viewer.preferences.minAge && candidate.age <= viewer.preferences.maxAge) {
    agePoints = ageWeight;
  } else {
    const distance = candidate.age < viewer.preferences.minAge ? viewer.preferences.minAge - candidate.age : candidate.age - viewer.preferences.maxAge;
    agePoints = Math.max(0, ageWeight - distance * 3);
  }
  const cityWeight = viewer.preferences.prioritizeSharedInterests ? 15 : 20;
  const targetCity = (viewer.preferences.preferredCity || viewer.city).trim().toLowerCase();
  const candidateCity = candidate.city.trim().toLowerCase();
  let cityPoints = 0;
  if (targetCity && candidateCity) {
    if (targetCity === candidateCity) {
      cityPoints = cityWeight;
    } else if (targetCity.split(",")[0].trim() === candidateCity.split(",")[0].trim()) {
      cityPoints = cityWeight;
    } else if (targetCity.split(",").pop()?.trim() === candidateCity.split(",").pop()?.trim()) {
      cityPoints = Math.round(cityWeight * 0.5);
    }
  }
  const score = Math.max(12, Math.min(99, interestPoints + agePoints + cityPoints));
  const reasons = [];
  if (sharedInterests.length > 0) {
    reasons.push(`${sharedInterests.length} shared ${sharedInterests.length === 1 ? "interest" : "interests"}`);
  }
  if (cityPoints >= cityWeight) {
    reasons.push(`Same city (${candidate.city})`);
  }
  if (agePoints >= ageWeight) {
    reasons.push("Within age preference");
  }
  if (reasons.length === 0) {
    reasons.push("Active community member");
  }
  return {
    score,
    sharedInterests,
    reasonSummary: reasons.join(" \xB7 ")
  };
}
function rankAndFilterCandidates(viewer, candidates, options) {
  const query = (options.query ?? "").trim().toLowerCase();
  const interestFilter = (options.interestFilter ?? "").trim().toLowerCase();
  const minAge = options.minAge ?? viewer.preferences.minAge;
  const maxAge = options.maxAge ?? viewer.preferences.maxAge;
  const viewerCityBase = (viewer.preferences.preferredCity || viewer.city).split(",")[0].trim().toLowerCase();
  const results = [];
  for (const candidate of candidates) {
    if (candidate.userId === viewer.userId) continue;
    if (candidate.status !== "active") continue;
    if (options.blockedUserIds.has(candidate.userId)) continue;
    const isConnected = options.connectedUserIds.has(candidate.userId);
    if (candidate.visibility === "private" && !isConnected) continue;
    if (candidate.age < minAge || candidate.age > maxAge) continue;
    if (options.cityOnly && viewerCityBase) {
      const candCityBase = candidate.city.split(",")[0].trim().toLowerCase();
      if (candCityBase !== viewerCityBase) continue;
    }
    if (interestFilter && interestFilter !== "all") {
      const hasInterest = candidate.interests.some(
        (i) => i.name.toLowerCase() === interestFilter || i.category.toLowerCase() === interestFilter
      );
      if (!hasInterest) continue;
    }
    if (query) {
      const haystack = [
        candidate.displayName,
        candidate.city,
        candidate.bio,
        ...candidate.interests.map((i) => i.name)
      ].join(" ").toLowerCase();
      if (!haystack.includes(query)) continue;
    }
    const { score, sharedInterests, reasonSummary } = computeCompatibility(viewer, candidate);
    let connectionState = "none";
    let requestId;
    if (isConnected) {
      connectionState = "connected";
    } else if (options.pendingSentMap.has(candidate.userId)) {
      connectionState = "pending_sent";
      requestId = options.pendingSentMap.get(candidate.userId);
    } else if (options.pendingReceivedMap.has(candidate.userId)) {
      connectionState = "pending_received";
      requestId = options.pendingReceivedMap.get(candidate.userId);
    }
    results.push({
      userId: candidate.userId,
      displayName: candidate.displayName,
      avatarUrl: candidate.avatarUrl,
      age: candidate.age,
      city: candidate.city,
      bio: candidate.bio,
      visibility: candidate.visibility,
      interests: candidate.interests,
      sharedInterests,
      compatibilityScore: score,
      reasonSummary,
      connectionState,
      requestId
    });
  }
  results.sort((a, b) => {
    if (b.compatibilityScore !== a.compatibilityScore) {
      return b.compatibilityScore - a.compatibilityScore;
    }
    return a.displayName.localeCompare(b.displayName);
  });
  return results;
}

// src/shared/validation.ts
function normalizeMobileNumber(raw) {
  const trimmed = String(raw ?? "").trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  return hasPlus ? `+${digits}` : digits;
}
function validateMobileNumber(mobileNumber) {
  const normalized = normalizeMobileNumber(mobileNumber);
  const digits = normalized.replace(/^\+/, "");
  if (!digits || digits.length < 10 || digits.length > 15) {
    return "Please enter a valid 10 to 15 digit mobile number.";
  }
  if (/^(\d)\1+$/.test(digits)) {
    return "Please enter a valid mobile number.";
  }
  return null;
}
function validateOtpCode(code) {
  const trimmed = String(code ?? "").trim();
  if (!/^\d{6}$/.test(trimmed)) {
    return "Please enter the 6-digit verification code.";
  }
  return null;
}
function maskMobileNumber(mobileNumber) {
  const normalized = normalizeMobileNumber(mobileNumber);
  if (normalized.length <= 4) return normalized;
  return `${normalized.slice(0, Math.min(3, normalized.length - 4))}\u2022\u2022\u2022\u2022${normalized.slice(-4)}`;
}
function validateRegistrationInput(input) {
  const mobileErr = validateMobileNumber(input.mobileNumber);
  if (mobileErr) return mobileErr;
  if (typeof input.password !== "string" || input.password.length < 8 || input.password.length > 128) {
    return "Password must be between 8 and 128 characters.";
  }
  const name = (input.displayName ?? "").trim();
  if (name.length < 2 || name.length > 50) {
    return "Display name must be between 2 and 50 characters.";
  }
  if (!isEligibleAge(input.birthDate)) {
    return "You must be at least 18 years old to join ConJin.";
  }
  const city = normalizeCity(input.city ?? "");
  if (city.length < 2) {
    return "Please enter a city-level location (e.g., Seattle, WA).";
  }
  return null;
}
function validateProfileUpdateInput(input) {
  const name = (input.displayName ?? "").trim();
  if (name.length < 2 || name.length > 50) {
    return "Display name must be between 2 and 50 characters.";
  }
  const city = normalizeCity(input.city ?? "");
  if (city.length < 2) {
    return "Please provide a city-level location.";
  }
  if (typeof input.bio !== "string" || input.bio.trim().length > 400) {
    return "Bio must be 400 characters or fewer.";
  }
  if (!["private", "members", "public"].includes(input.visibility)) {
    return "Invalid visibility setting.";
  }
  if (!Array.isArray(input.interestIds) || input.interestIds.length > 10) {
    return "Select up to 10 interests.";
  }
  return null;
}
function validateMessageBody(body) {
  if (typeof body !== "string") return "Message cannot be empty.";
  const trimmed = body.trim();
  if (trimmed.length === 0) return "Message cannot be empty.";
  if (trimmed.length > 2e3) return "Message must be 2000 characters or fewer.";
  return null;
}
function validateReportInput(input) {
  const reason = (input.reason ?? "").trim();
  const details = (input.details ?? "").trim();
  if (reason.length < 3 || reason.length > 100) {
    return "Please select or enter a report reason.";
  }
  if (details.length > 800) {
    return "Report details must be 800 characters or fewer.";
  }
  return null;
}
function detectImageMime(bytes) {
  if (bytes.length < 12) return null;
  if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10) {
    return "image/png";
  }
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    return "image/jpeg";
  }
  if (bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) {
    return "image/webp";
  }
  return null;
}

// server/adminPolicy.ts
function isAdminConfiguredViaEnv(env = process.env) {
  return Boolean(env.ADMIN_PASSCODE && env.ADMIN_PASSCODE.trim().length > 0);
}
function getAdminLockStatus(input) {
  const lockSource = input.configuredViaEnv ? "env" : input.claimed ? "database" : "unlocked";
  return {
    configuredViaEnv: input.configuredViaEnv,
    claimed: input.claimed,
    passwordLocked: lockSource !== "unlocked",
    lockSource
  };
}
function canSetupAdmin(input) {
  return !input.configuredViaEnv && !input.claimed;
}
var ADMIN_PASSWORD_LOCKED_MESSAGE = "Admin password is permanently locked and cannot be changed.";

// server/smsProviders.ts
import crypto2 from "node:crypto";
function getNtfyPrefix(env = process.env) {
  return env.NTFY_TOPIC_PREFIX?.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-").replace(/-+/g, "-").slice(0, 28) || "conjin";
}
function resolveSmsProvider(env = process.env) {
  const preferred = env.SMS_PROVIDER?.trim().toLowerCase();
  const hasTextbee = Boolean(env.TEXTBEE_API_KEY?.trim());
  const hasTextbelt = Boolean(env.TEXTBELT_API_KEY?.trim());
  if (preferred === "preview") return "preview";
  if (preferred === "textbee" && hasTextbee) return "textbee";
  if (preferred === "textbelt" && hasTextbelt) return "textbelt";
  if (preferred === "ntfy") return "ntfy";
  if (hasTextbee) return "textbee";
  if (hasTextbelt) return "textbelt";
  return "ntfy";
}
function deriveNtfyTopic(prefix, mobileNumber) {
  const safePrefix = prefix.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-").replace(/-+/g, "-").slice(0, 28) || "conjin";
  const normalized = normalizeMobileNumber(mobileNumber);
  const hash = crypto2.createHash("sha256").update(`conjin-ntfy:${safePrefix}:${normalized}`).digest("hex").slice(0, 16);
  return `${safePrefix}-${hash}`;
}
function getNtfyServerUrl(env = process.env) {
  const raw = env.NTFY_SERVER_URL?.trim();
  if (!raw) return "https://ntfy.sh";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" && parsed.hostname) {
      return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
    }
  } catch {
  }
  return "https://ntfy.sh";
}
function getNtfyUrl(topic, env = process.env) {
  return `${getNtfyServerUrl(env)}/${encodeURIComponent(topic)}`;
}
function toE164(phone) {
  const normalized = normalizeMobileNumber(phone);
  return normalized.startsWith("+") ? normalized : `+${normalized}`;
}
async function fetchWithRetry(url, init, attempts = 2) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(1e4)
      });
      if (res.status >= 500 && i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Network error sending notification.");
}
async function sendMobileMessage(params) {
  const provider = resolveSmsProvider();
  const e164 = toE164(params.to);
  if (provider === "preview") {
    return { ok: true, provider: "preview" };
  }
  try {
    if (provider === "ntfy") {
      const topic = deriveNtfyTopic(getNtfyPrefix(), params.to);
      const headers = {
        Title: (params.title || "ConJin Alert").slice(0, 80),
        "Content-Type": "text/plain; charset=utf-8",
        Cache: "yes",
        Markdown: "no"
      };
      if (params.priority === "high") {
        headers.Priority = "high";
      }
      if (params.tags) {
        headers.Tags = params.tags;
      }
      const res = await fetchWithRetry(getNtfyUrl(topic), {
        method: "POST",
        headers,
        body: params.message
      });
      if (res.status === 429) {
        return {
          ok: false,
          provider,
          topic,
          error: "ntfy rate limit reached. Please wait a minute and tap Resend OTP."
        };
      }
      if (!res.ok) {
        return { ok: false, provider, topic, error: `ntfy returned HTTP ${res.status}.` };
      }
      const data = await res.json().catch(() => ({}));
      if (data.error) {
        return { ok: false, provider, topic, error: data.error };
      }
      return { ok: true, provider, topic, messageId: data.id };
    }
    if (provider === "textbee") {
      const apiKey = process.env.TEXTBEE_API_KEY?.trim() || "";
      const deviceId = process.env.TEXTBEE_DEVICE_ID?.trim();
      const payload = {
        recipients: [e164],
        message: params.message
      };
      if (deviceId) {
        payload.deviceId = deviceId;
      }
      const res = await fetch("https://api.textbee.dev/api/v1/gateway/send-sms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        return { ok: false, provider, error: `TextBee returned HTTP ${res.status}.` };
      }
      return { ok: true, provider };
    }
    if (provider === "textbelt") {
      const apiKey = process.env.TEXTBELT_API_KEY?.trim() || "";
      const body = new URLSearchParams({
        phone: e164,
        message: params.message,
        key: apiKey
      });
      const res = await fetch("https://textbelt.com/text", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: body.toString()
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success !== true) {
        return {
          ok: false,
          provider,
          error: data.error || `Textbelt returned HTTP ${res.status}.`
        };
      }
      return { ok: true, provider };
    }
    return { ok: false, provider, error: "No mobile notification provider configured." };
  } catch (err) {
    return {
      ok: false,
      provider,
      error: err instanceof Error ? err.message : "Network error sending notification."
    };
  }
}

// server/notifications.ts
function dispatchMobileNotification(db, params) {
  const recipient = db.prepare("SELECT mobile_number, mobile_alerts_enabled FROM users WHERE id = ?").get(params.userId);
  if (!recipient) return null;
  const provider = resolveSmsProvider();
  const channel = !recipient.mobile_alerts_enabled || provider === "preview" ? "mobile_push" : provider === "ntfy" ? "ntfy" : "sms";
  const deliveryStatus = recipient.mobile_alerts_enabled && provider !== "preview" ? "sent" : "delivered";
  const ins = db.prepare(
    `INSERT INTO notifications (user_id, type, title, body, target_mobile, channel, delivery_status, is_read)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    params.userId,
    params.type,
    params.title,
    params.body,
    recipient.mobile_number,
    channel,
    deliveryStatus
  );
  const id = Number(ins.lastInsertRowid);
  const saved = db.prepare(
    `SELECT id, type, title, body, target_mobile, channel, delivery_status, is_read, created_at
       FROM notifications WHERE id = ?`
  ).get(id);
  const item = {
    id: saved.id,
    type: saved.type,
    title: saved.title,
    body: saved.body,
    targetMobile: saved.target_mobile,
    channel: saved.channel,
    deliveryStatus: saved.delivery_status,
    isRead: Boolean(saved.is_read),
    createdAt: saved.created_at
  };
  if (recipient.mobile_alerts_enabled) {
    if (provider !== "preview") {
      void sendMobileMessage({
        to: recipient.mobile_number,
        title: `ConJin - ${params.title}`,
        message: `${params.body}`,
        tags: params.type === "message" ? "speech_balloon" : params.type === "connection_accepted" ? "sparkles" : "bell"
      });
    }
    emitToUser(params.userId, "notification:new", item);
  }
  return item;
}

// server/routes.ts
function getInterestsForUser(db, userId) {
  return db.prepare(
    `SELECT i.id, i.name, i.category
       FROM interests i
       INNER JOIN user_interests ui ON ui.interest_id = i.id
       WHERE ui.user_id = ?
       ORDER BY i.category ASC, i.name ASC`
  ).all(userId);
}
function getAuthUserById(db, userId) {
  const row = db.prepare(
    `SELECT u.id, u.mobile_number, u.mobile_verified, u.mobile_alerts_enabled, u.role, u.status, u.created_at,
              p.display_name, p.avatar_url, p.age, p.city, p.bio, p.visibility,
              pr.min_age, pr.max_age, pr.preferred_city, pr.prioritize_shared_interests
       FROM users u
       INNER JOIN profiles p ON p.user_id = u.id
       INNER JOIN preferences pr ON pr.user_id = u.id
       WHERE u.id = ?`
  ).get(userId);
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
      prioritizeSharedInterests: Boolean(row.prioritize_shared_interests)
    },
    createdAt: row.created_at
  };
}
function getBlockedSet(db, userId) {
  const rows = db.prepare(
    `SELECT blocked_id AS other_id FROM blocked_users WHERE blocker_id = ?
       UNION
       SELECT blocker_id AS other_id FROM blocked_users WHERE blocked_id = ?`
  ).all(userId, userId);
  return new Set(rows.map((r) => r.other_id));
}
function getConnectionBetween(db, userOneId, userTwoId) {
  const [a, b] = userOneId < userTwoId ? [userOneId, userTwoId] : [userTwoId, userOneId];
  return db.prepare("SELECT id, user_a_id, user_b_id, created_at FROM connections WHERE user_a_id = ? AND user_b_id = ?").get(a, b);
}
function loadAllCandidates(db) {
  const rows = db.prepare(
    `SELECT u.id AS user_id, u.status, p.display_name, p.avatar_url, p.age, p.city, p.bio, p.visibility
       FROM users u
       INNER JOIN profiles p ON p.user_id = u.id`
  ).all();
  const interestMap = /* @__PURE__ */ new Map();
  const allUserInterests = db.prepare(
    `SELECT ui.user_id, i.id, i.name, i.category
       FROM user_interests ui
       INNER JOIN interests i ON i.id = ui.interest_id
       ORDER BY i.category ASC, i.name ASC`
  ).all();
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
    interests: interestMap.get(r.user_id) ?? []
  }));
}
function createApiRouter(db) {
  const router = express.Router();
  const otpSendLimiter = createRateLimiter({ windowMs: 10 * 6e4, max: 12 });
  const authRateLimiter = createRateLimiter({ windowMs: 6e4, max: 30 });
  const writeRateLimiter = createRateLimiter({ windowMs: 6e4, max: 90 });
  router.use(csrfProtection);
  function attachOptionalAuth(req, _res, next) {
    const { token } = extractTokenFromRequest(req);
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        req.auth = payload;
      }
    }
    next();
  }
  function requireAuth(req, res, next) {
    const { token } = extractTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
      return;
    }
    if (payload.userId > 0) {
      const statusRow = db.prepare("SELECT status FROM users WHERE id = ?").get(payload.userId);
      if (!statusRow || statusRow.status !== "active") {
        res.status(403).json({ error: "This account is suspended or unavailable." });
        return;
      }
    }
    req.auth = payload;
    next();
  }
  function requireAdmin(req, res, next) {
    requireAuth(req, res, () => {
      if (!req.auth || req.auth.role !== "admin") {
        res.status(403).json({ error: "Administrator privileges required." });
        return;
      }
      next();
    });
  }
  router.get("/health", (_req, res) => {
    try {
      db.prepare("SELECT 1").get();
      res.json({ status: "ok", service: "conjin", database: "connected" });
    } catch {
      res.status(503).json({ status: "error", service: "conjin", database: "unavailable" });
    }
  });
  router.get("/avatars/:filename", (req, res) => {
    const filename = path2.basename(req.params.filename || "");
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(filename)) {
      res.status(400).json({ error: "Invalid avatar filename." });
      return;
    }
    const resolved = path2.resolve(UPLOAD_DIR, filename);
    if (!resolved.startsWith(UPLOAD_DIR + path2.sep)) {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    if (!fs2.existsSync(resolved)) {
      res.status(404).json({ error: "Avatar not found." });
      return;
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(resolved);
  });
  router.get("/interests", (_req, res) => {
    const interests = db.prepare("SELECT id, name, category FROM interests ORDER BY category ASC, name ASC").all();
    res.json({ interests });
  });
  router.get("/auth/otp/topic", authRateLimiter, (req, res) => {
    const mobileNumber = normalizeMobileNumber(String(req.query?.mobileNumber ?? ""));
    const mobileErr = validateMobileNumber(mobileNumber);
    if (mobileErr) {
      res.status(400).json({ error: mobileErr });
      return;
    }
    const provider = resolveSmsProvider();
    if (provider !== "ntfy") {
      res.json({ provider, ntfyTopic: null, ntfyUrl: null });
      return;
    }
    const ntfyTopic = deriveNtfyTopic(getNtfyPrefix(), mobileNumber);
    res.json({
      provider,
      ntfyTopic,
      ntfyUrl: getNtfyUrl(ntfyTopic)
    });
  });
  router.post("/auth/otp/send", otpSendLimiter, async (req, res) => {
    const mobileNumber = normalizeMobileNumber(String(req.body?.mobileNumber ?? ""));
    const purpose = String(req.body?.purpose ?? "register");
    const mobileErr = validateMobileNumber(mobileNumber);
    if (mobileErr) {
      res.status(400).json({ error: mobileErr });
      return;
    }
    if (purpose === "register") {
      const existing = db.prepare("SELECT id FROM users WHERE mobile_number = ?").get(mobileNumber);
      if (existing) {
        res.status(409).json({ error: "An account with this mobile number already exists." });
        return;
      }
    }
    const code = String(crypto3.randomInt(1e5, 1e6));
    const codeHash = hashOtpCode(mobileNumber, code);
    const expiresAt = Math.floor(Date.now() / 1e3) + 600;
    db.prepare("DELETE FROM mobile_otps WHERE mobile_number = ? AND verified_at IS NULL").run(mobileNumber);
    db.prepare(
      "INSERT INTO mobile_otps (mobile_number, code_hash, attempts, expires_at) VALUES (?, ?, 0, ?)"
    ).run(mobileNumber, codeHash, expiresAt);
    const provider = resolveSmsProvider();
    if (provider !== "preview") {
      const result = await sendMobileMessage({
        to: mobileNumber,
        title: "ConJin Verification Code",
        message: `Your ConJin verification code is ${code}. It expires in 10 minutes.`,
        priority: "high",
        tags: "lock"
      });
      if (!result.ok) {
        res.status(502).json({
          error: result.error || `Unable to dispatch OTP via ${provider}. Please try again.`
        });
        return;
      }
      const ntfyTopic = result.topic;
      res.json({
        ok: true,
        deliveryChannel: provider === "ntfy" ? "ntfy" : "sms",
        maskedNumber: maskMobileNumber(mobileNumber),
        ntfyTopic,
        ntfyUrl: ntfyTopic ? getNtfyUrl(ntfyTopic) : void 0,
        messageId: result.messageId,
        sentAt: (/* @__PURE__ */ new Date()).toISOString(),
        expiresInSeconds: 600
      });
      return;
    }
    res.json({
      ok: true,
      deliveryChannel: "preview",
      maskedNumber: maskMobileNumber(mobileNumber),
      expiresInSeconds: 600,
      previewCode: code
    });
  });
  router.post("/auth/otp/verify", authRateLimiter, (req, res) => {
    const mobileNumber = normalizeMobileNumber(String(req.body?.mobileNumber ?? ""));
    const code = String(req.body?.code ?? "").trim();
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
    const row = db.prepare(
      `SELECT id, code_hash, attempts, expires_at
         FROM mobile_otps
         WHERE mobile_number = ? AND verified_at IS NULL
         ORDER BY id DESC LIMIT 1`
    ).get(mobileNumber);
    if (!row) {
      res.status(400).json({ error: "No active verification code found. Request a new OTP." });
      return;
    }
    const nowSec = Math.floor(Date.now() / 1e3);
    if (row.expires_at < nowSec) {
      res.status(400).json({ error: "Verification code expired. Please request a new OTP." });
      return;
    }
    if (row.attempts >= 5) {
      res.status(429).json({ error: "Too many invalid attempts. Request a new verification code." });
      return;
    }
    if (!verifyOtpCodeHash(mobileNumber, code, row.code_hash)) {
      db.prepare("UPDATE mobile_otps SET attempts = attempts + 1 WHERE id = ?").run(row.id);
      res.status(400).json({ error: "Incorrect 6-digit verification code." });
      return;
    }
    db.prepare("UPDATE mobile_otps SET verified_at = datetime('now') WHERE id = ?").run(row.id);
    const otpVerificationToken = signOtpVerificationToken(mobileNumber);
    res.json({ ok: true, otpVerificationToken });
  });
  router.post("/auth/register", authRateLimiter, (req, res) => {
    const body = req.body ?? {};
    const mobileNumber = normalizeMobileNumber(String(body.mobileNumber ?? ""));
    const password = String(body.password ?? "");
    const otpVerificationToken = String(body.otpVerificationToken ?? "");
    const displayName = String(body.displayName ?? "").trim();
    const birthDate = String(body.birthDate ?? "").trim();
    const city = normalizeCity(String(body.city ?? ""));
    const bio = String(body.bio ?? "").trim().slice(0, 400);
    const interestIds = Array.isArray(body.interestIds) ? body.interestIds.map((id) => Number(id)).filter((n) => Number.isInteger(n) && n > 0) : [];
    const err = validateRegistrationInput({ mobileNumber, password, displayName, birthDate, city });
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    if (!verifyOtpVerificationToken(otpVerificationToken, mobileNumber)) {
      res.status(400).json({ error: "Please verify your mobile number with the 6-digit OTP first." });
      return;
    }
    const age = calculateAge(birthDate);
    if (age === null || age < 18) {
      res.status(400).json({ error: "You must be at least 18 years old to join ConJin." });
      return;
    }
    const existing = db.prepare("SELECT id FROM users WHERE mobile_number = ?").get(mobileNumber);
    if (existing) {
      res.status(409).json({ error: "An account with this mobile number already exists." });
      return;
    }
    const passwordHash = hashPassword(password);
    const userInsert = db.prepare(
      "INSERT INTO users (mobile_number, mobile_verified, mobile_alerts_enabled, password_hash, role, status, birth_date) VALUES (?, 1, 1, ?, 'user', 'active', ?)"
    ).run(mobileNumber, passwordHash, birthDate);
    const userId = Number(userInsert.lastInsertRowid);
    db.prepare(
      "INSERT INTO profiles (user_id, display_name, avatar_url, age, city, bio, visibility) VALUES (?, ?, NULL, ?, ?, ?, 'private')"
    ).run(userId, displayName, age, city, bio);
    db.prepare(
      "INSERT INTO preferences (user_id, min_age, max_age, preferred_city, prioritize_shared_interests) VALUES (?, 18, 65, ?, 1)"
    ).run(userId, city);
    const insertInterest = db.prepare("INSERT OR IGNORE INTO user_interests (user_id, interest_id) VALUES (?, ?)");
    for (const iid of interestIds.slice(0, 10)) {
      insertInterest.run(userId, iid);
    }
    dispatchMobileNotification(db, {
      userId,
      type: "welcome",
      title: "Mobile alerts enabled",
      body: `Verified alerts for matches and chats will go to ${mobileNumber}.`
    });
    const user = getAuthUserById(db, userId);
    const token = signSessionToken(userId, "user");
    setSessionCookie(res, req, token);
    res.status(201).json({ user, token });
  });
  router.post("/auth/login", authRateLimiter, (req, res) => {
    const mobileNumber = normalizeMobileNumber(String(req.body?.mobileNumber ?? ""));
    const password = String(req.body?.password ?? "");
    if (!mobileNumber || !password) {
      res.status(400).json({ error: "Mobile number and password are required." });
      return;
    }
    const row = db.prepare("SELECT id, password_hash, role, status FROM users WHERE mobile_number = ?").get(mobileNumber);
    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: "Invalid mobile number or password." });
      return;
    }
    if (row.status === "suspended") {
      res.status(403).json({ error: "This account has been suspended by moderation." });
      return;
    }
    const user = getAuthUserById(db, row.id);
    const token = signSessionToken(row.id, row.role);
    setSessionCookie(res, req, token);
    res.json({ user, token });
  });
  router.post("/auth/logout", (req, res) => {
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });
  router.get("/auth/me", attachOptionalAuth, (req, res) => {
    if (!req.auth) {
      res.json({ user: null, isAdminSession: false, token: null });
      return;
    }
    if (req.auth.userId === 0 && req.auth.role === "admin") {
      const token2 = signSessionToken(0, "admin");
      res.json({ user: null, isAdminSession: true, token: token2 });
      return;
    }
    const user = getAuthUserById(db, req.auth.userId);
    if (!user || user.status !== "active") {
      res.json({ user: null, isAdminSession: false, token: null });
      return;
    }
    const token = signSessionToken(user.id, req.auth.role);
    res.json({ user, isAdminSession: req.auth.role === "admin", token });
  });
  router.get("/profile", requireAuth, (req, res) => {
    const user = getAuthUserById(db, req.auth.userId);
    if (!user) {
      res.status(404).json({ error: "Profile not found." });
      return;
    }
    res.json({ profile: user });
  });
  router.put("/profile", requireAuth, writeRateLimiter, (req, res) => {
    const userId = req.auth.userId;
    if (userId <= 0) {
      res.status(400).json({ error: "Operator session has no member profile." });
      return;
    }
    const body = req.body ?? {};
    const displayName = String(body.displayName ?? "").trim();
    const city = normalizeCity(String(body.city ?? ""));
    const bio = String(body.bio ?? "").trim();
    const visibility = String(body.visibility ?? "private");
    const interestIds = Array.isArray(body.interestIds) ? Array.from(new Set(body.interestIds.map((id) => Number(id)).filter((n) => Number.isInteger(n) && n > 0))) : [];
    const err = validateProfileUpdateInput({ displayName, city, bio, visibility, interestIds });
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    db.prepare(
      "UPDATE profiles SET display_name = ?, city = ?, bio = ?, visibility = ?, updated_at = datetime('now') WHERE user_id = ?"
    ).run(displayName, city, bio, visibility, userId);
    db.prepare("DELETE FROM user_interests WHERE user_id = ?").run(userId);
    const insertInterest = db.prepare("INSERT OR IGNORE INTO user_interests (user_id, interest_id) VALUES (?, ?)");
    for (const iid of interestIds) {
      insertInterest.run(userId, iid);
    }
    const updated = getAuthUserById(db, userId);
    res.json({ user: updated });
  });
  router.put("/preferences", requireAuth, writeRateLimiter, (req, res) => {
    const userId = req.auth.userId;
    if (userId <= 0) {
      res.status(400).json({ error: "Operator session has no member preferences." });
      return;
    }
    const minAge = Math.max(18, Math.min(99, Number(req.body?.minAge ?? 18)));
    const maxAge = Math.max(minAge, Math.min(100, Number(req.body?.maxAge ?? 65)));
    const preferredCity = normalizeCity(String(req.body?.preferredCity ?? ""));
    const prioritizeSharedInterests = req.body?.prioritizeSharedInterests === false ? 0 : 1;
    db.prepare(
      "UPDATE preferences SET min_age = ?, max_age = ?, preferred_city = ?, prioritize_shared_interests = ? WHERE user_id = ?"
    ).run(minAge, maxAge, preferredCity, prioritizeSharedInterests, userId);
    const updated = getAuthUserById(db, userId);
    res.json({ user: updated });
  });
  router.put("/profile/alerts", requireAuth, writeRateLimiter, (req, res) => {
    const userId = req.auth.userId;
    if (userId <= 0) {
      res.status(400).json({ error: "Operator session has no alert settings." });
      return;
    }
    const enabled = req.body?.mobileAlertsEnabled !== false ? 1 : 0;
    db.prepare("UPDATE users SET mobile_alerts_enabled = ? WHERE id = ?").run(enabled, userId);
    const updated = getAuthUserById(db, userId);
    res.json({ user: updated });
  });
  router.post("/profile/avatar", requireAuth, writeRateLimiter, (req, res) => {
    const userId = req.auth.userId;
    if (userId <= 0) {
      res.status(400).json({ error: "Operator session has no profile." });
      return;
    }
    const dataUrl = String(req.body?.dataUrl ?? "");
    const commaIdx = dataUrl.indexOf(",");
    if (!dataUrl.startsWith("data:image/") || commaIdx === -1) {
      res.status(400).json({ error: "Invalid image payload." });
      return;
    }
    const base64Part = dataUrl.slice(commaIdx + 1);
    const buffer = Buffer.from(base64Part, "base64");
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: "Avatar image must be under 2 MB." });
      return;
    }
    const mime = detectImageMime(new Uint8Array(buffer));
    if (!mime) {
      res.status(400).json({ error: "Unsupported or invalid image file. Use PNG, JPEG, or WebP." });
      return;
    }
    const ext = mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp";
    const filename = `avatar_${userId}_${crypto3.randomUUID()}.${ext}`;
    const destPath = path2.resolve(UPLOAD_DIR, filename);
    if (!destPath.startsWith(UPLOAD_DIR + path2.sep)) {
      res.status(403).json({ error: "Invalid upload destination." });
      return;
    }
    fs2.writeFileSync(destPath, buffer);
    const avatarUrl = `/api/avatars/${filename}`;
    db.prepare("UPDATE profiles SET avatar_url = ?, updated_at = datetime('now') WHERE user_id = ?").run(
      avatarUrl,
      userId
    );
    const updated = getAuthUserById(db, userId);
    res.json({ avatarUrl, user: updated });
  });
  router.get("/discover", requireAuth, (req, res) => {
    const userId = req.auth.userId;
    const viewer = getAuthUserById(db, userId);
    if (!viewer) {
      res.status(404).json({ error: "Viewer profile not found." });
      return;
    }
    const blockedUserIds = getBlockedSet(db, userId);
    const connRows = db.prepare("SELECT user_a_id, user_b_id FROM connections WHERE user_a_id = ? OR user_b_id = ?").all(userId, userId);
    const connectedUserIds = new Set(connRows.map((r) => r.user_a_id === userId ? r.user_b_id : r.user_a_id));
    const sentRows = db.prepare("SELECT id, receiver_id FROM connection_requests WHERE sender_id = ? AND status = 'pending'").all(userId);
    const pendingSentMap = new Map(sentRows.map((r) => [r.receiver_id, r.id]));
    const receivedRows = db.prepare("SELECT id, sender_id FROM connection_requests WHERE receiver_id = ? AND status = 'pending'").all(userId);
    const pendingReceivedMap = new Map(receivedRows.map((r) => [r.sender_id, r.id]));
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const interest = typeof req.query.interest === "string" ? req.query.interest : "";
    const minAge = req.query.minAge ? Math.max(18, Number(req.query.minAge)) : viewer.preferences.minAge;
    const maxAge = req.query.maxAge ? Math.min(100, Number(req.query.maxAge)) : viewer.preferences.maxAge;
    const cityOnly = req.query.cityOnly === "true";
    const candidates = loadAllCandidates(db);
    const matches = rankAndFilterCandidates(
      {
        userId: viewer.id,
        city: viewer.city,
        interests: viewer.interests,
        preferences: viewer.preferences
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
        pendingReceivedMap
      }
    );
    res.json({ matches });
  });
  router.get("/users/:id", requireAuth, (req, res) => {
    const viewerId = req.auth.userId;
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    const blocked = getBlockedSet(db, viewerId);
    if (blocked.has(targetId)) {
      res.status(404).json({ error: "Profile unavailable." });
      return;
    }
    const target = getAuthUserById(db, targetId);
    if (!target || target.status !== "active") {
      res.status(404).json({ error: "Profile unavailable." });
      return;
    }
    const isConnected = Boolean(getConnectionBetween(db, viewerId, targetId));
    if (target.visibility === "private" && targetId !== viewerId && !isConnected) {
      res.status(403).json({ error: "This profile is private." });
      return;
    }
    const safeProfile = {
      id: target.id,
      displayName: target.displayName,
      avatarUrl: target.avatarUrl,
      age: target.age,
      city: target.city,
      bio: target.bio,
      visibility: target.visibility,
      interests: target.interests,
      preferences: target.preferences
    };
    res.json({ profile: safeProfile });
  });
  router.get("/connections", requireAuth, (req, res) => {
    const userId = req.auth.userId;
    const viewer = getAuthUserById(db, userId);
    if (!viewer) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const blocked = getBlockedSet(db, userId);
    const candidates = loadAllCandidates(db);
    const candidateMap = new Map(candidates.map((c) => [c.userId, c]));
    const incomingRows = db.prepare(
      `SELECT id, sender_id, receiver_id, status, note, created_at
         FROM connection_requests
         WHERE receiver_id = ? AND status = 'pending'
         ORDER BY created_at DESC`
    ).all(userId);
    const sentRows = db.prepare(
      `SELECT id, sender_id, receiver_id, status, note, created_at
         FROM connection_requests
         WHERE sender_id = ? AND status = 'pending'
         ORDER BY created_at DESC`
    ).all(userId);
    const formatRequest = (row, otherId) => {
      if (blocked.has(otherId)) return null;
      const cand = candidateMap.get(otherId);
      if (!cand || cand.status !== "active") return null;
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
          compatibilityScore: compat.score
        }
      };
    };
    const incoming = incomingRows.map((r) => formatRequest(r, r.sender_id)).filter((x) => x !== null);
    const sent = sentRows.map((r) => formatRequest(r, r.receiver_id)).filter((x) => x !== null);
    const connRows = db.prepare(
      `SELECT id, user_a_id, user_b_id, created_at
         FROM connections
         WHERE user_a_id = ? OR user_b_id = ?
         ORDER BY created_at DESC`
    ).all(userId, userId);
    const accepted = [];
    for (const c of connRows) {
      const otherId = c.user_a_id === userId ? c.user_b_id : c.user_a_id;
      if (blocked.has(otherId)) continue;
      const cand = candidateMap.get(otherId);
      if (!cand || cand.status !== "active") continue;
      const lastMsg = db.prepare("SELECT body, created_at, sender_id FROM messages WHERE connection_id = ? ORDER BY id DESC LIMIT 1").get(c.id);
      const unread = db.prepare("SELECT COUNT(*) AS cnt FROM messages WHERE connection_id = ? AND receiver_id = ? AND is_read = 0").get(c.id, userId);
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
        lastMessage: lastMsg ? { body: lastMsg.body, createdAt: lastMsg.created_at, senderId: lastMsg.sender_id } : null,
        unreadCount: unread.cnt
      });
    }
    res.json({ incoming, sent, accepted });
  });
  router.post("/connections/request", requireAuth, writeRateLimiter, (req, res) => {
    const senderId = req.auth.userId;
    const receiverId = Number(req.body?.receiverId);
    const note = String(req.body?.note ?? "").trim().slice(0, 240);
    if (!Number.isInteger(receiverId) || receiverId <= 0 || receiverId === senderId) {
      res.status(400).json({ error: "Invalid recipient user." });
      return;
    }
    const blocked = getBlockedSet(db, senderId);
    if (blocked.has(receiverId)) {
      res.status(403).json({ error: "Cannot send connection request to this user." });
      return;
    }
    const target = getAuthUserById(db, receiverId);
    if (!target || target.status !== "active" || target.visibility === "private") {
      res.status(404).json({ error: "Member is not available for connection requests." });
      return;
    }
    if (getConnectionBetween(db, senderId, receiverId)) {
      res.status(409).json({ error: "You are already connected with this member." });
      return;
    }
    const existingPending = db.prepare(
      `SELECT id, sender_id FROM connection_requests
         WHERE status = 'pending' AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))`
    ).get(senderId, receiverId, receiverId, senderId);
    if (existingPending) {
      res.status(409).json({ error: "A pending connection request already exists." });
      return;
    }
    const ins = db.prepare("INSERT INTO connection_requests (sender_id, receiver_id, status, note) VALUES (?, ?, 'pending', ?)").run(senderId, receiverId, note);
    const requestId = Number(ins.lastInsertRowid);
    const sender = getAuthUserById(db, senderId);
    if (sender) {
      dispatchMobileNotification(db, {
        userId: receiverId,
        type: "connection_request",
        title: "New match request",
        body: `${sender.displayName} wants to connect with you on ConJin.`
      });
      emitToUser(receiverId, "connection:request", {
        requestId,
        senderName: sender.displayName
      });
    }
    res.status(201).json({ requestId });
  });
  router.post("/connections/requests/:id/respond", requireAuth, writeRateLimiter, (req, res) => {
    const userId = req.auth.userId;
    const requestId = Number(req.params.id);
    const action = String(req.body?.action ?? "");
    if (!Number.isInteger(requestId) || !["accept", "decline", "cancel"].includes(action)) {
      res.status(400).json({ error: "Invalid request response." });
      return;
    }
    const reqRow = db.prepare("SELECT id, sender_id, receiver_id, status FROM connection_requests WHERE id = ? AND status = 'pending'").get(requestId);
    if (!reqRow) {
      res.status(404).json({ error: "Pending connection request not found." });
      return;
    }
    if (action === "cancel") {
      if (reqRow.sender_id !== userId) {
        res.status(403).json({ error: "Only the sender can cancel a pending request." });
        return;
      }
      db.prepare("UPDATE connection_requests SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(
        requestId
      );
      res.json({ status: "cancelled" });
      return;
    }
    if (reqRow.receiver_id !== userId) {
      res.status(403).json({ error: "Only the recipient can accept or decline this request." });
      return;
    }
    if (action === "decline") {
      db.prepare("UPDATE connection_requests SET status = 'declined', updated_at = datetime('now') WHERE id = ?").run(
        requestId
      );
      res.json({ status: "declined" });
      return;
    }
    const blocked = getBlockedSet(db, userId);
    if (blocked.has(reqRow.sender_id)) {
      res.status(403).json({ error: "Cannot accept request from a blocked user." });
      return;
    }
    db.prepare("UPDATE connection_requests SET status = 'accepted', updated_at = datetime('now') WHERE id = ?").run(
      requestId
    );
    const [a, b] = reqRow.sender_id < reqRow.receiver_id ? [reqRow.sender_id, reqRow.receiver_id] : [reqRow.receiver_id, reqRow.sender_id];
    db.prepare("INSERT OR IGNORE INTO connections (user_a_id, user_b_id) VALUES (?, ?)").run(a, b);
    const acceptor = getAuthUserById(db, userId);
    if (acceptor) {
      dispatchMobileNotification(db, {
        userId: reqRow.sender_id,
        type: "connection_accepted",
        title: "It is a match!",
        body: `${acceptor.displayName} accepted your request. Start chatting now.`
      });
      emitToUser(reqRow.sender_id, "connection:accepted", {
        userId,
        displayName: acceptor.displayName
      });
    }
    res.json({ status: "accepted" });
  });
  router.delete("/connections/:userId", requireAuth, writeRateLimiter, (req, res) => {
    const viewerId = req.auth.userId;
    const otherId = Number(req.params.userId);
    const conn = getConnectionBetween(db, viewerId, otherId);
    if (!conn) {
      res.status(404).json({ error: "Connection not found." });
      return;
    }
    db.prepare("DELETE FROM connections WHERE id = ?").run(conn.id);
    res.json({ ok: true });
  });
  router.get("/messages/:userId", requireAuth, (req, res) => {
    const viewerId = req.auth.userId;
    const otherId = Number(req.params.userId);
    if (!Number.isInteger(otherId) || otherId <= 0) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    const blocked = getBlockedSet(db, viewerId);
    if (blocked.has(otherId)) {
      res.status(403).json({ error: "Messaging is unavailable with this account." });
      return;
    }
    const conn = getConnectionBetween(db, viewerId, otherId);
    if (!conn) {
      res.status(403).json({ error: "Mutual connection is required before messaging." });
      return;
    }
    db.prepare("UPDATE messages SET is_read = 1 WHERE connection_id = ? AND receiver_id = ? AND is_read = 0").run(
      conn.id,
      viewerId
    );
    const rows = db.prepare(
      `SELECT id, connection_id, sender_id, receiver_id, body, is_read, created_at
         FROM messages
         WHERE connection_id = ?
         ORDER BY id ASC`
    ).all(conn.id);
    const messages = rows.map((r) => ({
      id: r.id,
      connectionId: r.connection_id,
      senderId: r.sender_id,
      receiverId: r.receiver_id,
      body: r.body,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at
    }));
    res.json({ connectionId: conn.id, messages });
  });
  router.post("/messages/:userId", requireAuth, writeRateLimiter, (req, res) => {
    const senderId = req.auth.userId;
    const receiverId = Number(req.params.userId);
    const bodyText = String(req.body?.body ?? "").trim();
    if (!Number.isInteger(receiverId) || receiverId <= 0) {
      res.status(400).json({ error: "Invalid recipient." });
      return;
    }
    const msgErr = validateMessageBody(bodyText);
    if (msgErr) {
      res.status(400).json({ error: msgErr });
      return;
    }
    const blocked = getBlockedSet(db, senderId);
    if (blocked.has(receiverId)) {
      res.status(403).json({ error: "Messaging is unavailable with this user." });
      return;
    }
    const target = getAuthUserById(db, receiverId);
    if (!target || target.status !== "active") {
      res.status(404).json({ error: "Recipient account is unavailable." });
      return;
    }
    const conn = getConnectionBetween(db, senderId, receiverId);
    if (!conn) {
      res.status(403).json({ error: "Mutual connection acceptance is required before messaging." });
      return;
    }
    const ins = db.prepare("INSERT INTO messages (connection_id, sender_id, receiver_id, body, is_read) VALUES (?, ?, ?, ?, 0)").run(conn.id, senderId, receiverId, bodyText);
    const msgId = Number(ins.lastInsertRowid);
    const saved = db.prepare("SELECT id, connection_id, sender_id, receiver_id, body, is_read, created_at FROM messages WHERE id = ?").get(msgId);
    const message = {
      id: saved.id,
      connectionId: saved.connection_id,
      senderId: saved.sender_id,
      receiverId: saved.receiver_id,
      body: saved.body,
      isRead: Boolean(saved.is_read),
      createdAt: saved.created_at
    };
    const sender = getAuthUserById(db, senderId);
    if (sender) {
      dispatchMobileNotification(db, {
        userId: receiverId,
        type: "message",
        title: `New message from ${sender.displayName}`,
        body: bodyText.slice(0, 100)
      });
    }
    emitToUser(receiverId, "message:new", message);
    emitToUser(senderId, "message:new", message);
    res.status(201).json({ message });
  });
  router.get("/notifications", requireAuth, (req, res) => {
    const userId = req.auth.userId;
    const rows = db.prepare(
      `SELECT id, type, title, body, target_mobile, channel, delivery_status, is_read, created_at
         FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30`
    ).all(userId);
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
        createdAt: r.created_at
      }))
    });
  });
  router.post("/notifications/read", requireAuth, (req, res) => {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ?").run(req.auth.userId);
    res.json({ ok: true });
  });
  router.post("/notifications/test", requireAuth, writeRateLimiter, (req, res) => {
    const userId = req.auth.userId;
    const viewer = getAuthUserById(db, userId);
    if (!viewer) {
      res.status(404).json({ error: "Account not found." });
      return;
    }
    const item = dispatchMobileNotification(db, {
      userId,
      type: "test",
      title: "ConJin test alert",
      body: `Delivered to ${viewer.mobileNumber}.`
    });
    res.status(201).json({ notification: item });
  });
  router.get("/safety/blocks", requireAuth, (req, res) => {
    const rows = db.prepare(
      `SELECT b.blocked_id AS userId, p.display_name AS displayName, p.city, b.created_at AS createdAt
         FROM blocked_users b
         INNER JOIN profiles p ON p.user_id = b.blocked_id
         WHERE b.blocker_id = ?
         ORDER BY b.created_at DESC`
    ).all(req.auth.userId);
    res.json({ blockedUsers: rows });
  });
  router.post("/safety/block", requireAuth, writeRateLimiter, (req, res) => {
    const blockerId = req.auth.userId;
    const blockedId = Number(req.body?.userId);
    if (!Number.isInteger(blockedId) || blockedId <= 0 || blockedId === blockerId) {
      res.status(400).json({ error: "Invalid user to block." });
      return;
    }
    db.prepare("INSERT OR IGNORE INTO blocked_users (blocker_id, blocked_id) VALUES (?, ?)").run(blockerId, blockedId);
    db.prepare(
      "UPDATE connection_requests SET status = 'cancelled' WHERE status = 'pending' AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))"
    ).run(blockerId, blockedId, blockedId, blockerId);
    const [a, b] = blockerId < blockedId ? [blockerId, blockedId] : [blockedId, blockerId];
    db.prepare("DELETE FROM connections WHERE user_a_id = ? AND user_b_id = ?").run(a, b);
    res.json({ ok: true });
  });
  router.delete("/safety/block/:userId", requireAuth, writeRateLimiter, (req, res) => {
    const blockerId = req.auth.userId;
    const blockedId = Number(req.params.userId);
    db.prepare("DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?").run(blockerId, blockedId);
    res.json({ ok: true });
  });
  router.post("/safety/report", requireAuth, writeRateLimiter, (req, res) => {
    const reporterId = req.auth.userId;
    const reportedUserId = Number(req.body?.reportedUserId);
    const reason = String(req.body?.reason ?? "").trim();
    const details = String(req.body?.details ?? "").trim();
    if (!Number.isInteger(reportedUserId) || reportedUserId <= 0 || reportedUserId === reporterId) {
      res.status(400).json({ error: "Invalid reported user." });
      return;
    }
    const err = validateReportInput({ reason, details });
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    const target = db.prepare("SELECT id FROM users WHERE id = ?").get(reportedUserId);
    if (!target) {
      res.status(404).json({ error: "Reported user does not exist." });
      return;
    }
    const ins = db.prepare("INSERT INTO reports (reporter_id, reported_user_id, reason, details, status) VALUES (?, ?, ?, ?, 'open')").run(reporterId, reportedUserId, reason, details);
    res.status(201).json({ reportId: Number(ins.lastInsertRowid) });
  });
  router.get("/admin/status", attachOptionalAuth, (req, res) => {
    const configuredViaEnv = isAdminConfiguredViaEnv();
    const adminRow = db.prepare("SELECT id FROM admin_config WHERE id = 1").get();
    const lockStatus = getAdminLockStatus({
      configuredViaEnv,
      claimed: Boolean(adminRow)
    });
    res.json({
      ...lockStatus,
      isAdminSession: req.auth?.role === "admin"
    });
  });
  router.post("/admin/setup", authRateLimiter, attachOptionalAuth, (req, res) => {
    const configuredViaEnv = isAdminConfiguredViaEnv();
    const existing = db.prepare("SELECT id FROM admin_config WHERE id = 1").get();
    if (!canSetupAdmin({ configuredViaEnv, claimed: Boolean(existing) })) {
      res.status(409).json({ error: ADMIN_PASSWORD_LOCKED_MESSAGE, passwordLocked: true });
      return;
    }
    const password = String(req.body?.password ?? "");
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: "Admin password must be between 8 and 128 characters." });
      return;
    }
    const hash = hashPassword(password);
    try {
      db.prepare("INSERT INTO admin_config (id, passcode_hash, is_locked) VALUES (1, ?, 1)").run(hash);
    } catch {
      res.status(409).json({ error: ADMIN_PASSWORD_LOCKED_MESSAGE, passwordLocked: true });
      return;
    }
    const sessionUserId = req.auth?.userId ?? 0;
    const token = signSessionToken(sessionUserId, "admin");
    setSessionCookie(res, req, token);
    res.status(201).json({ isAdminSession: true, token, passwordLocked: true });
  });
  const rejectAdminPasswordChange = (_req, res) => {
    res.status(403).json({ error: ADMIN_PASSWORD_LOCKED_MESSAGE, passwordLocked: true });
  };
  router.all("/admin/password", rejectAdminPasswordChange);
  router.all("/admin/reset", rejectAdminPasswordChange);
  router.put("/admin/setup", rejectAdminPasswordChange);
  router.patch("/admin/setup", rejectAdminPasswordChange);
  router.delete("/admin/setup", rejectAdminPasswordChange);
  router.post("/admin/login", authRateLimiter, attachOptionalAuth, (req, res) => {
    const passcode = String(req.body?.passcode ?? "");
    if (!passcode) {
      res.status(400).json({ error: "Admin passcode is required." });
      return;
    }
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || "";
    let valid = false;
    if (envPasscode.length > 0) {
      valid = verifyConstantTimeSecret(passcode, envPasscode);
    } else {
      const adminRow = db.prepare("SELECT passcode_hash FROM admin_config WHERE id = 1").get();
      if (!adminRow) {
        res.status(409).json({ error: "Admin credentials are not set up yet." });
        return;
      }
      valid = verifyPassword(passcode, adminRow.passcode_hash);
    }
    if (!valid) {
      res.status(401).json({ error: "Invalid admin passcode." });
      return;
    }
    const sessionUserId = req.auth?.userId ?? 0;
    const token = signSessionToken(sessionUserId, "admin");
    setSessionCookie(res, req, token);
    res.json({ isAdminSession: true, token });
  });
  router.get("/admin/overview", requireAdmin, (_req, res) => {
    const totalUsers = db.prepare("SELECT COUNT(*) AS cnt FROM users").get().cnt;
    const activeUsers = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE status = 'active'").get().cnt;
    const suspendedUsers = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE status = 'suspended'").get().cnt;
    const totalConnections = db.prepare("SELECT COUNT(*) AS cnt FROM connections").get().cnt;
    const totalMessages = db.prepare("SELECT COUNT(*) AS cnt FROM messages").get().cnt;
    const openReports = db.prepare("SELECT COUNT(*) AS cnt FROM reports WHERE status IN ('open', 'reviewed')").get().cnt;
    const overview = {
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalConnections,
      totalMessages,
      openReports
    };
    res.json({ overview });
  });
  router.get("/admin/users", requireAdmin, (_req, res) => {
    const rows = db.prepare(
      `SELECT u.id, u.mobile_number AS mobileNumber, u.role, u.status, u.created_at AS createdAt,
                p.display_name AS displayName, p.city, p.age, p.visibility,
                (SELECT COUNT(*) FROM reports r WHERE r.reported_user_id = u.id) AS reportCount
         FROM users u
         INNER JOIN profiles p ON p.user_id = u.id
         ORDER BY u.id DESC`
    ).all();
    res.json({ users: rows });
  });
  router.patch("/admin/users/:id/status", requireAdmin, (req, res) => {
    const targetId = Number(req.params.id);
    const status = String(req.body?.status ?? "");
    if (!Number.isInteger(targetId) || !["active", "suspended"].includes(status)) {
      res.status(400).json({ error: "Invalid user status update." });
      return;
    }
    db.prepare("UPDATE users SET status = ? WHERE id = ?").run(status, targetId);
    res.json({ ok: true, status });
  });
  router.get("/admin/reports", requireAdmin, (_req, res) => {
    const rows = db.prepare(
      `SELECT r.id, r.reporter_id AS reporterId, rp.display_name AS reporterName,
                r.reported_user_id AS reportedUserId, rpd.display_name AS reportedUserName,
                ru.status AS reportedUserStatus,
                r.reason, r.details, r.status, r.admin_notes AS adminNotes, r.created_at AS createdAt
         FROM reports r
         INNER JOIN profiles rp ON rp.user_id = r.reporter_id
         INNER JOIN profiles rpd ON rpd.user_id = r.reported_user_id
         INNER JOIN users ru ON ru.id = r.reported_user_id
         ORDER BY CASE r.status WHEN 'open' THEN 0 WHEN 'reviewed' THEN 1 ELSE 2 END, r.id DESC`
    ).all();
    res.json({ reports: rows });
  });
  router.patch("/admin/reports/:id", requireAdmin, (req, res) => {
    const reportId = Number(req.params.id);
    const status = String(req.body?.status ?? "");
    const adminNotes = String(req.body?.adminNotes ?? "").trim().slice(0, 500);
    const suspendUser = Boolean(req.body?.suspendUser);
    if (!Number.isInteger(reportId) || !["open", "reviewed", "resolved", "dismissed"].includes(status)) {
      res.status(400).json({ error: "Invalid report update." });
      return;
    }
    const report = db.prepare("SELECT reported_user_id FROM reports WHERE id = ?").get(reportId);
    if (!report) {
      res.status(404).json({ error: "Report not found." });
      return;
    }
    db.prepare("UPDATE reports SET status = ?, admin_notes = ? WHERE id = ?").run(status, adminNotes, reportId);
    if (suspendUser) {
      db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(report.reported_user_id);
    }
    res.json({ ok: true });
  });
  return router;
}

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var HOST = process.env.HOST || "0.0.0.0";
var isProd = process.env.NODE_ENV === "production";
async function startServer() {
  const db = getDb();
  const app = express2();
  app.set("trust proxy", true);
  app.use(express2.json({ limit: "4mb" }));
  app.use("/api", createApiRouter(db));
  const server = http.createServer(app);
  attachWebSocketUpgrade((handler) => {
    server.on("upgrade", (req, socket, head) => {
      const pathname = (req.url || "/").split("?")[0];
      if (pathname === "/ws") {
        handler(req, socket, head);
      } else if (isProd || pathname !== "/__vite_ws") {
        socket.destroy();
      }
    });
  });
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server,
          path: "/__vite_ws"
        }
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(process.cwd(), "dist");
    app.use(express2.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(distDir, "index.html"));
    });
  }
  server.listen(PORT, HOST, () => {
    console.log(`ConJin server listening on http://${HOST}:${PORT} (${isProd ? "production" : "development"})`);
  });
  const shutdown = (signal) => {
    console.log(`Received ${signal}, shutting down ConJin server...`);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(1);
    }, 1e4).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
startServer().catch((err) => {
  console.error("Failed to start ConJin server:", err);
  closeDb();
  process.exit(1);
});
