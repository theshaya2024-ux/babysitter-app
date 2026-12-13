/** To check: new families (with both ID photos) and new girls. Nothing goes live until approved here. */
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref } from 'firebase/storage';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';

import { db, functions, storage } from '@/lib/firebase';
import { errorText } from '@/lib/session';
import { Btn, Empty, ErrorText, Field, Page, Panel, Pill, Row, Txt } from '@/ui/kit';
import { c } from '@/ui/theme';

interface Family { id: string; husbandName: string; wifeName: string; familyName?: string; phone: string; email?: string; address: string; neighborhood: string }
interface Girl { id: string; firstName: string; age: number; phone: string; channel: string; neighborhood?: string; maxWalkMinutes: number; minRateCents: number }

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
  async function review(approve: boolean) {
    setBusy(approve ? 'yes' : 'no');
    try { await httpsCallable(functions, 'reviewSitter')({ sitterId: g.id, approve }); } catch (e) { onError(errorText(e)); setBusy(null); }
  }
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingTop: 12, gap: 8 }}>
      <Row>
        <Txt bold size={17}>{g.firstName}, {g.age}</Txt>
        <Pill text={{ text: 'Texts', call: 'Phone calls', app: 'App' }[g.channel] ?? g.channel} />
      </Row>
      <Txt muted>{g.neighborhood ?? ''} · {g.phone || 'no phone'} · walks up to {g.maxWalkMinutes} min · from ${Math.round(g.minRateCents / 100)}/hour</Txt>
      <Row style={{ justifyContent: 'flex-start' }}>
        <Btn kind="ok" small title="Approve" onPress={() => review(true)} busy={busy === 'yes'} />
        <Btn kind="ghost" small title="Don’t approve" onPress={() => review(false)} busy={busy === 'no'} />
      </Row>
    </View>
  );
}
