/** Display helpers. Prices and stats rules come from the server's own code (../functions/src). */
export { dollars } from '../../../functions/src/pricing';
export { NEIGHBORHOOD_NAMES } from '../../../functions/src/geo';
export { takeRate } from '../../../functions/src/stats';
export type { Counters } from '../../../functions/src/stats';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Today's date in New York, like the server uses for its daily totals. */
export function todayNY(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}
export function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAYS[dt.getDay()]} ${MONTHS[m - 1]} ${d}`;
}
export function dayNum(iso: string): string { return String(Number(iso.slice(8))); }
export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
/** $1,234 without cents for big totals. */
export function money(cents = 0): string {
  return '$' + Math.round(cents / 100).toLocaleString('en-US');
}
export function count(n = 0): string { return n.toLocaleString('en-US'); }

export const JOB_STATUS: Record<string, { text: string; tone: 'ok' | 'warn' | 'bad' | 'muted' }> = {
  open: { text: 'Looking', tone: 'warn' },
  accepted: { text: 'Taken', tone: 'ok' },
  arrived: { text: 'Girl there', tone: 'ok' },
  completed: { text: 'Done', tone: 'muted' },
  cancelled: { text: 'Cancelled', tone: 'bad' },
  expired: { text: 'Nobody free', tone: 'bad' },
};
