import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { db, storage } from '@/lib/firebase';
import { NEIGHBORHOOD_GROUPS, NEIGHBORHOOD_NAMES, WEEKDAYS } from '@/lib/format';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, Choice, ErrorText, Field, Loading, MultiChoice, P, Pill, Row, Screen, Select, Stepper } from '@/ui/kit';
import { colors, fonts } from '@/ui/theme';

type Channel = 'text' | 'call' | 'app';

/**
 * A babysitter 18 or older signs herself up: no father needed. She sends a photo ID
 * (only the admin can see it), and gets jobs and pay herself once approved.
 * Her account doc lives in "parents" (she is her own account holder) and her babysitter
 * card in "sitters", with selfManaged: true.
 */
export default function SitterProfile() {
  const { user } = useSession();
  const [loaded, setLoaded] = useState(false);
  const [exists, setExists] = useState(false);
  const [status, setStatus] = useState('pending');
  const [name, setName] = useState('');
  const [age, setAge] = useState(18);
  const [phone, setPhone] = useState('');
  const [channel, setChannel] = useState<Channel>('app');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState<string>(NEIGHBORHOOD_NAMES[0]);
  const [maxWalk, setMaxWalk] = useState(15);
  const [minRate, setMinRate] = useState(15);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [idSent, setIdSent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    // Each part loads on its own, so one missing part never blanks the whole form.
    const read = (col: string) => getDoc(doc(db, col, user.uid)).then((d) => d.data()).catch(() => undefined);
    Promise.all([read('parents'), read('sitters'), read('users')]).then(([pd, sd, ud]) => {
      setName(pd?.name ?? ud?.name ?? '');
      if (pd) { setPhone(pd.phone ?? ''); setAddress(pd.address ?? ''); setNeighborhood(pd.neighborhood ?? NEIGHBORHOOD_NAMES[0]); }
      if (sd) {
        setExists(true); setAgree(true); setStatus(sd.status); setAge(sd.age); setChannel(sd.channel); setMaxWalk(sd.maxWalkMinutes);
        setMinRate(Math.round(sd.minRateCents / 100)); setDays(sd.days ?? []); setIdSent(Boolean(sd.idUploaded));
      }
      setLoaded(true);
    }).catch((e) => { setError(errorText(e)); setLoaded(true); });
  }, [user]);

  if (!user) return <Screen><P>Please sign in.</P></Screen>;
  if (!loaded) return <Screen><Loading /></Screen>;

  async function pickId() {
    setError(null);
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (res.canceled || !res.assets[0]) return;
    setUploading(true);
    try {
      const blob = await (await fetch(res.assets[0].uri)).blob();
      await uploadBytes(ref(storage, `ids/${user!.uid}/self.jpg`), blob, { contentType: res.assets[0].mimeType ?? 'image/jpeg' });
      setIdSent(true);
    } catch (e) { setError(errorText(e)); } finally { setUploading(false); }
  }

  async function save() {
    if (!name.trim() || !address.trim()) { setError('Fill in your name and address.'); return; }
    if (phone.replace(/\D/g, '').length < 10) { setError('Type your phone number.'); return; }
    if (age < 18) { setError('You must be 18 or older. Under 18, your father signs you up.'); return; }
    if (!idSent) { setError('Add a photo of your ID (driver’s license, passport or state ID).'); return; }
    if (!agree) { setError('Please confirm the box at the bottom.'); return; }
    if (!days.length) { setError('Pick at least one day.'); return; }
    setBusy(true); setError(null);
    const first = name.trim().split(/\s+/)[0];
    const account = { name: name.trim(), phone: phone.trim(), email: user!.email ?? '', address: address.trim(), neighborhood, updatedAt: serverTimestamp() };
    const card = { firstName: first, age, phone: phone.trim(), channel, maxWalkMinutes: maxWalk, minRateCents: minRate * 100, days, updatedAt: serverTimestamp() };
    try {
      const pRef = doc(db, 'parents', user!.uid);
      if ((await getDoc(pRef)).exists()) await updateDoc(pRef, account); else await setDoc(pRef, account);
      const sRef = doc(db, 'sitters', user!.uid);
      if (exists) await updateDoc(sRef, { ...card, status });
      else await setDoc(sRef, { ...card, parentId: user!.uid, selfManaged: true, idUploaded: true, status: 'pending', parentalConsent: true, createdAt: serverTimestamp() });
      router.replace('/sitter');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Screen title={exists ? 'My settings' : 'Your babysitter profile'}>
      {!exists && <P muted>For babysitters 18 and older. Jobs come to you, and your pay goes straight to your own bank account.</P>}
      <Field label="Your full name (as on your ID)" value={name} onChangeText={setName} autoComplete="name" />
      <Stepper label="Age" value={age} onChange={setAge} min={18} max={40} />
      <Field label="Your phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
      <Choice<Channel> label="How do you want job alerts?" value={channel} onChange={setChannel} options={[
        { value: 'app', label: 'In the app' }, { value: 'text', label: 'Text message' }, { value: 'call', label: 'Phone call' },
      ]} />
      <Field label="Home address" hint="Used to find jobs within walking distance. Families never see it." value={address} onChangeText={setAddress} />
      <Select label="Neighborhood" value={neighborhood} onChange={setNeighborhood} groups={NEIGHBORHOOD_GROUPS} />
      <Choice<number> label="How far will you walk?" value={maxWalk} onChange={setMaxWalk} options={[5, 10, 15, 20, 30].map((m) => ({ value: m, label: `${m} min` }))} />
      <Stepper label="Lowest pay you’ll take" value={minRate} onChange={setMinRate} min={0} max={50} format={(v) => `$${v}/h`} />
      <MultiChoice label="Days you can babysit" options={WEEKDAYS} value={days} onChange={setDays} />

      <Card tone={idSent ? 'ok' : 'lamp'}>
        <Row><P style={{ fontWeight: '700' }}>Photo ID</P>{idSent && <Pill text="✓ Sent" tone="ok" />}</Row>
        <P muted>Driver’s license, passport or state ID, showing your name and birth date. Only Babysitter.com staff can see it, never families.</P>
        <Button kind={idSent ? 'ghost' : 'dark'} title={idSent ? 'Replace photo' : 'Add photo of my ID'} onPress={pickId} busy={uploading} />
      </Card>

      {exists && (status === 'approved' || status === 'paused') && (
        <Choice label="Job alerts" value={status} onChange={setStatus} options={[{ value: 'approved', label: 'On' }, { value: 'paused', label: 'Paused' }]} />
      )}

      {!exists && (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agree }} onPress={() => setAgree(!agree)}
          style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: agree ? colors.ok : colors.line, backgroundColor: agree ? colors.ok : colors.panel, alignItems: 'center', justifyContent: 'center' }}>
            {agree ? <Text style={{ color: '#fff', fontWeight: '800' }}>✓</Text> : null}
          </View>
          <Text style={{ flex: 1, color: colors.text, lineHeight: 22, fontFamily: fonts.semi, fontSize: 15 }}>I am 18 or older, the ID is mine, and I agree to the terms of use.</Text>
        </Pressable>
      )}
      <ErrorText text={error} />
      <Button title={exists ? 'Save' : 'Send for approval'} onPress={save} busy={busy} />
    </Screen>
  );
}
