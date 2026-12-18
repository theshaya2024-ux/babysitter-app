import { router } from 'expo-router';
import { ActionCodeSettings, sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { Platform } from 'react-native';
import { useEffect, useState } from 'react';

import { auth } from '@/lib/firebase';
import { errorText, logError, useSession } from '@/lib/session';
import { Button, Card, ErrorText, Field, P } from '@/ui/kit';

/** Where the reset email sends people back to after they pick a new password. */
function backHere(): ActionCodeSettings {
  const origin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://babysitkinder.com';
  return { url: `${origin}/sign-in` };
}

/** Ask Firebase for the reset email; if this website's address isn't on Firebase's list, send the plain link instead. */
export async function askForReset(to: string) {
  try { await sendPasswordResetEmail(auth, to, backHere()); } catch (e) {
    if ((e as { code?: string })?.code === 'auth/unauthorized-continue-uri' || (e as { code?: string })?.code === 'auth/invalid-continue-uri') await sendPasswordResetEmail(auth, to);
    else throw e;
  }
}

/** Email + password sign-in, used on the home page and the sign-in page. */
export function SignInBox() {
  const { refresh } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [wait, setWait] = useState(0); // seconds before another reset request is allowed

  // Count down the wait between reset requests.
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function go() {
    if (!email.trim() || !password) { setError('Type your email and password.'); return; }
    setBusy(true); setError(null); setInfo(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      await refresh();
      router.replace('/');
    } catch (e) { logError('signIn', e); setError(errorText(e)); } finally { setBusy(false); }
  }

  /**
   * Ask Firebase to send a reset link. Firebase answers "OK" even when no account uses
   * that email (to keep accounts private), so we never say the email was delivered.
   */
  async function reset() {
    if (resetBusy || wait > 0) return;
    const to = email.trim();
    if (!to) { setInfo(null); setError('Type your email first, then tap “Forgot password”.'); return; }
    setResetBusy(true); setError(null); setInfo(null);
    try {
      await askForReset(to);
      setInfo(`If an account uses ${to}, a link to pick a new password is on its way. It can take a few minutes, so please check your Spam or Junk folder too. Nothing after 10 minutes? Make sure this is the email you signed up with.`);
      setWait(60);
    } catch (e) {
      logError('sendPasswordResetEmail', e);
      setError(errorText(e));
      if ((e as { code?: string })?.code === 'auth/too-many-requests') setWait(60);
    } finally { setResetBusy(false); }
  }

  return (
    <>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={go} />
      <ErrorText text={error} />
      {info ? <Card tone="info"><P>{info}</P></Card> : null}
      <Button title="Sign in" onPress={go} busy={busy} />
      <Button kind="ghost" title={wait > 0 ? `Send the link again in ${wait}s` : 'Forgot password'} onPress={reset} busy={resetBusy} disabled={wait > 0} />
    </>
  );
}
