import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { dateLabel, dollars, timeLabel, feeNote, Ages, kidsLabel } from '@/lib/format';
import { openStripeStep, useNow } from '@/lib/payments';
import { useTestMode } from '@/lib/config';
import { errorText, useSession } from '@/lib/session';
import { AlertsBox } from '@/ui/alerts';
import { BookingCard, OfferCard } from '@/ui/cards';
import { TestBanner } from '@/ui/test-banner';
import { FinishedToReview } from '@/ui/reviews';
import { RatingBadge, StatusNotice } from '@/ui/trust';
import { Button, Card, ErrorText, H2, ListGroup, ListRow, Loading, P, Pill, Progress, Row, Screen, Section } from '@/ui/kit';
import { colors, fonts, radius, shadow } from '@/ui/theme';

interface Me { firstName: string; status: string; reviewNote?: string; rating?: { avg: number; count: number } }
interface Offer { id: string; walkMinutes: number; familyRating?: { avg: number; count: number }; summary: { date: string; startTime: string; hours: number; kids: number; ages?: Ages; area: string; sitterPerHourCents: number; sitterTotalCents: number; rateCents?: number; feeMode?: string; isFreeBooking?: boolean } }
interface Job { id: string; date: string; startTime: string; hours: number; status: string; familyName: string; sitterTotalCents: number; address?: string; startAt: { toMillis(): number }; doneBySitter?: boolean }

/** Home for a babysitter 18+: new jobs near her, her jobs, and her bank. */
export default function SitterHome() {
  const { user, logOut } = useSession();
  const test = useTestMode();
  const now = useNow();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [bankReady, setBankReady] = useState<boolean | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { bank } = useLocalSearchParams<{ bank?: string }>();

  useEffect(() => {
    if (!user) return;
    const u0 = onSnapshot(doc(db, 'sitters', user.uid), (s) => setMe((s.data() as Me) ?? null), () => setMe(null));
    const u1 = onSnapshot(doc(db, 'parents', user.uid), (s) => setBankReady(Boolean(s.data()?.payouts?.ready)));
    const u2 = onSnapshot(query(collection(db, 'offers'), where('parentId', '==', user.uid), where('status', '==', 'sent')),
      (s) => setOffers(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Offer, 'id'>) }))));
    const u3 = onSnapshot(query(collection(db, 'jobs'), where('parentId', '==', user.uid), where('status', 'in', ['accepted', 'arrived'])),
      async (s) => setJobs(await Promise.all(s.docs.map(async (d) => {
        const priv = await getDoc(doc(db, 'jobs', d.id, 'private', 'details')).catch(() => null);
        return { id: d.id, ...(d.data() as Omit<Job, 'id'>), address: priv?.data()?.address };
      }))));
    return () => { u0(); u1(); u2(); u3(); };
  }, [user]);

  useEffect(() => {
    if (user && bank) httpsCallable(functions, 'refreshPayoutStatus')({}).catch(() => undefined);
  }, [user, bank]);

  if (!user) return <Redirect href="/" />;
  if (me === undefined) return <Screen><Loading /></Screen>;
  if (me === null) return <Redirect href="/sitter/profile" />;

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setError(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }
  const respond = (offerId: string, accept: boolean) => run(offerId + accept, async () => {
    const res = await httpsCallable<object, { accepted: boolean }>(functions, 'respondToOffer')({ offerId, accept });
    if (accept && !res.data.accepted) throw Object.assign(new Error('Sorry, someone else took this job first.'), { code: 'functions/taken' });
  });
  const act = (name: string, jobId: string) => run(name + jobId, () => httpsCallable(functions, name)({ jobId }));

  const earningsAhead = jobs.reduce((sum, j) => sum + (j.sitterTotalCents || 0), 0);

  return (
    <Screen home title={`Hi ${me.firstName}`} subtitle="Babysitting jobs near you, at the pay you choose.">
      <AlertsBox uid={user.uid} />
      <ErrorText text={error} />
      {me.status === 'pending' && (
        <Card accent="gold"><Row><H2>We’re checking your ID</H2><Pill text="In review" tone="lamp" dot /></Row><P muted>Usually within a day. You’ll start getting jobs once you’re approved.</P></Card>)}
      <StatusNotice status={me.status} note={me.reviewNote} fixTitle="Update my settings and ID" onFix={me.status === 'suspended' ? undefined : () => router.push('/sitter/profile')} />
      {me.rating?.count ? <Row><Text style={st.quiet}>Your rating from families</Text><RatingBadge rating={me.rating} /></Row> : null}
      {me.status === 'paused' && (
        <Card><Row><H2>Job alerts are paused</H2><Pill text="Paused" tone="muted" /></Row><P muted>Turn them back on in My settings.</P></Card>)}

      {/* At a glance */}
      <View style={st.glance}>
        <Glance value={String(offers.length)} label={offers.length === 1 ? 'new offer' : 'new offers'} highlight={offers.length > 0} />
        <Glance value={String(jobs.length)} label={jobs.length === 1 ? 'upcoming job' : 'upcoming jobs'} />
        <Glance value={dollars(earningsAhead)} label="pay coming" />
      </View>

      {/* 1. New job offers */}
      <Section title="New job offers" right={offers.length ? <Pill text={`${offers.length} new`} tone="lamp" dot /> : undefined}>
        {offers.map((o) => (
          <OfferCard key={o.id} area={o.summary.area}
            when={`${dateLabel(o.summary.date)} · ${timeLabel(o.summary.startTime)}`}
            where={`${o.summary.hours} hours · ${kidsLabel(o.summary.kids, o.summary.ages)}`}
            pay={dollars(o.summary.sitterPerHourCents)} total={dollars(o.summary.sitterTotalCents)} walk={o.walkMinutes} note={feeNote(o.summary, 'you')} familyRating={o.familyRating}>
            <View style={{ flex: 2, minWidth: 160 }}><Button size="lg" title="Take this job" onPress={() => respond(o.id, true)} busy={busy === o.id + 'true'} /></View>
            <View style={{ flex: 1, minWidth: 90 }}><Button size="lg" kind="outline" title="Skip" onPress={() => respond(o.id, false)} busy={busy === o.id + 'false'} /></View>
          </OfferCard>
        ))}
        {!offers.length && (
          <View style={st.empty}>
            <View style={st.emptyIcon}><Text style={st.emptyIconText}>✦</Text></View>
            <Text style={st.emptyTitle}>{me.status === 'approved' ? 'No new jobs right now' : 'Job offers show up here'}</Text>
            <Text style={st.emptyText}>{me.status === 'approved' ? 'We’ll alert you when a family near you books.' : 'Once you’re approved, families near you appear here.'}</Text>
          </View>
        )}
      </Section>

      {/* 2. Upcoming jobs and their progress */}
      <Section title="Upcoming jobs" right={jobs.length ? <Pill text={String(jobs.length)} tone="muted" /> : undefined}>
        {jobs.length === 0 ? (
          <Text style={st.quiet}>Jobs you take show up here, with the address and each step.</Text>
        ) : jobs.map((j) => (
          <BookingCard key={j.id} date={j.date} when={`${dateLabel(j.date)} · ${timeLabel(j.startTime)}`}
            details={`${j.familyName} · ${j.hours} hours`}
            amount={dollars(j.sitterTotalCents)} amountLabel={test ? 'test, no real pay' : bankReady ? 'to your bank' : 'waits for your bank'}
            status={j.status === 'arrived' ? { text: 'Arrived ✓', tone: 'ok' } : { text: 'Booked', tone: 'info' }}>
            {j.address ? (
              <View style={st.addr}><View style={st.pin} /><Text style={st.addrText}><Text style={{ fontFamily: fonts.bold }}>Address: </Text>{j.address}</Text></View>
            ) : null}
            <Progress steps={['Booked', 'Arrived', 'Finished', 'Paid']} current={j.doneBySitter ? 2 : j.status === 'arrived' ? 1 : 0} />
            {j.status === 'accepted' && <Button kind="dark" title="I arrived" onPress={() => act('checkIn', j.id)} busy={busy === 'checkIn' + j.id} />}
            {j.doneBySitter ? <P muted>You said you finished. The family was told; they confirm and you get paid.</P>
              : now >= j.startAt.toMillis() && <Button title="I finished" onPress={() => act('confirmDone', j.id)} busy={busy === 'confirmDone' + j.id} />}
          </BookingCard>
        ))}
      </Section>

      <FinishedToReview uid={user.uid} />

      {/* 3. Bank and payment status */}
      {test ? (
        <Section title="Payments"><TestBanner text="We’re testing the app, so no bank is needed and no real pay is sent." /></Section>
      ) : (
      <Section title="Payments">
          <Card accent={bankReady ? 'green' : 'gold'}>
            <View style={st.bankTop}>
              <View style={[st.bankIcon, bankReady && { backgroundColor: colors.okSoft }]}><Text style={[st.bankIconText, bankReady && { color: colors.ok }]}>$</Text></View>
              <View style={{ flex: 1, gap: 2 }}>
                <H2>Your bank</H2>
                <Text style={st.bankSub}>Secured by Stripe</Text>
              </View>
              {bankReady ? <Pill text="✓ Connected" tone="ok" /> : <Pill text="Not connected" tone="lamp" />}
            </View>
            {jobs.length > 0 && (
              <View style={st.payRow}>
                <Text style={st.payRowLabel}>Pay from upcoming jobs</Text>
                <Text style={st.payRowValue}>{dollars(earningsAhead)}</Text>
              </View>
            )}
            <P muted={Boolean(bankReady)}>{bankReady ? 'Your pay goes to this account after each job.' : 'Connect your bank so you can get paid. It is done on Stripe’s secure page. Pay you earn before that waits for you.'}</P>
            {!bankReady && <Button title="Connect my bank" onPress={() => run('bank', () => openStripeStep('startPayoutSetup'))} busy={busy === 'bank'} />}
          </Card>
        </Section>
      )}

      {/* 4. Profile and availability */}
      <Section title="Profile and availability">
        <ListGroup>
          <ListRow title="My settings" subtitle="Availability, pay, walking distance and photo ID" onPress={() => router.push('/sitter/profile')} />
          <ListRow title="Help & support" subtitle="Report a problem, a safety concern, or ask a question" onPress={() => router.push('/help')} />
          <ListRow title="Delete account" subtitle="Remove your account and details" onPress={() => router.push('/delete-account')} />
          <ListRow title="Sign out" danger last onPress={() => logOut().then(() => router.replace('/'))} />
        </ListGroup>
      </Section>
    </Screen>
  );
}

function Glance({ value, label, highlight }: { value: string; label: string; highlight?: boolean }) {
  return (
    <View style={[st.glanceBox, highlight && st.glanceHot]}>
      <Text style={[st.glanceValue, highlight && { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[st.glanceLabel, highlight && { color: 'rgba(255,255,255,0.85)' }]}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  glance: { flexDirection: 'row', gap: 10 },
  glanceBox: { flex: 1, backgroundColor: colors.panel, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, paddingVertical: 12, paddingHorizontal: 12, gap: 2, boxShadow: shadow.card },
  glanceHot: { backgroundColor: colors.primary, borderColor: colors.primary },
  glanceValue: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, color: colors.primaryDeep, fontVariant: ['tabular-nums'] },
  glanceLabel: { fontFamily: fonts.semi, fontSize: 12, color: colors.muted },
  emptyIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyIconText: { fontSize: 18, color: colors.honeyDeep },
  quiet: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  addr: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  pin: { width: 10, height: 10, borderRadius: 5, borderWidth: 2.5, borderColor: colors.primary, marginTop: 6 },
  addrText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.panelAlt, borderRadius: radius.md, padding: 12 },
  payRowLabel: { fontFamily: fonts.semi, fontSize: 14, color: colors.muted },
  payRowValue: { fontFamily: fonts.display, fontSize: 22, color: colors.text, fontVariant: ['tabular-nums'] },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.lineStrong, borderRadius: radius.lg, padding: 22, alignItems: 'center', gap: 4 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  emptyText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted, textAlign: 'center' },
  bankTop: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  bankIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.honeySoft, alignItems: 'center', justifyContent: 'center' },
  bankIconText: { fontFamily: fonts.display, fontSize: 24, color: colors.honeyDeep },
  bankSub: { fontFamily: fonts.semi, fontSize: 13, color: colors.muted },
});
