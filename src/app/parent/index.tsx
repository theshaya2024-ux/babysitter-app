import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { dateLabel, dollars, timeLabel, feeNote, Ages, kidsLabel } from '@/lib/format';
import { openStripeStep, useNow } from '@/lib/payments';
import { useTestMode } from '@/lib/config';
import { errorText, useSession } from '@/lib/session';
import { AlertsBox } from '@/ui/alerts';
import { BookingCard, OfferCard } from '@/ui/cards';
import { TestBanner } from '@/ui/test-banner';
import { FinishedToReview } from '@/ui/reviews';
import { StatusNotice } from '@/ui/trust';
import { Avatar, Button, Card, ErrorText, H2, ListGroup, ListRow, Loading, P, Pill, Progress, Row, Screen, Section } from '@/ui/kit';
import { colors, fonts, radius, shadow } from '@/ui/theme';

interface Sitter { id: string; firstName: string; age: number; status: string; channel: string; maxWalkMinutes: number; minRateCents: number; reviewNote?: string; rating?: { avg: number; count: number } }
interface Offer { id: string; sitterName: string; walkMinutes: number; familyRating?: { avg: number; count: number }; summary: { dateLabel: string; date: string; startTime: string; hours: number; kids: number; ages?: Ages; area: string; sitterPerHourCents: number; sitterTotalCents: number; code: string; rateCents?: number; feeMode?: string; isFreeBooking?: boolean } }
interface Job { id: string; date: string; startTime: string; hours: number; status: string; sitterName: string; familyName: string; sitterTotalCents: number; address?: string; startAt: { toMillis(): number }; doneBySitter?: boolean; problem?: unknown; sitterChannel?: string }
interface Payouts { accountId?: string; ready?: boolean }

const STATUS: Record<string, { text: string; tone: 'ok' | 'lamp' | 'bad' | 'muted' }> = {
  pending: { text: 'Waiting for approval', tone: 'lamp' }, approved: { text: 'Getting jobs', tone: 'ok' },
  paused: { text: 'Paused', tone: 'muted' }, blocked: { text: 'Not approved', tone: 'bad' }, rejected: { text: 'Not approved', tone: 'bad' },
  needs_info: { text: 'More info needed', tone: 'lamp' }, suspended: { text: 'On hold', tone: 'bad' },
};
const CHANNEL: Record<string, string> = { text: 'Texts', call: 'Phone calls', app: 'App' };

/** The parent's home: their daughters, job offers waiting for an answer, and jobs in progress. */
export default function ParentHome() {
  const { user, logOut } = useSession();
  const test = useTestMode();
  const [hasProfile, setHasProfile] = useState<boolean | null>(null);
  const now = useNow();
  const [payouts, setPayouts] = useState<Payouts | null>(null);
  const { bank } = useLocalSearchParams<{ bank?: string }>();
  const [sitters, setSitters] = useState<Sitter[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const u0 = onSnapshot(doc(db, 'parents', user.uid), (s) => { setHasProfile(s.exists()); setPayouts(s.data()?.payouts ?? null); }, () => setHasProfile(false));
    const u1 = onSnapshot(query(collection(db, 'sitters'), where('parentId', '==', user.uid)),
      (s) => setSitters(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Sitter, 'id'>) }))));
    const u2 = onSnapshot(query(collection(db, 'offers'), where('parentId', '==', user.uid), where('status', '==', 'sent')),
      (s) => setOffers(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Offer, 'id'>) }))));
    const u3 = onSnapshot(query(collection(db, 'jobs'), where('parentId', '==', user.uid), where('status', 'in', ['accepted', 'arrived'])),
      async (s) => {
        const list = await Promise.all(s.docs.map(async (d) => {
          const priv = await getDoc(doc(db, 'jobs', d.id, 'private', 'details')).catch(() => null);
          return { id: d.id, ...(d.data() as Omit<Job, 'id'>), address: priv?.data()?.address };
        }));
        setJobs(list);
      });
    return () => { u0(); u1(); u2(); u3(); };
  }, [user]);

  // Back from Stripe's bank page: ask Stripe if it's ready (the webhook does this too).
  useEffect(() => {
    if (user && bank) httpsCallable(functions, 'refreshPayoutStatus')({}).catch(() => undefined);
  }, [user, bank]);

  if (!user) return <Redirect href="/" />;
  if (hasProfile === null) return <Screen><Loading /></Screen>;
  if (!hasProfile) return <Redirect href="/parent/profile" />;

  async function respond(offerId: string, accept: boolean) {
    setBusy(offerId + accept); setError(null);
    try {
      const res = await httpsCallable<object, { accepted: boolean }>(functions, 'respondToOffer')({ offerId, accept });
      if (accept && !res.data.accepted) setError('Sorry, another girl took this job first.');
    } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }
  async function act(name: string, jobId: string) {
    setBusy(name + jobId); setError(null);
    try { await httpsCallable(functions, name)({ jobId }); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }
  async function connectBank() {
    setBusy('bank'); setError(null);
    try { await openStripeStep('startPayoutSetup'); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }

  return (
    <Screen home title="My daughters" subtitle="Jobs nearby, at the pay you choose.">
      <AlertsBox uid={user.uid} />
      <ErrorText text={error} />
      {sitters.filter((x) => ['needs_info', 'rejected', 'blocked', 'suspended'].includes(x.status)).map((x) => (
        <StatusNotice key={x.id} status={x.status} note={x.reviewNote} who={x.firstName} fixTitle={`Update ${x.firstName}’s details`}
          onFix={x.status === 'suspended' ? undefined : () => router.push({ pathname: '/parent/daughter', params: { id: x.id } })} />
      ))}

      {offers.length > 0 && (
        <Section title="New job offers" right={<Pill text={`${offers.length} waiting`} tone="lamp" dot />}>
          {offers.map((o) => (
            <OfferCard key={o.id} eyebrow={`For ${o.sitterName}`}
              when={`${dateLabel(o.summary.date)} · ${timeLabel(o.summary.startTime)}`}
              area={o.summary.area} where={`${o.summary.hours} hours · ${kidsLabel(o.summary.kids, o.summary.ages)}`}
              pay={dollars(o.summary.sitterPerHourCents)} total={dollars(o.summary.sitterTotalCents)} walk={o.walkMinutes} note={feeNote(o.summary, 'her')} familyRating={o.familyRating}>
              <View style={{ flex: 2, minWidth: 160 }}><Button title={`Accept for ${o.sitterName}`} onPress={() => respond(o.id, true)} busy={busy === o.id + 'true'} /></View>
              <View style={{ flex: 1, minWidth: 90 }}><Button kind="ghost" title="Skip" onPress={() => respond(o.id, false)} busy={busy === o.id + 'false'} /></View>
            </OfferCard>
          ))}
        </Section>
      )}

      {jobs.length > 0 && (
        <Section title="Upcoming jobs">
          {jobs.map((j) => (
            <BookingCard key={j.id} date={j.date} when={`${j.sitterName}: ${dateLabel(j.date)}`}
              details={`${timeLabel(j.startTime)} · ${j.hours} hours · ${j.familyName}`}
              amount={dollars(j.sitterTotalCents)} amountLabel={test ? 'test, no real pay' : 'to your bank'}
              status={j.status === 'arrived' ? { text: 'Arrived ✓', tone: 'ok' } : { text: 'Booked', tone: 'info' }}>
              {j.address ? <P><Text style={{ fontWeight: '700' }}>Address: </Text>{j.address}</P> : null}
              <Progress steps={['Booked', 'Arrived', 'Finished']} current={j.doneBySitter ? 2 : j.status === 'arrived' ? 1 : 0} />
              {j.status === 'accepted' && <Button kind="dark" title={`${j.sitterName} arrived`} onPress={() => act('checkIn', j.id)} busy={busy === 'checkIn' + j.id} />}
              {j.doneBySitter && <P muted>{j.sitterName} said she finished. Waiting for the family to confirm.</P>}
              {/* Girls with a phone text 3 themselves; this button is only for a daughter who uses your app. */}
              {!j.doneBySitter && now >= j.startAt.toMillis() && j.sitterChannel === 'app' && (
                <Button title={`${j.sitterName} finished`} onPress={() => act('confirmDone', j.id)} busy={busy === 'confirmDone' + j.id} />)}
            </BookingCard>
          ))}
        </Section>
      )}

      <FinishedToReview uid={user.uid} />

      <Section title="Daughters">
        {sitters.length === 0 && (
          <View style={st.empty}>
            <Text style={st.emptyTitle}>No daughters yet</Text>
            <Text style={st.emptyText}>Add one to start getting babysitting jobs nearby.</Text>
          </View>
        )}
        {sitters.map((s) => {
          const sst = STATUS[s.status] ?? { text: s.status, tone: 'muted' as const };
          return (
            <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`${s.firstName}, ${s.age}: ${sst.text}`}
              onPress={() => router.push({ pathname: '/parent/daughter', params: { id: s.id } })}
              style={({ pressed }) => [st.daughter, pressed && { opacity: 0.9 }]}>
              <Avatar name={s.firstName} size={52} tone={s.status === 'approved' ? 'green' : 'gold'} />
              <View style={{ flex: 1, gap: 6 }}>
                <Row>
                  <Text style={st.daughterName}>{s.firstName}, {s.age}</Text>
                  <Pill text={sst.text} tone={sst.tone} dot={s.status === 'approved'} />
                </Row>
                <View style={st.tags}>
                  <Text style={st.tag}>{CHANNEL[s.channel]}</Text>
                  <Text style={st.tag}>Up to {s.maxWalkMinutes} min walk</Text>
                  <Text style={st.tag}>From {dollars(s.minRateCents)}/hour</Text>
                  {s.rating?.count ? <Text style={[st.tag, { color: colors.honeyInk }]}>★ {s.rating.avg.toFixed(1)} ({s.rating.count})</Text> : null}
                </View>
              </View>
              <Text style={st.chev}>›</Text>
            </Pressable>
          );
        })}
        <Button kind="outline" title="+ Add a daughter" onPress={() => router.push('/parent/daughter')} />
      </Section>

      {test ? (
        <Section title="Payments"><TestBanner text="We’re testing the app, so no bank is needed and no real pay is sent." /></Section>
      ) : (
      <Section title="Payments">
          <Card accent={payouts?.ready ? 'green' : 'gold'}>
            <View style={st.bankTop}>
              <View style={[st.bankIcon, payouts?.ready && { backgroundColor: colors.okSoft }]}><Text style={[st.bankIconText, payouts?.ready && { color: colors.ok }]}>$</Text></View>
              <View style={{ flex: 1, gap: 2 }}>
                <H2>Your bank</H2>
                <Text style={st.bankSub}>Secured by Stripe</Text>
              </View>
              {payouts?.ready ? <Pill text="✓ Connected" tone="ok" /> : <Pill text="Not connected" tone="lamp" />}
            </View>
            <P muted={payouts?.ready}>{payouts?.ready
              ? 'Your daughters’ pay goes to this account after each job.'
              : 'Connect your bank so your daughters’ pay can be sent to you. It is done on Stripe’s secure page. Pay earned before you connect waits for you.'}</P>
            {!payouts?.ready && <Button title={payouts?.accountId ? 'Finish connecting your bank' : 'Connect your bank'} onPress={connectBank} busy={busy === 'bank'} />}
          </Card>
        </Section>
      )}

      <Section title="Account settings">
        <ListGroup>
          <ListRow title="Your details" subtitle="Name, phone and address" onPress={() => router.push('/parent/profile')} />
          <ListRow title="Help & support" subtitle="Report a problem, a safety concern, or ask a question" onPress={() => router.push('/help')} />
          <ListRow title="Delete account" subtitle="Remove your account and details" onPress={() => router.push('/delete-account')} />
          <ListRow title="Sign out" danger last onPress={() => logOut().then(() => router.replace('/'))} />
        </ListGroup>
      </Section>
    </Screen>
  );
}

const st = StyleSheet.create({
  empty: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.lineStrong, borderRadius: radius.lg, padding: 22, alignItems: 'center', gap: 4 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  emptyText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted, textAlign: 'center' },
  daughter: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 16, boxShadow: shadow.card },
  daughterName: { fontFamily: fonts.display, fontSize: 22, lineHeight: 27, color: colors.text },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { fontFamily: fonts.semi, fontSize: 13, color: colors.muted, backgroundColor: colors.panelAlt, borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  chev: { fontSize: 26, color: colors.faint },
  bankTop: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  bankIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.honeySoft, alignItems: 'center', justifyContent: 'center' },
  bankIconText: { fontFamily: fonts.display, fontSize: 24, color: colors.honeyDeep },
  bankSub: { fontFamily: fonts.semi, fontSize: 13, color: colors.muted },
});
