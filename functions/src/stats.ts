/**
 * Running totals for the admin app. Every time a job changes, we work out what
 * to add to the counters (one doc per day + one for all time), so the admin
 * dashboard reads a few small documents instead of every job.
 */
export interface JobLike {
  status?: string;
  neighborhood?: string;
  isFreeBooking?: boolean;
  familyTotalCents?: number;
  feeTotalCents?: number;
  sitterTotalCents?: number;
}

export interface Counters {
  posted?: number;
  taken?: number;
  completed?: number;
  cancelled?: number;
  expired?: number;
  freeBookings?: number;
  grossCents?: number;
  feeCents?: number;
  sitterCents?: number;
}

export interface StatsDelta { totals: Counters; area: string; byArea: Counters }

const add = (c: Counters, k: keyof Counters, n: number) => { if (n) c[k] = (c[k] ?? 0) + n; };

export function statsDelta(before: JobLike | undefined, after: JobLike | undefined): StatsDelta | null {
  if (!after) return null; // deleted jobs don't change history
  const totals: Counters = {};
  const byArea: Counters = {};
  const both = (k: keyof Counters, n: number) => { add(totals, k, n); add(byArea, k, n); };
  const was = before?.status;
  const now = after.status;

  if (!before) {
    both("posted", 1);
    if (after.isFreeBooking) add(totals, "freeBookings", 1);
  }
  if (now !== was) {
    if (now === "accepted" && was !== "arrived") both("taken", 1);
    if (now === "completed") {
      if (was === "open") both("taken", 1); // finished without a separate accept step
      both("completed", 1);
      both("grossCents", after.familyTotalCents ?? 0);
      both("feeCents", after.feeTotalCents ?? 0);
      both("sitterCents", after.sitterTotalCents ?? 0);
    }
    if (now === "cancelled") both("cancelled", 1);
    if (now === "expired") both("expired", 1);
  }
  if (!Object.keys(totals).length) return null;
  return { totals, area: after.neighborhood || "Other", byArea };
}

/** Share of posted jobs that a girl took, as a whole percent. */
export function takeRate(c: Counters): number {
  return c.posted ? Math.round(((c.taken ?? 0) / c.posted) * 100) : 0;
}
