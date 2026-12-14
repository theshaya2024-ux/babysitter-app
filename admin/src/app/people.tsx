/** Everyone signed up: families, girls and their fathers. Search by name, phone or area. */
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { errorText } from '@/lib/session';
import { Btn, Empty, ErrorText, Field, Page, Panel, Pill, Row, Tabs, Txt } from '@/ui/kit';
import { c } from '@/ui/theme';

type Kind = 'families' | 'sitters' | 'parents';
type Doc = { id: string } & Record<string, unknown>;
const STATUS: Record<string, { text: string; tone: 'ok' | 'warn' | 'bad' | 'muted' }> = {
  verified: { text: 'Approved', tone: 'ok' }, approved: { text: 'Approved', tone: 'ok' }, pending: { text: 'To check', tone: 'warn' },
  incomplete: { text: 'Not finished', tone: 'muted' }, rejected: { text: 'Not approved', tone: 'bad' }, blocked: { text: 'Blocked', tone: 'bad' },
  paused: { text: 'Paused', tone: 'muted' },
};
const CHANNEL: Record<string, string> = { text: 'texts', call: 'phone calls', app: 'app' };

function line(kind: Kind, r: Doc): string {
  if (kind === 'families') return `${r.neighborhood} · ${r.address} · ${r.phone} · ${Number(r.freeBookingsUsed ?? 0)} of 2 free bookings used`;
  if (kind === 'sitters') return `${r.neighborhood ?? ''} · ${r.phone || 'no phone'} · ${CHANNEL[String(r.channel)] ?? ''} · walks ${r.maxWalkMinutes} min · from $${Math.round(Number(r.minRateCents) / 100)}/h${Array.isArray(r.languages) && r.languages.length ? ` · speaks ${r.languages.join(', ')}` : ''}`;
  return `${r.neighborhood} · ${r.address} · ${r.phone}${r.email ? ` · ${r.email}` : ''}`;
}
function name(kind: Kind, r: Doc): string {
  if (kind === 'families') return `${r.husbandName} & ${r.wifeName}`;
  if (kind === 'sitters') return `${r.firstName}, ${r.age}`;
  return String(r.name);
}

export default function People() {
  const [kind, setKind] = useState<Kind>('families');
  const [rows, setRows] = useState<Doc[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null); // row waiting for "Yes, delete"
  const [deleting, setDeleting] = useState<string | null>(null);
  useEffect(() => {
    const field = kind === 'families' ? 'husbandName' : kind === 'sitters' ? 'firstName' : 'name';
    return onSnapshot(query(collection(db, kind), orderBy(field), limit(500)),
      (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => setError(errorText(e)));
  }, [kind]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(q)));
  }, [rows, search]);

  async function setGirl(id: string, approve: boolean) {
    try { await httpsCallable(functions, 'reviewSitter')({ sitterId: id, approve }); } catch (e) { setError(errorText(e)); }
  }

  /** Families and fathers: delete the whole account. Girls: delete her card (or her account if she signed up herself). */
  async function remove(r: Doc) {
    setDeleting(r.id); setError(null); setInfo(null);
    try {
      await httpsCallable(functions, 'adminDeleteAccount')(kind === 'sitters' ? { sitterId: r.id } : { uid: r.id });
      setInfo(`${name(kind, r)} was deleted.`); setConfirm(null);
    } catch (e) { setError(errorText(e)); } finally { setDeleting(null); }
  }

  return (
    <Page title="People" right={<Tabs value={kind} onChange={(k) => { setKind(k); setSearch(''); }} options={[
      { value: 'families', label: 'Families' }, { value: 'sitters', label: 'Girls' }, { value: 'parents', label: 'Fathers' },
    ]} />}>
      <Field label="Search" placeholder="Name, phone or neighborhood" value={search} onChangeText={setSearch} />
      <ErrorText text={error} />
      {info ? <Txt bold color={c.teal}>✓ {info}</Txt> : null}
      <Panel title={`${shown.length} ${kind === 'families' ? 'families' : kind === 'sitters' ? 'girls' : 'fathers'}`}>
        {shown.length === 0 ? <Empty text="Nobody found." /> : shown.map((r) => {
          const st = STATUS[String(r.status)];
          return (
            <View key={r.id} style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingVertical: 11, gap: 3 }}>
              <Row>
                <Txt bold>{name(kind, r)}</Txt>
                {st ? <Pill text={st.text} tone={st.tone} /> : null}
              </Row>
              <Txt muted size={14}>{line(kind, r)}</Txt>
              <Row style={{ justifyContent: 'flex-start', marginTop: 4, gap: 8, flexWrap: 'wrap' }}>
                {kind === 'sitters' && r.status !== 'pending' ? (
                  r.status === 'approved' || r.status === 'paused'
                    ? <Btn small kind="ghost" title="Block" onPress={() => setGirl(r.id, false)} />
                    : <Btn small kind="ok" title="Approve" onPress={() => setGirl(r.id, true)} />
                ) : null}
                {confirm === r.id ? (
                  <>
                    <Txt size={14} bold color={c.bad}>Delete {name(kind, r)} forever?</Txt>
                    <Btn small kind="danger" title="Yes, delete" onPress={() => remove(r)} busy={deleting === r.id} />
                    <Btn small kind="ghost" title="No" onPress={() => setConfirm(null)} />
                  </>
                ) : <Btn small kind="ghost" title="Delete" onPress={() => { setConfirm(r.id); setInfo(null); }} />}
              </Row>
            </View>
          );
        })}
      </Panel>
    </Page>
  );
}
