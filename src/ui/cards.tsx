/** Booking and job-offer cards shared by the family, parent and babysitter dashboards. */
import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DateBlock, Pill } from './kit';
import { colors, fonts, radius, shadow } from './theme';
import { Rating, RatingBadge } from './trust';

type Tone = 'ok' | 'lamp' | 'bad' | 'muted' | 'coral' | 'info';

/** A booking: date block, when, details, amount and a status badge. Tappable when `onPress` is given. */
export function BookingCard({ date, when, details, amount, amountLabel, status, faded, onPress, children }: {
  date: string; when: string; details?: string; amount?: string; amountLabel?: string;
  status?: { text: string; tone: Tone }; faded?: boolean; onPress?: () => void; children?: ReactNode;
}) {
  const body = (
    <View style={[s.card, faded && s.faded]}>
      <View style={s.top}>
        <DateBlock iso={date} tone={faded ? 'muted' : 'green'} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={s.when}>{when}</Text>
          {details ? <Text style={s.details}>{details}</Text> : null}
          {status ? <View style={{ marginTop: 4 }}><Pill text={status.text} tone={status.tone} dot={!faded} /></View> : null}
        </View>
        {amount ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.amount}>{amount}</Text>
            {amountLabel ? <Text style={s.amountLabel}>{amountLabel}</Text> : null}
          </View>
        ) : onPress ? <Text style={s.chev}>›</Text> : null}
      </View>
      {children ? <View style={s.extra}>{children}</View> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${when}${status ? `, ${status.text}` : ''}`} onPress={onPress}
      style={({ pressed }) => pressed && { opacity: 0.9, transform: [{ scale: 0.995 }] }}>
      {body}
    </Pressable>
  );
}

/**
 * A new job offer, made to stand out: a gold "New job" badge, the walking time, where it is,
 * and the pay in large type. The action buttons (accept / skip) go in `children`.
 */
export function OfferCard({ eyebrow, when, where, area, pay, total, walk, note, familyRating, children }: {
  eyebrow?: string; when: string; where: string; area?: string; pay: string; total: string; walk: number; note?: string | null;
  familyRating?: Rating | null; children: ReactNode;
}) {
  return (
    <View style={s.offer}>
      <View style={s.offerBar} />
      <View style={s.offerHead}>
        <View style={s.newBadge}><Text style={s.newBadgeText}>New job</Text></View>
        {eyebrow ? <Text style={[s.offerEyebrow, { flex: 1 }]} numberOfLines={1}>{eyebrow}</Text> : <View style={{ flex: 1 }} />}
        <View style={s.walk} accessibilityLabel={`${walk} minute walk`}>
          <Text style={s.walkIcon}>⟶</Text><Text style={s.walkText}>{walk} min walk</Text>
        </View>
      </View>
      <View style={{ gap: 4 }}>
        <Text style={s.offerWhen}>{when}</Text>
        {area ? (
          <View style={s.place}><View style={s.pin} /><Text style={s.placeText}>{area}</Text></View>
        ) : null}
        <Text style={s.details}>{where}</Text>
        {familyRating?.count ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={s.details}>Family</Text><RatingBadge rating={familyRating} /></View> : null}
      </View>
      <View style={s.pay}>
        <View style={{ flex: 1 }}>
          <Text style={s.payLabel}>Hourly pay</Text>
          <Text style={s.payBig}>{pay}<Text style={s.payUnit}> /hour</Text></Text>
        </View>
        <View style={s.payLine} />
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Text style={s.payLabel}>Total pay</Text>
          <Text style={s.payTotal}>{total}</Text>
        </View>
      </View>
      {note ? <Text style={s.feeNote}>{note}</Text> : null}
      <View style={s.actions}>{children}</View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 16, gap: 12, boxShadow: shadow.card },
  faded: { backgroundColor: colors.panelAlt, boxShadow: 'none' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  when: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 23, color: colors.text },
  details: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted },
  amount: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: colors.text, fontVariant: ['tabular-nums'] },
  amountLabel: { fontFamily: fonts.semi, fontSize: 12, color: colors.muted },
  chev: { fontSize: 26, color: colors.faint },
  extra: { gap: 10, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 },

  offer: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: '#eadbb4', padding: 20, paddingLeft: 24, gap: 16, boxShadow: shadow.raised, overflow: 'hidden' },
  offerBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, backgroundColor: colors.gold },
  offerEyebrow: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.honeyDeep },
  feeNote: { fontFamily: fonts.semi, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: -6 },
  offerHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  newBadge: { backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  newBadgeText: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: '#fff' },
  walk: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.goldSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: '#eadbb4' },
  walkIcon: { fontSize: 12, color: colors.honeyDeep },
  walkText: { fontFamily: fonts.bold, fontSize: 13, color: colors.honeyInk },
  offerWhen: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, color: colors.text },
  place: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pin: { width: 10, height: 10, borderRadius: 5, borderWidth: 2.5, borderColor: colors.primary },
  placeText: { fontFamily: fonts.bold, fontSize: 16, color: colors.primaryDeep },
  pay: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 16 },
  payLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted },
  payBig: { fontFamily: fonts.display, fontSize: 34, lineHeight: 40, color: colors.primaryDeep, fontVariant: ['tabular-nums'] },
  payUnit: { fontFamily: fonts.semi, fontSize: 15, color: colors.muted },
  payTotal: { fontFamily: fonts.display, fontSize: 26, lineHeight: 40, color: colors.text, fontVariant: ['tabular-nums'] },
  payLine: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(37,89,74,0.18)' },
  stats: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.panelAlt, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14, gap: 12, justifyContent: 'space-between' },
  statLine: { width: 1, alignSelf: 'stretch', backgroundColor: colors.line },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
});
