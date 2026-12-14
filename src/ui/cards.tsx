/** Booking and job-offer cards shared by the family, father and babysitter dashboards. */
import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DateBlock, Pill, Stat } from './kit';
import { colors, fonts, radius, shadow } from './theme';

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

/** A new job offer: gold accent, pay and walking distance in large type, then the action buttons. */
export function OfferCard({ eyebrow, when, where, pay, total, walk, children }: {
  eyebrow?: string; when: string; where: string; pay: string; total: string; walk: number; children: ReactNode;
}) {
  return (
    <View style={s.offer}>
      <View style={s.offerBar} />
      <View style={{ gap: 4 }}>
        {eyebrow ? <Text style={s.offerEyebrow}>{eyebrow}</Text> : null}
        <Text style={s.when}>{when}</Text>
        <Text style={s.details}>{where}</Text>
      </View>
      <View style={s.stats}>
        <Stat value={pay} label="per hour" />
        <View style={s.statLine} />
        <Stat value={total} label="total pay" tone="plain" />
        <View style={s.statLine} />
        <Stat value={`${walk} min`} label="walk" tone="gold" />
      </View>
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
  stats: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.panelAlt, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14, gap: 12, justifyContent: 'space-between' },
  statLine: { width: 1, alignSelf: 'stretch', backgroundColor: colors.line },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
});
