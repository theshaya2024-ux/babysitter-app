/**
 * Which babysitters get offered a job. Pure logic, no database, so it can be tested.
 */
import { LatLng, walkingMinutes } from "./geo";

export type Channel = "text" | "call" | "app";

export interface SitterForMatch {
  id: string;
  parentId: string;
  status: "pending" | "approved" | "paused" | "blocked";
  location: LatLng | null;
  maxWalkMinutes: number;
  minRateCents: number;
  /** Days she can work: 0 = Sunday … 6 = Saturday. */
  days: number[];
  channel: Channel;
  /** Parts of the day she can work ("morning", "afternoon", "evening"). Empty = any time. */
  times?: string[];
}

export interface JobForMatch {
  location: LatLng;
  sitterPerHourCents: number;
  /** Day of week of the job, 0 = Sunday. */
  day: number;
  /** Parts of the day the job touches (see partsOf). */
  parts?: string[];
}

export interface Match {
  sitter: SitterForMatch;
  walkMinutes: number;
}

/** Sitters that fit the job, closest first. `busy` holds sitters already booked at that time. */
export function findMatches(job: JobForMatch, sitters: SitterForMatch[], busy: Set<string> = new Set(), limit = 25): Match[] {
  const out: Match[] = [];
  for (const s of sitters) {
    if (s.status !== "approved" || !s.location || busy.has(s.id)) continue;
    if (s.minRateCents > job.sitterPerHourCents) continue;
    if (s.days.length && !s.days.includes(job.day)) continue;
    if (s.times?.length && job.parts?.some((p) => !s.times!.includes(p))) continue;
    const walk = walkingMinutes(s.location, job.location);
    if (walk > s.maxWalkMinutes) continue;
    out.push({ sitter: s, walkMinutes: walk });
  }
  out.sort((a, b) => a.walkMinutes - b.walkMinutes);
  return out.slice(0, limit);
}

/** Day of week (0 = Sunday) for a YYYY-MM-DD date, independent of time zone. */
export function dayOfWeek(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export const DAY_PARTS = ["morning", "afternoon", "evening"] as const;
/**
 * Which parts of the day a job touches: morning (before 12), afternoon (12 to 5) and evening (after 5).
 * A babysitter who only works evenings doesn't get a 3 pm job.
 */
export function partsOf(startHhmm: string, hours: number): string[] {
  const [h, m] = startHhmm.split(":").map(Number);
  const start = h * 60 + m;
  const end = start + Math.max(0.5, hours) * 60;
  const out: string[] = [];
  if (start < 12 * 60) out.push("morning");
  if (start < 17 * 60 && end > 12 * 60) out.push("afternoon");
  if (end > 17 * 60) out.push("evening");
  return out;
}

/** Do two jobs on the same day overlap (with a half-hour gap to walk between them)? */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number, gapMs = 30 * 60_000): boolean {
  return aStart < bEnd + gapMs && bStart < aEnd + gapMs;
}
