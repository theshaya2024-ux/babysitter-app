import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { openStripeStep } from '@/lib/payments';
import { dateLabel, dollars, FREE_BOOKINGS, JOB_STATUS, timeLabel } from '@/lib/format';
import { useTestMode } from '@/lib/config';
import { errorText, useSession } from '@/lib/session';
import { AlertsBox } from '@/ui/alerts';
import { BookingCard } from '@/ui/cards';
import { TestBanner } from '@/ui/test-banner';
import { ID_CHECK_NOTE, RatingBadge, StatusNotice } from '@/ui/trust';
import { Button, Card, ErrorText, H2, ListGroup, ListRow, Loading, P, Pill, Row, Screen, Section } from '@/ui/kit';
import { colors, fonts, radius, shadow } from '@/ui/theme';

interface Family { status: string; familyName?: string; freeBookingsUsed?: number; bonusFreeBookings?: number; rating?: { avg: number; count: number }; reviewNote?: string; card?: { brand: string; last4: string }; idsUploaded?: { husband: boolean; wife: boolean } }
interface Job { id: string; date: string; startTime: string; hours: number; status: string; sitterName?: string | null; familyTotalCents: number }

export default function FamilyHome() {
  const { user, logOut } = useSession();
  const test = useTestMode();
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

  const freeLeft = Math.max(0, FREE_BOOKINGS + (family.bonusFreeBookings ?? 0) - (family.freeBookingsUsed ?? 0));
  const idsDone = Boolean(family.idsUploaded?.husband && family.idsUploaded?.wife) && family.status !== 'incomplete';
  const ready = test || (family.status === 'verified' && Boolean(family.card));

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

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const stepsLeft = 3 - stepsDone;

  return (
    <Screen home title={family.familyName ? `The ${family.familyName} family` : 'My family'} subtitle={`${greeting}! A trusted babysitter is a few taps away.`}>
      <AlertsBox uid={user.uid} />
      <StatusNotice status={family.status} note={family.reviewNote} fixTitle="Update my IDs" onFix={() => router.push('/family/profile')} />

      {/* 1. The main action: always at the top, big and easy to find. */}
      <View style={st.hero}>
        <View style={st.heroRing} pointerEvents="none" />
        <View style={st.heroTop}>
          <Text style={st.heroTitle}>{ready ? 'Ready to book' : 'Almost ready to book'}</Text>
          {ready ? <Pill text="✓ Verified" tone="ok" /> : <Pill text={`${stepsDone} of 3 done`} tone="lamp" />}
        </View>
        {family.rating?.count ? <RatingBadge rating={family.rating} light /> : null}
        <Text style={st.heroText}>
          {ready
            ? (freeLeft > 0 ? `Your next ${freeLeft === 1 ? 'booking is' : `${freeLeft} bookings are`} free of the transaction fee.` : 'Pick a time and the pay. Girls nearby get it right away.')
            : `Finish ${stepsLeft === 1 ? 'the last step' : `${stepsLeft} short steps`} below, then you can book.`}
        </Text>
        {!ready && <Bar value={stepsDone / 3} />}
        <Button kind="gold" size="lg" title="Book a Babysitter" disabled={!ready} onPress={() => router.push('/family/book')} />
      </View>

      {/* 2. Safety checks and card (not needed in test mode). */}
      {test ? <TestBanner /> : family.status === 'suspended' ? null : <Section title="Verification" right={ready ? <Pill text="All set" tone="ok" dot /> : undefined}>
        {ready ? (
          <Card>
            <Check text="Both IDs sent (husband and wife)" />
            <Check text="Approved by Babysitkinder.com" />
            <Check text={`Card: ${cap(family.card!.brand)} ···· ${family.card!.last4}`} />
            <P muted>When you book, the amount is held on this card. It is only charged after the babysitter says she finished and you confirm.</P>
            <ErrorText text={cardError} />
            <Button kind="outline" title="Change card" onPress={addCard} busy={cardBusy} />
          </Card>
        ) : (
          <Card tone={family.status === 'rejected' ? 'bad' : undefined} accent="gold">
            <H2>Before your first booking</H2>
            <P muted>For the girls’ safety, every family is checked once. {ID_CHECK_NOTE}</P>
            <Step n={1} done={idsDone} title="Both IDs: husband and wife"
              text={family.status === 'rejected' ? (family.reviewNote || 'We couldn’t approve the IDs. Please check the photos.') : idsDone ? 'Sent.' : 'A photo of each ID. Only Babysitkinder.com staff see them.'}
              action={!idsDone || family.status === 'rejected' || family.status === 'needs_info' ? { title: 'Add IDs', onPress: () => router.push('/family/profile') } : undefined} />
            <Step n={2} done={family.status === 'verified'} title="We approve you"
              text={family.status === 'verified' ? 'Approved.' : family.status === 'pending' ? 'We’re checking your IDs. Usually within a few hours; we’ll text you.' : 'After you send your IDs.'} />
            <Step n={3} done={Boolean(family.card)} title="A payment card" last
              text={family.card ? `${cap(family.card.brand)} ···· ${family.card.last4}` : 'Entered on Stripe’s secure page. Nothing is charged until a job is done.'}
              action={!family.card ? { title: 'Add a card', onPress: addCard, busy: cardBusy } : undefined} />
            <ErrorText text={cardError} />
          </Card>
        )}
      </Section>}

      {/* 3. Bookings. */}
      <Section title="Upcoming bookings" right={upcoming.length ? <Pill text={String(upcoming.length)} tone="muted" /> : undefined}>
        {upcoming.length === 0 ? (
          <View style={st.empty}>
            <View style={st.emptyIcon}><Text style={st.emptyIconText}>◷</Text></View>
            <Text style={st.emptyTitle}>No upcoming bookings</Text>
            <Text style={st.emptyText}>{ready ? 'Tap “Book a Babysitter” above. Your bookings will show here with live updates.' : 'Once you’re verified, your bookings will show here with live updates.'}</Text>
          </View>
        ) : (
          <>
            <Text style={st.tip}>Tap a booking to see details, the babysitter, and what to do next.</Text>
            {upcoming.map((j) => jobCard(j))}
          </>
        )}
      </Section>

      {past.length > 0 && <Section title="Past bookings" right={<Pill text={String(past.length)} tone="muted" />}>{past.map((j) => jobCard(j, true))}</Section>}

      {/* 4. Invite friends. */}
      <Section title="Invite a family">
        <View style={st.invite}>
          <View style={st.inviteRing} pointerEvents="none" />
          <Text style={st.inviteTitle}>Share Babysitkinder.com, get rewarded</Text>
          <Text style={st.inviteText}>When a family you invite is approved and finishes their first booking, you both get bookings with no transaction fee.</Text>
          {(family.bonusFreeBookings ?? 0) > 0 ? <Pill text={`${freeLeft} fee-free booking${freeLeft === 1 ? '' : 's'} left`} tone="lamp" /> : null}
          <Button kind="gold" title="Invite a family" onPress={() => router.push('/family/invite')} />
        </View>
      </Section>

      {/* 5. Account settings. */}
      <Section title="Account settings">
        <ListGroup>
          <ListRow title="Family details" subtitle="Names, phone, address and IDs" onPress={() => router.push('/family/profile')} />
          {family.card ? <ListRow title="Payment card" subtitle={`${cap(family.card.brand)} ···· ${family.card.last4}`} onPress={addCard} /> : null}
          <ListRow title="Help & support" subtitle="Report a problem, a safety concern, or ask a question" onPress={() => router.push('/help')} />
          <ListRow title="Delete account" subtitle="Remove your account and details" onPress={() => router.push('/delete-account')} />
          <ListRow title="Sign out" danger last onPress={() => logOut().then(() => router.replace('/'))} />
        </ListGroup>
      </Section>
    </Screen>
  );
}

/** A thin gold progress bar (0 to 1). */
function Bar({ value }: { value: number }) {
  return (
    <View style={st.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <View style={[st.barFill, { width: `${Math.max(6, value * 100)}%` }]} />
    </View>
  );
}

function Check({ text }: { text: string }) {
  return (
    <View style={st.check}>
      <View style={st.checkDot}><Text style={st.checkMark}>✓</Text></View>
      <Text style={st.checkText}>{text}</Text>
    </View>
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
  hero: { backgroundColor: colors.primary, borderRadius: radius.xl, padding: 24, gap: 14, boxShadow: shadow.raised, overflow: 'hidden', borderWidth: 1, borderColor: '#2f6a58' },
  heroRing: { position: 'absolute', right: -60, top: -60, width: 180, height: 180, borderRadius: 90, borderWidth: 1.5, borderColor: 'rgba(196,160,90,0.45)' },
  bar: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: colors.gold },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.okSoft, alignItems: 'center', justifyContent: 'center' },
  checkMark: { color: colors.ok, fontFamily: fonts.bold, fontSize: 13 },
  checkText: { fontFamily: fonts.semi, fontSize: 15, color: colors.text, flex: 1 },
  tip: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  emptyIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyIconText: { fontSize: 20, color: colors.honeyDeep },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  heroTitle: { fontFamily: fonts.display, fontSize: 30, lineHeight: 36, color: '#fff' },
  heroText: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: '#d9e6de' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.lineStrong, borderRadius: radius.lg, padding: 22, alignItems: 'center', gap: 4 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  emptyText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted, textAlign: 'center' },
  invite: { backgroundColor: colors.panel, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.gold, padding: 20, gap: 10, overflow: 'hidden' },
  inviteRing: { position: 'absolute', right: -40, bottom: -50, width: 140, height: 140, borderRadius: 70, borderWidth: 1.5, borderColor: 'rgba(196,160,90,0.35)' },
  inviteTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 27, color: colors.text },
  inviteText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.muted },
  step: { flexDirection: 'row', gap: 14, paddingVertical: 10 },
  stepLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  stepNum: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepNumText: { fontFamily: fonts.bold, fontSize: 14, color: colors.honeyDeep },
  stepTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.text, flexShrink: 1 },
});
