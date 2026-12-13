import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';

import { db, functions } from '@/lib/firebase';
import { dateLabel, dollars, timeLabel } from '@/lib/format';
import { openStripeStep, useNow } from '@/lib/payments';
import { errorText, useSession } from '@/lib/session';
import { AlertsBox } from '@/ui/alerts';
import { Button, Card, ErrorText, H2, Loading, P, Pill, Row, Screen } from '@/ui/kit';

interface Me { firstName: string; status: string }
interface Offer { id: string; walkMinutes: number; summary: { date: string; startTime: string; hours: number; kids: number; area: string; sitterPerHourCents: number; sitterTotalCents: number } }
interface Job { id: string; date: string; startTime: string; hours: number; status: string; familyName: string; sitterTotalCents: number; address?: string; startAt: { toMillis(): number }; doneBySitter?: boolean }

/** Home for a babysitter 18+: new jobs near her, her jobs, and her bank. */
export default function SitterHome() {
  const { user, logOut } = useSession();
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

  return (
    <Screen home title={`Hi ${me.firstName}`} subtitle="Babysitting jobs near you, at the pay you choose.">
      <AlertsBox uid={user.uid} />
      <ErrorText text={error} />
      {me.status === 'pending' && <Card tone="lamp"><H2>We’re checking your ID</H2><P>Usually within a day. You’ll start getting jobs once you’re approved.</P></Card>}
      {me.status === 'blocked' && <Card tone="bad"><H2>Not approved</H2><P>Please contact us.</P></Card>}
      {me.status === 'paused' && <Card><P>Job alerts are paused. Turn them back on in My settings.</P></Card>}

      {jobs.map((j) => (
        <Card key={j.id} tone="ok">
          <Row><H2>{dateLabel(j.date)} · {timeLabel(j.startTime)}</H2><Pill text={j.status === 'arrived' ? 'Arrived ✓' : 'Booked'} tone="ok" /></Row>
          <P>{j.familyName} · {j.address ?? ''}</P>
          <P muted>{j.hours} hours · {dollars(j.sitterTotalCents)} to your bank</P>
          {j.status === 'accepted' && <Button kind="dark" title="I arrived" onPress={() => act('checkIn', j.id)} busy={busy === 'checkIn' + j.id} />}
          {j.doneBySitter ? <P muted>You said you finished. The family was told; they confirm and you get paid.</P>
            : now >= j.startAt.toMillis() && <Button title="I finished" onPress={() => act('confirmDone', j.id)} busy={busy === 'confirmDone' + j.id} />}
        </Card>
      ))}

      {offers.length > 0 && <H2>New jobs near you</H2>}
      {offers.map((o) => (
        <Card key={o.id} tone="lamp">
          <Row><P style={{ fontWeight: '700' }}>{dateLabel(o.summary.date)} {timeLabel(o.summary.startTime)}</P><Pill text={`${o.walkMinutes} min walk`} tone="lamp" /></Row>
          <P>{o.summary.area} · {o.summary.hours} hours · {o.summary.kids} {o.summary.kids === 1 ? 'child' : 'children'}</P>
          <P style={{ fontWeight: '700' }}>{dollars(o.summary.sitterPerHourCents)}/hour · {dollars(o.summary.sitterTotalCents)} total</P>
          <Row>
            <Button title="Take this job" onPress={() => respond(o.id, true)} busy={busy === o.id + 'true'} />
            <Button kind="ghost" title="Skip" onPress={() => respond(o.id, false)} busy={busy === o.id + 'false'} />
          </Row>
        </Card>
      ))}
      {me.status === 'approved' && !jobs.length && !offers.length && <P muted>No new jobs right now. We’ll alert you when a family near you books.</P>}

      <Card tone={bankReady ? undefined : 'lamp'}>
        <Row><H2>Your bank</H2>{bankReady && <Pill text="✓ Connected" tone="ok" />}</Row>
        <P>{bankReady ? 'Your pay goes to this account after each job.' : 'Connect your bank so you can get paid. It is done on Stripe’s secure page. Pay you earn before that waits for you.'}</P>
        {!bankReady && <Button title="Connect my bank" onPress={() => run('bank', () => openStripeStep('startPayoutSetup'))} busy={busy === 'bank'} />}
      </Card>
      <Button kind="ghost" title="My settings" onPress={() => router.push('/sitter/profile')} />
      <Button kind="ghost" title="Sign out" onPress={() => logOut().then(() => router.replace('/'))} />
    </Screen>
  );
}
