/** Every booking, newest first. Tap one to see the address, phones and the girl. */
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { dollars, JOB_STATUS, shortDate, timeLabel } from '@/lib/format';
import { errorText } from '@/lib/session';
import { Btn, Empty, ErrorText, Loading, Page, Panel, Pill, Row, Tabs, Txt } from '@/ui/kit';
import { c } from '@/ui/theme';

type Filter = 'all' | 'open' | 'accepted' | 'completed' | 'cancelled' | 'expired';
interface Job {
  id: string; familyName: string; date: string; startTime: string; hours: number; kids: number; neighborhood: string; status: string;
  payment?: { status: string; error?: string }; payout?: { status: string }; problem?: { note: string; by: string; resolved?: string } | null;
  sitterName?: string; parentId?: string; familyTotalCents: number; feeTotalCents: number; sitterTotalCents: number; isFreeBooking?: boolean; offersSent?: number; code: string;
}

export default function Bookings() {
  const [filter, setFilter] = useState<Filter>('all');
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const base = collection(db, 'jobs');
    const q = filter === 'all' ? query(base, orderBy('startAt', 'desc'), limit(100)) : query(base, where('status', '==', filter), orderBy('startAt', 'desc'), limit(100));
    return onSnapshot(q, (s) => setJobs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Job, 'id'>) }))), () => setJobs([]));
  }, [filter]);

  return (
    <Page title="Bookings" right={<Tabs value={filter} onChange={(v) => { setJobs(null); setFilter(v); }} options={[
      { value: 'all', label: 'All' }, { value: 'open', label: 'Looking' }, { value: 'accepted', label: 'Taken' },
      { value: 'completed', label: 'Done' }, { value: 'cancelled', label: 'Cancelled' }, { value: 'expired', label: 'Nobody free' },
    ]} />}>
      <Panel>
        {jobs === null ? <Loading /> : jobs.length === 0 ? <Empty text="No bookings here." /> : jobs.map((j) => (
          <JobRow key={j.id} j={j} open={open === j.id} onToggle={() => setOpen(open === j.id ? null : j.id)} />
        ))}
      </Panel>
    </Page>
  );
}

function JobRow({ j, open, onToggle }: { j: Job; open: boolean; onToggle: () => void }) {
  const st = JOB_STATUS[j.status] ?? { text: j.status, tone: 'muted' as const };
  const [more, setMore] = useState<{ address?: string; familyPhone?: string; notes?: string; father?: string; fatherPhone?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!open || more) return;
    (async () => {
      const p = (await getDoc(doc(db, 'jobs', j.id, 'private', 'details'))).data() ?? {};
      const dad = j.parentId ? (await getDoc(doc(db, 'parents', j.parentId))).data() : undefined;
      setMore({ address: p.address, familyPhone: p.familyPhone, notes: p.notes, father: dad?.name, fatherPhone: dad?.phone });
    })().catch((e) => setError(errorText(e)));
  }, [open, more, j.id, j.parentId]);

  async function cancel() {
    setBusy(true); setError(null);
    try { await httpsCallable(functions, 'cancelJob')({ jobId: j.id }); } catch (e) { setError(errorText(e)); } finally { setBusy(false); setConfirm(false); }
  }

  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: c.soft }}>
      <Pressable accessibilityRole="button" onPress={onToggle} style={{ paddingVertical: 12, gap: 4 }}>
        <Row>
          <Txt bold>{shortDate(j.date)} · {timeLabel(j.startTime)} · {j.familyName}</Txt>
          <Pill text={st.text} tone={st.tone} />
        </Row>
        <Txt muted size={14}>
          {j.neighborhood} · {j.hours}h · {j.kids} kids · {dollars(j.familyTotalCents)}{j.isFreeBooking ? ' · free booking' : ` · fee ${dollars(j.feeTotalCents)}`} · {j.sitterName ?? `${j.offersSent ?? 0} ${j.offersSent === 1 ? 'girl' : 'girls'} asked`}
        </Txt>
      </Pressable>
      {open && (
        <View style={{ backgroundColor: c.bg, borderRadius: 12, padding: 14, marginBottom: 12, gap: 6 }}>
          {!more ? <Loading /> : (
            <>
              <Txt><Txt bold>Address:</Txt> {more.address ?? '—'}</Txt>
              <Txt><Txt bold>Family phone:</Txt> {more.familyPhone ?? '—'}</Txt>
              {more.notes ? <Txt><Txt bold>Notes:</Txt> {more.notes}</Txt> : null}
              <Txt><Txt bold>Girl:</Txt> {j.sitterName ?? 'not taken yet'}{more.father ? ` · parent ${more.father}, ${more.fatherPhone}` : ''}</Txt>
              <Txt muted size={14}>Job number {j.code} · girl gets {dollars(j.sitterTotalCents)}</Txt>
              <Txt><Txt bold>Card:</Txt> {PAY[j.payment?.status ?? ''] ?? j.payment?.status ?? '—'}{j.payout ? ` · parent’s pay: ${j.payout.status === 'sent' ? 'sent' : 'waiting for the parent to connect a bank'}` : ''}</Txt>
              {j.problem ? <Txt color={c.bad}><Txt bold color={c.bad}>Problem ({j.problem.by}):</Txt> {j.problem.note}</Txt> : null}
            </>
          )}
          <ErrorText text={error} />
          {['open', 'accepted'].includes(j.status) && (confirm ? (
            <Row style={{ justifyContent: 'flex-start' }}>
              <Txt bold color={c.bad}>Cancel this booking and tell the girl?</Txt>
              <Btn small kind="danger" title="Yes, cancel" onPress={cancel} busy={busy} />
              <Btn small kind="ghost" title="Keep it" onPress={() => setConfirm(false)} />
            </Row>
          ) : <Row style={{ justifyContent: 'flex-start' }}><Btn small kind="ghost" title="Cancel booking" onPress={() => setConfirm(true)} /></Row>)}
        </View>
      )}
    </View>
  );
}

const PAY: Record<string, string> = {
  scheduled: 'hold placed 6 days before', held: 'money held', hold_failed: 'card declined', capturing: 'charging',
  captured: 'charged', capture_failed: 'charge failed', released: 'hold released, nothing charged',
};
