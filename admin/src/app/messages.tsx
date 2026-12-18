/** Every text and call the app asked the phone company to send. */
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { errorText } from '@/lib/session';
import { Btn, Empty, ErrorText, Loading, Page, Panel, Pill, Row, Tabs, Txt } from '@/ui/kit';
import { c } from '@/ui/theme';

type Filter = 'all' | 'not_configured' | 'failed' | 'sent';
interface Msg { id: string; type: string; status: string; message: string; to: { phone: string; channel: string }; createdAt: string; lastError?: string; attempts?: number; retriedAs?: string; retryOf?: string }
const TYPE: Record<string, string> = {
  job_offer: 'Job offer', job_confirmed: 'Job confirmed', job_taken: 'Job already taken', checkin_confirmed: 'Check-in',
  job_cancelled: 'Job cancelled', parent_update: 'Parent update', family_update: 'Family update',
};
const STATE: Record<string, { text: string; tone: 'ok' | 'warn' | 'bad' }> = {
  not_configured: { text: 'Phone company not connected', tone: 'warn' }, sent: { text: 'Sent', tone: 'ok' },
  failed: { text: 'Failed', tone: 'bad' }, queued: { text: 'Sending', tone: 'warn' },
};

export default function Messages() {
  const [filter, setFilter] = useState<Filter>('all');
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  useEffect(() => {
    const base = collection(db, 'outbox');
    const q = filter === 'all'
      ? query(base, orderBy('createdAt', 'desc'), limit(100))
      : query(base, where('status', '==', filter), orderBy('createdAt', 'desc'), limit(100));
    return onSnapshot(q, (s) => setMsgs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Msg, 'id'>) }))), () => setMsgs([]));
  }, [filter]);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function resend(id: string) {
    setBusy(id); setError(null);
    try { await httpsCallable(functions, 'adminRetryMessage')({ id }); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }
  const tally = (st: string, ch?: string) => (msgs ?? []).filter((m) => m.status === st && (!ch || m.to.channel === ch)).length;

  return (
    <Page title="Texts & calls" right={<Tabs value={filter} onChange={(v) => { setMsgs(null); setFilter(v); }} options={[
      { value: 'all', label: 'All' }, { value: 'not_configured', label: 'Waiting' }, { value: 'failed', label: 'Failed' }, { value: 'sent', label: 'Sent' },
    ]} />}>
      <Txt muted size={14}>Delivery report for the newest {msgs?.length ?? 0} messages: {tally('sent', 'text')} texts and {tally('sent', 'call')} calls delivered to the phone company, {tally('failed')} failed, {tally('not_configured') + tally('queued')} waiting.</Txt>
      <ErrorText text={error} />
      <Panel>
        {msgs === null ? <Loading /> : msgs.length === 0 ? <Empty text="No messages here." /> : msgs.map((m) => {
          const st = STATE[m.status] ?? STATE.queued;
          return (
            <View key={m.id} style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingVertical: 12, gap: 4 }}>
              <Row>
                <Txt bold>{TYPE[m.type] ?? m.type} to {m.to.phone} ({m.to.channel === 'call' ? 'call' : 'text'})</Txt>
                <Pill text={st.text} tone={st.tone} />
              </Row>
              <Txt muted size={14}>{m.message}</Txt>
              <Txt muted size={12}>
                {new Date(m.createdAt).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' })}
                {m.lastError ? ` · ${m.lastError}` : ''}{m.attempts ? ` · ${m.attempts} tr${m.attempts === 1 ? 'y' : 'ies'}` : ''}{m.retryOf ? ' · resent copy' : ''}
              </Txt>
              {m.status === 'failed' && (m.retriedAs ? <Txt size={13} color={c.tealDeep}>✓ Sent again</Txt> : <Row style={{ justifyContent: 'flex-start' }}><Btn small kind="ghost" title="Send again" onPress={() => resend(m.id)} busy={busy === m.id} /></Row>)}
            </View>
          );
        })}
      </Panel>
    </Page>
  );
}
