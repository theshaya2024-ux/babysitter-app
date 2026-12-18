import { router, useLocalSearchParams } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';

import { db, functions } from '@/lib/firebase';
import { dateLabel, dollars, JOB_STATUS, timeLabel, Ages, kidsLabel } from '@/lib/format';
import { PAYMENT_TEXT, useNow } from '@/lib/payments';
import { errorText } from '@/lib/session';
import { Button, Card, ErrorText, Field, H2, Loading, MoneyLine, P, Pill, Screen } from '@/ui/kit';
import { TestBanner } from '@/ui/test-banner';
import { BookingTracker, RatingBadge, ReviewBox } from '@/ui/trust';

interface Job {
  date: string; startTime: string; hours: number; kids: number; ages?: Ages; status: string; offersSent: number;
  sitterName: string | null; isFreeBooking: boolean; sitterTotalCents: number; feeTotalCents: number; familyTotalCents: number;
  startAt: { toMillis(): number };
  payment?: { status: string; test?: boolean };
  doneBySitter?: boolean; doneByFamily?: boolean;
  problem?: { note: string; by: string; resolved?: string } | null;
  sitterRating?: { avg: number; count: number }; reviewedByFamily?: boolean;
}

/** One booking, updating live: looking → coming → arrived → finished. */
export default function FamilyJob() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const now = useNow();
  const [reporting, setReporting] = useState(false);
  const [note, setNote] = useState('');

  const [missing, setMissing] = useState(false);
  // A wrong or old link: the booking doesn't exist, or it isn't this family's (the database then refuses).
  useEffect(() => onSnapshot(doc(db, 'jobs', id), (s) => { setJob((s.data() as Job) ?? null); setMissing(!s.exists()); },
    (e) => { if ((e as { code?: string }).code === 'permission-denied') setMissing(true); else setError(errorText(e)); }), [id]);

  async function call(name: string, extra: object = {}) {
    setBusy(name); setError(null);
    try { await httpsCallable(functions, name)({ jobId: id, ...extra }); setConfirmCancel(false); setReporting(false); }
    catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }

  if (missing) return (
    <Screen title="Booking not found">
      <P>We couldn’t find this booking. The link may be old or wrong.</P>
      <Button title="Back to my home page" onPress={() => router.replace('/family')} />
    </Screen>
  );
  if (!job) return <Screen>{error ? <ErrorText text={error} /> : <Loading />}</Screen>;
  const st = JOB_STATUS[job.status] ?? { text: job.status, tone: 'muted' as const };
  const active = job.status === 'accepted' || job.status === 'arrived';
  const started = now >= job.startAt.toMillis();

  return (
    <Screen title={dateLabel(job.date)}>
      <Pill text={st.text} tone={st.tone} />
      <P muted>{timeLabel(job.startTime)} · {job.hours} hours · {kidsLabel(job.kids, job.ages)}</P>
      <Card><BookingTracker status={job.status} payment={job.payment?.status} sitterName={job.sitterName} /></Card>

      {job.status === 'open' && (
        <Card tone="lamp">
          <H2>{job.offersSent > 0 ? `Sent to ${job.offersSent} babysitter${job.offersSent === 1 ? '' : 's'}` : 'No babysitter nearby is free yet'}</H2>
          <P>{job.offersSent > 0 ? 'They got a text, a call or an app alert. The first to accept gets the job, and we’ll text you.' : 'We’ll keep this open. Try a higher pay or a different time if it’s urgent.'}</P>
        </Card>
      )}
      {(job.status === 'accepted' || job.status === 'arrived') && (
        <Card tone="ok">
          <H2>{job.sitterName} {job.status === 'arrived' ? 'is there' : 'is coming'}</H2>
          <RatingBadge rating={job.sitterRating} />
          <P>Her ID was checked and she was approved by us. Her parent gets updates too.</P>
        </Card>
      )}

      <Card>
        <MoneyLine label="Babysitter" value={dollars(job.sitterTotalCents)} />
        <MoneyLine label="Transaction fee" value={job.isFreeBooking ? 'FREE' : dollars(job.feeTotalCents)} />
        <MoneyLine label="Total" value={dollars(job.familyTotalCents)} strong />
        {job.payment && (job.payment.test ? <TestBanner text="Test booking: no money is held, charged or paid." /> : <P muted>{PAYMENT_TEXT[job.payment.status] ?? job.payment.status}</P>)}
      </Card>

      <ErrorText text={error} />
      {job.status === 'accepted' && <Button title="She arrived" onPress={() => call('checkIn')} busy={busy === 'checkIn'} />}
      {active && started && !job.problem && (
        job.doneByFamily ? (
          <Card><P>You said the job is done. {job.doneBySitter ? 'Finishing payment…' : `Waiting for ${job.sitterName} to say she finished too. If she forgets, it finishes 12 hours after the end time.`}</P></Card>
        ) : (
          <Card>
            <H2>Is the job finished?</H2>
            <P>{job.doneBySitter ? `${job.sitterName} says she finished. ` : ''}When you tap “Job done”, {job.payment?.test ? 'the test booking is finished (nothing is charged).' : `${dollars(job.familyTotalCents)} is charged and her pay goes to her parent.`}</P>
            <Button kind="dark" title="Job done" onPress={() => call('confirmDone')} busy={busy === 'confirmDone'} />
          </Card>
        )
      )}
      {active && started && !job.problem && (
        reporting ? (
          <Card tone="bad">
            <H2>Report a problem</H2>
            <P>Nothing will be charged until we look at it. We’ll call you.</P>
            <Field label="What happened?" value={note} onChangeText={setNote} multiline />
            <Button kind="danger" title="Send" onPress={() => call('reportProblem', { note })} busy={busy === 'reportProblem'} />
            <Button kind="ghost" title="Back" onPress={() => setReporting(false)} />
          </Card>
        ) : <Button kind="ghost" title="Report a problem" onPress={() => setReporting(true)} />
      )}
      {job.problem && !job.problem.resolved && (
        <Card tone="lamp"><H2>Problem reported</H2><P>{job.problem.note}</P><P muted>Nothing is charged until we look at it. We’ll be in touch.</P></Card>
      )}
      {job.status === 'completed' && <Card tone="ok"><P>{job.payment?.test ? 'Thank you! Test booking finished. Nothing was charged.' : `Thank you! ${dollars(job.familyTotalCents)} was charged to your card.`}</P></Card>}
      {job.status === 'completed' && job.sitterName && <ReviewBox jobId={id} about={job.sitterName} done={job.reviewedByFamily} />}
      {(job.status === 'open' || job.status === 'accepted') && (
        confirmCancel ? (
          <Card tone="bad">
            <P>Cancel this booking?{job.status === 'accepted' ? ` We’ll tell ${job.sitterName}.` : ''}</P>
            <Button kind="danger" title="Yes, cancel" onPress={() => call('cancelJob')} busy={busy === 'cancelJob'} />
            <Button kind="ghost" title="Keep it" onPress={() => setConfirmCancel(false)} />
          </Card>
        ) : <Button kind="ghost" title="Cancel booking" onPress={() => setConfirmCancel(true)} />
      )}
      <Button kind="ghost" title="Need help with this booking?" onPress={() => router.push({ pathname: '/help/new', params: { jobId: id } })} />
    </Screen>
  );
}
