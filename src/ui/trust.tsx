/** Trust pieces used on several screens: stars, reviews, the booking tracker, and account-status notices. */
import { router } from 'expo-router';
import { httpsCallable } from 'firebase/functions';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { functions } from '@/lib/firebase';
import { errorText } from '@/lib/session';
import { Button, Card, ErrorText, Field, H2, P, Pill, Row } from './kit';
import { colors, fonts } from './theme';

export interface Rating { avg: number; count: number }

/** Five stars. With `onChange` they can be tapped to choose 1 to 5. */
export function Stars({ value, onChange, size = 20 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <View style={s.stars} accessibilityRole={onChange ? 'adjustable' : 'text'} accessibilityLabel={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = <Text style={{ fontSize: size, lineHeight: size * 1.2, color: n <= Math.round(value) ? colors.gold : colors.lineStrong }}>★</Text>;
        return onChange ? (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} star${n === 1 ? '' : 's'}`} accessibilityState={{ selected: n === value }}
            onPress={() => onChange(n)} hitSlop={6} style={s.starBtn}>{star}</Pressable>
        ) : <View key={n}>{star}</View>;
      })}
    </View>
  );
}

/** "★ 4.8 · 12 reviews", or "New" when nobody has rated yet. */
export function RatingBadge({ rating, light }: { rating?: Rating | null; light?: boolean }) {
  if (!rating?.count) return <Pill text="New · no reviews yet" tone="muted" />;
  return (
    <View style={[s.badge, light && { backgroundColor: 'rgba(255,255,255,0.14)' }]} accessibilityLabel={`Rated ${rating.avg} out of 5 from ${rating.count} reviews`}>
      <Text style={s.badgeStar}>★</Text>
      <Text style={[s.badgeText, light && { color: '#fff' }]}>{rating.avg.toFixed(1)}</Text>
      <Text style={[s.badgeSub, light && { color: 'rgba(255,255,255,0.8)' }]}>· {rating.count} review{rating.count === 1 ? '' : 's'}</Text>
    </View>
  );
}

/** Leave a review after a finished booking (once). `about` is who is being rated. */
export function ReviewBox({ jobId, about, done }: { jobId: string; about: string; done?: boolean }) {
  const [stars, setStars] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(Boolean(done));
  const [error, setError] = useState<string | null>(null);
  if (sent) return <Card tone="ok"><Row><H2>Thank you for your review</H2><Pill text="✓ Sent" tone="ok" /></Row><P muted>Reviews help everyone choose with confidence.</P></Card>;
  async function send() {
    if (!stars) { setError('Tap the stars to choose 1 to 5.'); return; }
    setBusy(true); setError(null);
    try { await httpsCallable(functions, 'submitReview')({ jobId, stars, text }); setSent(true); }
    catch (e) { const msg = errorText(e); if (/already/i.test(msg)) setSent(true); else setError(msg); }
    finally { setBusy(false); }
  }
  return (
    <Card accent="gold">
      <H2>How was it with {about}?</H2>
      <P muted>Only people who booked through Babysitkinder.com can leave a review, once per booking.</P>
      <Stars value={stars} onChange={setStars} size={34} />
      <Field label="A few words (optional)" value={text} onChangeText={setText} maxLength={300} multiline placeholder="What went well? Anything to improve?" hint={`${text.length}/300`} />
      <ErrorText text={error} />
      <Button title="Send review" onPress={send} busy={busy} />
    </Card>
  );
}

/** Where a booking is, for families and babysitters: Booked → Babysitter found → Arrived → Finished → Paid. */
export function BookingTracker({ status, payment, sitterName, compact }: { status: string; payment?: string; sitterName?: string | null; compact?: boolean }) {
  if (status === 'cancelled' || status === 'expired') {
    return <View style={s.trackStop}><Text style={s.trackStopText}>{status === 'cancelled' ? '✕ This booking was cancelled' : 'Nobody was free. Nothing was charged.'}</Text></View>;
  }
  const steps = ['Booked', sitterName ? `${sitterName} found` : 'Babysitter found', 'Arrived', 'Finished', 'Paid'];
  const paid = payment === 'captured';
  const at = paid ? 4 : status === 'completed' ? 3 : status === 'arrived' ? 2 : status === 'accepted' ? 1 : 0;
  const shown = compact ? steps.slice(0, 4) : steps;
  return (
    <View style={s.track} accessibilityLabel={`Booking status: ${steps[at]}`}>
      {shown.map((label, i) => {
        const done = i < at || (i === at && (i === 4 || status === 'completed'));
        const now = i === at && !done;
        return (
          <View key={label} style={s.trackItem}>
            <View style={s.trackRow}>
              <View style={[s.trackDot, (done || now) && s.trackDotOn, now && s.trackDotNow]}>
                <Text style={[s.trackDotText, (done || now) && { color: '#fff' }]}>{done ? '✓' : i + 1}</Text>
              </View>
              {i < shown.length - 1 ? <View style={[s.trackLine, i < at && s.trackLineOn]} /> : null}
            </View>
            <Text style={[s.trackLabel, (done || now) && s.trackLabelOn]} numberOfLines={2}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** What a verification status means, in plain words, for the person it is about. */
export function StatusNotice({ status, note, who = 'you', fixTitle, onFix }: { status: string; note?: string; who?: string; fixTitle?: string; onFix?: () => void }) {
  if (status === 'needs_info') return (
    <Card accent="gold">
      <Row><H2>We need a little more information</H2><Pill text="Action needed" tone="lamp" dot /></Row>
      <P>{note || 'Please check your details and ID photos.'}</P>
      {onFix ? <Button title={fixTitle ?? 'Update my details'} onPress={onFix} /> : null}
    </Card>
  );
  if (status === 'rejected' || status === 'blocked') return (
    <Card tone="bad">
      <H2>{who === 'you' ? 'Not approved' : `${who} was not approved`}</H2>
      <P>{note || 'We couldn’t approve this. Please contact us and we’ll explain.'}</P>
      {onFix ? <Button kind="outline" title={fixTitle ?? 'Update and send again'} onPress={onFix} /> : null}
      <Button kind="ghost" title="Contact support" onPress={() => router.push('/help')} />
    </Card>
  );
  if (status === 'suspended') return (
    <Card tone="bad">
      <H2>{who === 'you' ? 'Your account is on hold' : `${who} is on hold`}</H2>
      <P>{note ? `${note} ` : ''}While on hold, no bookings or job offers. Please contact us so we can sort it out.</P>
      <Button kind="outline" title="Contact support" onPress={() => router.push('/help')} />
    </Card>
  );
  return null;
}

/** Plain explanation used next to ID checks. */
export const ID_CHECK_NOTE = 'An ID check confirms who someone is. It is not a criminal background check.';

const s = StyleSheet.create({
  stars: { flexDirection: 'row', gap: 2, alignItems: 'center' },
  starBtn: { paddingHorizontal: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.honeySoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  badgeStar: { color: colors.gold, fontSize: 14 },
  badgeText: { fontFamily: fonts.heavy, fontSize: 14, color: colors.honeyInk },
  badgeSub: { fontFamily: fonts.semi, fontSize: 13, color: colors.honeyInk },
  track: { flexDirection: 'row', paddingVertical: 4 },
  trackItem: { flex: 1, gap: 6 },
  trackRow: { flexDirection: 'row', alignItems: 'center' },
  trackDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.lineStrong, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  trackDotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  trackDotNow: { backgroundColor: colors.gold, borderColor: colors.gold },
  trackDotText: { fontFamily: fonts.heavy, fontSize: 12, color: colors.faint },
  trackLine: { flex: 1, height: 2, backgroundColor: colors.line, marginHorizontal: 2 },
  trackLineOn: { backgroundColor: colors.primary },
  trackLabel: { fontFamily: fonts.semi, fontSize: 12, lineHeight: 15, color: colors.faint, paddingRight: 4 },
  trackLabelOn: { color: colors.text },
  trackStop: { backgroundColor: '#efeae1', borderRadius: 12, padding: 12 },
  trackStopText: { fontFamily: fonts.bold, fontSize: 14, color: colors.muted },
});
