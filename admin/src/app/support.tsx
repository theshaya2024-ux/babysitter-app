/** Support requests from the Help Center. Safety reports come first and only owner admins see them. */
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { useIsOwner } from '@/lib/owner';
import { errorText } from '@/lib/session';
import { TICKET, TOPIC } from '@/lib/status';
import { Btn, Empty, ErrorText, Field, Loading, Page, Panel, Pill, Row, Tabs, Txt } from '@/ui/kit';
import { c } from '@/ui/theme';

interface Ticket {
  id: string; uid: string; role: string; name: string; email: string; phone: string; category: string; subject: string; status: string;
  priority: string; restricted: boolean; jobId?: string | null; unreadForAdmin?: boolean; updatedAt?: { toMillis(): number; toDate(): Date }; messages?: number;
}
interface Msg { id: string; from: string; text: string; at?: { toDate(): Date } }
type Filter = 'active' | 'open' | 'in_progress' | 'resolved' | 'all';

export default function Support() {
  const owner = useIsOwner();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [filter, setFilter] = useState<Filter>('active');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (owner === null) return;
    const base = collection(db, 'tickets');
    return onSnapshot(owner ? base : query(base, where('restricted', '==', false)),
      (s) => setTickets(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Ticket, 'id'>) }))), () => setTickets([]));
  }, [owner]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (tickets ?? [])
      .filter((t) => filter === 'all' || (filter === 'active' ? t.status !== 'resolved' : t.status === filter))
      .filter((t) => !q || [t.name, t.email, t.phone, t.subject, TOPIC[t.category]].some((v) => (v ?? '').toLowerCase().includes(q)))
      .sort((a, b) => Number(b.priority === 'urgent' && b.status !== 'resolved') - Number(a.priority === 'urgent' && a.status !== 'resolved')
        || (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
  }, [tickets, filter, search]);

  return (
    <Page title="Support" right={<Tabs value={filter} onChange={setFilter} options={[
      { value: 'active', label: 'Not resolved' }, { value: 'open', label: 'Open' }, { value: 'in_progress', label: 'In progress' }, { value: 'resolved', label: 'Resolved' }, { value: 'all', label: 'All' },
    ]} />}>
      {owner === false ? <Txt muted size={14}>You are a staff admin: safety reports are only shown to the owner.</Txt> : null}
      <Field label="Search requests" placeholder="Name, email, phone or subject" value={search} onChangeText={setSearch} />
      <Panel title={tickets ? `${shown.length} request${shown.length === 1 ? '' : 's'}` : undefined}>
        {tickets === null ? <Loading /> : shown.length === 0 ? <Empty text="No requests here. All caught up." /> : shown.map((t) => (
          <TicketRow key={t.id} t={t} open={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} />
        ))}
      </Panel>
    </Page>
  );
}

function TicketRow({ t, open, onToggle }: { t: Ticket; open: boolean; onToggle: () => void }) {
  const st = TICKET[t.status] ?? TICKET.open;
  const urgent = t.priority === 'urgent' && t.status !== 'resolved';
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    return onSnapshot(query(collection(db, 'tickets', t.id, 'messages'), orderBy('at')), (s) => setMsgs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Msg, 'id'>) }))), (e) => setError(errorText(e)));
  }, [open, t.id]);
  async function act(key: string, data: { status?: string; reply?: string }) {
    setBusy(key); setError(null);
    try { await httpsCallable(functions, 'adminTicket')({ ticketId: t.id, ...data }); if (data.reply) setReply(''); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingVertical: 12, gap: 6, ...(urgent ? { borderLeftWidth: 4, borderLeftColor: c.bad, paddingLeft: 10 } : {}) }}>
      <Row>
        <Txt bold>{urgent ? '⚠ ' : ''}{t.subject}</Txt>
        <Row style={{ gap: 6 }}>
          {t.unreadForAdmin ? <Pill text="New message" tone="warn" /> : null}
          <Pill text={TOPIC[t.category] ?? t.category} tone={t.category === 'safety' ? 'bad' : 'muted'} />
          <Pill text={st.text} tone={st.tone} />
        </Row>
      </Row>
      <Txt muted size={14}>{t.name || 'No name'} ({t.role || 'no role'}) · {t.email} · {t.phone}{t.jobId ? ` · booking ${t.jobId.slice(0, 6)}` : ''} · {t.updatedAt ? t.updatedAt.toDate().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''}</Txt>
      <Row style={{ justifyContent: 'flex-start' }}><Btn small kind={open ? 'primary' : 'ghost'} title={open ? 'Close' : `Open (${t.messages ?? 1} message${(t.messages ?? 1) === 1 ? '' : 's'})`} onPress={onToggle} /></Row>
      {open && (
        <View style={{ backgroundColor: c.bg, borderRadius: 12, padding: 12, gap: 10 }}>
          {msgs.map((m) => (
            <View key={m.id} style={{ backgroundColor: m.from === 'admin' ? c.tealSoft : c.panel, borderRadius: 10, padding: 10, gap: 2, borderWidth: 1, borderColor: c.line }}>
              <Txt size={12} muted>{m.from === 'admin' ? 'You (admin)' : t.name || 'User'}{m.at ? ` · ${m.at.toDate().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</Txt>
              <Txt>{m.text}</Txt>
            </View>
          ))}
          <Field label="Answer (they see it in the app and get an alert)" value={reply} onChangeText={setReply} multiline />
          <ErrorText text={error} />
          <Row style={{ justifyContent: 'flex-start' }}>
            <Btn small title="Send answer" onPress={() => act('reply', { reply })} busy={busy === 'reply'} />
            {t.status !== 'in_progress' && <Btn small kind="ghost" title="Mark In progress" onPress={() => act('in_progress', { status: 'in_progress', ...(reply.trim() ? { reply } : {}) })} busy={busy === 'in_progress'} />}
            {t.status !== 'resolved' && <Btn small kind="ok" title="Mark Resolved" onPress={() => act('resolved', { status: 'resolved', ...(reply.trim() ? { reply } : {}) })} busy={busy === 'resolved'} />}
            {t.status === 'resolved' && <Btn small kind="ghost" title="Open again" onPress={() => act('open', { status: 'open' })} busy={busy === 'open'} />}
          </Row>
        </View>
      )}
    </View>
  );
}
