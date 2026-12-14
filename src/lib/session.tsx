/** Who is signed in, and whether they are a family, a parent, or the admin. */
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { auth, db } from './firebase';
import { registerForAlerts } from './push';

export type Role = 'family' | 'parent' | 'sitter';

interface Session {
  loading: boolean;
  user: User | null;
  role: Role | null;
  isAdmin: boolean;
  refresh: () => Promise<void>;
  logOut: () => Promise<void>;
  /** True after the app found that this account was deleted (for example by the admin). */
  accountRemoved: boolean;
  dismissRemoved: () => void;
}

/** Errors that mean the account no longer exists or may not be used. */
const GONE = ['auth/user-not-found', 'auth/user-token-expired', 'auth/user-disabled', 'auth/invalid-user-token'];

const Ctx = createContext<Session>({
  loading: true, user: null, role: null, isAdmin: false, refresh: async () => {}, logOut: async () => {},
  accountRemoved: false, dismissRemoved: () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accountRemoved, setAccountRemoved] = useState(false);

  async function load(u: User | null) {
    if (!u) { setRole(null); setIsAdmin(false); return; }
    const [userDoc, adminDoc] = await Promise.all([
      getDoc(doc(db, 'users', u.uid)).catch(() => null),
      getDoc(doc(db, 'admins', u.uid)).catch(() => null),
    ]);
    setRole((userDoc?.data()?.role as Role) ?? null);
    setIsAdmin(Boolean(adminDoc?.exists()));
    if (userDoc?.exists()) void registerForAlerts(u.uid);
  }

  useEffect(() => onAuthStateChanged(auth, async (u) => {
    setUser(u);
    await load(u);
    setLoading(false);
  }), []);

  // Check that the account still exists: when the app opens, when it comes back to the front,
  // and every minute while it is open. If it was deleted, sign out and say so.
  useEffect(() => {
    if (!user) return;
    let stopped = false;
    const check = async () => {
      const u = auth.currentUser;
      if (stopped || !u) return;
      try {
        await u.reload();
      } catch (e) {
        const code = (e as { code?: string })?.code ?? '';
        if (GONE.includes(code)) {
          setAccountRemoved(true);
          await signOut(auth).catch(() => {});
        } else logError('account-check', e); // e.g. no internet: try again later
      }
    };
    const first = setTimeout(check, 5_000); // not at the very moment of signing in or signing up
    const timer = setInterval(check, 60_000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void check(); });
    return () => { stopped = true; clearTimeout(first); clearInterval(timer); sub.remove(); };
  }, [user]);

  return (
    <Ctx.Provider value={{
      loading, user, role, isAdmin,
      refresh: () => load(auth.currentUser),
      logOut: () => signOut(auth),
      accountRemoved, dismissRemoved: () => setAccountRemoved(false),
    }}>
      {children}
    </Ctx.Provider>
  );
}

export const useSession = () => useContext(Ctx);

/** Friendly text for Firebase and server errors. */
/** During development, print the real Firebase error so problems are easy to see. Never shown in the live app. */
export function logError(where: string, e: unknown) {
  if (__DEV__) console.warn(`[${where}]`, (e as { code?: string })?.code ?? '', (e as { message?: string })?.message ?? e);
}

export function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const message = (e as { message?: string })?.message ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'No account with that email. Sign up first.',
    'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
    'auth/weak-password': 'Pick a password with at least 8 characters.',
    'auth/password-does-not-meet-requirements': 'Pick a password with at least 8 characters.',
    'auth/too-many-requests': 'Too many tries. Please wait a few minutes and try again.',
    'resource-exhausted': 'Too many tries. Please wait a little and try again.',
    'auth/invalid-email': 'That email address doesn’t look right.',
    'auth/network-request-failed': 'No internet connection. Try again.',
    'permission-denied': 'You don’t have permission to do that.',
    'auth/missing-email': 'Type your email first.',
    'auth/user-disabled': 'This account was turned off. Please contact us.',
    'auth/operation-not-allowed': 'Email sign-in is turned off for this app. Please contact us.',
    'auth/quota-exceeded': 'We can’t send more emails right now. Please try again later.',
  };
  if (map[code]) return map[code];
  if (code.startsWith('functions/') && message) return message; // the server already wrote a friendly message
  // In development, show the real error code so it can be fixed.
  return __DEV__ && code ? `Something went wrong (${code}). Try again.` : 'Something went wrong. Try again.';
}
