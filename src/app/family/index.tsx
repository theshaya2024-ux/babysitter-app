import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { openStripeStep } from '@/lib/payments';
import { dateLabel, dollars, FREE_BOOKINGS, JOB_STATUS, timeLabel } from '@/lib/format';
import { errorText, useSession } from '@/lib/session';
import { AlertsBox } from '@/ui/alerts';
import { Button, Card, ErrorText, H2, Loading, P, Pill, Row, Screen } from '@/ui/kit';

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

  return (
    <Screen home title={family.familyName ? `${family.familyName} family` : 'My family'} subtitle="A babysitter is a few taps away.">
      <AlertsBox uid={user.uid} />
      {ready ? (
        <Card tone="ok">
          <Row><H2>Ready to book</H2><Pill text="✓ Verified" tone="ok" /></Row>
          {freeLeft > 0 && <P>Your next {freeLeft === 1 ? 'booking is' : `${freeLeft} bookings are`} free of the app fee.</P>}
          <Button title="Book a babysitter" onPress={() => router.push('/family/book')} />
        </Card>
      ) : (
        <Card tone={family.status === 'rejected' ? 'bad' : 'lamp'}>
          <H2>Before your first booking</H2>
          <P muted>For the girls’ safety, every family is checked once.</P>
          <Step done={idsDone} title="1. Both IDs: husband and wife"
            text={family.status === 'rejected' ? (family.reviewNote || 'We couldn’t approve the IDs. Please check the photos.') : idsDone ? 'Sent.' : 'A photo of each ID. Only Babysitter.com staff see them.'}
            action={!idsDone || family.status === 'rejected' ? { title: 'Add IDs', onPress: () => router.push('/family/profile') } : undefined} />
          <Step done={family.status === 'verified'} title="2. We approve you"
            text={family.status === 'verified' ? 'Approved.' : family.status === 'pending' ? 'We’re checking your IDs. Usually within a few hours; we’ll text you.' : 'After you send your IDs.'} />
          <Step done={Boolean(family.card)} title="3. A card"
            text={family.card ? `${cap(family.card.brand)} ···· ${family.card.last4}` : 'Entered on Stripe’s secure page. Nothing is charged until a job is done.'}
            action={!family.card ? { title: 'Add a card', onPress: addCard, busy: cardBusy } : undefined} />
          <ErrorText text={cardError} />
          <Button title="Book a babysitter" disabled onPress={() => undefined} />
        </Card>
      )}
      {ready && (
        <Card>
          <Row><H2>Your card</H2><Pill text={`${cap(family.card!.brand)} ···· ${family.card!.last4}`} tone="ok" /></Row>
          <P muted>When you book, the amount is held on this card. It is only charged after the babysitter says she finished and you confirm.</P>
          <ErrorText text={cardError} />
          <Button kind="ghost" title="Change card" onPress={addCard} busy={cardBusy} />
        </Card>
      )}

      <H2>Your bookings</H2>
      {jobs.length === 0 && <P muted>No bookings yet. Your bookings will show up here.</P>}
      {jobs.map((j) => {
        const st = JOB_STATUS[j.status] ?? { text: j.status, tone: 'muted' as const };
        return (
          <Pressable key={j.id} onPress={() => router.push({ pathname: '/family/job/[id]', params: { id: j.id } })} accessibilityRole="button">
            <Card>
              <Row><P style={{ fontWeight: '700' }}>{dateLabel(j.date)} · {timeLabel(j.startTime)}</P><Pill text={st.text} tone={st.tone} /></Row>
              <P muted>{j.hours} hours · {dollars(j.familyTotalCents)}{j.sitterName ? ` · ${j.sitterName}` : ''}</P>
            </Card>
          </Pressable>
        );
      })}

      <Button kind="ghost" title="Family details" onPress={() => router.push('/family/profile')} />
      <Button kind="ghost" title="Sign out" onPress={() => logOut().then(() => router.replace('/'))} />
    </Screen>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Step({ done, title, text, action }: { done: boolean; title: string; text: string; action?: { title: string; onPress: () => void; busy?: boolean } }) {
  return (
    <View style={{ gap: 6, paddingVertical: 4 }}>
      <Row><P style={{ fontWeight: '700' }}>{title}</P>{done ? <Pill text="✓ Done" tone="ok" /> : <Pill text="To do" tone="muted" />}</Row>
      <P muted>{text}</P>
      {action && <Button kind="dark" title={action.title} onPress={action.onPress} busy={action.busy} />}
    </View>
  );
}
