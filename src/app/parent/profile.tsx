import { router } from 'expo-router';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';

import { db } from '@/lib/firebase';
import { NEIGHBORHOOD_NAMES } from '@/lib/format';
import { errorText, useSession } from '@/lib/session';
import { Button, Choice, ErrorText, Field, H1, Loading, P, Screen } from '@/ui/kit';

/** The father's details. His address is used to work out how far his daughters walk. */
export default function ParentProfile() {
  const { user } = useSession();
  const [loaded, setLoaded] = useState(false);
  const [exists, setExists] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState<string>(NEIGHBORHOOD_NAMES[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    Promise.all([getDoc(doc(db, 'parents', user.uid)), getDoc(doc(db, 'users', user.uid))]).then(([p, u]) => {
      const d = p.data();
      if (d) { setExists(true); setName(d.name ?? ''); setPhone(d.phone ?? ''); setAddress(d.address ?? ''); setNeighborhood(d.neighborhood ?? NEIGHBORHOOD_NAMES[0]); }
      else setName(u.data()?.name ?? '');
      setLoaded(true);
    }).catch((e) => { setError(errorText(e)); setLoaded(true); });
  }, [user]);

  if (!user) return <Screen><P>Please sign in.</P></Screen>;
  if (!loaded) return <Screen><Loading /></Screen>;

  async function save() {
    if (!name.trim() || !phone.trim() || !address.trim()) { setError('Fill in every field.'); return; }
    setBusy(true); setError(null);
    const data = { name: name.trim(), phone: phone.trim(), email: user!.email ?? '', address: address.trim(), neighborhood, updatedAt: serverTimestamp() };
    try {
      if (exists) await updateDoc(doc(db, 'parents', user!.uid), data);
      else await setDoc(doc(db, 'parents', user!.uid), data);
      router.replace(exists ? '/parent' : { pathname: '/parent/daughter', params: { first: '1' } });
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Screen>
      <H1>Your details</H1>
      <P muted>You manage everything for your daughters: their settings, their jobs and their pay. We text you whenever one of them takes a job or arrives.</P>
      <Field label="Your full name" value={name} onChangeText={setName} />
      <Field label="Your phone (for updates)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
      <Field label="Home address" hint="Used to find jobs within walking distance. Families never see it." value={address} onChangeText={setAddress} />
      <Choice label="Neighborhood" value={neighborhood} onChange={setNeighborhood} options={NEIGHBORHOOD_NAMES.map((n) => ({ value: n, label: n }))} />
      <ErrorText text={error} />
      <Button title={exists ? 'Save' : 'Next: add a daughter'} onPress={save} busy={busy} />
    </Screen>
  );
}
