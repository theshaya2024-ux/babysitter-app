/** Verification statuses as the admin sees them. */
export const VERIFY: Record<string, { text: string; tone: 'ok' | 'warn' | 'bad' | 'muted' }> = {
  verified: { text: 'Approved', tone: 'ok' }, approved: { text: 'Approved', tone: 'ok' }, pending: { text: 'To check', tone: 'warn' },
  needs_info: { text: 'Waiting for more info', tone: 'warn' }, incomplete: { text: 'Not finished', tone: 'muted' },
  rejected: { text: 'Rejected', tone: 'bad' }, blocked: { text: 'Rejected', tone: 'bad' }, suspended: { text: 'Suspended', tone: 'bad' },
  paused: { text: 'Paused by parent', tone: 'muted' },
};
export const TICKET: Record<string, { text: string; tone: 'ok' | 'warn' | 'bad' | 'muted' }> = {
  open: { text: 'Open', tone: 'warn' }, in_progress: { text: 'In progress', tone: 'muted' }, resolved: { text: 'Resolved', tone: 'ok' },
};
export const TOPIC: Record<string, string> = {
  problem: 'Problem', cancellation: 'Cancellation', safety: 'Safety concern', payment: 'Payment problem', account: 'Account problem', contact: 'Message',
};
export const ID_NOTE = 'An ID check confirms identity only. It is not a criminal background check; keep the two separate.';
