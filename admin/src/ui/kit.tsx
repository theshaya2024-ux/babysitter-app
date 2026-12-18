/** Admin building blocks. */
import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';

import { c, f } from './theme';

export function Page({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <View style={s.pageHead}>
        <Text style={s.h1} accessibilityRole="header">{title}</Text>
        {right}
      </View>
      {children}
    </ScrollView>
  );
}

export function Panel({ title, right, children, style }: { title?: string; right?: ReactNode; children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={[s.panel, style]}>
      {title ? <View style={s.panelHead}><Text style={s.h2}>{title}</Text>{right}</View> : null}
      {children}
    </View>
  );
}

export function Txt({ children, muted, bold, size = 15, color, style }: { children: ReactNode; muted?: boolean; bold?: boolean; size?: number; color?: string; style?: object }) {
  return <Text style={[{ fontFamily: bold ? f.semi : f.regular, fontSize: size, lineHeight: size * 1.4, color: color ?? (muted ? c.muted : c.ink) }, style]}>{children}</Text>;
}

export function Stat({ label, value, sub, color = c.ink, accent = c.line }: { label: string; value: string; sub?: string; color?: string; accent?: string }) {
  return (
    <View style={[s.stat, { borderTopColor: accent }]}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={[s.statValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {sub ? <Text style={s.statSub}>{sub}</Text> : null}
    </View>
  );
}

export function Grid({ children }: { children: ReactNode }) {
  return <View style={s.grid}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.row, style]}>{children}</View>;
}

export function Btn({ title, onPress, kind = 'primary', busy, small }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'ok'; busy?: boolean; small?: boolean }) {
  const bg = { primary: c.plum, ghost: c.panel, danger: c.bad, ok: c.teal }[kind];
  const fg = kind === 'ghost' ? c.ink : '#fff';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={busy}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg }, kind === 'ghost' && s.btnGhost, (pressed || busy) && { opacity: 0.75 }]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, small && { fontSize: 14 }, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} style={[s.tab, on && s.tabOn]}>
            <Text style={[s.tabText, on && s.tabTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Pill({ text, tone = 'muted' }: { text: string; tone?: 'ok' | 'warn' | 'bad' | 'muted' }) {
  const [bg, fg] = { ok: [c.tealSoft, c.tealDeep], warn: [c.sunSoft, c.sunInk], bad: [c.badSoft, c.bad], muted: [c.soft, c.muted] }[tone];
  return <View style={[s.pill, { backgroundColor: bg }]}><Text style={[s.pillText, { color: fg }]}>{text}</Text></View>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.muted} style={s.input} {...props} />
    </View>
  );
}

/** "● Live": this page updates by itself. */
export function LivePill({ text = 'Live' }: { text?: string }) {
  return (
    <View style={s.live} accessibilityLabel="This page updates by itself">
      <View style={s.liveDot} />
      <Text style={s.liveText}>{text}</Text>
    </View>
  );
}

export function Loading() { return <View style={{ padding: 32, alignItems: 'center' }}><ActivityIndicator color={c.plum} /></View>; }
export function ErrorText({ text }: { text: string | null }) {
  return text ? <View style={s.error}><Txt color={c.bad} bold>{text}</Txt></View> : null;
}
export function Empty({ text }: { text: string }) { return <View style={{ paddingVertical: 18 }}><Txt muted>{text}</Txt></View>; }

const s = StyleSheet.create({
  page: { padding: 20, gap: 16, width: '100%', maxWidth: 1200, alignSelf: 'center', paddingBottom: 40 },
  pageHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  h1: { fontFamily: f.heavy, fontSize: 30, color: c.ink, letterSpacing: -0.6 },
  h2: { fontFamily: f.bold, fontSize: 17, color: c.ink },
  panel: { backgroundColor: c.panel, borderRadius: 18, borderWidth: 1, borderColor: c.line, padding: 18, gap: 12, shadowColor: '#3b2f1c', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  stat: { flexGrow: 1, flexBasis: 150, backgroundColor: c.panel, borderRadius: 18, borderWidth: 1, borderColor: c.line, borderTopWidth: 4, padding: 16, gap: 2, shadowColor: '#3b2f1c', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  statLabel: { fontFamily: f.medium, fontSize: 13, color: c.muted },
  statValue: { fontFamily: f.heavy, fontSize: 30, letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  statSub: { fontFamily: f.medium, fontSize: 13, color: c.muted },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  btn: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 11, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  btnSmall: { paddingHorizontal: 12, paddingVertical: 8, minHeight: 38 },
  btnGhost: { borderWidth: 1, borderColor: c.line },
  btnText: { fontFamily: f.semi, fontSize: 15 },
  tabs: { flexDirection: 'row', gap: 6, backgroundColor: c.soft, padding: 4, borderRadius: 12 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 9 },
  tabOn: { backgroundColor: c.panel, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  tabText: { fontFamily: f.semi, fontSize: 14, color: c.muted },
  tabTextOn: { color: c.ink },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  pillText: { fontFamily: f.semi, fontSize: 12 },
  label: { fontFamily: f.medium, fontSize: 13, color: c.muted },
  input: { borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, fontFamily: f.regular, color: c.ink },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.tealSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'center' },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.teal },
  liveText: { fontFamily: f.semi, fontSize: 12, color: c.tealDeep },
  error: { backgroundColor: c.badSoft, borderRadius: 12, padding: 12 },
});
