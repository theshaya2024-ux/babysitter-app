import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';

import { db } from './firebase';

interface ProblemJob {
  id: string; familyName: string; date: string; sitterName?: string; familyTotalCents: number; status: string;
  problem?: { by: string; note: string; resolved?: string } | null; payment?: { status: string; error?: string };
}

/** Jobs where someone pressed "Report a problem", or the card failed. Money stays held until you decide. */
export function useProblems(): ProblemJob[] {
  const [a, setA] = useState<ProblemJob[]>([]);
  const [b, setB] = useState<ProblemJob[]>([]);
  useEffect(() => {
    const map = (q: { docs: { id: string; data: () => unknown }[] }) => q.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProblemJob, 'id'>) }));
    const u1 = onSnapshot(query(collection(db, 'jobs'), where('problem.by', 'in', ['family', 'parent'])), (q) => setA(map(q).filter((j) => !j.problem?.resolved)));
    const u2 = onSnapshot(query(collection(db, 'jobs'), where('payment.status', 'in', ['capture_failed', 'hold_failed'])), (q) => setB(map(q)));
    return () => { u1(); u2(); };
  }, []);
  const seen = new Set(a.map((j) => j.id));
  return [...a, ...b.filter((j) => !seen.has(j.id))];
}

