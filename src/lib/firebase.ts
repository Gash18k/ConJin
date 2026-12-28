import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

export const FIREBASE_PROJECT_ID = 'conjin-8f57d';
export const FIREBASE_DATABASE_ID = 'ai-studio-conjin-ceddab59-ca52-4543-a465-d9bb36ed93f7';

const firebaseConfig = {
  apiKey: 'AIzaSyATGgRvZU2V6vunoemDgKqfqG7ZmpTI4hc',
  authDomain: 'conjin-8f57d.firebaseapp.com',
  projectId: FIREBASE_PROJECT_ID,
  storageBucket: 'conjin-8f57d.firebasestorage.app',
  messagingSenderId: '126202682057',
  appId: '1:126202682057:web:bc19e832e582e5f4874b18',
  measurementId: 'G-45HEBWWK0D',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, FIREBASE_DATABASE_ID);

// Guard Analytics so restricted iframes, ad-blockers, or headless environments never throw
export const analyticsPromise =
  typeof window !== 'undefined'
    ? isSupported()
        .then((supported) => (supported ? getAnalytics(app) : null))
        .catch(() => null)
    : Promise.resolve(null);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type FirebaseConnectionStatus =
  | 'connected'
  | 'database_not_found'
  | 'offline'
  | 'permission_denied'
  | 'error';

export async function testConnection(): Promise<FirebaseConnectionStatus> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return 'connected';
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const message = rawMessage.toLowerCase();
    if (message.includes('not found') || message.includes('not-found') || message.includes('does not exist')) {
      console.warn(
        `Firestore database "${FIREBASE_DATABASE_ID}" was not found in project ${FIREBASE_PROJECT_ID}.`
      );
      return 'database_not_found';
    }
    if (message.includes('the client is offline')) {
      console.warn(
        `Firestore (${FIREBASE_PROJECT_ID}/${FIREBASE_DATABASE_ID}) is currently unreachable.`
      );
      return 'offline';
    }
    if (message.includes('permission-denied') || message.includes('missing or insufficient permissions')) {
      return 'permission_denied';
    }
    return 'error';
  }
}
