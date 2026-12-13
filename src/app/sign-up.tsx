import { router, useLocalSearchParams } from 'expo-router';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useState } from 'react';

import { auth, db } from '@/lib/firebase';
import { NEIGHBORHOOD_NAMES } from '@/lib/format';
import { errorText, Role, useSession } from '@/lib/session';
import { Button, Choice, ErrorText, Field, H2, P, Screen } from '@/ui/kit';

/**
 * Create an account. Everyone gives their name(s), phone and address here.
 * Families can then look around the app; to book they add both IDs and a card.
 */
export default function SignUp() {
  const params = useLocalSearchParams<{ role?: string }>();
  const { refresh } = useSession();
  const [role, setRole] = useState<Role>(params.role === 'parent' || params.role === 'sitter' ? params.role : 'family');
  const [name, setName] = useState('');
  const [husband, setHusband] = useState('');
  const [wife, setWife] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState<string>(NEIGHBORHOOD_NAMES[0]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const family = role === 'family';

  async function go() {
    if (family ? !husband.trim() || !wife.trim() : !name.trim()) { setError(family ? 'Type the husband’s and the wife’s names.' : 'Type your name.'); return; }
    if (phone.replace(/\D/g, '').length < 10) { setError('Type your phone number.'); return; }
    if (!address.trim()) { setError('Type your home address.'); return; }
    setBusy(true); setError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const uid = cred.user.uid;
      const base = { phone: phone.trim(), email: email.trim(), address: address.trim(), neighborhood, updatedAt: serverTimestamp() };
      const mainName = family ? husband.trim() : name.trim();
      await setDoc(doc(db, 'users', uid), { role, name: mainName, phone: phone.trim(), createdAt: serverTimestamp() });
      if (family) {
        const last = husband.trim().split(/\s+/).slice(-1)[0] ?? '';
        await setDoc(doc(db, 'families', uid), {
          ...base, husbandName: husband.trim(), wifeName: wife.trim(), familyName: last,
          status: 'incomplete', idsUploaded: { husband: false, wife: false }, freeBookingsUsed: 0,
        });
      } else {
        await setDoc(doc(db, 'parents', uid), { ...base, name: name.trim() });
      }
      await refresh();
      router.replace(family ? '/family' : role === 'sitter' ? '/sitter/profile' : { pathname: '/parent/daughter', params: { first: '1' } });
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Screen title="Create your account">
      <Choice label="I am" value={role} onChange={setRole} options={[
        { value: 'family', label: 'A family that needs a babysitter' },
        { value: 'parent', label: 'A father signing up my daughter' },
        { value: 'sitter', label: 'A babysitter, 18 or older' },
      ]} />

      {family ? (
        <>
          <Field label="Husband’s full name" value={husband} onChangeText={setHusband} />
          <Field label="Wife’s full name" value={wife} onChangeText={setWife} />
        </>
      ) : <Field label="Your full name" value={name} onChangeText={setName} autoComplete="name" />}
      <Field label="Phone number" hint="We text updates here." value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
      <Field label="Home address" placeholder="1456 52nd St, Brooklyn, NY" hint={family ? 'Only the babysitter who takes your job sees it.' : 'Used to find jobs within walking distance. Families never see it.'}
        value={address} onChangeText={setAddress} autoComplete="street-address" />
      <Choice label="Neighborhood" value={neighborhood} onChange={setNeighborhood} options={NEIGHBORHOOD_NAMES.map((n) => ({ value: n, label: n }))} />

      <H2>Sign-in details</H2>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Password" hint="At least 6 characters" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      {family && <P muted>You can look around right away. Before your first booking you’ll add both IDs (husband and wife) and a card.</P>}
      <ErrorText text={error} />
      <Button title="Create account" onPress={go} busy={busy} disabled={!email || password.length < 6} />
      <P muted>By signing up you agree to the terms of use and privacy policy.</P>
    </Screen>
  );
}
