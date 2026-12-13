import { router } from 'expo-router';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { useState } from 'react';

import { auth } from '@/lib/firebase';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, ErrorText, Field, H1, P, Screen } from '@/ui/kit';

export default function SignIn() {
  const { refresh } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function go() {
    setBusy(true); setError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      await refresh();
      router.replace('/');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  async function reset() {
    if (!email.trim()) { setError('Type your email first, then tap “Forgot password”.'); return; }
    try { await sendPasswordResetEmail(auth, email.trim()); setInfo('We emailed you a link to pick a new password.'); setError(null); }
    catch (e) { setError(errorText(e)); }
  }

  return (
    <Screen>
      <H1>Welcome back</H1>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" onSubmitEditing={go} />
      <ErrorText text={error} />
      {info ? <Card tone="ok"><P>{info}</P></Card> : null}
      <Button title="Sign in" onPress={go} busy={busy} disabled={!email || !password} />
      <Button kind="ghost" title="Forgot password" onPress={reset} />
    </Screen>
  );
}
