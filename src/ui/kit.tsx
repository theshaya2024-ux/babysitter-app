/** Building blocks used on every screen of the public app. */
import { router } from 'expo-router';
import { ReactNode, useState } from 'react';
import {
  ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Scene } from './scene';
import { bodyFont, colors, fonts, maxWidth, radius, space } from './theme';

/**
 * A page: the evening street on top with the title on it, then a cream sheet with the content.
 * `home` hides the back arrow; `tall` makes the street bigger (welcome page).
 */
export function Screen({ children, title, subtitle, home, tall, scroll = true }: {
  children: ReactNode; title?: ReactNode; subtitle?: ReactNode; home?: boolean; tall?: boolean; scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const sceneH = (tall ? 340 : title ? (subtitle ? 236 : 210) : 120) + insets.top;
  const content = (
    <>
      <View style={{ height: sceneH }}>
        <View style={StyleSheet.absoluteFill}><Scene height={sceneH} /></View>
        <View style={[s.heroInner, { paddingTop: insets.top + 10 }]}>
          <View style={s.heroTop}>
            {!home && router.canGoBack() ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={s.back}>
                <Text style={s.backText}>‹</Text>
              </Pressable>
            ) : <Text style={s.brand}>Babysitter.com</Text>}
          </View>
          {title ? <Text style={[s.title, tall && s.titleTall]} accessibilityRole="header">{title}</Text> : null}
          {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
        </View>
      </View>
      <View style={s.sheet}><View style={s.inner}>{children}</View></View>
    </>
  );
  return (
    <SafeAreaView style={s.screen} edges={['bottom', 'left', 'right']}>
      {scroll ? <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">{content}</ScrollView> : content}
    </SafeAreaView>
  );
}

export function H1({ children }: { children: ReactNode }) { return <Text style={s.h1} accessibilityRole="header">{children}</Text>; }
export function H2({ children }: { children: ReactNode }) { return <Text style={s.h2} accessibilityRole="header">{children}</Text>; }
export function P({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: TextStyle }) {
  const f = StyleSheet.flatten(style) ?? {};
  return <Text style={[s.p, muted && s.muted, style, { fontFamily: bodyFont(f.fontWeight), fontWeight: undefined }]}>{children}</Text>;
}

type Tone = 'lamp' | 'ok' | 'bad' | 'coral' | 'plum';
export function Card({ children, tone, style }: { children: ReactNode; tone?: Tone; style?: ViewStyle }) {
  const t = tone ? toneCard[tone] : null;
  return <View style={[s.card, t, style]}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.row, style]}>{children}</View>;
}

export function Button({ title, onPress, kind = 'primary', disabled, busy }: {
  title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'dark' | 'danger' | 'sun'; disabled?: boolean; busy?: boolean;
}) {
  const k = btn[kind];
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.btn, k.box, (disabled || busy) && s.btnOff, pressed && s.btnPressed]}>
      {busy ? <ActivityIndicator color={k.text} /> : <Text style={[s.btnText, { color: k.text }]}>{title}</Text>}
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

/** One box with the chosen value; tap it to pick from a list that opens on top (grouped, with headings). */
export function Select({ label, value, onChange, groups, placeholder = 'Choose…' }: {
  label: string; value: string | null; onChange: (v: string) => void;
  groups: { title?: string; options: string[] }[]; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value ?? placeholder}`} accessibilityHint="Opens a list"
        onPress={() => setOpen(true)} style={({ pressed }) => [s.input, s.select, pressed && s.btnPressed]}>
        <Text style={[s.selectText, !value && s.muted]} numberOfLines={1}>{value ?? placeholder}</Text>
        <Text style={s.selectArrow}>▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close the list">
          <Pressable style={[s.listBox, { marginBottom: insets.bottom }]} onPress={() => {}} accessibilityViewIsModal>
            <View style={s.listHead}>
              <Text style={s.h2}>{label}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setOpen(false)} hitSlop={10} style={s.listClose}>
                <Text style={s.listCloseText}>✕</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={s.listBody}>
              {groups.map((g, gi) => (
                <View key={g.title ?? gi}>
                  {g.title ? <Text style={s.listGroup}>{g.title}</Text> : null}
                  {g.options.map((o) => {
                    const on = o === value;
                    return (
                      <Pressable key={o} accessibilityRole="button" accessibilityState={{ selected: on }}
                        onPress={() => { onChange(o); setOpen(false); }}
                        style={({ pressed }) => [s.listItem, on && s.listItemOn, pressed && !on && s.listItemPressed]}>
                        <Text style={[s.listItemText, on && s.listItemTextOn]}>{o}</Text>
                        {on ? <Text style={s.listItemTextOn}>✓</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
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

export function Pill({ text, tone = 'muted' }: { text: string; tone?: 'ok' | 'lamp' | 'bad' | 'muted' | 'coral' }) {
  const [bg, fg] = {
    ok: [colors.okSoft, colors.ok], lamp: [colors.honeySoft, colors.honeyInk], bad: [colors.badSoft, colors.bad],
    coral: [colors.accentSoft, colors.accentDeep], muted: ['#efeae0', colors.muted],
  }[tone];
  return <View style={[s.pill, { backgroundColor: bg }]}><Text style={[s.pillText, { color: fg }]}>{text}</Text></View>;
}

export function ErrorText({ text }: { text: string | null }) {
  if (!text) return null;
  return <Card tone="bad"><Text style={{ color: colors.bad, fontFamily: fonts.bold, fontSize: 15 }}>{text}</Text></Card>;
}

export function Loading() {
  return <View style={{ padding: space.xl, alignItems: 'center' }}><ActivityIndicator color={colors.primary} size="large" /></View>;
}

export function MoneyLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Row style={strong ? s.moneyTotal : undefined}>
      <Text style={[s.p, strong && { fontFamily: fonts.heavy }]}>{label}</Text>
      <Text style={[s.p, s.num, strong && { fontFamily: fonts.heavy, fontSize: 18 }]}>{value}</Text>
    </Row>
  );
}

const toneCard: Record<Tone, ViewStyle> = {
  lamp: { backgroundColor: colors.honeySoft, borderColor: '#e6d6a6' },
  ok: { backgroundColor: colors.okSoft, borderColor: '#bcd8c6' },
  bad: { backgroundColor: colors.badSoft, borderColor: '#e6b9b0' },
  coral: { backgroundColor: colors.accentSoft, borderColor: '#e2cbbd' },
  plum: { backgroundColor: colors.deep, borderColor: colors.deepDeep },
};
const btn = {
  primary: { box: { backgroundColor: colors.primary, borderBottomColor: colors.primary }, text: '#fff' },
  dark: { box: { backgroundColor: colors.accent, borderBottomColor: colors.accent }, text: '#fff' },
  sun: { box: { backgroundColor: colors.honey, borderBottomColor: colors.honey }, text: colors.honeyInk },
  danger: { box: { backgroundColor: colors.bad, borderBottomColor: colors.bad }, text: '#fff' },
  ghost: { box: { backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderBottomColor: colors.line }, text: colors.text },
};

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.primary },
  scroll: { flexGrow: 1, backgroundColor: colors.bg },
  heroInner: { flex: 1, paddingHorizontal: 20, paddingBottom: 40, gap: 14, width: '100%', maxWidth: maxWidth + 40, alignSelf: 'center' },
  heroTop: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  brand: { fontFamily: fonts.display, color: '#fff', fontSize: 20 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  backText: { color: '#fff', fontSize: 28, lineHeight: 30, marginTop: -3, fontFamily: fonts.body },
  title: { fontFamily: fonts.display, color: '#fff', fontSize: 36, lineHeight: 40 },
  titleTall: { fontSize: 44, lineHeight: 48 },
  subtitle: { fontFamily: fonts.body, color: '#dfe9e2', fontSize: 16, lineHeight: 23, marginTop: -6 },
  sheet: { flexGrow: 1, backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, marginTop: -28 },
  inner: { width: '100%', maxWidth, alignSelf: 'center', padding: 20, paddingTop: 24, gap: space.lg },
  h1: { fontFamily: fonts.display, fontSize: 30, color: colors.text },
  h2: { fontFamily: fonts.bold, fontSize: 18, color: colors.text },
  p: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: colors.text },
  muted: { color: colors.muted },
  card: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 18, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  btn: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  btnOff: { opacity: 0.45 },
  btnPressed: { opacity: 0.85 },
  btnText: { fontSize: 16, fontFamily: fonts.bold },
  field: { gap: 7 },
  label: { fontSize: 14, fontFamily: fonts.semi, color: colors.muted },
  hint: { fontSize: 13, fontFamily: fonts.body, color: colors.muted },
  input: { borderWidth: 1, borderColor: '#d6cfc1', backgroundColor: colors.panel, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: fonts.body, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipsRow: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  chip: { borderWidth: 1, borderColor: '#d6cfc1', backgroundColor: colors.panel, borderRadius: 999, paddingHorizontal: 15, paddingVertical: 9 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 15, fontFamily: fonts.semi, color: colors.text },
  chipTextOn: { color: '#fff' },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  selectText: { flex: 1, fontSize: 16, fontFamily: fonts.body, color: colors.text },
  selectArrow: { fontSize: 16, color: colors.primary, fontFamily: fonts.bold },
  backdrop: { flex: 1, backgroundColor: 'rgba(22,46,38,0.45)', justifyContent: 'flex-end', alignItems: 'center' },
  listBox: { width: '100%', maxWidth: maxWidth + 40, maxHeight: '80%', backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: 'hidden' },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  listClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  listCloseText: { fontSize: 15, color: colors.text, fontFamily: fonts.bold },
  listBody: { paddingHorizontal: 12, paddingBottom: 24 },
  listGroup: { fontSize: 13, fontFamily: fonts.bold, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.8, paddingHorizontal: 8, paddingTop: 18, paddingBottom: 6 },
  listItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 14, borderRadius: radius.md, minHeight: 50 },
  listItemOn: { backgroundColor: colors.primary },
  listItemPressed: { backgroundColor: colors.primarySoft },
  listItemText: { fontSize: 17, fontFamily: fonts.body, color: colors.text },
  listItemTextOn: { color: '#fff', fontSize: 17, fontFamily: fonts.semi },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.panel, borderWidth: 1, borderColor: '#d6cfc1', alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontSize: 22, fontFamily: fonts.semi, color: colors.primary, lineHeight: 26 },
  stepValue: { fontSize: 24, fontFamily: fonts.bold, minWidth: 84, textAlign: 'center', color: colors.text, fontVariant: ['tabular-nums'] },
  pill: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4, alignSelf: 'flex-start' },
  pillText: { fontSize: 13, fontFamily: fonts.bold },
  num: { fontVariant: ['tabular-nums'] },
  moneyTotal: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, marginTop: 4 },
});
