import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  checkFirebaseConnectivity,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  SUPER_ADMIN_UID,
  type FirebaseConnectivityStatus,
} from '../lib/firebase';
import { seedInitialFirestoreData } from '../lib/seedData';
import {
  checkIsAdminUser,
  ensureAdminProfile,
  ensureUserProfile,
} from '../services/bulkService';
import type { AdminProfile, UserProfile } from '../types/models';

export type AuthPortalMode = 'customer' | 'admin';

export interface EmailSignUpPayload {
  displayName: string;
  email: string;
  password: string;
  phone: string;
  tower: string;
  flatNumber: string;
  societyId: string;
  societyName: string;
}

interface PendingRegistrationDetails {
  displayName: string;
  phone: string;
  tower: string;
  flatNumber: string;
  societyId: string;
  societyName: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  adminProfile: AdminProfile | null;
  isAdmin: boolean;
  authReady: boolean;
  signingIn: boolean;
  seedingCatalog: boolean;
  needsEmailVerification: boolean;
  authError: string | null;
  firebaseStatus: FirebaseConnectivityStatus | null;
  checkingConnection: boolean;
  clearAuthError: () => void;
  refreshFirebaseStatus: () => Promise<FirebaseConnectivityStatus>;
  signInWithGoogle: (portal?: AuthPortalMode) => Promise<{ ok: boolean; isAdmin: boolean; error?: string }>;
  signInWithEmail: (
    email: string,
    password: string,
    portal?: AuthPortalMode
  ) => Promise<{ ok: boolean; isAdmin: boolean; error?: string }>;
  signUpWithEmail: (
    payload: EmailSignUpPayload
  ) => Promise<{ ok: boolean; needsVerification: boolean; error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  resendVerificationEmail: () => Promise<{ ok: boolean; error?: string }>;
  refreshVerificationState: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing login. Please try again.';
    case 'auth/popup-blocked':
      return 'Browser blocked the Google sign-in popup. Please allow popups for this site or try opening the app in a new tab.';
    case 'auth/unauthorized-domain':
      return 'This preview domain is not authorized yet in Firebase Auth. Open the deployed app URL or add this domain in Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Email & Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method). Please enable Email/Password in Firebase Console.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials or create a new account.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute before trying again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [seedingCatalog, setSeedingCatalog] = useState(false);
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [firebaseStatus, setFirebaseStatus] = useState<FirebaseConnectivityStatus | null>(null);
  const [checkingConnection, setCheckingConnection] = useState(false);

  const pendingRegRef = useRef<PendingRegistrationDetails | null>(null);

  const refreshFirebaseStatus = async (): Promise<FirebaseConnectivityStatus> => {
    setCheckingConnection(true);
    try {
      const status = await checkFirebaseConnectivity();
      setFirebaseStatus(status);
      return status;
    } finally {
      setCheckingConnection(false);
    }
  };

  useEffect(() => {
    refreshFirebaseStatus();
  }, []);

  useEffect(() => {
    let unsubscribeProfile: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }

      if (!user) {
        setFirebaseUser(null);
        setProfile(null);
        setAdminProfile(null);
        setIsAdmin(false);
        setNeedsEmailVerification(false);
        setAuthReady(true);
        return;
      }

      // Hold listeners until role & /users/{uid} (or /admins/{uid}) profile finish loading
      setAuthReady(false);
      setFirebaseUser(user);
      setProfile(null);
      setAdminProfile(null);
      setIsAdmin(false);

      const isAdminEmail =
        (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      const isSuperAdmin =
        isAdminEmail && (user.uid === SUPER_ADMIN_UID || user.emailVerified);

      if (isAdminEmail && !isSuperAdmin) {
        setNeedsEmailVerification(true);
        setIsAdmin(false);
        setProfile(null);
        setAdminProfile(null);
        setAuthReady(true);
        return;
      }

      setNeedsEmailVerification(false);

      try {
        const adminStatus = await checkIsAdminUser(user);
        setIsAdmin(adminStatus);

        if (adminStatus) {
          // STRICT ADMIN ISOLATION: Admin lives ONLY in /admins/{uid}, NEVER in /users/{uid}
          setProfile(null);
          await ensureAdminProfile(user);

          try {
            const existingSocieties = await getDocs(
              query(collection(db, 'societies'), where('active', '==', true), limit(1))
            );
            if (existingSocieties.empty) {
              setSeedingCatalog(true);
              await seedInitialFirestoreData();
              setSeedingCatalog(false);
              refreshFirebaseStatus();
            }
          } catch (seedErr) {
            setSeedingCatalog(false);
            console.warn('Auto-seed check skipped:', seedErr);
          }

          const adminPath = `admins/${user.uid}`;
          unsubscribeProfile = onSnapshot(
            doc(db, 'admins', user.uid),
            (snap) => {
              if (snap.exists()) {
                setAdminProfile(snap.data() as AdminProfile);
              }
              setAuthReady(true);
            },
            (err) => {
              setAuthReady(true);
              handleFirestoreError(err, OperationType.GET, adminPath);
            }
          );
        } else {
          // STRICT CUSTOMER ISOLATION: Customer lives ONLY in /users/{uid}, NEVER touches /admins
          setAdminProfile(null);
          const pending = pendingRegRef.current;
          pendingRegRef.current = null;
          await ensureUserProfile(user, pending || undefined);

          const profilePath = `users/${user.uid}`;
          unsubscribeProfile = onSnapshot(
            doc(db, 'users', user.uid),
            (snap) => {
              if (snap.exists()) {
                setProfile(snap.data() as UserProfile);
              }
              setAuthReady(true);
            },
            (err) => {
              setAuthReady(true);
              handleFirestoreError(err, OperationType.GET, profilePath);
            }
          );
        }
      } catch (err) {
        console.error('Auth initialization error:', err);
        setAuthError(
          err instanceof Error ? err.message : 'Unable to load your account profile.'
        );
        setAuthReady(true);
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, []);

  const signInWithGoogle = async (portal?: AuthPortalMode) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const adminStatus = await checkIsAdminUser(cred.user);
      if (portal === 'admin' && !adminStatus) {
        await signOut(auth);
        const msg =
          'This Google account is a Customer account, not an Admin account. Please use Customer Login from the header.';
        return { ok: false, isAdmin: false, error: msg };
      }
      setIsAdmin(adminStatus);
      return { ok: true, isAdmin: adminStatus };
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      setAuthError(msg);
      return { ok: false, isAdmin: false, error: msg };
    } finally {
      setSigningIn(false);
    }
  };

  const signInWithEmail = async (
    email: string,
    password: string,
    portal?: AuthPortalMode
  ) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const adminStatus = await checkIsAdminUser(cred.user);
      if (portal === 'admin' && !adminStatus) {
        await signOut(auth);
        const msg =
          'This email/UID does not match the authorized Super Admin account. Please use Customer Login from the header.';
        return { ok: false, isAdmin: false, error: msg };
      }
      if (portal === 'customer' && adminStatus) {
        await signOut(auth);
        const msg =
          'This email belongs to the Super Admin account. Please use Admin Login from the footer.';
        return { ok: false, isAdmin: false, error: msg };
      }
      setNeedsEmailVerification(false);
      setIsAdmin(adminStatus);
      return { ok: true, isAdmin: adminStatus };
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      setAuthError(msg);
      return { ok: false, isAdmin: false, error: msg };
    } finally {
      setSigningIn(false);
    }
  };

  const signUpWithEmail = async (payload: EmailSignUpPayload) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      if (
        payload.email.trim().toLowerCase() ===
        BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
      ) {
        const msg =
          'This email is reserved for the Super Admin account. Please use Admin Login in the footer.';
        setAuthError(msg);
        return { ok: false, needsVerification: false, error: msg };
      }
      const regDetails: PendingRegistrationDetails = {
        displayName: payload.displayName.trim(),
        phone: payload.phone.trim(),
        tower: payload.tower.trim(),
        flatNumber: payload.flatNumber.trim(),
        societyId: payload.societyId,
        societyName: payload.societyName,
      };
      pendingRegRef.current = regDetails;

      const cred = await createUserWithEmailAndPassword(
        auth,
        payload.email.trim(),
        payload.password
      );
      if (regDetails.displayName) {
        await updateProfile(cred.user, {
          displayName: regDetails.displayName,
        });
      }

      // Atomically create customer's Firestore profile with all locked registration fields
      await ensureUserProfile(cred.user, regDetails);
      pendingRegRef.current = null;

      // Send optional verification email in the background without blocking login
      sendEmailVerification(cred.user).catch(() => undefined);

      setNeedsEmailVerification(false);
      return { ok: true, needsVerification: false };
    } catch (err) {
      pendingRegRef.current = null;
      const msg = formatFirebaseAuthError(err);
      setAuthError(msg);
      return { ok: false, needsVerification: false, error: msg };
    } finally {
      setSigningIn(false);
    }
  };

  const sendPasswordReset = async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { ok: true };
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      return { ok: false, error: msg };
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) {
      return { ok: false, error: 'No signed-in account found.' };
    }
    try {
      await sendEmailVerification(auth.currentUser);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: formatFirebaseAuthError(err) };
    }
  };

  const refreshVerificationState = async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    if (auth.currentUser.emailVerified) {
      setNeedsEmailVerification(false);
      const adminStatus = await checkIsAdminUser(auth.currentUser);
      setIsAdmin(adminStatus);
      if (adminStatus) {
        await ensureAdminProfile(auth.currentUser);
      } else {
        await ensureUserProfile(auth.currentUser);
      }
      return true;
    }
    return false;
  };

  const logout = async () => {
    setAuthError(null);
    setNeedsEmailVerification(false);
    setAdminProfile(null);
    setProfile(null);
    setIsAdmin(false);
    try {
      await signOut(auth);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not sign out.');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        adminProfile,
        isAdmin,
        authReady,
        signingIn,
        seedingCatalog,
        needsEmailVerification,
        authError,
        firebaseStatus,
        checkingConnection,
        clearAuthError: () => setAuthError(null),
        refreshFirebaseStatus,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshVerificationState,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
