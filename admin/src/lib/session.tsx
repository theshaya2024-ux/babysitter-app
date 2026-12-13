/** Who is signed in, and whether they are on the admin list. Only admins get past the sign-in screen. */
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';

import { auth, db } from './firebase';

interface Session { loading: boolean; user: User | null; isAdmin: boolean; logOut: () => Promise<void> }
const Ctx = createContext<Session>({ loading: true, user: null, isAdmin: false, logOut: async () => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<Session, 'logOut'>>({ loading: true, user: null, isAdmin: false });
  useEffect(() => onAuthStateChanged(auth, async (u) => {
    const isAdmin = u ? Boolean((await getDoc(doc(db, 'admins', u.uid)).catch(() => null))?.exists()) : false;
    setState({ loading: false, user: u, isAdmin });
  }), []);
  return <Ctx.Provider value={{ ...state, logOut: () => signOut(auth) }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);

export function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const message = (e as { message?: string })?.message ?? '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return 'Wrong email or password.';
  if (code === 'auth/network-request-failed') return 'No internet connection.';
  if (code === 'permission-denied') return 'You don’t have permission to do that.';
  if (code.startsWith('functions/') && message) return message;
  return 'Something went wrong. Try again.';
}
