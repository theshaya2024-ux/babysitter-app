import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { openStripeStep } from '@/lib/payments';
import { dateLabel, dollars, FREE_BOOKINGS, JOB_STATUS, timeLabel } from '@/lib/format';
import { errorText, useSession } from '@/lib/session';
import { AlertsBox } from '@/ui/alerts';
import { BookingCard } from '@/ui/cards';
import { Button, Card, ErrorText, H2, ListGroup, ListRow, Loading, P, Pill, Row, Screen, Section } from '@/ui/kit';
import { colors, fonts, radius, shadow } from '@/ui/theme';

interface Family { status: string; familyName?: string; freeBookingsUsed?: number; reviewNote?: string; card?: { brand: string; last4: string }; idsUploaded?: { husband: boolean; wife: boolean } }
interface Job { id: string; date: string; startTime: string; hours: number; status: string; sitterName?: string | null; familyTotalCents: number }

export default function FamilyHome() {
  const { user, logOut } = useSession();
  const [family, setFamily] = useState<Family | null | undefined>(undefined);
  const [jobs, setJobs] = useState<Job[]>([]);
  const { card: cardSession } = useLocalSearchParams<{ card?: string }>();
  const [cardBusy, setCardBusy] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  // Back from Stripe's card page: save the card (the webhook does this too).
  useEffect(() => {
    if (!user || !cardSession?.startsWith('cs_')) return;
    httpsCallable(functions, 'finishCardSetup')({ sessionId: cardSession })
      .catch((e) => setCardError(errorText(e)))
      .finally(() => router.setParams({ card: undefined }));
  }, [user, cardSession]);

  async function addCard() {
    setCardBusy(true); setCardError(null);
    try { await openStripeStep('startCardSetup'); } catch (e) { setCardError(errorText(e)); } finally { setCardBusy(false); }
  }

  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshot(doc(db, 'families', user.uid), (s) => setFamily((s.data() as Family) ?? null), () => setFamily(null));
    const u2 = onSnapshot(
      query(collection(db, 'jobs'), where('familyId', '==', user.uid), orderBy('startAt', 'desc'), limit(30)),
      (s) => setJobs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Job, 'id'>) }))),
      () => setJobs([]),
    );
    return () => { u1(); u2(); };
  }, [user]);

  if (!user) return <Redirect href="/" />;
  if (family === undefined) return <Screen><Loading /></Screen>;
  if (family === null) return <Redirect href="/family/profile" />;

  const freeLeft = Math.max(0, FREE_BOOKINGS - (family.freeBookingsUsed ?? 0));
  const idsDone = Boolean(family.idsUploaded?.husband && family.idsUploaded?.wife) && family.status !== 'incomplete';
  const ready = family.status === 'verified' && Boolean(family.card);

  const upcoming = jobs.filter((j) => ['open', 'accepted', 'arrived'].includes(j.status));
  const past = jobs.filter((j) => !['open', 'accepted', 'arrived'].includes(j.status));
  const stepsDone = [idsDone, family.status === 'verified', Boolean(family.card)].filter(Boolean).length;
  const openJob = (id: string) => router.push({ pathname: '/family/job/[id]', params: { id } });
  const jobCard = (j: Job, faded?: boolean) => {
    const st = JOB_STATUS[j.status] ?? { text: j.status, tone: 'muted' as const };
    return (
      <BookingCard key={j.id} date={j.date} when={`${dateLabel(j.date)} · ${timeLabel(j.startTime)}`}
        details={`${j.hours} hours${j.sitterName ? ` · ${j.sitterName}` : ''}`}
        amount={dollars(j.familyTotalCents)} status={st} faded={faded} onPress={() => openJob(j.id)} />
    );
  };

  return (
    <Screen home title={family.familyName ? `${family.familyName} family` : 'My family'} subtitle="A trusted babysitter, a few taps away.">
      <AlertsBox uid={user.uid} />

      {ready ? (
        <View style={st.hero}>
          <View style={st.heroTop}>
            <Text style={st.heroTitle}>Ready to book</Text>
            <Pill text="✓ Verified" tone="ok" />
          </View>
          <Text style={st.heroText}>
            {freeLeft > 0 ? `Your next ${freeLeft === 1 ? 'booking is' : `${freeLeft} bookings are`} free of the app fee.` : 'Pick a time and the pay. Girls nearby get it right away.'}
          </Text>
          <Button kind="gold" size="lg" title="Book a babysitter" onPress={() => router.push('/family/book')} />
        </View>
      ) : (
        <Card tone={family.status === 'rejected' ? 'bad' : undefined} accent="gold">
          <Row><H2>Before your first booking</H2><Pill text={`${stepsDone} of 3 done`} tone="lamp" /></Row>
          <P muted>For the girls’ safety, every family is checked once.</P>
          <Step n={1} done={idsDone} title="Both IDs: husband and wife"
            text={family.status === 'rejected' ? (family.reviewNote || 'We couldn’t approve the IDs. Please check the photos.') : idsDone ? 'Sent.' : 'A photo of each ID. Only Babysitter.com staff see them.'}
            action={!idsDone || family.status === 'rejected' ? { title: 'Add IDs', onPress: () => router.push('/family/profile') } : undefined} />
          <Step n={2} done={family.status === 'verified'} title="We approve you"
            text={family.status === 'verified' ? 'Approved.' : family.status === 'pending' ? 'We’re checking your IDs. Usually within a few hours; we’ll text you.' : 'After you send your IDs.'} />
          <Step n={3} done={Boolean(family.card)} title="A card" last
            text={family.card ? `${cap(family.card.brand)} ···· ${family.card.last4}` : 'Entered on Stripe’s secure page. Nothing is charged until a job is done.'}
            action={!family.card ? { title: 'Add a card', onPress: addCard, busy: cardBusy } : undefined} />
          <ErrorText text={cardError} />
          <Button size="lg" title="Book a babysitter" disabled onPress={() => undefined} />
        </Card>
      )}

      <Section title="Upcoming" right={upcoming.length ? <Pill text={String(upcoming.length)} tone="muted" /> : undefined}>
        {upcoming.length === 0 ? (
          <View style={st.empty}>
            <Text style={st.emptyTitle}>No bookings yet</Text>
            <Text style={st.emptyText}>Your bookings will show up here, with live updates.</Text>
          </View>
        ) : upcoming.map((j) => jobCard(j))}
      </Section>

      {past.length > 0 && <Section title="Past bookings">{past.map((j) => jobCard(j, true))}</Section>}

      <Section title="Account">
        {ready && (
          <Card>
            <Row><H2>Your card</H2><Pill text={`${cap(family.card!.brand)} ···· ${family.card!.last4}`} tone="ok" /></Row>
            <P muted>When you book, the amount is held on this card. It is only charged after the babysitter says she finished and you confirm.</P>
            <ErrorText text={cardError} />
            <Button kind="ghost" title="Change card" onPress={addCard} busy={cardBusy} />
          </Card>
        )}
        <ListGroup>
          <ListRow title="Family details" subtitle="Names, phone, address and IDs" onPress={() => router.push('/family/profile')} />
          <ListRow title="Sign out" danger last onPress={() => logOut().then(() => router.replace('/'))} />
        </ListGroup>
      </Section>
    </Screen>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Step({ n, done, title, text, action, last }: { n: number; done: boolean; title: string; text: string; action?: { title: string; onPress: () => void; busy?: boolean }; last?: boolean }) {
  return (
    <View style={[st.step, !last && st.stepLine]}>
      <View style={[st.stepNum, done && st.stepNumDone]}><Text style={[st.stepNumText, done && { color: '#fff' }]}>{done ? '✓' : n}</Text></View>
      <View style={{ flex: 1, gap: 6 }}>
        <Row><Text style={st.stepTitle}>{title}</Text>{done ? <Pill text="✓ Done" tone="ok" /> : <Pill text="To do" tone="muted" />}</Row>
        <P muted>{text}</P>
        {action && <Button kind="outline" title={action.title} onPress={action.onPress} busy={action.busy} />}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: colors.primary, borderRadius: radius.lg, padding: 22, gap: 14, boxShadow: shadow.raised },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  heroTitle: { fontFamily: fonts.display, fontSize: 30, lineHeight: 36, color: '#fff' },
  heroText: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: '#d9e6de' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.lineStrong, borderRadius: radius.lg, padding: 22, alignItems: 'center', gap: 4 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  emptyText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted, textAlign: 'center' },
  step: { flexDirection: 'row', gap: 14, paddingVertical: 10 },
  stepLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  stepNum: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepNumText: { fontFamily: fonts.bold, fontSize: 14, color: colors.honeyDeep },
  stepTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.text, flexShrink: 1 },
});
