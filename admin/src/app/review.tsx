/** To check: payment problems, new families (with both ID photos) and new girls. Nothing goes live until approved here. */
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref } from 'firebase/storage';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';

import { db, functions, storage } from '@/lib/firebase';
import { errorText } from '@/lib/session';
import { dollars, shortDate } from '@/lib/format';
import { useProblems } from '@/lib/problems';
import { Btn, Empty, ErrorText, Field, Page, Panel, Pill, Row, Txt } from '@/ui/kit';
import { c } from '@/ui/theme';

interface Family { id: string; husbandName: string; wifeName: string; familyName?: string; phone: string; email?: string; address: string; neighborhood: string }
interface Girl { id: string; firstName: string; age: number; phone: string; channel: string; neighborhood?: string; maxWalkMinutes: number; minRateCents: number; selfManaged?: boolean; parentId: string; languages?: string[] }

export default function Review() {
  const [families, setFamilies] = useState<Family[]>([]);
  const [girls, setGirls] = useState<Girl[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const a = onSnapshot(query(collection(db, 'families'), where('status', '==', 'pending')), (q) => setFamilies(q.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Family, 'id'>) }))));
    const b = onSnapshot(query(collection(db, 'sitters'), where('status', '==', 'pending')), (q) => setGirls(q.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Girl, 'id'>) }))));
    return () => { a(); b(); };
  }, []);

  return (
    <Page title="To check">
      <ErrorText text={error} />
      <Problems onError={setError} />
      <Panel title={`Families (${families.length})`}>
        {families.length === 0 ? <Empty text="No families waiting. All caught up." /> : families.map((f) => <FamilyCheck key={f.id} f={f} onError={setError} />)}
      </Panel>
      <Panel title={`Girls (${girls.length})`}>
        {girls.length === 0 ? <Empty text="No girls waiting." /> : girls.map((g) => <GirlCheck key={g.id} g={g} onError={setError} />)}
      </Panel>
    </Page>
  );
}

function FamilyCheck({ f, onError }: { f: Family; onError: (s: string) => void }) {
  const [urls, setUrls] = useState<{ husband?: string; wife?: string }>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    (['husband', 'wife'] as const).forEach((who) =>
      getDownloadURL(ref(storage, `ids/${f.id}/${who}.jpg`)).then((u) => setUrls((p) => ({ ...p, [who]: u }))).catch(() => setUrls((p) => ({ ...p, [who]: '' }))));
  }, [f.id]);
  async function review(approve: boolean) {
    setBusy(approve ? 'yes' : 'no');
    try { await httpsCallable(functions, 'reviewFamily')({ familyId: f.id, approve, note }); } catch (e) { onError(errorText(e)); setBusy(null); }
  }
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingTop: 14, gap: 10 }}>
      <Row>
        <Txt bold size={17}>{f.familyName ? `${f.familyName} family` : `${f.husbandName} & ${f.wifeName}`}</Txt>
        <Pill text={f.neighborhood} tone="warn" />
      </Row>
      <Txt muted>{f.husbandName} · {f.wifeName} · {f.address} · {f.phone}{f.email ? ` · ${f.email}` : ''}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {(['husband', 'wife'] as const).map((who) => (
          <View key={who} style={{ flexGrow: 1, flexBasis: 240, maxWidth: 420, gap: 6 }}>
            <Txt size={13} muted>{who === 'husband' ? 'Husband’s ID' : 'Wife’s ID'}</Txt>
            {urls[who] ? <Image source={{ uri: urls[who] }} style={{ width: '100%', aspectRatio: 1.6, borderRadius: 10, backgroundColor: c.soft }} resizeMode="contain" />
              : <View style={{ aspectRatio: 1.6, borderRadius: 10, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><Txt muted>{urls[who] === '' ? 'Missing' : 'Loading…'}</Txt></View>}
          </View>
        ))}
      </View>
      <Txt size={13} muted>Check that the names match, the photos are clear and the address is real.</Txt>
      <Field label="Note to the family if you don’t approve (optional)" value={note} onChangeText={setNote} />
      <Row style={{ justifyContent: 'flex-start' }}>
        <Btn kind="ok" title="Approve" onPress={() => review(true)} busy={busy === 'yes'} />
        <Btn kind="ghost" title="Don’t approve" onPress={() => review(false)} busy={busy === 'no'} />
      </Row>
    </View>
  );
}

function GirlCheck({ g, onError }: { g: Girl; onError: (s: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [idUrl, setIdUrl] = useState<string | null | undefined>(g.selfManaged ? undefined : null);
  const [fullName, setFullName] = useState('');
  useEffect(() => {
    if (!g.selfManaged) return;
    getDownloadURL(ref(storage, `ids/${g.parentId}/self.jpg`)).then(setIdUrl).catch(() => setIdUrl(''));
    getDoc(doc(db, 'parents', g.parentId)).then((p) => setFullName(p.data()?.name ?? '')).catch(() => undefined);
  }, [g.selfManaged, g.parentId]);
  async function review(approve: boolean) {
    setBusy(approve ? 'yes' : 'no');
    try { await httpsCallable(functions, 'reviewSitter')({ sitterId: g.id, approve }); } catch (e) { onError(errorText(e)); setBusy(null); }
  }
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingTop: 12, gap: 8 }}>
      <Row>
        <Txt bold size={17}>{fullName || g.firstName}, {g.age}</Txt>
        <Pill text={g.selfManaged ? '18+, signed up herself' : ({ text: 'Texts', call: 'Phone calls', app: 'App' }[g.channel] ?? g.channel)} tone={g.selfManaged ? 'warn' : undefined} />
      </Row>
      {g.selfManaged && (
        <View style={{ gap: 6, maxWidth: 420 }}>
          <Txt size={13} muted>Her photo ID: check the name matches and the birth date shows she is 18 or older.</Txt>
          {idUrl ? <Image source={{ uri: idUrl }} style={{ width: '100%', aspectRatio: 1.6, borderRadius: 10, backgroundColor: c.soft }} resizeMode="contain" />
            : <View style={{ aspectRatio: 1.6, borderRadius: 10, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><Txt muted>{idUrl === '' ? 'No ID photo. Don’t approve.' : 'Loading…'}</Txt></View>}
        </View>
      )}
      <Txt muted>{g.neighborhood ?? ''} · {g.phone || 'no phone'} · walks up to {g.maxWalkMinutes} min · from ${Math.round(g.minRateCents / 100)}/hour{g.languages?.length ? ` · speaks ${g.languages.join(', ')}` : ''}</Txt>
      <Row style={{ justifyContent: 'flex-start' }}>
        <Btn kind="ok" small title="Approve" onPress={() => review(true)} busy={busy === 'yes'} />
        <Btn kind="ghost" small title="Don’t approve" onPress={() => review(false)} busy={busy === 'no'} />
      </Row>
    </View>
  );
}

function Problems({ onError }: { onError: (s: string) => void }) {
  const jobs = useProblems();
  const [busy, setBusy] = useState<string | null>(null);
  if (jobs.length === 0) return null;
  async function resolve(jobId: string, action: 'charge' | 'release') {
    setBusy(jobId + action);
    try { await httpsCallable(functions, 'resolveJob')({ jobId, action }); } catch (e) { onError(errorText(e)); } finally { setBusy(null); }
  }
  return (
    <Panel title={`Problems (${jobs.length})`}>
      {jobs.map((j) => (
        <View key={j.id} style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingTop: 12, gap: 8 }}>
          <Row>
            <Txt bold size={17}>{j.familyName} · {shortDate(j.date)}</Txt>
            <Pill text={j.problem ? `Reported by ${j.problem.by === 'family' ? 'the family' : 'the father'}` : 'Card problem'} tone="warn" />
          </Row>
          {j.problem ? <Txt>“{j.problem.note}”</Txt> : <Txt muted>{j.payment?.error ?? j.payment?.status}</Txt>}
          <Txt muted size={14}>{j.sitterName ?? 'no girl'} · {dollars(j.familyTotalCents)} on hold. Card holds end after about 7 days, so decide soon.</Txt>
          <Row style={{ justifyContent: 'flex-start' }}>
            {j.payment?.status !== 'hold_failed' && <Btn kind="ok" small title={`Charge ${dollars(j.familyTotalCents)}`} onPress={() => resolve(j.id, 'charge')} busy={busy === j.id + 'charge'} />}
            <Btn kind="ghost" small title="Give the money back" onPress={() => resolve(j.id, 'release')} busy={busy === j.id + 'release'} />
          </Row>
        </View>
      ))}
    </Panel>
  );
}
