import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { dateLabel, dollars, timeLabel } from '@/lib/format';
import { openStripeStep, useNow } from '@/lib/payments';
import { errorText, useSession } from '@/lib/session';
import { AlertsBox } from '@/ui/alerts';
import { Button, Card, ErrorText, H2, Loading, P, Pill, Row, Screen } from '@/ui/kit';

interface Sitter { id: string; firstName: string; age: number; status: string; channel: string; maxWalkMinutes: number; minRateCents: number }
interface Offer { id: string; sitterName: string; walkMinutes: number; summary: { dateLabel: string; date: string; startTime: string; hours: number; kids: number; area: string; sitterPerHourCents: number; sitterTotalCents: number; code: string } }
interface Job { id: string; date: string; startTime: string; hours: number; status: string; sitterName: string; familyName: string; sitterTotalCents: number; address?: string; startAt: { toMillis(): number }; doneBySitter?: boolean; problem?: unknown; sitterChannel?: string }
interface Payouts { accountId?: string; ready?: boolean }

const STATUS: Record<string, { text: string; tone: 'ok' | 'lamp' | 'bad' | 'muted' }> = {
  pending: { text: 'Waiting for approval', tone: 'lamp' }, approved: { text: 'Getting jobs', tone: 'ok' },
  paused: { text: 'Paused', tone: 'muted' }, blocked: { text: 'Not approved', tone: 'bad' },
};
const CHANNEL: Record<string, string> = { text: 'Texts', call: 'Phone calls', app: 'App' };

/** The father's home: his daughters, job offers waiting for an answer, and jobs in progress. */
export default function ParentHome() {
  const { user, logOut } = useSession();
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

      {jobs.map((j) => (
        <Card key={j.id} tone="ok">
          <Row><H2>{j.sitterName}: {dateLabel(j.date)}</H2><Pill text={j.status === 'arrived' ? 'Arrived ✓' : 'Booked'} tone="ok" /></Row>
          <P>{j.familyName} · {j.address ?? ''}</P>
          <P muted>{timeLabel(j.startTime)} · {j.hours} hours · {dollars(j.sitterTotalCents)} to your account</P>
          {j.status === 'accepted' && <Button kind="dark" title={`${j.sitterName} arrived`} onPress={() => act('checkIn', j.id)} busy={busy === 'checkIn' + j.id} />}
          {j.doneBySitter && <P muted>{j.sitterName} said she finished. Waiting for the family to confirm.</P>}
          {/* Girls with a phone text 3 themselves; this button is only for a daughter who uses your app. */}
          {!j.doneBySitter && now >= j.startAt.toMillis() && j.sitterChannel === 'app' && (
            <Button title={`${j.sitterName} finished`} onPress={() => act('confirmDone', j.id)} busy={busy === 'confirmDone' + j.id} />)}
        </Card>
      ))}

      {offers.length > 0 && <H2>New jobs for your daughters</H2>}
      {offers.map((o) => (
        <Card key={o.id} tone="lamp">
          <Row><P style={{ fontWeight: '700' }}>For {o.sitterName}: {dateLabel(o.summary.date)} {timeLabel(o.summary.startTime)}</P><Pill text={`${o.walkMinutes} min walk`} tone="lamp" /></Row>
          <P>{o.summary.area} · {o.summary.hours} hours · {o.summary.kids} {o.summary.kids === 1 ? 'child' : 'children'}</P>
          <P style={{ fontWeight: '700' }}>{dollars(o.summary.sitterPerHourCents)}/hour · {dollars(o.summary.sitterTotalCents)} total</P>
          <Row>
            <Button title={`Accept for ${o.sitterName}`} onPress={() => respond(o.id, true)} busy={busy === o.id + 'true'} />
            <Button kind="ghost" title="Skip" onPress={() => respond(o.id, false)} busy={busy === o.id + 'false'} />
          </Row>
        </Card>
      ))}

      <H2>Daughters</H2>
      {sitters.length === 0 && <P muted>No daughters yet. Add one to start getting babysitting jobs.</P>}
      {sitters.map((s) => {
        const st = STATUS[s.status] ?? { text: s.status, tone: 'muted' as const };
        return (
          <Pressable key={s.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/parent/daughter', params: { id: s.id } })}>
            <Card>
              <Row><P style={{ fontWeight: '700' }}>{s.firstName}, {s.age}</P><Pill text={st.text} tone={st.tone} /></Row>
              <P muted>{CHANNEL[s.channel]} · up to {s.maxWalkMinutes} min walk · from {dollars(s.minRateCents)}/hour</P>
            </Card>
          </Pressable>
        );
      })}
      <Button kind="dark" title="+ Add a daughter" onPress={() => router.push('/parent/daughter')} />

      <Card tone={payouts?.ready ? undefined : 'lamp'}>
        <Row><H2>Your bank</H2>{payouts?.ready && <Pill text="✓ Connected" tone="ok" />}</Row>
        <P>{payouts?.ready
          ? 'Your daughters’ pay goes to this account after each job.'
          : 'Connect your bank so your daughters’ pay can be sent to you. It is done on Stripe’s secure page. Pay earned before you connect waits for you.'}</P>
        {!payouts?.ready && <Button title={payouts?.accountId ? 'Finish connecting your bank' : 'Connect your bank'} onPress={connectBank} busy={busy === 'bank'} />}
      </Card>
      <Button kind="ghost" title="Your details" onPress={() => router.push('/parent/profile')} />
      <Button kind="ghost" title="Sign out" onPress={() => logOut().then(() => router.replace('/'))} />
    </Screen>
  );
}
