/** More: reported reviews, invite rewards, and the audit log of every admin decision. */
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useMemo, useState } from 'react';
import { Switch, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { errorText } from '@/lib/session';
import { Btn, Empty, ErrorText, Field, Loading, Page, Panel, Pill, Row, Tabs, Txt } from '@/ui/kit';
import { c } from '@/ui/theme';

type Tab = 'reviews' | 'invites' | 'audit';
export default function More() {
  const [tab, setTab] = useState<Tab>('reviews');
  return (
    <Page title="More" right={<Tabs value={tab} onChange={setTab} options={[
      { value: 'reviews', label: 'Reviews' }, { value: 'invites', label: 'Invites' }, { value: 'audit', label: 'Audit log' },
    ]} />}>
      {tab === 'reviews' ? <Reviews /> : tab === 'invites' ? <Invites /> : <Audit />}
    </Page>
  );
}

// ---------- reviews ----------
interface Review {
  id: string; by: string; fromName: string; aboutName: string; aboutKind: string; stars: number; text: string; status: string; jobDate?: string;
  report?: { reason: string }; decision?: { action: string; note: string }; createdAt?: { toDate(): Date };
}
function Reviews() {
  const [which, setWhich] = useState<'reported' | 'all'>('reported');
  const [rows, setRows] = useState<Review[] | null>(null);
  useEffect(() => {
    const base = collection(db, 'reviews');
    return onSnapshot(which === 'reported' ? query(base, where('status', '==', 'reported')) : query(base, orderBy('createdAt', 'desc'), limit(200)),
      (s) => setRows(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }))), () => setRows([]));
  }, [which]);
  return (
    <>
      <Tabs value={which} onChange={(v) => { setRows(null); setWhich(v); }} options={[{ value: 'reported', label: 'Reported' }, { value: 'all', label: 'All reviews' }]} />
      <Panel title={rows ? `${rows.length} review${rows.length === 1 ? '' : 's'}` : undefined}>
        <Txt muted size={14}>Only people who finished a booking together can review each other, once per booking. When someone reports a review about them, look at it and decide.</Txt>
        {rows === null ? <Loading /> : rows.length === 0 ? <Empty text={which === 'reported' ? 'No reported reviews. All good.' : 'No reviews yet.'} /> : rows.map((r) => <ReviewRow key={r.id} r={r} />)}
      </Panel>
    </>
  );
}
function ReviewRow({ r }: { r: Review }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function decide(action: 'hide' | 'keep') {
    setBusy(action); setError(null);
    try { await httpsCallable(functions, 'adminReviewDecision')({ reviewId: r.id, action, note }); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingVertical: 12, gap: 6 }}>
      <Row>
        <Txt bold>{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}  {r.fromName} → {r.aboutName}</Txt>
        <Pill text={r.status === 'reported' ? 'Reported' : r.status === 'hidden' ? 'Hidden' : 'Visible'} tone={r.status === 'reported' ? 'warn' : r.status === 'hidden' ? 'bad' : 'ok'} />
      </Row>
      <Txt>{r.text ? `“${r.text}”` : '(no words, stars only)'}</Txt>
      <Txt muted size={13}>{r.by === 'family' ? 'Family rated the babysitter' : 'Babysitter rated the family'}{r.jobDate ? ` · booking on ${r.jobDate}` : ''}{r.createdAt ? ` · written ${r.createdAt.toDate().toLocaleDateString()}` : ''}</Txt>
      {r.report ? <Txt color={c.bad}>Reported because: “{r.report.reason}”</Txt> : null}
      {r.decision ? <Txt muted size={13}>Your decision: {r.decision.action}{r.decision.note ? ` (${r.decision.note})` : ''}</Txt> : null}
      <Field label="Note (saved in the audit log)" value={note} onChangeText={setNote} />
      <ErrorText text={error} />
      <Row style={{ justifyContent: 'flex-start' }}>
        {r.status !== 'hidden' && <Btn small kind="danger" title="Hide review" onPress={() => decide('hide')} busy={busy === 'hide'} />}
        {r.status !== 'visible' && <Btn small kind="ok" title={r.status === 'hidden' ? 'Show again' : 'Keep it'} onPress={() => decide('keep')} busy={busy === 'keep'} />}
      </Row>
    </View>
  );
}

// ---------- invites ----------
interface Cfg { enabled: boolean; referrerFreeBookings: number; refereeFreeBookings: number; maxPerFamily: number }
const DEFAULTS: Cfg = { enabled: true, referrerFreeBookings: 1, refereeFreeBookings: 1, maxPerFamily: 10 };
interface Ref { id: string; refereeName: string; code: string; status: string; createdAt?: { toDate(): Date } }
function Invites() {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [form, setForm] = useState({ referrer: '', referee: '', max: '' });
  const [enabled, setEnabled] = useState(true);
  const [refs, setRefs] = useState<Ref[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => onSnapshot(doc(db, 'config', 'referrals'), (d) => {
    const v = { ...DEFAULTS, ...(d.data() as Partial<Cfg> | undefined) };
    setCfg(v); setEnabled(v.enabled);
    setForm({ referrer: String(v.referrerFreeBookings), referee: String(v.refereeFreeBookings), max: String(v.maxPerFamily) });
  }), []);
  useEffect(() => onSnapshot(query(collection(db, 'referrals'), orderBy('createdAt', 'desc'), limit(100)),
    (s) => setRefs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Ref, 'id'>) }))), () => setRefs([])), []);
  async function save() {
    setBusy(true); setError(null); setMsg(null);
    try {
      await httpsCallable(functions, 'adminSetReferralConfig')({ enabled, referrerFreeBookings: Number(form.referrer), refereeFreeBookings: Number(form.referee), maxPerFamily: Number(form.max) });
      setMsg('Saved. New rewards apply to invites rewarded from now on.');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  if (!cfg) return <Loading />;
  const rewarded = refs.filter((r) => r.status === 'rewarded').length;
  return (
    <>
      <Panel title="Invite rewards">
        <Txt muted size={14}>Each family gets an invite code. When a new family uses it, is approved (IDs checked) and finishes its first real paid booking, both families get bookings with no transaction fee. Own codes, the same phone, email or address, and accounts older than 14 days can’t use a code.</Txt>
        <Row style={{ justifyContent: 'flex-start' }}><Switch value={enabled} onValueChange={setEnabled} accessibilityLabel="Invites on" /><Txt bold>{enabled ? 'Invites are on' : 'Invites are paused'}</Txt></Row>
        <Field label="Free bookings for the family who invites (0 – 10)" value={form.referrer} onChangeText={(v) => setForm({ ...form, referrer: v.replace(/\D/g, '') })} keyboardType="number-pad" />
        <Field label="Free bookings for the new family (0 – 10)" value={form.referee} onChangeText={(v) => setForm({ ...form, referee: v.replace(/\D/g, '') })} keyboardType="number-pad" />
        <Field label="Most families one code can invite (0 – 100)" value={form.max} onChangeText={(v) => setForm({ ...form, max: v.replace(/\D/g, '') })} keyboardType="number-pad" />
        <ErrorText text={error} />
        {msg ? <Txt bold color={c.tealDeep}>✓ {msg}</Txt> : null}
        <Row style={{ justifyContent: 'flex-start' }}><Btn title="Save invite settings" onPress={save} busy={busy} /></Row>
      </Panel>
      <Panel title={`Invites: ${refs.length} joined, ${rewarded} rewarded`}>
        {refs.length === 0 ? <Empty text="No invites used yet." /> : refs.map((r) => (
          <Row key={r.id} style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingVertical: 8 }}>
            <Txt>{r.refereeName} · code {r.code}{r.createdAt ? ` · ${r.createdAt.toDate().toLocaleDateString()}` : ''}</Txt>
            <Pill text={r.status === 'rewarded' ? 'Rewarded' : 'Joined'} tone={r.status === 'rewarded' ? 'ok' : 'muted'} />
          </Row>
        ))}
      </Panel>
    </>
  );
}

// ---------- audit log ----------
interface Log { id: string; adminEmail: string; action: string; targetKind: string; targetName: string; from: string | null; to: string | null; note: string; at?: { toDate(): Date } }
const ACTION: Record<string, string> = {
  family_approve: 'Approved family', family_reject: 'Rejected family', family_needs_info: 'Asked family for more info', family_suspend: 'Suspended family', family_reinstate: 'Reinstated family',
  sitter_approve: 'Approved babysitter', sitter_reject: 'Rejected babysitter', sitter_needs_info: 'Asked babysitter for more info', sitter_suspend: 'Suspended babysitter', sitter_reinstate: 'Reinstated babysitter',
  review_hide: 'Hid a review', review_keep: 'Kept a review', ticket_status: 'Changed a support request', referral_settings: 'Changed invite rewards', message_retry: 'Resent a text or call',
};
function Audit() {
  const [logs, setLogs] = useState<Log[] | null>(null);
  const [search, setSearch] = useState('');
  useEffect(() => onSnapshot(query(collection(db, 'auditLogs'), orderBy('at', 'desc'), limit(300)),
    (s) => setLogs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Log, 'id'>) }))), () => setLogs([])), []);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (logs ?? []).filter((l) => !q || [l.adminEmail, ACTION[l.action] ?? l.action, l.targetName, l.note].some((v) => (v ?? '').toLowerCase().includes(q)));
  }, [logs, search]);
  return (
    <>
      <Field label="Search the log" placeholder="Name, admin, action or note" value={search} onChangeText={setSearch} />
      <Panel title="Every admin decision (newest first)">
        <Txt muted size={14}>Written by the server. It can’t be edited or deleted from the apps.</Txt>
        {logs === null ? <Loading /> : shown.length === 0 ? <Empty text="Nothing yet." /> : shown.map((l) => (
          <View key={l.id} style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingVertical: 9, gap: 2 }}>
            <Row><Txt bold>{ACTION[l.action] ?? l.action}{l.targetName ? `: ${l.targetName}` : ''}</Txt><Txt muted size={13}>{l.at ? l.at.toDate().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''}</Txt></Row>
            <Txt muted size={13}>by {l.adminEmail || 'admin'}{l.from || l.to ? ` · ${l.from ?? '—'} → ${l.to ?? '—'}` : ''}{l.note ? ` · “${l.note}”` : ''}</Txt>
          </View>
        ))}
      </Panel>
    </>
  );
}
