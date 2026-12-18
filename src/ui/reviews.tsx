/** For babysitters (and their parents): finished jobs they haven't reviewed yet. */
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';

import { db } from '@/lib/firebase';
import { dateLabel } from '@/lib/format';
import { Section } from './kit';
import { ReviewBox } from './trust';

interface Done { id: string; familyName: string; date: string; reviewedBySitter?: boolean; completedAt?: { toMillis(): number } }

export function FinishedToReview({ uid }: { uid: string }) {
  const [jobs, setJobs] = useState<Done[]>([]);
  useEffect(() => onSnapshot(
    query(collection(db, 'jobs'), where('parentId', '==', uid), where('status', '==', 'completed'), limit(30)),
    (s) => {
      const monthAgo = Date.now() - 30 * 864e5; // reviews can be left for 30 days
      setJobs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Done, 'id'>) }))
        .filter((j) => !j.reviewedBySitter && (j.completedAt?.toMillis() ?? monthAgo + 1) > monthAgo));
    },
    () => setJobs([]),
  ), [uid]);
  const toReview = jobs;
  if (!toReview.length) return null;
  return (
    <Section title="Rate your recent families">
      {toReview.slice(0, 3).map((j) => <ReviewBox key={j.id} jobId={j.id} about={`the ${j.familyName} (${dateLabel(j.date)})`} />)}
    </Section>
  );
}
