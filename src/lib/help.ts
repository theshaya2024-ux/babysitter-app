/** Help Center: the kinds of request and their status words. */
export const HELP_TOPICS = [
  { key: 'problem', icon: '!', title: 'Report a problem', text: 'Something went wrong with a booking or the app.' },
  { key: 'cancellation', icon: '✕', title: 'Report a cancellation', text: 'A booking was cancelled, or someone didn’t come.' },
  { key: 'safety', icon: '♥', title: 'Report a safety concern', text: 'Anything that worried you. Seen only by the owner, handled first.' },
  { key: 'payment', icon: '$', title: 'Payment problems', text: 'Charges, holds, refunds or pay that didn’t arrive.' },
  { key: 'account', icon: '◉', title: 'Account problems', text: 'Signing in, approval, IDs or your details.' },
  { key: 'contact', icon: '✉', title: 'Contact support', text: 'Any other question or idea.' },
] as const;
export type HelpTopic = (typeof HELP_TOPICS)[number]['key'];
export const TICKET_STATUS: Record<string, { text: string; tone: 'ok' | 'lamp' | 'info' | 'muted' }> = {
  open: { text: 'Open', tone: 'lamp' }, in_progress: { text: 'In progress', tone: 'info' }, resolved: { text: 'Resolved', tone: 'ok' },
};
export const topicTitle = (k: string) => HELP_TOPICS.find((t) => t.key === k)?.title ?? 'Request';
