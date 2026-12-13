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
}

export interface JobForMatch {
  location: LatLng;
  sitterPerHourCents: number;
  /** Day of week of the job, 0 = Sunday. */
  day: number;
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
