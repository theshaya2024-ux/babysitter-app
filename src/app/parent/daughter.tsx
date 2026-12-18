import { router, useLocalSearchParams } from 'expo-router';
import { addDoc, collection, deleteDoc, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { db } from '@/lib/firebase';
import { LANGUAGE_OPTIONS, TIME_OPTIONS, WEEKDAYS } from '@/lib/format';
import { FeeInfo } from '@/ui/fee-info';
import { StartOverDialog } from '@/ui/start-over';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, Choice, ErrorText, Field, Loading, MultiChoice, P, Screen, Stepper } from '@/ui/kit';
import { colors, fonts } from '@/ui/theme';

type Channel = 'text' | 'call' | 'app';

/** Add or edit one daughter. New daughters wait for admin approval before getting jobs. */
export default function Daughter() {
  const { id, first } = useLocalSearchParams<{ id?: string; first?: string }>();
  const { user } = useSession();
  const [loaded, setLoaded] = useState(!id);
  const [status, setStatus] = useState('pending');
  const [firstName, setFirstName] = useState('');
  const [age, setAge] = useState(15);
  const [phone, setPhone] = useState('');
  const [channel, setChannel] = useState<Channel>('text');
  const [maxWalk, setMaxWalk] = useState(10);
  const [minRate, setMinRate] = useState(12);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [languages, setLanguages] = useState<string[]>([]);
  const [times, setTimes] = useState<string[]>([]);
  const [consent, setConsent] = useState(Boolean(id));
  const [busy, setBusy] = useState(false);
  const [startOver, setStartOver] = useState(false);
  // Right after sign-up there is no page to go back to: offer to start over instead.
  const canStartOver = Boolean(first) && !id && !router.canGoBack();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    getDoc(doc(db, 'sitters', id)).then((s) => {
      const d = s.data();
      if (d) {
        setStatus(d.status); setFirstName(d.firstName); setAge(d.age); setPhone(d.phone); setChannel(d.channel);
        setMaxWalk(d.maxWalkMinutes); setMinRate(Math.round(d.minRateCents / 100)); setDays(d.days ?? []); setLanguages(d.languages ?? []); setTimes(d.times ?? []);
      }
      setLoaded(true);
    }).catch((e) => { setError(errorText(e)); setLoaded(true); });
  }, [id]);

  if (!user) return <Screen><P>Please sign in.</P></Screen>;
  if (!loaded) return <Screen><Loading /></Screen>;

  async function save() {
    if (!firstName.trim()) { setError('Type her first name.'); return; }
    if (channel !== 'app' && phone.replace(/\D/g, '').length < 10) { setError('Type the phone number where she gets texts or calls.'); return; }
    if (!consent) { setError('Please confirm you are her parent and agree.'); return; }
    if (!days.length) { setError('Pick at least one day.'); return; }
    if (!languages.length) { setError('Pick the languages she speaks (English, Yiddish or both).'); return; }
    setBusy(true); setError(null);
    const data = {
      firstName: firstName.trim(), age, phone: phone.trim(), channel, maxWalkMinutes: maxWalk,
      minRateCents: minRate * 100, days, languages, times, updatedAt: serverTimestamp(),
    };
    try {
      if (id) await updateDoc(doc(db, 'sitters', id), { ...data, status });
      else await addDoc(collection(db, 'sitters'), { ...data, parentId: user!.uid, status: 'pending', parentalConsent: true, createdAt: serverTimestamp() });
      router.replace('/parent');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  async function remove() {
    if (!id) return;
    setBusy(true);
    try { await deleteDoc(doc(db, 'sitters', id)); router.replace('/parent'); }
    catch (e) { setError(errorText(e)); setBusy(false); }
  }

  return (
    <Screen title={id ? firstName || 'Daughter' : first ? 'Add your first daughter' : 'Add a daughter'}
      onBack={canStartOver ? () => setStartOver(true) : undefined} onHome={canStartOver ? () => setStartOver(true) : undefined}>
      <Field label="Her first name" value={firstName} onChangeText={setFirstName} />
      <Stepper label="Age" value={age} onChange={setAge} min={14} max={25} />
      <Choice<Channel> label="How should she get job alerts?" value={channel} onChange={setChannel} options={[
        { value: 'text', label: 'Text message' }, { value: 'call', label: 'Phone call' }, { value: 'app', label: 'App (smartphone)' },
      ]} />
      <Field label={channel === 'app' ? 'Her phone (optional)' : 'Her phone number'} hint="Can be the house phone or yours." value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Choice<number> label="How far can she walk?" value={maxWalk} onChange={setMaxWalk} options={[5, 10, 15, 20, 30].map((m) => ({ value: m, label: `${m} min` }))} />
      <Stepper label="Lowest pay she’ll take" value={minRate} onChange={setMinRate} min={0} max={50} format={(v) => `$${v}/h`} />
      <MultiChoice label="Days she can babysit" options={WEEKDAYS} value={days} onChange={setDays} />
      <MultiChoice label="Times of day she can babysit (none picked = any time)" options={TIME_OPTIONS} value={times} onChange={setTimes} />
      <MultiChoice label="Languages she speaks" options={LANGUAGE_OPTIONS} value={languages} onChange={setLanguages} />
      <FeeInfo who="her" />

      {id && (status === 'approved' || status === 'paused') && (
        <Choice label="Job alerts" value={status} onChange={setStatus} options={[{ value: 'approved', label: 'On' }, { value: 'paused', label: 'Paused' }]} />
      )}
      {id && status === 'pending' && <Card tone="lamp"><P>Waiting for approval. She’ll start getting jobs once we approve her.</P></Card>}

      {!id && (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent(!consent)}
          style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: consent ? colors.ok : colors.line, backgroundColor: consent ? colors.ok : colors.panel, alignItems: 'center', justifyContent: 'center' }}>
            {consent ? <Text style={{ color: '#fff', fontWeight: '800' }}>✓</Text> : null}
          </View>
          <Text style={{ flex: 1, color: colors.text, lineHeight: 22, fontFamily: fonts.semi, fontSize: 15 }}>I am her parent. I agree that she may babysit through Babysitkinder.com, that I get her job updates, and that her pay goes to my bank account.</Text>
        </Pressable>
      )}

      <ErrorText text={error} />
      <Button title={id ? 'Save' : 'Add her'} onPress={save} busy={busy} />
      {canStartOver && <Button kind="ghost" title="Start over" onPress={() => setStartOver(true)} />}
      <StartOverDialog open={startOver} onClose={() => setStartOver(false)} />
      {id && (confirmDelete ? (
        <Card tone="bad"><P>Remove {firstName}? She won’t get any more jobs.</P>
          <Button kind="danger" title="Yes, remove" onPress={remove} busy={busy} />
          <Button kind="ghost" title="Keep her" onPress={() => setConfirmDelete(false)} />
        </Card>
      ) : <Button kind="ghost" title="Remove" onPress={() => setConfirmDelete(true)} />)}
    </Screen>
  );
}
