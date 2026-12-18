import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { db, storage } from '@/lib/firebase';
import { LANGUAGE_OPTIONS, NEIGHBORHOOD_GROUPS, NEIGHBORHOOD_NAMES, TIME_OPTIONS, WEEKDAYS } from '@/lib/format';
import { useTestMode } from '@/lib/config';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, Choice, ErrorText, Field, Loading, MultiChoice, P, Pill, Row, Screen, Section, Select, Stepper } from '@/ui/kit';
import { FeeInfo } from '@/ui/fee-info';
import { StartOverDialog } from '@/ui/start-over';
import { TestBanner } from '@/ui/test-banner';
import { colors, fonts, radius } from '@/ui/theme';

type Channel = 'text' | 'call' | 'app';

/**
 * A babysitter 18 or older signs herself up: no parent needed. She sends a photo ID
 * (only the admin can see it), and gets jobs and pay herself once approved.
 * Her account doc lives in "parents" (she is her own account holder) and her babysitter
 * card in "sitters", with selfManaged: true.
 */
export default function SitterProfile() {
  const { user } = useSession();
  const test = useTestMode();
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
  const [languages, setLanguages] = useState<string[]>([]);
  const [times, setTimes] = useState<string[]>([]);
  const [idSent, setIdSent] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [startOver, setStartOver] = useState(false);

  useEffect(() => {
    if (!user) return;
    // Each part loads on its own, so one missing part never blanks the whole form.
    const read = (col: string) => getDoc(doc(db, col, user.uid)).then((d) => d.data()).catch(() => undefined);
    Promise.all([read('parents'), read('sitters'), read('users')]).then(([pd, sd, ud]) => {
      setName(pd?.name ?? ud?.name ?? '');
      if (pd) { setPhone(pd.phone ?? ''); setAddress(pd.address ?? ''); setNeighborhood(pd.neighborhood ?? NEIGHBORHOOD_NAMES[0]); }
      if (sd) {
        setExists(true); setAgree(true); setStatus(sd.status); setAge(sd.age); setChannel(sd.channel); setMaxWalk(sd.maxWalkMinutes);
        setMinRate(Math.round(sd.minRateCents / 100)); setDays(sd.days ?? []); setLanguages(sd.languages ?? []); setTimes(sd.times ?? []); setIdSent(Boolean(sd.idUploaded));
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
    if (age < 18) { setError('You must be 18 or older. Under 18, a parent signs you up.'); return; }
    if (!idSent && !test) { setError('Add a photo of your ID (driver’s license, passport or state ID).'); return; }
    if (!agree) { setError('Please confirm the box at the bottom.'); return; }
    if (!days.length) { setError('Pick at least one day.'); return; }
    if (!languages.length) { setError('Pick the languages you speak (English, Yiddish or both).'); return; }
    setBusy(true); setError(null);
    const first = name.trim().split(/\s+/)[0];
    const account = { name: name.trim(), phone: phone.trim(), email: user!.email ?? '', address: address.trim(), neighborhood, updatedAt: serverTimestamp() };
    const card = { firstName: first, age, phone: phone.trim(), channel, maxWalkMinutes: maxWalk, minRateCents: minRate * 100, days, languages, times, updatedAt: serverTimestamp() };
    try {
      const pRef = doc(db, 'parents', user!.uid);
      if ((await getDoc(pRef)).exists()) await updateDoc(pRef, account); else await setDoc(pRef, account);
      const sRef = doc(db, 'sitters', user!.uid);
      if (exists) await updateDoc(sRef, { ...card, status });
      else await setDoc(sRef, { ...card, parentId: user!.uid, selfManaged: true, idUploaded: idSent, status: 'pending', parentalConsent: true, createdAt: serverTimestamp() });
      if (exists) { setSaved(true); setDirty(false); } else router.replace('/sitter');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  /** Wrap a setter so any change hides the old "Saved" message. */
  function ch<T>(set: (v: T) => void) { return (v: T) => { set(v); setSaved(false); setDirty(true); }; }
  const on = status === 'approved';
  const dayNames = WEEKDAYS.filter((d) => days.includes(d.value)).map((d) => d.label);

  return (
    <Screen title={exists ? 'My settings' : 'Your babysitter profile'} subtitle={exists ? 'Your availability, pay and walking distance.' : undefined}
      onBack={exists ? undefined : () => setStartOver(true)} onHome={exists ? undefined : () => setStartOver(true)}>
      {!exists && <P muted>For babysitters 18 and older. Jobs come to you, and your pay goes straight to your own bank account.</P>}

      {exists && (status === 'approved' || status === 'paused') && (
        <Section title="Job alerts">
          <Card accent={on ? 'green' : 'gold'}>
            <View style={st.row}>
              <View style={[st.icon, on ? st.iconOn : st.iconOff]}><Text style={[st.iconText, { color: on ? colors.ok : colors.honeyDeep }]}>{on ? '●' : 'Ⅱ'}</Text></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.big}>{on ? 'You’re getting new jobs' : 'New jobs are paused'}</Text>
                <Text style={st.small}>{on ? 'Pause any time, for example when you’re away.' : 'Jobs you already took stay booked. Turn alerts on when you’re back.'}</Text>
              </View>
            </View>
            <Choice label="Job alerts" value={status} onChange={ch(setStatus)} options={[{ value: 'approved', label: 'On' }, { value: 'paused', label: 'Paused' }]} />
          </Card>
        </Section>
      )}

      <Section title="Availability">
        <Card>
          <Text style={st.q}>Which days can you babysit?</Text>
          <View style={st.days}>
            {WEEKDAYS.map((d) => {
              const sel = days.includes(d.value);
              return (
                <Pressable key={d.value} accessibilityRole="checkbox" accessibilityLabel={d.label} accessibilityState={{ checked: sel }}
                  onPress={() => ch(setDays)(sel ? days.filter((v) => v !== d.value) : [...days, d.value].sort())}
                  style={({ pressed }) => [st.day, sel && st.dayOn, pressed && !sel && st.dayPressed]}>
                  <Text style={[st.dayText, sel && { color: '#fff' }]}>{d.label}</Text>
                  <Text style={[st.dayMark, sel && { color: colors.gold }]}>{sel ? '✓' : '–'}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={st.quick}>
            <Button kind="outline" title="Every day" onPress={() => ch(setDays)([0, 1, 2, 3, 4, 5, 6])} />
            <Button kind="outline" title="Sun–Thu" onPress={() => ch(setDays)([0, 1, 2, 3, 4])} />
            <Button kind="ghost" title="Clear" onPress={() => ch(setDays)([])} />
          </View>
          <Text style={[st.small, !days.length && { color: colors.bad, fontFamily: fonts.semi }]}>
            {days.length === 7 ? 'You get job offers every day of the week.' : days.length ? `You get job offers on: ${dayNames.join(', ')}.` : 'Pick at least one day, or you won’t get any jobs.'}
          </Text>
          <Text style={st.note}>Not free on a day you picked? Just tap “Skip” on that job offer. Going away? Pause job alerts above.</Text>
        </Card>
      </Section>

      <Section title="Walking distance">
        <Card>
          <Text style={st.q}>How far will you walk to a job?</Text>
          <View style={st.walks}>
            {[5, 10, 15, 20, 30].map((m) => {
              const sel = m === maxWalk;
              return (
                <Pressable key={m} accessibilityRole="button" accessibilityLabel={`${m} min`} accessibilityState={{ selected: sel }} onPress={() => ch(setMaxWalk)(m)}
                  style={({ pressed }) => [st.walk, sel && st.dayOn, pressed && !sel && st.dayPressed]}>
                  <Text style={[st.walkNum, sel && { color: '#fff' }]}>{m}</Text>
                  <Text style={[st.walkUnit, sel && { color: 'rgba(255,255,255,0.85)' }]}>min</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={st.small}>You only get jobs up to a {maxWalk}-minute walk from home.</Text>
        </Card>
      </Section>

      <Section title="Pay">
        <Card>
          <Stepper label="Lowest pay you’ll take" value={minRate} onChange={ch(setMinRate)} min={0} max={50} format={(v) => `$${v}/h`} />
          <Text style={st.small}>{minRate === 0 ? 'You see jobs at any pay.' : `You only see jobs that pay $${minRate} an hour or more.`}</Text>
        </Card>
      </Section>

      <FeeInfo who="you" />

      <Section title="Languages">
        <Card>
          <MultiChoice label="Which times of day can you babysit?" options={TIME_OPTIONS} value={times} onChange={ch(setTimes)} />
          <Text style={st.small}>{times.length ? `You get jobs in the ${times.join(', ')}.` : 'None picked: you get jobs at any time of day.'}</Text>
          <MultiChoice label="Which languages do you speak?" options={LANGUAGE_OPTIONS} value={languages} onChange={ch(setLanguages)} />
          <Text style={st.small}>{languages.length ? `You speak ${languages.join(' and ')}.` : 'Pick one or both.'}</Text>
        </Card>
      </Section>

      <Section title="About you">
        <Card>
          <Field label="Your full name (as on your ID)" value={name} onChangeText={ch(setName)} autoComplete="name" />
          <Stepper label="Age" value={age} onChange={ch(setAge)} min={18} max={40} />
          <Field label="Your phone" value={phone} onChangeText={ch(setPhone)} keyboardType="phone-pad" autoComplete="tel" />
          <Choice<Channel> label="How do you want job alerts?" value={channel} onChange={ch(setChannel)} options={[
            { value: 'app', label: 'In the app' }, { value: 'text', label: 'Text message' }, { value: 'call', label: 'Phone call' },
          ]} />
          <Field label="Home address" hint="Used to find jobs within walking distance. Families never see it." value={address} onChangeText={ch(setAddress)} />
          <Select label="Neighborhood" value={neighborhood} onChange={ch(setNeighborhood)} groups={NEIGHBORHOOD_GROUPS} />
        </Card>
      </Section>

      {test ? <TestBanner text="We’re testing the app, so no photo ID is needed right now." /> : <Card tone={idSent ? 'ok' : 'lamp'}>
        <Row><P style={{ fontWeight: '700' }}>Photo ID</P>{idSent && <Pill text="✓ Sent" tone="ok" />}</Row>
        <P muted>Driver’s license, passport or state ID, showing your name and birth date. Only Babysitkinder.com staff can see it, never families.</P>
        <Button kind={idSent ? 'ghost' : 'dark'} title={idSent ? 'Replace photo' : 'Add photo of my ID'} onPress={pickId} busy={uploading} />
      </Card>}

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
      {saved && (
        <Card tone="ok" accent="green">
          <Text style={st.big}>✓ Saved</Text>
          <Text style={st.small}>Your changes are saved. New job offers will follow them.</Text>
          <Button kind="outline" title="Back to my jobs" onPress={() => router.replace('/sitter')} />
        </Card>
      )}
      <Button size="lg" title={exists ? (dirty ? 'Save changes' : 'Save') : 'Send for approval'} onPress={save} busy={busy} />
      {!exists && <Button kind="ghost" title="Start over" onPress={() => setStartOver(true)} />}
      <StartOverDialog open={startOver} onClose={() => setStartOver(false)} />
    </Screen>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  iconOn: { backgroundColor: colors.okSoft },
  iconOff: { backgroundColor: colors.goldSoft },
  iconText: { fontSize: 16, fontFamily: fonts.bold },
  big: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted },
  note: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.muted, backgroundColor: colors.panelAlt, borderRadius: radius.md, padding: 10 },
  q: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panelAlt, gap: 2 },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayPressed: { borderColor: colors.gold },
  dayText: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
  dayMark: { fontFamily: fonts.bold, fontSize: 13, color: colors.faint },
  quick: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  walks: { flexDirection: 'row', gap: 8 },
  walk: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panelAlt },
  walkNum: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: colors.text },
  walkUnit: { fontFamily: fonts.semi, fontSize: 12, color: colors.muted },
});
