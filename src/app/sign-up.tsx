import { router, useLocalSearchParams } from 'expo-router';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useState } from 'react';

import { auth, db } from '@/lib/firebase';
import { errorText, Role, useSession } from '@/lib/session';
import { Button, Choice, ErrorText, Field, H1, P, Screen } from '@/ui/kit';

/** Step 1 for everyone: an account. Step 2 (details) depends on the side they picked. */
export default function SignUp() {
  const params = useLocalSearchParams<{ role?: string }>();
  const { refresh } = useSession();
  const [role, setRole] = useState<Role>(params.role === 'parent' ? 'parent' : 'family');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    if (!name.trim()) { setError('Type your name.'); return; }
    setBusy(true); setError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await setDoc(doc(db, 'users', cred.user.uid), { role, name: name.trim(), createdAt: serverTimestamp() });
      await refresh();
      router.replace(role === 'family' ? '/family/profile' : '/parent/profile');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Screen>
      <H1>Create your account</H1>
      <Choice label="I am" value={role} onChange={setRole}
        options={[{ value: 'family', label: 'A family that needs a babysitter' }, { value: 'parent', label: 'A father signing up my daughter' }]} />
      <Field label="Your full name" value={name} onChangeText={setName} autoComplete="name" />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Password" hint="At least 6 characters" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      <ErrorText text={error} />
      <Button title="Continue" onPress={go} busy={busy} disabled={!email || password.length < 6} />
      <P muted>By signing up you agree to the terms of use and privacy policy.</P>
    </Screen>
  );
}
