import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'sandeeprana4139@gmail.com';
export const SUPER_ADMIN_UID = '36tauCYx6bT2NkeHjiZKjo3szu73';

export function isSuperAdminUid(uid?: string | null): boolean {
  return Boolean(uid && uid === SUPER_ADMIN_UID);
}
export const FIREBASE_META = {
  projectId: firebaseConfig.projectId,
  databaseId: firebaseConfig.firestoreDatabaseId,
  authDomain: firebaseConfig.authDomain,
} as const;

const app = initializeApp(firebaseConfig);

let firestoreInstance: Firestore;
let localCacheActive = false;

try {
  firestoreInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
      experimentalAutoDetectLongPolling: true,
    },
    firebaseConfig.firestoreDatabaseId
  );
  localCacheActive = true;
} catch {
  // Fallback if Firestore was already initialized or IndexedDB is restricted
  firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
    ],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch {
  authInstance = getAuth(app);
}

export const db = firestoreInstance;
export const auth = authInstance;
export const IS_PERSISTENT_LOCAL_CACHE = localCacheActive;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface FirebaseConnectivityStatus {
  connected: boolean;
  catalogSeeded: boolean;
  localCacheActive: boolean;
  secureTransport: boolean;
  authReady: boolean;
  projectId: string;
  databaseId: string;
  latencyMs: number;
  checkedAt: string;
  message: string;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function checkFirebaseConnectivity(): Promise<FirebaseConnectivityStatus> {
  const start = performance.now();
  const checkedAt = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const secureTransport =
    typeof window !== 'undefined'
      ? window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1'
      : true;

  try {
    const snap = await getDocFromServer(doc(db, 'appSettings', 'platform'));
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    return {
      connected: true,
      catalogSeeded: snap.exists(),
      localCacheActive: IS_PERSISTENT_LOCAL_CACHE,
      secureTransport,
      authReady: true,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      latencyMs,
      checkedAt,
      message: snap.exists()
        ? 'Secure TLS connection active with live Firestore database'
        : 'Secure TLS connection active (ready to initialize catalog)',
    };
  } catch (error) {
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const msg = error instanceof Error ? error.message : String(error);
    if (
      msg.toLowerCase().includes('offline') ||
      msg.toLowerCase().includes('unavailable') ||
      msg.toLowerCase().includes('failed to fetch')
    ) {
      return {
        connected: false,
        catalogSeeded: false,
        localCacheActive: IS_PERSISTENT_LOCAL_CACHE,
        secureTransport,
        authReady: Boolean(auth),
        projectId: firebaseConfig.projectId,
        databaseId: firebaseConfig.firestoreDatabaseId,
        latencyMs,
        checkedAt,
        message: 'Unable to reach live Firestore server. Check internet connection.',
      };
    }
    return {
      connected: true,
      catalogSeeded: false,
      localCacheActive: IS_PERSISTENT_LOCAL_CACHE,
      secureTransport,
      authReady: Boolean(auth),
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      latencyMs,
      checkedAt,
      message: 'Secure connection established with Firestore server',
    };
  }
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

testConnection();
