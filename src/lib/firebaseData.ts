import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  calculateAge,
  computeCompatibility,
  normalizeCity,
  rankAndFilterCandidates,
} from '../shared/matching';
import {
  detectImageMime,
  normalizeEmail,
  normalizeMobileNumber,
  validateMessageBody,
  validateProfileUpdateInput,
  validateRegistrationInput,
  validateReportInput,
} from '../shared/validation';
import type {
  AccountStatus,
  AuthUser,
  BlockedUserItem,
  ConnectionItem,
  ConnectionRequestItem,
  ConnectionRequestStatus,
  DiscoveryMatch,
  DiscoveryPreferences,
  Interest,
  MessageItem,
  NotificationItem,
  VisibilityMode,
} from '../shared/types';
import {
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  OperationType,
  auth,
  db,
  handleFirestoreError,
} from './firebase';

export const INTERESTS_CATALOG: Interest[] = [
  { id: 1, name: 'Analog Photography', category: 'Creative Arts' },
  { id: 2, name: 'Architecture', category: 'Creative Arts' },
  { id: 3, name: 'Electronic Music', category: 'Creative Arts' },
  { id: 4, name: 'Ceramics', category: 'Creative Arts' },
  { id: 5, name: 'Product Design', category: 'Technology & Craft' },
  { id: 6, name: 'Creative Coding', category: 'Technology & Craft' },
  { id: 7, name: 'Acoustic Engineering', category: 'Technology & Craft' },
  { id: 8, name: 'Open Hardware', category: 'Technology & Craft' },
  { id: 9, name: 'Trail Running', category: 'Outdoors & Wellness' },
  { id: 10, name: 'Alpine Climbing', category: 'Outdoors & Wellness' },
  { id: 11, name: 'Cycling', category: 'Outdoors & Wellness' },
  { id: 12, name: 'Urban Gardening', category: 'Outdoors & Wellness' },
  { id: 13, name: 'Specialty Coffee', category: 'Culture & Dialogue' },
  { id: 14, name: 'Indie Cinema', category: 'Culture & Dialogue' },
  { id: 15, name: 'Literary Fiction', category: 'Culture & Dialogue' },
  { id: 16, name: 'Culinary Arts', category: 'Culture & Dialogue' },
];

const DEFAULT_PREFERENCES: DiscoveryPreferences = {
  minAge: 18,
  maxAge: 65,
  preferredCity: '',
  prioritizeSharedInterests: true,
};

interface ProfileDocData {
  displayName: string;
  avatarUrl: string | null;
  age: number;
  city: string;
  bio: string;
  visibility: VisibilityMode;
  status: AccountStatus;
  interests: Interest[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface UserPrivateDocData {
  email: string;
  mobileNumber: string;
  birthDate: string;
  mobileAlertsEnabled: boolean;
  role: 'user' | 'admin';
  preferences: DiscoveryPreferences;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function sortedPairId(a: string, b: string): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function interestsFromIds(ids: number[]): Interest[] {
  const unique = new Set(ids);
  return INTERESTS_CATALOG.filter((item) => unique.has(item.id)).slice(0, 10);
}

function requireCurrentUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in to continue.');
  }
  return uid;
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return `Email/Password sign-in is not enabled yet in Firebase project ${FIREBASE_PROJECT_ID}. Enable it under Authentication → Sign-in method.`;
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 8 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error reaching Firebase. Check your connection and try again.';
    default:
      if (error instanceof Error) {
        const lower = error.message.toLowerCase();
        if (lower.includes('not found') || lower.includes('not-found') || lower.includes('does not exist')) {
          return `Firestore database "${FIREBASE_DATABASE_ID}" was not found in Firebase project ${FIREBASE_PROJECT_ID}.`;
        }
        if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
          return `Firestore permission denied on ${FIREBASE_PROJECT_ID}/${FIREBASE_DATABASE_ID}. Publish firestore.rules in the Firebase Console.`;
        }
        return error.message;
      }
      return 'Authentication failed. Please try again.';
  }
}

export function extractFriendlyErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) {
        const lower = parsed.error.toLowerCase();
        if (lower.includes('not found') || lower.includes('not-found') || lower.includes('does not exist')) {
          return `Firestore database "${FIREBASE_DATABASE_ID}" was not found in Firebase project ${FIREBASE_PROJECT_ID}.`;
        }
        if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
          return `Firestore access denied on ${FIREBASE_PROJECT_ID}/${FIREBASE_DATABASE_ID}. Publish firestore.rules in the Firebase Console.`;
        }
        if (lower.includes('the client is offline')) {
          return `Unable to reach Firestore (${FIREBASE_PROJECT_ID}/${FIREBASE_DATABASE_ID}). Check your internet connection and try again.`;
        }
        return parsed.error;
      }
    } catch {
      // not JSON error info
    }
    return mapFirebaseAuthError(error);
  }
  return fallback;
}

function mapProfileDoc(uid: string, data: DocumentData): ProfileDocData {
  return {
    displayName: String(data.displayName ?? 'Member'),
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
    age: typeof data.age === 'number' ? data.age : 18,
    city: String(data.city ?? ''),
    bio: String(data.bio ?? ''),
    visibility:
      data.visibility === 'public' || data.visibility === 'members' || data.visibility === 'private'
        ? data.visibility
        : 'private',
    status: data.status === 'suspended' ? 'suspended' : 'active',
    interests: Array.isArray(data.interests) ? (data.interests as Interest[]) : [],
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function combineAuthUser(uid: string, profile: ProfileDocData, priv: UserPrivateDocData): AuthUser {
  return {
    id: uid,
    email: priv.email,
    mobileNumber: priv.mobileNumber,
    mobileAlertsEnabled: Boolean(priv.mobileAlertsEnabled),
    role: priv.role === 'admin' ? 'admin' : 'user',
    status: profile.status,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    age: profile.age,
    city: profile.city,
    bio: profile.bio,
    visibility: profile.visibility,
    interests: profile.interests,
    preferences: priv.preferences ?? DEFAULT_PREFERENCES,
    createdAt: toIsoString(priv.createdAt ?? profile.createdAt),
  };
}

export async function loadAuthUser(uid: string): Promise<AuthUser | null> {
  try {
    const [profileSnap, privSnap] = await Promise.all([
      getDoc(doc(db, 'profiles', uid)),
      getDoc(doc(db, 'userPrivate', uid)),
    ]);
    if (!profileSnap.exists() || !privSnap.exists()) {
      return null;
    }
    return combineAuthUser(
      uid,
      mapProfileDoc(uid, profileSnap.data()),
      privSnap.data() as UserPrivateDocData
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `profiles/${uid}`);
  }
}

export async function registerWithFirebase(payload: {
  email: string;
  mobileNumber: string;
  password: string;
  displayName: string;
  birthDate: string;
  city: string;
  bio: string;
  interestIds: number[];
}): Promise<AuthUser> {
  const validationErr = validateRegistrationInput(payload);
  if (validationErr) {
    throw new Error(validationErr);
  }

  const email = normalizeEmail(payload.email);
  const mobileNumber = normalizeMobileNumber(payload.mobileNumber);
  const city = normalizeCity(payload.city);
  const displayName = payload.displayName.trim();
  const bio = payload.bio.trim().slice(0, 400);
  const age = calculateAge(payload.birthDate);
  if (age === null || age < 18) {
    throw new Error('You must be at least 18 years old to join ConJin.');
  }
  const interests = interestsFromIds(payload.interestIds);

  let uid: string;
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, payload.password);
    uid = credential.user.uid;
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error));
  }

  const preferences: DiscoveryPreferences = {
    minAge: 18,
    maxAge: 65,
    preferredCity: city,
    prioritizeSharedInterests: true,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'profiles', uid), {
      displayName,
      avatarUrl: null,
      age,
      city,
      bio,
      visibility: 'private',
      status: 'active',
      interests,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userPrivate', uid), {
      email,
      mobileNumber,
      birthDate: payload.birthDate,
      mobileAlertsEnabled: true,
      role: 'user',
      preferences,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const welcomeRef = doc(collection(db, 'notifications'));
    batch.set(welcomeRef, {
      userId: uid,
      type: 'welcome',
      title: 'Welcome to ConJin',
      body: `Your account is ready. Private alerts are linked to ${mobileNumber}.`,
      targetMobile: mobileNumber,
      channel: 'mobile_push',
      deliveryStatus: 'delivered',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `profiles/${uid}`);
  }

  return {
    id: uid,
    email,
    mobileNumber,
    mobileAlertsEnabled: true,
    role: 'user',
    status: 'active',
    displayName,
    avatarUrl: null,
    age,
    city,
    bio,
    visibility: 'private',
    interests,
    preferences,
    createdAt: new Date().toISOString(),
  };
}

export async function loginWithFirebase(email: string, password: string): Promise<AuthUser> {
  const normalizedEmail = normalizeEmail(email);
  let uid: string;
  try {
    const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
    uid = credential.user.uid;
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error));
  }

  const user = await loadAuthUser(uid);
  if (!user) {
    throw new Error('Account profile was not found in Firestore. Please complete registration.');
  }
  if (user.status === 'suspended') {
    await signOut(auth);
    throw new Error('This account has been suspended by moderation.');
  }
  return user;
}

export async function logoutFromFirebase(): Promise<void> {
  await signOut(auth);
}

export async function updateProfileInFirebase(payload: {
  displayName: string;
  city: string;
  bio: string;
  visibility: VisibilityMode;
  interestIds: number[];
}): Promise<AuthUser> {
  const uid = requireCurrentUid();
  const err = validateProfileUpdateInput(payload);
  if (err) throw new Error(err);

  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      displayName: payload.displayName.trim(),
      city: normalizeCity(payload.city),
      bio: payload.bio.trim().slice(0, 400),
      visibility: payload.visibility,
      interests: interestsFromIds(payload.interestIds),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  const updated = await loadAuthUser(uid);
  if (!updated) throw new Error('Unable to reload updated profile.');
  return updated;
}

export async function updatePreferencesInFirebase(
  preferences: DiscoveryPreferences
): Promise<AuthUser> {
  const uid = requireCurrentUid();
  const minAge = Math.max(18, Math.min(120, Math.round(preferences.minAge)));
  const maxAge = Math.max(minAge, Math.min(120, Math.round(preferences.maxAge)));
  const preferredCity = normalizeCity(preferences.preferredCity || '');
  const path = `userPrivate/${uid}`;

  try {
    await updateDoc(doc(db, 'userPrivate', uid), {
      preferences: {
        minAge,
        maxAge,
        preferredCity,
        prioritizeSharedInterests: Boolean(preferences.prioritizeSharedInterests),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  const updated = await loadAuthUser(uid);
  if (!updated) throw new Error('Unable to reload updated preferences.');
  return updated;
}

export async function updateAlertSettingsInFirebase(
  mobileAlertsEnabled: boolean
): Promise<AuthUser> {
  const uid = requireCurrentUid();
  const path = `userPrivate/${uid}`;
  try {
    await updateDoc(doc(db, 'userPrivate', uid), {
      mobileAlertsEnabled: Boolean(mobileAlertsEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  const updated = await loadAuthUser(uid);
  if (!updated) throw new Error('Unable to reload alert settings.');
  return updated;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressAvatarDataUrl(dataUrl: string): Promise<string> {
  const commaIdx = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:image/') || commaIdx === -1) {
    throw new Error('Please upload a valid PNG, JPEG, or WebP image.');
  }
  const bytes = base64ToBytes(dataUrl.slice(commaIdx + 1));
  const mime = detectImageMime(bytes);
  if (!mime) {
    throw new Error('Unsupported image format. Please choose a PNG, JPEG, or WebP photo.');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 512;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not process profile photo.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const output = canvas.toDataURL('image/jpeg', 0.8);
      if (output.length > 340000) {
        reject(new Error('Image is still too large after compression. Please pick a smaller photo.'));
        return;
      }
      resolve(output);
    };
    img.onerror = () => reject(new Error('Could not read image file.'));
    img.src = dataUrl;
  });
}

export async function uploadAvatarInFirebase(dataUrl: string): Promise<AuthUser> {
  const uid = requireCurrentUid();
  const compactDataUrl = await compressAvatarDataUrl(dataUrl);
  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      avatarUrl: compactDataUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  const updated = await loadAuthUser(uid);
  if (!updated) throw new Error('Unable to reload profile photo.');
  return updated;
}

export async function discoverMatches(
  viewer: AuthUser,
  params: {
    q?: string;
    interest?: string;
    minAge?: number;
    maxAge?: number;
    cityOnly?: boolean;
  }
): Promise<DiscoveryMatch[]> {
  const uid = viewer.id;
  try {
    const [profilesSnap, blocksSnap, reqsSnap, connsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'profiles'),
          where('status', '==', 'active'),
          where('visibility', 'in', ['members', 'public']),
          limit(100)
        )
      ),
      getDocs(query(collection(db, 'blocks'), where('blockerId', '==', uid), limit(200))),
      getDocs(
        query(
          collection(db, 'connectionRequests'),
          where('participantIds', 'array-contains', uid),
          limit(200)
        )
      ),
      getDocs(
        query(
          collection(db, 'connections'),
          where('participantIds', 'array-contains', uid),
          limit(200)
        )
      ),
    ]);

    const blockedUserIds = new Set<string>();
    for (const d of blocksSnap.docs) {
      const blockedId = String(d.data().blockedId ?? '');
      if (blockedId) blockedUserIds.add(blockedId);
    }

    const connectedUserIds = new Set<string>();
    for (const d of connsSnap.docs) {
      const parts = Array.isArray(d.data().participantIds) ? (d.data().participantIds as string[]) : [];
      const other = parts.find((p) => p !== uid);
      if (other) connectedUserIds.add(other);
    }

    const pendingSentMap = new Map<string, string>();
    const pendingReceivedMap = new Map<string, string>();
    for (const d of reqsSnap.docs) {
      const data = d.data();
      if (data.status !== 'pending') continue;
      if (data.senderId === uid) {
        pendingSentMap.set(String(data.receiverId), d.id);
      } else if (data.receiverId === uid) {
        pendingReceivedMap.set(String(data.senderId), d.id);
      }
    }

    const candidates = profilesSnap.docs.map((d) => {
      const p = mapProfileDoc(d.id, d.data());
      return {
        userId: d.id,
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
        age: p.age,
        city: p.city,
        bio: p.bio,
        visibility: p.visibility,
        status: p.status,
        interests: p.interests,
      };
    });

    return rankAndFilterCandidates(
      {
        userId: viewer.id,
        city: viewer.city,
        interests: viewer.interests,
        preferences: viewer.preferences,
      },
      candidates,
      {
        query: params.q,
        interestFilter: params.interest,
        minAge: params.minAge,
        maxAge: params.maxAge,
        cityOnly: params.cityOnly,
        blockedUserIds,
        connectedUserIds,
        pendingSentMap,
        pendingReceivedMap,
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'profiles');
  }
}

async function fetchProfileSafely(uid: string): Promise<ProfileDocData | null> {
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    return snap.exists() ? mapProfileDoc(uid, snap.data()) : null;
  } catch {
    return null;
  }
}

export async function getConnectionsData(viewer: AuthUser): Promise<{
  incoming: ConnectionRequestItem[];
  sent: ConnectionRequestItem[];
  accepted: ConnectionItem[];
}> {
  const uid = viewer.id;
  try {
    const [reqsSnap, connsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'connectionRequests'),
          where('participantIds', 'array-contains', uid),
          limit(200)
        )
      ),
      getDocs(
        query(
          collection(db, 'connections'),
          where('participantIds', 'array-contains', uid),
          limit(200)
        )
      ),
    ]);

    const otherUids = new Set<string>();
    for (const d of reqsSnap.docs) {
      const data = d.data();
      if (data.status === 'pending') {
        const other = data.senderId === uid ? String(data.receiverId) : String(data.senderId);
        otherUids.add(other);
      }
    }
    for (const d of connsSnap.docs) {
      const parts = Array.isArray(d.data().participantIds) ? (d.data().participantIds as string[]) : [];
      const other = parts.find((p) => p !== uid);
      if (other) otherUids.add(other);
    }

    const profileMap = new Map<string, ProfileDocData>();
    await Promise.all(
      Array.from(otherUids).map(async (otherUid) => {
        const profile = await fetchProfileSafely(otherUid);
        if (profile) profileMap.set(otherUid, profile);
      })
    );

    const incoming: ConnectionRequestItem[] = [];
    const sent: ConnectionRequestItem[] = [];

    for (const d of reqsSnap.docs) {
      const data = d.data();
      if (data.status !== 'pending') continue;
      const isIncoming = data.receiverId === uid;
      const otherId = isIncoming ? String(data.senderId) : String(data.receiverId);
      const otherProfile = profileMap.get(otherId);
      if (!otherProfile) continue;

      const { score } = computeCompatibility(
        {
          userId: viewer.id,
          city: viewer.city,
          interests: viewer.interests,
          preferences: viewer.preferences,
        },
        {
          userId: otherId,
          displayName: otherProfile.displayName,
          avatarUrl: otherProfile.avatarUrl,
          age: otherProfile.age,
          city: otherProfile.city,
          bio: otherProfile.bio,
          visibility: otherProfile.visibility,
          status: otherProfile.status,
          interests: otherProfile.interests,
        }
      );

      const item: ConnectionRequestItem = {
        id: d.id,
        senderId: String(data.senderId),
        receiverId: String(data.receiverId),
        status: data.status as ConnectionRequestStatus,
        note: String(data.note ?? ''),
        createdAt: toIsoString(data.createdAt),
        otherUser: {
          id: otherId,
          displayName: otherProfile.displayName,
          avatarUrl: otherProfile.avatarUrl,
          age: otherProfile.age,
          city: otherProfile.city,
          interests: otherProfile.interests,
          compatibilityScore: score,
        },
      };

      if (isIncoming) incoming.push(item);
      else sent.push(item);
    }

    const accepted: ConnectionItem[] = [];
    await Promise.all(
      connsSnap.docs.map(async (d) => {
        const data = d.data();
        const parts = Array.isArray(data.participantIds) ? (data.participantIds as string[]) : [];
        const otherId = parts.find((p) => p !== uid);
        if (!otherId) return;
        const otherProfile = profileMap.get(otherId);
        if (!otherProfile) return;

        let unreadCount = 0;
        try {
          const unreadSnap = await getDocs(
            query(
              collection(db, 'connections', d.id, 'messages'),
              where('receiverId', '==', uid),
              where('isRead', '==', false),
              limit(50)
            )
          );
          unreadCount = unreadSnap.size;
        } catch {
          unreadCount = 0;
        }

        const lm = data.lastMessage as { body: string; createdAt: string; senderId: string } | null;
        accepted.push({
          connectionId: d.id,
          userId: otherId,
          displayName: otherProfile.displayName,
          avatarUrl: otherProfile.avatarUrl,
          age: otherProfile.age,
          city: otherProfile.city,
          bio: otherProfile.bio,
          interests: otherProfile.interests,
          connectedAt: toIsoString(data.createdAt),
          lastMessage: lm ?? null,
          unreadCount,
        });
      })
    );

    accepted.sort((a, b) => {
      const ta = a.lastMessage?.createdAt ?? a.connectedAt;
      const tb = b.lastMessage?.createdAt ?? b.connectedAt;
      return tb.localeCompare(ta);
    });

    return { incoming, sent, accepted };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'connections');
  }
}

export async function sendConnectionRequest(
  sender: AuthUser,
  receiverId: string,
  note: string
): Promise<string> {
  if (!receiverId || receiverId === sender.id) {
    throw new Error('Cannot send a request to yourself.');
  }
  const requestId = sortedPairId(sender.id, receiverId);
  const reqRef = doc(db, 'connectionRequests', requestId);
  const cleanNote = note.trim().slice(0, 240);

  try {
    const existing = await getDoc(reqRef);
    const batch = writeBatch(db);
    if (!existing.exists()) {
      batch.set(reqRef, {
        senderId: sender.id,
        receiverId,
        participantIds: sender.id < receiverId ? [sender.id, receiverId] : [receiverId, sender.id],
        status: 'pending',
        note: cleanNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = existing.data();
      if (data.status === 'pending') {
        throw new Error('A request is already pending with this member.');
      }
      if (data.status === 'accepted') {
        throw new Error('You are already matched with this member.');
      }
      batch.update(reqRef, {
        senderId: sender.id,
        receiverId,
        status: 'pending',
        note: cleanNote,
        updatedAt: serverTimestamp(),
      });
    }

    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      userId: receiverId,
      type: 'connection_request',
      title: 'New Match Request',
      body: `${sender.displayName} wants to connect with you.`,
      targetMobile: '',
      channel: 'mobile_push',
      deliveryStatus: 'delivered',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return requestId;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('already pending') || error.message.includes('already matched'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `connectionRequests/${requestId}`);
  }
}

export async function respondConnectionRequest(
  viewer: AuthUser,
  requestId: string,
  action: 'accept' | 'decline' | 'cancel'
): Promise<ConnectionRequestStatus> {
  const reqRef = doc(db, 'connectionRequests', requestId);
  try {
    const snap = await getDoc(reqRef);
    if (!snap.exists()) {
      throw new Error('Connection request not found.');
    }
    const data = snap.data();
    const senderId = String(data.senderId);
    const receiverId = String(data.receiverId);
    const nextStatus: ConnectionRequestStatus =
      action === 'accept' ? 'accepted' : action === 'decline' ? 'declined' : 'cancelled';

    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    if (action === 'accept') {
      const [userAId, userBId] = senderId < receiverId ? [senderId, receiverId] : [receiverId, senderId];
      const connRef = doc(db, 'connections', requestId);
      batch.set(connRef, {
        userAId,
        userBId,
        participantIds: [userAId, userBId],
        lastMessage: null,
        createdAt: serverTimestamp(),
      });

      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        userId: senderId,
        type: 'connection_accepted',
        title: "It's a Match!",
        body: `${viewer.displayName} accepted your connection request. You can chat now.`,
        targetMobile: '',
        channel: 'mobile_push',
        deliveryStatus: 'delivered',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return nextStatus;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `connectionRequests/${requestId}`);
  }
}

export async function removeConnectionInFirebase(peerId: string): Promise<void> {
  const uid = requireCurrentUid();
  const connId = sortedPairId(uid, peerId);
  try {
    await deleteDoc(doc(db, 'connections', connId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `connections/${connId}`);
  }
}

export function subscribeMessagesForConnection(
  connectionId: string,
  viewerId: string,
  onMessages: (messages: MessageItem[]) => void,
  onError: (message: string) => void
): () => void {
  const path = `connections/${connectionId}/messages`;
  const q = query(collection(db, 'connections', connectionId, 'messages'), orderBy('createdAt', 'asc'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: MessageItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          connectionId,
          senderId: String(data.senderId),
          receiverId: String(data.receiverId),
          body: String(data.body ?? ''),
          isRead: Boolean(data.isRead),
          createdAt: toIsoString(data.createdAt),
        };
      });
      onMessages(items);

      // Mark unread incoming messages as read
      const unreadDocs = snapshot.docs.filter(
        (d) => d.data().receiverId === viewerId && d.data().isRead === false
      );
      if (unreadDocs.length > 0) {
        const batch = writeBatch(db);
        for (const d of unreadDocs.slice(0, 50)) {
          batch.update(d.ref, { isRead: true });
        }
        batch.commit().catch(() => {});
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(extractFriendlyErrorMessage(wrapped, 'Unable to load messages.'));
      }
    }
  );
}

export async function sendMessageInFirebase(
  sender: AuthUser,
  peerId: string,
  body: string
): Promise<MessageItem> {
  const err = validateMessageBody(body);
  if (err) throw new Error(err);

  const connectionId = sortedPairId(sender.id, peerId);
  const cleanBody = body.trim();
  const nowIso = new Date().toISOString();
  const msgRef = doc(collection(db, 'connections', connectionId, 'messages'));

  try {
    const batch = writeBatch(db);
    batch.set(msgRef, {
      senderId: sender.id,
      receiverId: peerId,
      body: cleanBody,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'connections', connectionId), {
      lastMessage: {
        body: cleanBody,
        senderId: sender.id,
        createdAt: nowIso,
      },
    });
    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      userId: peerId,
      type: 'message',
      title: `Message from ${sender.displayName}`,
      body: cleanBody.length > 100 ? `${cleanBody.slice(0, 97)}...` : cleanBody,
      targetMobile: '',
      channel: 'mobile_push',
      deliveryStatus: 'delivered',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `connections/${connectionId}/messages`);
  }

  return {
    id: msgRef.id,
    connectionId,
    senderId: sender.id,
    receiverId: peerId,
    body: cleanBody,
    isRead: false,
    createdAt: nowIso,
  };
}

export async function getNotificationsInFirebase(uid: string): Promise<NotificationItem[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'notifications'),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(50)
      )
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        type: (data.type as NotificationItem['type']) ?? 'welcome',
        title: String(data.title ?? 'Alert'),
        body: String(data.body ?? ''),
        targetMobile: String(data.targetMobile ?? ''),
        channel: data.channel === 'sms' ? 'sms' : 'mobile_push',
        deliveryStatus: data.deliveryStatus === 'sent' ? 'sent' : 'delivered',
        isRead: Boolean(data.isRead),
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    // Fallback without orderBy in case composite index isn't created yet
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('index')) {
      try {
        const snap = await getDocs(
          query(collection(db, 'notifications'), where('userId', '==', uid), limit(50))
        );
        const items: NotificationItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            type: (data.type as NotificationItem['type']) ?? 'welcome',
            title: String(data.title ?? 'Alert'),
            body: String(data.body ?? ''),
            targetMobile: String(data.targetMobile ?? ''),
            channel: data.channel === 'sms' ? 'sms' : 'mobile_push',
            deliveryStatus: data.deliveryStatus === 'sent' ? 'sent' : 'delivered',
            isRead: Boolean(data.isRead),
            createdAt: toIsoString(data.createdAt),
          };
        });
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return items;
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, 'notifications');
      }
    }
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationsReadInFirebase(uid: string): Promise<void> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'notifications'),
        where('userId', '==', uid),
        where('isRead', '==', false),
        limit(50)
      )
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.update(d.ref, { isRead: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function sendTestNotificationInFirebase(user: AuthUser): Promise<NotificationItem> {
  const nowIso = new Date().toISOString();
  try {
    const ref = await addDoc(collection(db, 'notifications'), {
      userId: user.id,
      type: 'test',
      title: 'Test Mobile Alert',
      body: 'ConJin alerts are active and synced via Firebase.',
      targetMobile: user.mobileNumber,
      channel: 'mobile_push',
      deliveryStatus: 'delivered',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      type: 'test',
      title: 'Test Mobile Alert',
      body: 'ConJin alerts are active and synced via Firebase.',
      targetMobile: user.mobileNumber,
      channel: 'mobile_push',
      deliveryStatus: 'delivered',
      isRead: false,
      createdAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'notifications');
  }
}

export async function getBlockedUsersInFirebase(uid: string): Promise<BlockedUserItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'blocks'), where('blockerId', '==', uid), limit(200))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        userId: String(data.blockedId),
        displayName: String(data.displayName ?? 'Member'),
        city: String(data.city ?? ''),
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'blocks');
  }
}

export async function blockUserInFirebase(
  targetUserId: string,
  targetDisplayName: string,
  targetCity: string
): Promise<void> {
  const uid = requireCurrentUid();
  if (targetUserId === uid) throw new Error('You cannot block yourself.');
  const blockId = `${uid}_${targetUserId}`;
  const connId = sortedPairId(uid, targetUserId);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'blocks', blockId), {
      blockerId: uid,
      blockedId: targetUserId,
      displayName: targetDisplayName.slice(0, 50),
      city: targetCity.slice(0, 80),
      createdAt: serverTimestamp(),
    });
    const connSnap = await getDoc(doc(db, 'connections', connId));
    if (connSnap.exists()) {
      batch.delete(doc(db, 'connections', connId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `blocks/${blockId}`);
  }
}

export async function unblockUserInFirebase(targetUserId: string): Promise<void> {
  const uid = requireCurrentUid();
  const blockId = `${uid}_${targetUserId}`;
  try {
    await deleteDoc(doc(db, 'blocks', blockId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `blocks/${blockId}`);
  }
}

export async function reportUserInFirebase(
  reportedUserId: string,
  reason: string,
  details: string
): Promise<string> {
  const uid = requireCurrentUid();
  const err = validateReportInput({ reason, details });
  if (err) throw new Error(err);

  try {
    const ref = await addDoc(collection(db, 'reports'), {
      reporterId: uid,
      reportedUserId,
      reason: reason.trim(),
      details: details.trim(),
      status: 'open',
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'reports');
  }
}
