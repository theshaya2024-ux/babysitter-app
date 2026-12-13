import { Redirect, router } from 'expo-router';
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';

import { db } from '@/lib/firebase';
import { dateLabel, dollars, FREE_BOOKINGS, JOB_STATUS, timeLabel } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Button, Card, H2, Loading, P, Pill, Row, Screen } from '@/ui/kit';

interface Family { status: string; familyName?: string; freeBookingsUsed?: number; reviewNote?: string }
interface Job { id: string; date: string; startTime: string; hours: number; status: string; sitterName?: string | null; familyTotalCents: number }

export default function FamilyHome() {
  const { user, logOut } = useSession();
  const [family, setFamily] = useState<Family | null | undefined>(undefined);
  const [jobs, setJobs] = useState<Job[]>([]);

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

  return (
    <Screen home title={family.familyName ? `${family.familyName} family` : 'My family'} subtitle="A babysitter is a few taps away.">
      {family.status === 'verified' && (
        <Card tone="ok">
          <Row><H2>You’re verified</H2><Pill text="✓ Verified" tone="ok" /></Row>
          {freeLeft > 0 && <P>Your next {freeLeft === 1 ? 'booking is' : `${freeLeft} bookings are`} free of the app fee.</P>}
          <Button title="Book a babysitter" onPress={() => router.push('/family/book')} />
        </Card>
      )}
      {family.status === 'pending' && (
        <Card tone="lamp"><H2>We’re checking your IDs</H2><P>Usually within a few hours. We’ll text you when you’re approved.</P></Card>
      )}
      {(family.status === 'incomplete' || family.status === 'rejected') && (
        <Card tone={family.status === 'rejected' ? 'bad' : 'lamp'}>
          <H2>{family.status === 'rejected' ? 'We couldn’t approve you yet' : 'Finish signing up'}</H2>
          {family.reviewNote ? <P>{family.reviewNote}</P> : <P>Add both IDs and send them for checking.</P>}
          <Button title="Open family details" onPress={() => router.push('/family/profile')} />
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
