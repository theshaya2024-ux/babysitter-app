import { useLocalSearchParams } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';

import { db, functions } from '@/lib/firebase';
import { dateLabel, dollars, JOB_STATUS, timeLabel } from '@/lib/format';
import { errorText } from '@/lib/session';
import { Button, Card, ErrorText, H1, H2, Loading, MoneyLine, P, Pill, Row, Screen } from '@/ui/kit';

interface Job {
  date: string; startTime: string; hours: number; kids: number; status: string; offersSent: number;
  sitterName: string | null; isFreeBooking: boolean; sitterTotalCents: number; feeTotalCents: number; familyTotalCents: number;
}

/** One booking, updating live: looking → coming → arrived → finished. */
export default function FamilyJob() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => onSnapshot(doc(db, 'jobs', id), (s) => setJob((s.data() as Job) ?? null), (e) => setError(errorText(e))), [id]);

  async function call(name: string) {
    setBusy(name); setError(null);
    try { await httpsCallable(functions, name)({ jobId: id }); setConfirmCancel(false); }
    catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }

  if (!job) return <Screen>{error ? <ErrorText text={error} /> : <Loading />}</Screen>;
  const st = JOB_STATUS[job.status] ?? { text: job.status, tone: 'muted' as const };

  return (
    <Screen>
      <Row><H1>{dateLabel(job.date)}</H1><Pill text={st.text} tone={st.tone} /></Row>
      <P muted>{timeLabel(job.startTime)} · {job.hours} hours · {job.kids} {job.kids === 1 ? 'child' : 'children'}</P>

      {job.status === 'open' && (
        <Card tone="lamp">
          <H2>{job.offersSent > 0 ? `Sent to ${job.offersSent} babysitter${job.offersSent === 1 ? '' : 's'}` : 'No babysitter nearby is free yet'}</H2>
          <P>{job.offersSent > 0 ? 'They got a text, a call or an app alert. The first to accept gets the job, and we’ll text you.' : 'We’ll keep this open. Try a higher pay or a different time if it’s urgent.'}</P>
        </Card>
      )}
      {(job.status === 'accepted' || job.status === 'arrived') && (
        <Card tone="ok">
          <H2>{job.sitterName} {job.status === 'arrived' ? 'is there' : 'is coming'}</H2>
          <P>Signed up and approved by her father. He gets updates too.</P>
        </Card>
      )}

      <Card>
        <MoneyLine label="Babysitter" value={dollars(job.sitterTotalCents)} />
        <MoneyLine label="App fee" value={job.isFreeBooking ? 'FREE' : dollars(job.feeTotalCents)} />
        <MoneyLine label="Total" value={dollars(job.familyTotalCents)} strong />
      </Card>

      <ErrorText text={error} />
      {job.status === 'accepted' && <Button title="She arrived" onPress={() => call('checkIn')} busy={busy === 'checkIn'} />}
      {(job.status === 'arrived' || job.status === 'accepted') && (
        <Button kind="dark" title={`Finished: pay ${dollars(job.familyTotalCents)}`} onPress={() => call('completeJob')} busy={busy === 'completeJob'} />
      )}
      {job.status === 'completed' && <Card tone="ok"><P>Thank you! Payment: the card payment step will be added with Stripe.</P></Card>}
      {(job.status === 'open' || job.status === 'accepted') && (
        confirmCancel ? (
          <Card tone="bad">
            <P>Cancel this booking?{job.status === 'accepted' ? ` We’ll tell ${job.sitterName}.` : ''}</P>
            <Button kind="danger" title="Yes, cancel" onPress={() => call('cancelJob')} busy={busy === 'cancelJob'} />
            <Button kind="ghost" title="Keep it" onPress={() => setConfirmCancel(false)} />
          </Card>
        ) : <Button kind="ghost" title="Cancel booking" onPress={() => setConfirmCancel(true)} />
      )}
    </Screen>
  );
}
