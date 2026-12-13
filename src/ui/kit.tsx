/** Small set of building blocks used on every screen. */
import { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, maxWidth, radius, space } from './theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const inner = <View style={s.inner}>{children}</View>;
  return (
    <SafeAreaView style={s.screen} edges={['bottom', 'left', 'right']}>
      {scroll ? <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

export function H1({ children }: { children: ReactNode }) { return <Text style={s.h1} accessibilityRole="header">{children}</Text>; }
export function H2({ children }: { children: ReactNode }) { return <Text style={s.h2} accessibilityRole="header">{children}</Text>; }
export function P({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[s.p, muted && s.muted, style]}>{children}</Text>;
}

export function Card({ children, tone, style }: { children: ReactNode; tone?: 'lamp' | 'ok' | 'bad'; style?: ViewStyle }) {
  const t = tone === 'lamp' ? s.cardLamp : tone === 'ok' ? s.cardOk : tone === 'bad' ? s.cardBad : null;
  return <View style={[s.card, t, style]}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.row, style]}>{children}</View>;
}

export function Button({ title, onPress, kind = 'primary', disabled, busy }: {
  title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'dark' | 'danger'; disabled?: boolean; busy?: boolean;
}) {
  const k = kind === 'ghost' ? s.btnGhost : kind === 'dark' ? s.btnDark : kind === 'danger' ? s.btnDanger : s.btnPrimary;
  const tk = kind === 'ghost' ? s.btnTextGhost : kind === 'primary' ? s.btnTextPrimary : s.btnTextLight;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.btn, k, (disabled || busy) && s.btnOff, pressed && s.btnPressed]}>
      {busy ? <ActivityIndicator color={kind === 'primary' ? colors.lampInk : '#fff'} /> : <Text style={[s.btnText, tk]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={s.input} {...props} />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

/** A row of tappable options (works the same on phone and website). */
export function Choice<T extends string | number>({ label, options, value, onChange, wrap = true }: {
  label?: string; options: { value: T; label: string }[]; value: T | null; onChange: (v: T) => void; wrap?: boolean;
}) {
  const chips = options.map((o) => {
    const on = o.value === value;
    return (
      <Pressable key={String(o.value)} accessibilityRole="button" accessibilityState={{ selected: on }}
        onPress={() => onChange(o.value)} style={[s.chip, on && s.chipOn]}>
        <Text style={[s.chipText, on && s.chipTextOn]}>{o.label}</Text>
      </Pressable>
    );
  });
  return (
    <View style={s.field}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      {wrap ? <View style={s.chips}>{chips}</View> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipsRow}>{chips}</ScrollView>}
    </View>
  );
}

export function MultiChoice({ label, options, value, onChange }: {
  label: string; options: { value: number; label: string }[]; value: number[]; onChange: (v: number[]) => void;
}) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={s.chips}>
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <Pressable key={o.value} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
              onPress={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value].sort())}
              style={[s.chip, on && s.chipOn]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Stepper({ label, value, onChange, min, max, step = 1, format }: {
  label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; format?: (v: number) => string;
}) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={s.stepper}>
        <Pressable accessibilityLabel={`Less ${label}`} onPress={() => onChange(Math.max(min, +(value - step).toFixed(2)))} style={s.stepBtn}><Text style={s.stepSign}>−</Text></Pressable>
        <Text style={s.stepValue}>{format ? format(value) : value}</Text>
        <Pressable accessibilityLabel={`More ${label}`} onPress={() => onChange(Math.min(max, +(value + step).toFixed(2)))} style={s.stepBtn}><Text style={s.stepSign}>+</Text></Pressable>
      </View>
    </View>
  );
}

export function Pill({ text, tone = 'muted' }: { text: string; tone?: 'ok' | 'lamp' | 'bad' | 'muted' }) {
  const bg = tone === 'ok' ? colors.okSoft : tone === 'lamp' ? colors.lampSoft : tone === 'bad' ? colors.badSoft : colors.bg;
  const fg = tone === 'ok' ? colors.ok : tone === 'lamp' ? colors.lampInk : tone === 'bad' ? colors.bad : colors.muted;
  return <View style={[s.pill, { backgroundColor: bg }]}><Text style={[s.pillText, { color: fg }]}>{text}</Text></View>;
}

export function ErrorText({ text }: { text: string | null }) {
  if (!text) return null;
  return <Card tone="bad"><Text style={{ color: colors.bad, fontWeight: '600' }}>{text}</Text></Card>;
}

export function Loading() {
  return <View style={{ padding: space.xl, alignItems: 'center' }}><ActivityIndicator color={colors.night} /></View>;
}

export function MoneyLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Row style={strong ? s.moneyTotal : undefined}>
      <Text style={[s.p, strong && { fontWeight: '800' }]}>{label}</Text>
      <Text style={[s.p, s.num, strong && { fontWeight: '800' }]}>{value}</Text>
    </Row>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1 },
  inner: { width: '100%', maxWidth, alignSelf: 'center', padding: space.lg, gap: space.lg },
  h1: { fontSize: 28, fontWeight: '800', color: colors.text, letterSpacing: -0.4 },
  h2: { fontSize: 18, fontWeight: '700', color: colors.text },
  p: { fontSize: 15, lineHeight: 22, color: colors.text },
  muted: { color: colors.muted },
  card: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.sm },
  cardLamp: { backgroundColor: colors.lampSoft, borderColor: colors.lamp },
  cardOk: { backgroundColor: colors.okSoft, borderColor: colors.ok },
  cardBad: { backgroundColor: colors.badSoft, borderColor: colors.bad },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  btn: { borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
  btnPrimary: { backgroundColor: colors.lamp },
  btnDark: { backgroundColor: colors.night2 },
  btnDanger: { backgroundColor: colors.bad },
  btnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.line },
  btnOff: { opacity: 0.5 },
  btnPressed: { opacity: 0.85 },
  btnText: { fontSize: 16, fontWeight: '700' },
  btnTextPrimary: { color: colors.lampInk },
  btnTextLight: { color: '#fff' },
  btnTextGhost: { color: colors.text },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted },
  hint: { fontSize: 12, color: colors.muted },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipsRow: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  chip: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  chipOn: { backgroundColor: colors.night, borderColor: colors.night },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  chipTextOn: { color: '#fff' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontSize: 22, fontWeight: '700', color: colors.text },
  stepValue: { fontSize: 20, fontWeight: '800', minWidth: 80, textAlign: 'center', color: colors.text, fontVariant: ['tabular-nums'] },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontWeight: '700' },
  num: { fontVariant: ['tabular-nums'] },
  moneyTotal: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8, marginTop: 4 },
});
