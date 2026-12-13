import { Redirect } from 'expo-router';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref } from 'firebase/storage';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';

import { db, functions, storage } from '@/lib/firebase';
import { dateLabel, dollars, JOB_STATUS, timeLabel } from '@/lib/format';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, Choice, ErrorText, Field, H1, H2, P, Pill, Row, Screen } from '@/ui/kit';

type Tab = 'families' | 'sitters' | 'jobs' | 'messages';
interface Family { id: string; husbandName: string; wifeName: string; familyName?: string; phone: string; address: string; neighborhood: string }
interface Sitter { id: string; firstName: string; age: number; phone: string; channel: string; neighborhood?: string; parentId: string }
interface Job { id: string; familyName: string; date: string; startTime: string; hours: number; status: string; sitterName?: string; familyTotalCents: number; feeTotalCents: number; offersSent: number }
interface Msg { id: string; type: string; status: string; message: string; to: { phone: string; channel: string }; createdAt: string; lastError?: string }

/** Admin: check IDs, approve girls, watch bookings and the messages going to the phone/text company. */
export default function Admin() {
  const { user, isAdmin, loading } = useSession();
  const [tab, setTab] = useState<Tab>('families');
  const [families, setFamilies] = useState<Family[]>([]);
  const [sitters, setSitters] = useState<Sitter[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    const subs = [
      onSnapshot(query(collection(db, 'families'), where('status', '==', 'pending')), (s) => setFamilies(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Family, 'id'>) })))),
      onSnapshot(query(collection(db, 'sitters'), where('status', '==', 'pending')), (s) => setSitters(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Sitter, 'id'>) })))),
      onSnapshot(query(collection(db, 'jobs'), orderBy('startAt', 'desc'), limit(50)), (s) => setJobs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Job, 'id'>) })))),
      onSnapshot(query(collection(db, 'outbox'), orderBy('createdAt', 'desc'), limit(50)), (s) => setMsgs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Msg, 'id'>) })))),
    ];
    return () => subs.forEach((u) => u());
  }, [isAdmin]);

  if (loading) return null;
  if (!user || !isAdmin) return <Redirect href="/" />;

  const fees = jobs.filter((j) => j.status === 'completed').reduce((t, j) => t + (j.feeTotalCents ?? 0), 0);

  return (
    <Screen>
      <H1>Admin</H1>
      <Row>
        <Card style={{ flex: 1 }}><P muted>To check</P><H2>{families.length + sitters.length}</H2></Card>
        <Card style={{ flex: 1 }}><P muted>Recent bookings</P><H2>{jobs.length}</H2></Card>
        <Card style={{ flex: 1 }}><P muted>Your fees</P><H2>{dollars(fees)}</H2></Card>
      </Row>
      <Choice<Tab> value={tab} onChange={setTab} options={[
        { value: 'families', label: `Families (${families.length})` }, { value: 'sitters', label: `Girls (${sitters.length})` },
        { value: 'jobs', label: 'Bookings' }, { value: 'messages', label: 'Texts & calls' },
      ]} />
      <ErrorText text={error} />

      {tab === 'families' && (families.length === 0 ? <P muted>No families waiting.</P> : families.map((f) => <FamilyReview key={f.id} f={f} onError={setError} />))}
      {tab === 'sitters' && (sitters.length === 0 ? <P muted>No girls waiting.</P> : sitters.map((s) => (
        <Card key={s.id}>
          <Row><P style={{ fontWeight: '700' }}>{s.firstName}, {s.age}</P><Pill text={s.channel} /></Row>
          <P muted>{s.phone} · {s.neighborhood ?? ''}</P>
          <Row>
            <Button kind="ghost" title="Don’t approve" onPress={() => httpsCallable(functions, 'reviewSitter')({ sitterId: s.id, approve: false }).catch((e) => setError(errorText(e)))} />
            <Button title="Approve" onPress={() => httpsCallable(functions, 'reviewSitter')({ sitterId: s.id, approve: true }).catch((e) => setError(errorText(e)))} />
          </Row>
        </Card>
      )))}
      {tab === 'jobs' && jobs.map((j) => {
        const st = JOB_STATUS[j.status] ?? { text: j.status, tone: 'muted' as const };
        return (
          <Card key={j.id}>
            <Row><P style={{ fontWeight: '700' }}>{j.familyName}</P><Pill text={st.text} tone={st.tone} /></Row>
            <P muted>{dateLabel(j.date)} {timeLabel(j.startTime)} · {j.hours}h · {dollars(j.familyTotalCents)} · fee {dollars(j.feeTotalCents)} · {j.sitterName ?? `${j.offersSent} offers sent`}</P>
          </Card>
        );
      })}
      {tab === 'messages' && (msgs.length === 0 ? <P muted>No messages yet.</P> : msgs.map((m) => (
        <Card key={m.id} tone={m.status === 'failed' ? 'bad' : undefined}>
          <Row><P style={{ fontWeight: '700' }}>{m.type.replace('_', ' ')} → {m.to.phone} ({m.to.channel})</P><Pill text={m.status === 'not_configured' ? 'phone company not connected' : m.status} tone={m.status === 'sent' ? 'ok' : m.status === 'failed' ? 'bad' : 'lamp'} /></Row>
          <P muted>{m.message}</P>
          {m.lastError ? <P style={{ color: '#b3261e' }}>{m.lastError}</P> : null}
        </Card>
      )))}
    </Screen>
  );
}

function FamilyReview({ f, onError }: { f: Family; onError: (s: string) => void }) {
  const [urls, setUrls] = useState<{ husband?: string; wife?: string }>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    (['husband', 'wife'] as const).forEach((who) =>
      getDownloadURL(ref(storage, `ids/${f.id}/${who}.jpg`)).then((u) => setUrls((p) => ({ ...p, [who]: u }))).catch(() => {}));
  }, [f.id]);
  async function review(approve: boolean) {
    setBusy(true);
    try { await httpsCallable(functions, 'reviewFamily')({ familyId: f.id, approve, note }); } catch (e) { onError(errorText(e)); setBusy(false); }
  }
  return (
    <Card tone="lamp">
      <H2>{f.familyName ? `${f.familyName} family` : `${f.husbandName} & ${f.wifeName}`}</H2>
      <P>{f.husbandName} · {f.wifeName}</P>
      <P muted>{f.address} · {f.neighborhood} · {f.phone}</P>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['husband', 'wife'] as const).map((who) => (
          <View key={who} style={{ flex: 1, gap: 4 }}>
            <P muted>{who === 'husband' ? 'Husband ID' : 'Wife ID'}</P>
            {urls[who] ? <Image source={{ uri: urls[who] }} style={{ width: '100%', aspectRatio: 1.6, borderRadius: 8, backgroundColor: '#ddd' }} resizeMode="contain" /> : <P muted>Loading…</P>}
          </View>
        ))}
      </View>
      <P muted>Check: the names match, the photos are clear, the address matches.</P>
      <Field label="Note to the family if not approved (optional)" value={note} onChangeText={setNote} />
      <Row>
        <Button kind="ghost" title="Don’t approve" onPress={() => review(false)} busy={busy} />
        <Button title="Approve" onPress={() => review(true)} busy={busy} />
      </Row>
    </Card>
  );
}
