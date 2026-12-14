/** A numbered step with a line down the side, used by sign-up and booking. */
import { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius, shadow, space } from './theme';

/** A circle with the number (a ✓ once done), "Step n of N", a title, an optional note, and a white card with the content. */
export function Step({ n, of, title, note, done, last, children }: {
  n: number; of: number; title: string; note?: string; done?: boolean; last?: boolean; children: ReactNode;
}) {
  return (
    <View style={st.step}>
      <View style={st.rail}>
        <View style={[st.num, done && st.numDone]}><Text style={[st.numText, done && { color: '#fff' }]}>{done ? '✓' : n}</Text></View>
        {!last && <View style={st.line} />}
      </View>
      <View style={st.body}>
        <Text style={st.stepEyebrow}>Step {n} of {of}</Text>
        <Text style={st.stepTitle} accessibilityRole="header">{title}</Text>
        {note ? <Text style={st.stepNote}>{note}</Text> : null}
        <View style={st.card}>{children}</View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  step: { flexDirection: 'row', gap: space.md },
  rail: { alignItems: 'center', width: 32 },
  num: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: colors.gold, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center' },
  numDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  numText: { fontFamily: fonts.bold, fontSize: 15, color: colors.primaryDeep },
  line: { flex: 1, width: 2, backgroundColor: colors.line, marginTop: space.xs },
  body: { flex: 1, minWidth: 0, paddingBottom: space.xl, gap: 2 },
  stepEyebrow: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.honeyDeep, marginTop: 6 },
  stepTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, color: colors.text },
  stepNote: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.muted },
  card: { marginTop: space.md, backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.md, boxShadow: shadow.card },
});
