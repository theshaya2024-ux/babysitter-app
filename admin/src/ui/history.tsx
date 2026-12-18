/** One person's booking history (newest first), for the People page. */
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { db } from '@/lib/firebase';
import { dollars, JOB_STATUS, shortDate, timeLabel } from '@/lib/format';
import { Pill, Row, Txt } from './kit';
import { c } from './theme';

interface Job { id: string; date: string; startTime: string; hours: number; status: string; familyName: string; sitterName?: string; familyTotalCents: number; payment?: { status: string }; problem?: unknown }

export function BookingHistory({ field, id }: { field: 'familyId' | 'sitterId' | 'parentId'; id: string }) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  useEffect(() => {
    getDocs(query(collection(db, 'jobs'), where(field, '==', id), limit(100)))
      .then((s) => setJobs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Job, 'id'>) })).sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime))))
      .catch(() => setJobs([]));
  }, [field, id]);
  if (jobs === null) return <Txt muted size={14}>Loading bookings…</Txt>;
  if (!jobs.length) return <Txt muted size={14}>No bookings yet.</Txt>;
  const done = jobs.filter((j) => j.status === 'completed').length;
  return (
    <View style={{ gap: 6 }}>
      <Txt bold size={14}>Booking history: {jobs.length} booking{jobs.length === 1 ? '' : 's'}, {done} completed</Txt>
      {jobs.slice(0, 20).map((j) => {
        const st = JOB_STATUS[j.status] ?? { text: j.status, tone: 'muted' as const };
        return (
          <Row key={j.id} style={{ borderTopWidth: 1, borderTopColor: c.soft, paddingTop: 6 }}>
            <Txt size={14}>{shortDate(j.date)} {timeLabel(j.startTime)} · {j.hours}h · {field === 'familyId' ? (j.sitterName ?? 'no babysitter') : j.familyName} · {dollars(j.familyTotalCents)}{j.problem ? ' · problem reported' : ''}</Txt>
            <Pill text={st.text} tone={st.tone} />
          </Row>
        );
      })}
    </View>
  );
}
