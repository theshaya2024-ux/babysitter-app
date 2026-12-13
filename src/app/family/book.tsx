import { router } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useMemo, useState } from 'react';

import { db, functions } from '@/lib/firebase';
import { APP_FEE_PER_HOUR_CENTS, dollars, FeeMode, nextDays, quote, startTimes } from '@/lib/format';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, Choice, ErrorText, Field, Loading, MoneyLine, P, Screen, Stepper } from '@/ui/kit';

/** Booking form. The price shown here is recomputed by the server with the same rules. */
export default function Book() {
  const { user } = useSession();
  const days = useMemo(() => nextDays(14), []);
  const times = useMemo(() => startTimes(), []);
  const [date, setDate] = useState(days[0].value);
  const [start, setStart] = useState('19:00');
  const [hours, setHours] = useState(4);
  const [kids, setKids] = useState(2);
  const [rate, setRate] = useState(15);
  const [feeMode, setFeeMode] = useState<FeeMode>('on_top');
  const [notes, setNotes] = useState('');
  const [freeUsed, setFreeUsed] = useState(0);
  const [ready, setReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'families', user.uid)).then((s) => {
      const f = s.data();
      setFreeUsed(f?.freeBookingsUsed ?? 0);
      setReady(f?.status === 'verified' && Boolean(f?.card));
    }).catch(() => setReady(false));
  }, [user]);

  const q = quote({ rateCents: rate * 100, hours, feeMode, freeBookingsUsed: freeUsed });
  const fee = dollars(APP_FEE_PER_HOUR_CENTS);

  async function submit() {
    setBusy(true); setError(null);
    try {
      const res = await httpsCallable<object, { jobId: string; offersSent: number }>(functions, 'createJob')({
        date, startTime: start, hours, kids, rateCents: rate * 100, feeMode, notes: notes.trim(),
      });
      router.replace({ pathname: '/family/job/[id]', params: { id: res.data.jobId } });
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  if (ready === null) return <Screen title="Book a babysitter"><Loading /></Screen>;
  if (!ready) {
    return (
      <Screen title="Book a babysitter">
        <Card tone="lamp"><P>Before your first booking, add both IDs and a card, and wait for approval. Your home page shows what’s left.</P></Card>
        <Button title="Back to my home page" onPress={() => router.replace('/family')} />
      </Screen>
    );
  }

  return (
    <Screen title="Book a babysitter">
      <Choice label="Date" options={days} value={date} onChange={setDate} wrap={false} />
      <Choice label="Start time" options={times} value={start} onChange={setStart} wrap={false} />
      <Stepper label="How many hours" value={hours} onChange={setHours} min={1} max={12} step={0.5} format={(v) => `${v} h`} />
      <Stepper label="Children" value={kids} onChange={setKids} min={1} max={12} />
      <Stepper label="Pay per hour" value={rate} onChange={setRate} min={10} max={50} format={(v) => `$${v}`} />

      <Choice<FeeMode> label={`App fee (${fee} an hour)`} value={feeMode} onChange={setFeeMode} options={[
        { value: 'on_top', label: `I pay it on top: she gets $${rate}` },
        { value: 'included', label: `Take it out of the $${rate}` },
      ]} />

      <Card>
        <MoneyLine label="Babysitter gets" value={`${dollars(q.sitterPerHourCents)} × ${hours} = ${dollars(q.sitterTotalCents)}`} />
        <MoneyLine label="App fee" value={q.isFreeBooking ? 'FREE (free booking)' : dollars(q.feeTotalCents)} />
        <MoneyLine label="You pay" value={dollars(q.familyTotalCents)} strong />
      </Card>

      <Field label="Notes for the babysitter (optional)" placeholder="Bedtimes, allergies, buzzer…" value={notes} onChangeText={setNotes} multiline />
      <P muted>The exact address is only given to the girl who accepts.</P>
      <Card tone="lamp">
        <P>{dollars(q.familyTotalCents)} will be held on your card{date > days[5].value ? ' 6 days before the job' : ''}. It is only charged after the babysitter and you both say the job is done (or 12 hours after it ends if nobody reports a problem). If you cancel or nobody is free, the hold is released.</P>
      </Card>
      <ErrorText text={error} />
      <Button title={`Find a babysitter`} onPress={submit} busy={busy} />
    </Screen>
  );
}
