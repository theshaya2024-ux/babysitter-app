import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { collection, doc, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { TICKET_STATUS, topicTitle } from '@/lib/help';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, ErrorText, Field, Loading, P, Pill, Row, Screen } from '@/ui/kit';
import { colors, fonts, radius } from '@/ui/theme';

interface Ticket { category: string; subject: string; status: string; unreadForUser?: boolean }
interface Msg { id: string; from: 'user' | 'admin'; text: string; at?: { toDate(): Date } }
const STEPS = ['open', 'in_progress', 'resolved'];

/** One request: its status (Open → In progress → Resolved) and the messages back and forth. */
export default function Request() {
  const { user } = useSession();
  const { id, sent } = useLocalSearchParams<{ id: string; sent?: string }>();
  const [t, setT] = useState<Ticket | null | undefined>(undefined);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!user || !id) return;
    const a = onSnapshot(doc(db, 'tickets', id), (s) => {
      const d = s.data() as Ticket | undefined;
      setT(d ?? null);
      if (d?.unreadForUser) updateDoc(s.ref, { unreadForUser: false }).catch(() => undefined);
    }, () => setT(null));
    const b = onSnapshot(query(collection(db, 'tickets', id, 'messages'), orderBy('at')), (s) => setMsgs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Msg, 'id'>) }))), () => undefined);
    return () => { a(); b(); };
  }, [user, id]);
  if (!user) return <Redirect href="/sign-in" />;
  if (t === undefined) return <Screen><Loading /></Screen>;
  if (t === null) return (
    <Screen title="Request not found"><P>We couldn’t find this request.</P><Button title="Back to the Help Center" onPress={() => router.replace('/help')} /></Screen>
  );
  const stt = TICKET_STATUS[t.status] ?? TICKET_STATUS.open;
  const at = STEPS.indexOf(t.status);

  async function send() {
    if (!reply.trim()) return;
    setBusy(true); setError(null);
    try { await httpsCallable(functions, 'replyTicket')({ ticketId: id, text: reply }); setReply(''); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <Screen title={t.subject || topicTitle(t.category)} subtitle={topicTitle(t.category)}>
      {sent ? <Card tone="ok"><P>✓ Thank you. We got your request and will answer here. You’ll get an alert when we do.</P></Card> : null}
      <Card>
        <Row><Text style={st.h}>Status</Text><Pill text={stt.text} tone={stt.tone} dot /></Row>
        <View style={st.steps}>
          {['Open', 'In progress', 'Resolved'].map((label, i) => (
            <View key={label} style={[st.step, i <= at && st.stepOn]}><Text style={[st.stepText, i <= at && { color: '#fff' }]}>{label}</Text></View>
          ))}
        </View>
      </Card>
      {msgs.map((m) => (
        <View key={m.id} style={[st.bubble, m.from === 'admin' ? st.admin : st.me]}>
          <Text style={st.who}>{m.from === 'admin' ? 'Babysitkinder.com' : 'You'}{m.at ? ` · ${m.at.toDate().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</Text>
          <Text style={st.msg}>{m.text}</Text>
        </View>
      ))}
      <Field label={t.status === 'resolved' ? 'Still need help? Write here and it opens again' : 'Add a message'} value={reply} onChangeText={setReply} multiline maxLength={2000} />
      <ErrorText text={error} />
      <Button title="Send" onPress={send} busy={busy} disabled={!reply.trim()} />
      <Button kind="ghost" title="Back to the Help Center" onPress={() => router.replace('/help')} />
    </Screen>
  );
}

const st = StyleSheet.create({
  h: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, backgroundColor: '#efeae1', borderRadius: 999, paddingVertical: 6, alignItems: 'center' },
  stepOn: { backgroundColor: colors.primary },
  stepText: { fontFamily: fonts.bold, fontSize: 12, color: colors.muted },
  bubble: { borderRadius: radius.lg, padding: 14, gap: 4, maxWidth: '92%' },
  me: { backgroundColor: colors.primarySoft, alignSelf: 'flex-end' },
  admin: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.gold, alignSelf: 'flex-start' },
  who: { fontFamily: fonts.bold, fontSize: 12, color: colors.muted },
  msg: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
});
