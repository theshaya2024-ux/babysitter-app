/** Everyone signed up: families, girls and their parents. Search by name, phone or area. */
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { errorText } from '@/lib/session';
import { Btn, Empty, ErrorText, Field, Page, Panel, Pill, Row, Tabs, Txt } from '@/ui/kit';
import { c } from '@/ui/theme';
import { Decision } from '@/ui/decision';
import { BookingHistory } from '@/ui/history';
import { VERIFY } from '@/lib/status';

type Kind = 'families' | 'sitters' | 'parents' | 'unfinished';
interface Unfinished { uid: string; email: string; name: string; role: string | null; createdAt: string; reason: string }
const ROLE: Record<string, string> = { family: 'Family', parent: 'Parent', sitter: 'Babysitter 18+' };

/** "3 days ago" style. */
function ago(iso: string): string {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}
type Doc = { id: string } & Record<string, unknown>;
const STATUS = VERIFY;
const CHANNEL: Record<string, string> = { text: 'texts', call: 'phone calls', app: 'app' };

function line(kind: Kind, r: Doc): string {
  if (kind === 'families') return `${r.neighborhood} · ${r.address} · ${r.phone}`;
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
  const [unfinished, setUnfinished] = useState<Unfinished[] | null>(null);
  const [open, setOpen] = useState<string | null>(null); // row showing its actions and history
  const [statusFilter, setStatusFilter] = useState('all');
  const fetchUnfinished = useCallback(() => {
    httpsCallable<object, { accounts: Unfinished[] }>(functions, 'adminUnfinishedAccounts')({})
      .then((r) => setUnfinished(r.data.accounts)).catch((e) => { setError(errorText(e)); setUnfinished([]); });
  }, []);
  const loadUnfinished = () => { setUnfinished(null); setError(null); fetchUnfinished(); };
  useEffect(() => {
    if (kind !== 'unfinished') return;
    fetchUnfinished();
    const t = setInterval(fetchUnfinished, 60_000); // keeps itself up to date
    return () => clearInterval(t);
  }, [kind, fetchUnfinished]);
  useEffect(() => {
    if (kind === 'unfinished') return;
    const field = kind === 'families' ? 'husbandName' : kind === 'sitters' ? 'firstName' : 'name';
    return onSnapshot(query(collection(db, kind), orderBy(field), limit(500)),
      (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => setError(errorText(e)));
  }, [kind]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => (statusFilter === 'all' || r.status === statusFilter || (statusFilter === 'rejected' && r.status === 'blocked'))
      && (!q || Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(q))));
  }, [rows, search, statusFilter]);


  /** Families and parents: delete the whole account. Girls: delete her card (or her account if she signed up herself). */
  async function remove(r: Doc) {
    setDeleting(r.id); setError(null); setInfo(null);
    try {
      await httpsCallable(functions, 'adminDeleteAccount')(kind === 'sitters' ? { sitterId: r.id } : { uid: r.id });
      setInfo(`${name(kind, r)} was deleted.`); setConfirm(null);
    } catch (e) { setError(errorText(e)); } finally { setDeleting(null); }
  }
  async function removeUnfinished(a: Unfinished) {
    setDeleting(a.uid); setError(null); setInfo(null);
    try {
      await httpsCallable(functions, 'adminDeleteAccount')({ uid: a.uid });
      setInfo(`${a.name || a.email} was deleted.`); setConfirm(null);
      setUnfinished((list) => (list ?? []).filter((x) => x.uid !== a.uid));
    } catch (e) { setError(errorText(e)); } finally { setDeleting(null); }
  }
  const shownUnfinished = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (unfinished ?? []).filter((a) => !q || [a.name, a.email, a.reason].some((v) => v.toLowerCase().includes(q)));
  }, [unfinished, search]);

  return (
    <Page title="People" right={<Tabs value={kind} onChange={(k) => { setKind(k); setSearch(''); setUnfinished(null); setStatusFilter('all'); setOpen(null); }} options={[
      { value: 'families', label: 'Families' }, { value: 'sitters', label: 'Girls' }, { value: 'parents', label: 'Parents' },
      { value: 'unfinished', label: 'Not finished' },
    ]} />}>
      <Field label="Search" placeholder="Name, phone, email, address or neighborhood" value={search} onChangeText={setSearch} />
      {kind === 'families' || kind === 'sitters' ? (
        <Tabs value={statusFilter} onChange={setStatusFilter} options={[
          { value: 'all', label: 'Everyone' }, { value: kind === 'families' ? 'verified' : 'approved', label: 'Approved' }, { value: 'pending', label: 'To check' },
          { value: 'needs_info', label: 'More info' }, { value: 'suspended', label: 'Suspended' }, { value: 'rejected', label: 'Rejected' },
        ]} />
      ) : null}
      <ErrorText text={error} />
      {info ? <Txt bold color={c.teal}>✓ {info}</Txt> : null}
      {kind === 'unfinished' ? (
        <Panel title={unfinished === null ? 'Looking…' : `${shownUnfinished.length} not finished`}>
          <Txt muted size={14}>People who made an account but never finished: no IDs sent, no babysitter profile, no daughter added, or the sign-up broke halfway.</Txt>
          <Row style={{ justifyContent: 'flex-start' }}><Btn small kind="ghost" title="Refresh" onPress={loadUnfinished} /></Row>
          {unfinished === null ? <Txt muted>Loading…</Txt> : shownUnfinished.length === 0 ? <Empty text="Nobody to clean up." /> : shownUnfinished.map((a) => (
            <View key={a.uid} style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingVertical: 11, gap: 3 }}>
              <Row>
                <Txt bold>{a.name || a.email || 'No name'}</Txt>
                <Pill text={a.reason} tone="warn" />
              </Row>
              <Txt muted size={14}>{[a.role ? ROLE[a.role] ?? a.role : 'No account type', a.email, `signed up ${ago(a.createdAt)}`].filter(Boolean).join(' · ')}</Txt>
              <Row style={{ justifyContent: 'flex-start', marginTop: 4, gap: 8, flexWrap: 'wrap' }}>
                {confirm === a.uid ? (
                  <>
                    <Txt size={14} bold color={c.bad}>Delete this account forever?</Txt>
                    <Btn small kind="danger" title="Yes, delete" onPress={() => removeUnfinished(a)} busy={deleting === a.uid} />
                    <Btn small kind="ghost" title="No" onPress={() => setConfirm(null)} />
                  </>
                ) : <Btn small kind="ghost" title="Delete" onPress={() => { setConfirm(a.uid); setInfo(null); }} />}
              </Row>
            </View>
          ))}
        </Panel>
      ) : (
        <Panel title={`${shown.length} ${kind === 'families' ? 'families' : kind === 'sitters' ? 'girls' : 'parents'}`}>
          {shown.length === 0 ? <Empty text="Nobody found." /> : shown.map((r) => {
            const st = STATUS[String(r.status)];
            return (
              <View key={r.id} style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingVertical: 11, gap: 3 }}>
                <Row>
                  <Txt bold>{name(kind, r)}</Txt>
                  {st ? <Pill text={st.text} tone={st.tone} /> : null}
                </Row>
                <Txt muted size={14}>{line(kind, r)}</Txt>
                {r.rating && (r.rating as { count: number }).count ? <Txt size={14} color={c.sunInk}>★ {(r.rating as { avg: number }).avg.toFixed(1)} from {(r.rating as { count: number }).count} review{(r.rating as { count: number }).count === 1 ? '' : 's'}</Txt> : null}
                {r.reviewNote ? <Txt size={14} muted>Last note: “{String(r.reviewNote)}”</Txt> : null}
                {open === r.id && (
                  <View style={{ backgroundColor: c.bg, borderRadius: 12, padding: 12, gap: 12, marginTop: 6 }}>
                    {kind !== 'parents' ? <Decision kind={kind === 'families' ? 'family' : 'sitter'} id={r.id} status={String(r.status)} onDone={(m) => setInfo(m)} /> : null}
                    <BookingHistory field={kind === 'families' ? 'familyId' : kind === 'sitters' ? 'sitterId' : 'parentId'} id={r.id} />
                  </View>
                )}
                <Row style={{ justifyContent: 'flex-start', marginTop: 4, gap: 8, flexWrap: 'wrap' }}>
                  <Btn small kind={open === r.id ? 'primary' : 'ghost'} title={open === r.id ? 'Close' : kind === 'parents' ? 'Booking history' : 'Manage & history'} onPress={() => setOpen(open === r.id ? null : r.id)} />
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
      )}
    </Page>
  );
}
