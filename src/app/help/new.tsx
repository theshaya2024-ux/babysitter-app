import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { httpsCallable } from 'firebase/functions';
import { useState } from 'react';

import { functions } from '@/lib/firebase';
import { HELP_TOPICS, HelpTopic } from '@/lib/help';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, Choice, ErrorText, Field, P, Screen } from '@/ui/kit';

/** Send a new request to Babysitkinder.com. It becomes a ticket the admin answers. */
export default function NewRequest() {
  const { user } = useSession();
  const params = useLocalSearchParams<{ topic?: string; jobId?: string }>();
  const [topic, setTopic] = useState<HelpTopic>((HELP_TOPICS.find((t) => t.key === params.topic)?.key ?? 'problem'));
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return <Redirect href="/sign-in" />;

  async function send() {
    if (message.trim().length < 5) { setError('Please tell us a little more about what happened.'); return; }
    setBusy(true); setError(null);
    try {
      const r = await httpsCallable<object, { ticketId: string }>(functions, 'createTicket')({ category: topic, subject, message, ...(params.jobId ? { jobId: params.jobId } : {}) });
      router.replace({ pathname: '/help/[id]', params: { id: r.data.ticketId, sent: '1' } });
    } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  const safety = topic === 'safety';
  return (
    <Screen title="New request" subtitle="Tell us what happened. We usually answer the same day.">
      <Choice label="What is it about?" options={HELP_TOPICS.map((t) => ({ value: t.key as HelpTopic, label: t.title }))} value={topic} onChange={setTopic} />
      {safety && <Card tone="bad"><P>Safety reports go straight to the owner and are handled first. They are kept private. In an emergency, call 911 first.</P></Card>}
      {params.jobId ? <P muted>This request is about one of your bookings, so we can see its details.</P> : null}
      <Field label="Short title (optional)" value={subject} onChangeText={setSubject} maxLength={120} placeholder={HELP_TOPICS.find((t) => t.key === topic)?.title} />
      <Field label="What happened?" required value={message} onChangeText={setMessage} multiline maxLength={2000} style={{ minHeight: 120, textAlignVertical: 'top' }} />
      <ErrorText text={error} />
      <Button size="lg" kind={safety ? 'danger' : 'primary'} title={safety ? 'Send safety report' : 'Send request'} onPress={send} busy={busy} />
    </Screen>
  );
}
