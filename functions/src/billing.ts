/**
 * The payment rules, kept separate from Stripe so they can be tested on their own.
 */

/** Card holds last about 7 days, so we place them at most 6 days before the job. */
export const HOLD_WINDOW_MS = 6 * 864e5;
/** If nobody reports a problem, the job counts as done this long after it ends. */
export const AUTO_CONFIRM_MS = 12 * 3600e3;

export type PaymentStatus =
  | "scheduled" // card saved, hold will be placed closer to the date
  | "held" // money is held on the card
  | "hold_failed" // the card said no
  | "capturing"
  | "captured" // the family was charged
  | "released"; // hold given back (cancelled / nobody free / refunded)

export function endOf(startMs: number, hours: number): number {
  return startMs + hours * 3600e3;
}

export function holdNow(startMs: number, nowMs: number): boolean {
  return startMs - nowMs <= HOLD_WINDOW_MS;
}

export interface DoneState {
  status: string;
  doneBySitter?: boolean;
  doneByFamily?: boolean;
  problem?: unknown;
  endAtMs: number;
  paymentStatus?: string;
}

/** Should the family be charged now? */
export function readyToCharge(j: DoneState, nowMs: number): { charge: boolean; reason?: "both_confirmed" | "auto_after_12h" } {
  if (!["accepted", "arrived"].includes(j.status)) return { charge: false };
  if (j.problem) return { charge: false }; // the admin decides
  if (j.doneBySitter && j.doneByFamily) return { charge: true, reason: "both_confirmed" };
  if (nowMs >= j.endAtMs + AUTO_CONFIRM_MS) return { charge: true, reason: "auto_after_12h" };
  return { charge: false };
}
