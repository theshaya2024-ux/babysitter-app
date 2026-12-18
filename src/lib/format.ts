/** Shared display helpers. Prices themselves come from functions/src/pricing.ts (the server's rules). */
import { APP_FEE_PER_HOUR_CENTS, dollars } from '../../functions/src/pricing';

export { quote, dollars, APP_FEE_PER_HOUR_CENTS, FREE_BOOKINGS } from '../../functions/src/pricing';
export type { FeeMode } from '../../functions/src/pricing';
export { NEIGHBORHOOD_NAMES } from '../../functions/src/geo';

export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dateLabel(iso: string): string {
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86_400_000);
  if (iso === isoLocal(today)) return 'Tonight';
  if (iso === isoLocal(tomorrow)) return 'Tomorrow';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAYS[dt.getDay()]} ${MONTHS[m - 1]} ${d}`;
}

/** The next n days as choices, for the booking screen. */
export function nextDays(n = 14): { value: string; label: string }[] {
  const out = [];
  const now = new Date();
  for (let i = 0; i < n; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const iso = isoLocal(d);
    out.push({ value: iso, label: dateLabel(iso) });
  }
  return out;
}

/** Start times every half hour from 8 AM to 11:30 PM. */
export function startTimes(): { value: string; label: string }[] {
  const out = [];
  for (let m = 8 * 60; m <= 23 * 60 + 30; m += 30) {
    const v = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    out.push({ value: v, label: timeLabel(v) });
  }
  return out;
}

/** Languages a babysitter can choose (the database only accepts these). */
/** Parts of the day a babysitter can work. None chosen = any time. */
export const TIME_OPTIONS = [
  { value: 'morning', label: 'Mornings (before 12)' }, { value: 'afternoon', label: 'Afternoons (12 – 5)' }, { value: 'evening', label: 'Evenings (after 5)' },
];
export const LANGUAGES = ['English', 'Yiddish'] as const;
export const LANGUAGE_OPTIONS = LANGUAGES.map((l) => ({ value: l as string, label: l }));

/**
 * One sentence for a job offer: does the $3/hour transaction fee come out of the babysitter's
 * pay, or did the family add it on top? `who` is "you" (babysitter 18+) or "her" (parent's view).
 */
export function feeNote(s: { feeMode?: string; isFreeBooking?: boolean; rateCents?: number }, who: 'you' | 'her' = 'you'): string | null {
  const fee = dollars(APP_FEE_PER_HOUR_CENTS);
  if (s.isFreeBooking) return 'No transaction fee on this job.';
  if (s.feeMode === 'included') return `The family offered ${dollars(s.rateCents ?? 0)}/hour. The ${fee}/hour transaction fee comes out of ${who === 'you' ? 'your' : 'her'} pay.`;
  if (s.feeMode === 'on_top') return `The family added the ${fee}/hour transaction fee on top, so ${who === 'you' ? 'you get' : 'she gets'} the full pay.`;
  return null;
}

export const WEEKDAYS = DAYS.map((label, value) => ({ value, label }));

export const JOB_STATUS: Record<string, { text: string; tone: 'ok' | 'lamp' | 'bad' | 'muted' }> = {
  open: { text: 'Looking for a babysitter', tone: 'lamp' },
  accepted: { text: 'Babysitter coming', tone: 'ok' },
  arrived: { text: 'Babysitter there', tone: 'ok' },
  completed: { text: 'Finished', tone: 'muted' },
  cancelled: { text: 'Cancelled', tone: 'bad' },
  expired: { text: 'Nobody was free', tone: 'bad' },
};

/** The neighborhoods grouped by area, for the pick-from-a-list box. */
export const NEIGHBORHOOD_GROUPS: { title: string; options: string[] }[] = [
  { title: 'Brooklyn', options: ['Boro Park', 'Williamsburg', 'Flatbush', 'Kensington', 'Midwood', 'Crown Heights'] },
  { title: 'Staten Island', options: ['Staten Island'] },
  { title: 'Five Towns', options: ['Five Towns'] },
  { title: 'Monsey area', options: ['Monsey', 'Pomona', 'Spring Valley', 'New Square', 'Wesley Hills', 'Airmont'] },
  { title: 'New Jersey', options: ['Lakewood', 'Jackson', 'Toms River', 'Howell', 'Linden'] },
];

/** Children's age groups the family picks when booking (keys match the server). */
export const AGE_GROUPS = [
  { key: 'u2', label: 'Under 2', note: 'Babies' },
  { key: 'a2', label: '2 – 4', note: 'Toddlers' },
  { key: 'a5', label: '5 – 7', note: 'Young kids' },
  { key: 'a8', label: '8 and up', note: 'Older kids' },
] as const;
export type Ages = Partial<Record<(typeof AGE_GROUPS)[number]['key'], number>>;

/** "3 children (1 under 2, 2 aged 5 – 7)", or just "3 children" for bookings without ages. */
export function kidsLabel(kids: number, ages?: Ages): string {
  const base = `${kids} ${kids === 1 ? 'child' : 'children'}`;
  const parts = AGE_GROUPS.filter((g) => (ages?.[g.key] ?? 0) > 0)
    .map((g) => `${ages![g.key]} ${g.key === 'u2' ? 'under 2' : `aged ${g.label}`}`);
  return parts.length ? `${base} (${parts.join(', ')})` : base;
}
