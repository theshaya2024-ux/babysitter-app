/**
 * The bridge to the outside phone-call / text-message company ("the gateway").
 * See docs/PHONE-TEXT-API.md for the contract we hand to that company.
 *
 * We never talk to phone carriers ourselves. We only:
 *  1. build messages and POST them to the gateway (outbound), and
 *  2. read the replies the gateway POSTs back to us (inbound).
 * This file holds the pure parts: message wording, reply parsing, signatures.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { APP_FEE_PER_HOUR_CENTS as APP_FEE_CENTS, dollars } from "./pricing";

export type OutboundType =
  | "job_offer"
  | "job_confirmed"
  | "job_taken"
  | "checkin_confirmed"
  | "job_cancelled"
  | "parent_update"
  | "family_update";

export interface Outbound {
  id: string;
  type: OutboundType;
  to: { phone: string; channel: "text" | "call"; name?: string };
  /** Ready to send as a text, or to read out loud on a call. */
  message: string;
  /** Keys the person can press or text back, and what they mean. */
  replyOptions: { key: string; action: ReplyAction; label: string }[];
  /** Short number that identifies the job, so a reply like "1 4821" is never ambiguous. */
  jobCode?: string;
  offerId?: string;
  createdAt: string;
}

export type ReplyAction = "accept" | "decline" | "arrived" | "done" | "stop" | "unknown";

export const BRAND = "Babysitkinder.com";

export interface JobSummary {
  code: string;
  dateLabel: string; // "Tonight" or "Wed Dec 16"
  startLabel: string; // "7:00 PM"
  hours: number;
  kids: number;
  /** How many children in each age group (optional: older bookings don't have it). */
  ages?: Ages;
  area: string; // neighborhood or cross streets, never the exact address before accepting
  sitterPerHourCents: number;
  sitterTotalCents: number;
  /** What the family offered per hour, and who carries the $3/hour transaction fee. */
  rateCents?: number;
  feeMode?: "on_top" | "included";
  isFreeBooking?: boolean;
}

/** Children's age groups the family picks when booking. Plain hyphens: texts stay in the cheap SMS alphabet. */
export const AGE_GROUPS = [["u2", "under 2"], ["a2", "age 2-4"], ["a5", "age 5-7"], ["a8", "age 8+"]] as const;
export type AgeKey = (typeof AGE_GROUPS)[number][0];
export type Ages = Partial<Record<AgeKey, number>>;

/** "3 children (1 under 2, 2 age 5-7)", or just "3 children" when no ages were given. */
export function kidsLabel(kids: number, ages?: Ages): string {
  const base = `${kids} ${kids === 1 ? "child" : "children"}`;
  const parts = AGE_GROUPS.filter(([k]) => (ages?.[k] ?? 0) > 0).map(([k, l]) => `${ages![k]} ${l}`);
  return parts.length ? `${base} (${parts.join(", ")})` : base;
}

/** One short sentence: does the transaction fee come out of her pay or did the family add it? */
export function feeNote(j: JobSummary): string {
  if (j.isFreeBooking) return "No transaction fee on this job.";
  if (j.feeMode === "included") return `The family offered ${dollars(j.rateCents ?? 0)}/hour; the ${dollars(APP_FEE_CENTS)}/hour transaction fee comes out of your pay.`;
  if (j.feeMode === "on_top") return `The family added the ${dollars(APP_FEE_CENTS)}/hour transaction fee on top, so you get the full pay.`;
  return "";
}

export function offerMessage(j: JobSummary, walkMinutes: number): string {
  return (
    `${BRAND}: New babysitting job ${j.dateLabel} at ${j.startLabel}, ${hoursLabel(j.hours)}. ` +
    `${j.area}, about ${walkMinutes} minute${walkMinutes === 1 ? "" : "s"} walk. ${kidsLabel(j.kids, j.ages)}. ` +
    `Pay ${dollars(j.sitterPerHourCents)} an hour, ${dollars(j.sitterTotalCents)} total. ` +
    (feeNote(j) ? `${feeNote(j)} ` : "") +
    `Reply 1 to take it, or 0 to skip. Job number ${j.code}.`
  );
}
export const OFFER_OPTIONS: Outbound["replyOptions"] = [
  { key: "1", action: "accept", label: "Take the job" },
  { key: "0", action: "decline", label: "Skip" },
];

export function confirmedMessage(j: JobSummary, familyName: string, address: string): string {
  return (
    `${BRAND}: The job is yours! ${familyName}, ${address}. ${j.dateLabel.charAt(0).toUpperCase()}${j.dateLabel.slice(1)} at ${j.startLabel}, ${hoursLabel(j.hours)}. ` +
    `Reply 2 when you arrive and 3 when you finish. Your parent was told too.`
  );
}
export const CONFIRMED_OPTIONS: Outbound["replyOptions"] = [
  { key: "2", action: "arrived", label: "I arrived" },
  { key: "3", action: "done", label: "I finished" },
];

export function takenMessage(j: JobSummary): string {
  return `${BRAND}: Job number ${j.code} (${j.dateLabel} ${j.startLabel}) was already taken. We'll send you the next one.`;
}

export function cancelledMessage(j: JobSummary): string {
  return `${BRAND}: Job number ${j.code} (${j.dateLabel} ${j.startLabel}) was cancelled by the family. You don't need to go.`;
}

export function checkinMessage(name: string, timeLabel: string): string {
  return `${BRAND}: Thanks ${name}, you checked in at ${timeLabel}. Your parent and the family were told. Reply 3 when you finish. Have a good night!`;
}

export function hoursLabel(h: number): string {
  return h === 1 ? "1 hour" : `${h} hours`;
}

/** Understands "1", "yes", "1 4821", "2", "0", "no", "stop" (case and spaces ignored). */
export function parseReply(raw: string): { action: ReplyAction; jobCode?: string } {
  const text = String(raw ?? "").trim().toLowerCase().replace(/[^\w\s]/g, " ");
  const parts = text.split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "";
  const code = parts.find((p, i) => i > 0 && /^\d{4}$/.test(p));
  const map: Record<string, ReplyAction> = {
    "1": "accept", yes: "accept", y: "accept", take: "accept",
    "0": "decline", no: "decline", n: "decline", skip: "decline",
    "2": "arrived", here: "arrived", arrived: "arrived",
    "3": "done", done: "done", finished: "done", finish: "done",
    stop: "stop", unsubscribe: "stop", cancel: "stop", end: "stop", quit: "stop",
  };
  return { action: map[first] ?? "unknown", jobCode: code };
}

/** Normalizes US phone numbers to +1XXXXXXXXXX so lookups always match. */
export function normalizePhone(raw: string): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/** Signature we put on every outbound request: hex HMAC-SHA256 of "<timestamp>.<body>". */
export function sign(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

/** Constant-time check of the inbound API key. */
export function keyMatches(expected: string, given: string | undefined): boolean {
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function randomJobCode(): string {
  return String(1000 + Math.floor(Math.random() * 9000));
}
