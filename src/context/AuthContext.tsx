import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from 'react';
import {
  type User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from '@firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';

export function mapFirebaseAuthError(error: any): string | null {
  const code = String(error?.code || '');
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing Google authentication. Click "Continue with Google" to try again.';
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google Sign-In popup. Please allow popups for this site and click "Continue with Google" again.';
    case 'auth/unauthorized-domain':
      return 'This preview domain is not yet authorized in Firebase Authentication settings. You can continue using Ruppes_Budget_Tracker in local preview mode.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Google Sign-In. Check your internet connection and retry.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts in a short period. Please wait a moment and try again.';
    default:
      return error?.message
        ? String(error.message).replace(/^Firebase:\s*/i, '')
        : 'Unable to sign in with Google right now. Please try again.';
  }
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  authError: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    if (!auth || !googleAuthProvider) {
      setAuthError('Google Sign-In is unavailable offline. Continuing in local INR dataset mode.');
      return false;
    }
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      return true;
    } catch (error: any) {
      const friendly = mapFirebaseAuthError(error);
      if (friendly) {
        setAuthError(friendly);
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    if (!auth) return;
    try {
      await firebaseSignOut(auth);
    } catch (error: any) {
      setAuthError(
        mapFirebaseAuthError(error) || 'Unable to sign out right now.'
      );
    }
  }, []);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!auth || !auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        authError,
        signingIn,
        signInWithGoogle,
        signOut,
        clearAuthError,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
