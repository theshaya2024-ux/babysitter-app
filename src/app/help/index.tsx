import { Redirect, router } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { db } from '@/lib/firebase';
import { HELP_TOPICS, TICKET_STATUS, topicTitle } from '@/lib/help';
import { useSession } from '@/lib/session';
import { Card, P, Pill, Row, Screen, Section } from '@/ui/kit';
import { colors, fonts, radius, shadow } from '@/ui/theme';

interface Ticket { id: string; category: string; subject: string; status: string; unreadForUser?: boolean; updatedAt?: { toMillis(): number } }

/** Help Center: pick what you need, and see your requests and their answers. */
export default function Help() {
  const { user } = useSession();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  useEffect(() => {
    if (!user) return;
    return onSnapshot(query(collection(db, 'tickets'), where('uid', '==', user.uid)), (s) => setTickets(
      s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Ticket, 'id'>) })).sort((a, b) => (b.updatedAt?.toMillis() ?? Date.now()) - (a.updatedAt?.toMillis() ?? Date.now())),
    ), () => setTickets([]));
  }, [user]);
  if (!user) return <Redirect href="/sign-in" />;

  return (
    <Screen title="Help Center" subtitle="We’re here for you. Real people answer every request.">
      <Section title="How can we help?">
        <View style={st.grid}>
          {HELP_TOPICS.map((t) => (
            <Pressable key={t.key} accessibilityRole="button" accessibilityLabel={t.title}
              onPress={() => router.push({ pathname: '/help/new', params: { topic: t.key } })}
              style={({ pressed }) => [st.tile, t.key === 'safety' && st.tileSafety, pressed && { opacity: 0.9 }]}>
              <View style={[st.icon, t.key === 'safety' && { backgroundColor: colors.badSoft }]}><Text style={[st.iconText, t.key === 'safety' && { color: colors.bad }]}>{t.icon}</Text></View>
              <Text style={st.tileTitle}>{t.title}</Text>
              <Text style={st.tileText}>{t.text}</Text>
            </Pressable>
          ))}
        </View>
      </Section>
      <Card tone="bad"><P><Text style={{ fontFamily: fonts.bold }}>In an emergency, call 911 first.</Text> Then tell us here so we can help.</P></Card>
      <Section title="Your requests" right={tickets.length ? <Pill text={String(tickets.length)} tone="muted" /> : undefined}>
        {tickets.length === 0 ? <P muted>Requests you send show up here, with our answers and their status.</P> : tickets.map((t) => {
          const stt = TICKET_STATUS[t.status] ?? TICKET_STATUS.open;
          return (
            <Pressable key={t.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/help/[id]', params: { id: t.id } })} style={({ pressed }) => [st.row, pressed && { opacity: 0.9 }]}>
              <View style={{ flex: 1, gap: 4 }}>
                <Row style={{ justifyContent: 'flex-start' }}>
                  <Text style={st.rowTitle} numberOfLines={1}>{t.subject || topicTitle(t.category)}</Text>
                  {t.unreadForUser ? <Pill text="New answer" tone="lamp" dot /> : null}
                </Row>
                <Text style={st.rowSub}>{topicTitle(t.category)}</Text>
              </View>
              <Pill text={stt.text} tone={stt.tone} />
            </Pressable>
          );
        })}
      </Section>
    </Screen>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: 150, backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 6, boxShadow: shadow.card },
  tileSafety: { borderColor: '#e6c4bd' },
  icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontFamily: fonts.heavy, fontSize: 16, color: colors.primary },
  tileTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  tileText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14 },
  rowTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, flexShrink: 1 },
  rowSub: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
});
