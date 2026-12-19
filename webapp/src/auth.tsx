import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, User,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';

interface AuthValue {
  user: User | null;
  loading: boolean;
  error: string;
  signIn: () => Promise<void>;
  signInPopup: () => Promise<void>;
  clearError: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

/** Turn Firebase auth error codes into messages a student can act on. */
export function authErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code || '';
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized. Add it in Firebase console → Authentication → Settings → Authorized domains.';
  }
  if (code === 'auth/popup-blocked') return 'The sign-in popup was blocked. Allow popups for this site, or use the redirect button.';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'Sign-in was cancelled. Try again.';
  if (code === 'auth/redirect-operation-pending') return 'A previous sign-in is still finishing. Refresh the page and try again.';
  if (code === 'auth/network-request-failed') return 'Network error during sign-in. Check your connection and try again.';
  return (e as Error)?.message || 'Google sign-in failed.';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, (u) => {
      if (active) { setUser(u); setLoading(false); }
    });

    // Consume the redirect result exactly once. The guard prevents a second call
    // (which would return null and can leave sign-in stuck on the login screen).
    const w = window as Window & { __jeteeteachRedirectHandled?: boolean };
    if (!w.__jeteeteachRedirectHandled) {
      w.__jeteeteachRedirectHandled = true;
      getRedirectResult(auth)
        .then((result) => {
          if (active && result?.user) { setUser(result.user); setLoading(false); }
        })
        .catch((e) => {
          if (active) { setError(authErrorMessage(e)); setLoading(false); }
        });
    }
    return () => { active = false; unsub(); };
  }, []);

  const value: AuthValue = {
    user, loading, error,
    // Redirect avoids the Cross-Origin-Opener-Policy warning popups trigger.
    signIn: async () => { setError(''); await signInWithRedirect(auth, googleProvider); },
    signInPopup: async () => { setError(''); await signInWithPopup(auth, googleProvider); },
    clearError: () => setError(''),
    logout: async () => { await signOut(auth); },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
