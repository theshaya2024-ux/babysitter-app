/** Building blocks used on every screen of the public app (the design system). */
import { router } from 'expo-router';
import { ReactNode, useState } from 'react';
import {
  ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Scene } from './scene';
import { bodyFont, colors, fonts, maxWidth, radius, shadow, space, type } from './theme';

/**
 * A page: the evergreen band on top with the title on it, then a cream sheet with the content.
 * `home` hides the back arrow; `tall` makes the band bigger (welcome page).
 * `onBack` shows the back arrow even when there is no page to go back to, and runs instead of going back.
 * Tapping the Babysitkinder.com logo asks, then goes to the start page; `onHome` runs instead (e.g. "Start over").
 */
export function Screen({ children, title, subtitle, home, tall, scroll = true, onBack, onHome }: {
  children: ReactNode; title?: ReactNode; subtitle?: ReactNode; home?: boolean; tall?: boolean; scroll?: boolean; onBack?: () => void; onHome?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [askHome, setAskHome] = useState(false);
  const showBack = !home && Boolean(onBack || router.canGoBack());
  const brand = (
    <View style={s.brandRow}>
      <View style={s.brandMark}><Text style={s.brandMarkText}>B</Text></View>
      <Text style={s.brand}>Babysitkinder.com</Text>
    </View>
  );
  const sceneH = (tall ? 330 : title ? (subtitle ? 240 : 208) : 120) + insets.top;
  const content = (
    <>
      <View style={{ height: sceneH }}>
        <View style={StyleSheet.absoluteFill}><Scene height={sceneH} /></View>
        <View style={[s.heroInner, { paddingTop: insets.top + 12 }]}>
          <View style={s.heroTop}>
            {showBack && (
              <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack ?? (() => router.back())} hitSlop={8}
                style={({ pressed }) => [s.back, pressed && s.btnPressed]}>
                <Text style={s.backText}>‹</Text>
              </Pressable>
            )}
            {home ? brand : (
              <Pressable accessibilityRole="link" accessibilityLabel="Babysitkinder.com, go to the start page" hitSlop={6}
                onPress={onHome ?? (() => setAskHome(true))} style={({ pressed }) => [pressed && s.btnPressed]}>
                {brand}
              </Pressable>
            )}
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
      {askHome && (
        <Modal transparent animationType="none" visible onRequestClose={() => setAskHome(false)}>
          <View style={s.dialogBackdrop}>
            <Card style={s.dialog}>
              <H2>Go back to the start page?</H2>
              <P muted>Are you sure? Anything you haven’t saved on this page will be deleted.</P>
              <Button kind="danger" title="Yes, go to the start" onPress={() => { setAskHome(false); router.replace('/'); }} />
              <Button kind="ghost" title="Stay here" onPress={() => setAskHome(false)} />
            </Card>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

// ---------- text ----------

export function H1({ children }: { children: ReactNode }) { return <Text style={s.h1} accessibilityRole="header">{children}</Text>; }
export function H2({ children }: { children: ReactNode }) { return <Text style={s.h2} accessibilityRole="header">{children}</Text>; }
export function H3({ children }: { children: ReactNode }) { return <Text style={s.h3}>{children}</Text>; }
/** Small gold label above a heading ("FOR FAMILIES"). */
export function Eyebrow({ children, light }: { children: ReactNode; light?: boolean }) {
  return <Text style={[s.eyebrow, light && { color: '#e9d7a8' }]}>{children}</Text>;
}
export function P({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: TextStyle }) {
  const f = StyleSheet.flatten(style) ?? {};
  return <Text style={[s.p, muted && s.muted, style, { fontFamily: bodyFont(f.fontWeight), fontWeight: undefined }]}>{children}</Text>;
}

// ---------- layout ----------

type Tone = 'lamp' | 'ok' | 'bad' | 'coral' | 'plum' | 'gold' | 'info';
export function Card({ children, tone, style, accent }: { children: ReactNode; tone?: Tone; style?: ViewStyle; accent?: 'gold' | 'green' }) {
  const t = tone ? toneCard[tone] : null;
  return (
    <View style={[s.card, t, style]}>
      {accent ? <View style={[s.cardAccent, { backgroundColor: accent === 'gold' ? colors.gold : colors.primary }]} /> : null}
      {children}
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.row, style]}>{children}</View>;
}

/** A titled group on a page, with an optional count or small action on the right. */
export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={s.section}>
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle} accessibilityRole="header">{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Divider() { return <View style={s.divider} />; }

// ---------- actions ----------

type ButtonKind = 'primary' | 'ghost' | 'dark' | 'danger' | 'sun' | 'gold' | 'outline';
export function Button({ title, onPress, kind = 'primary', disabled, busy, size = 'md' }: {
  title: string; onPress: () => void; kind?: ButtonKind; disabled?: boolean; busy?: boolean; size?: 'md' | 'lg';
}) {
  const k = btn[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.btn, size === 'lg' && s.btnLg, k.box, (disabled || busy) && s.btnOff, pressed && s.btnPressed]}>
      {busy ? <ActivityIndicator color={k.text} /> : <Text style={[s.btnText, size === 'lg' && s.btnTextLg, { color: k.text }]}>{title}</Text>}
    </Pressable>
  );
}

/** A list of settings-style rows inside one white card. */
export function ListGroup({ children }: { children: ReactNode }) {
  return <View style={s.listGroup}>{children}</View>;
}
export function ListRow({ title, subtitle, onPress, right, danger, last }: {
  title: string; subtitle?: string; onPress: () => void; right?: ReactNode; danger?: boolean; last?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
      style={({ pressed }) => [s.listRow, !last && s.listRowLine, pressed && { backgroundColor: colors.panelAlt }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[s.listRowTitle, danger && { color: colors.bad }]}>{title}</Text>
        {subtitle ? <Text style={s.listRowSub} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {right}
      <Text style={s.chev}>›</Text>
    </Pressable>
  );
}

// ---------- form ----------

/**
 * A labeled text box. `required` adds a gold * to the label; `error` turns the box red
 * and shows the message right under it (read out by screen readers).
 */
export function Field({ label, hint, required, error, ...props }: TextInputProps & { label: string; hint?: string; required?: boolean; error?: string | null }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}{required ? <Text style={s.required}> *</Text> : null}</Text>
      <TextInput accessibilityLabel={label} accessibilityHint={error ?? hint} placeholderTextColor={colors.faint} {...props}
        onFocus={(e) => { setFocus(true); props.onFocus?.(e); }} onBlur={(e) => { setFocus(false); props.onBlur?.(e); }}
        style={[s.input, focus && s.inputFocus, error ? s.inputError : null, props.style]} />
      {error ? <Text style={s.fieldError} accessibilityLiveRegion="polite">{error}</Text>
        : hint ? <Text style={s.hint}>{hint}</Text> : null}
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
        onPress={() => onChange(o.value)} style={({ pressed }) => [s.chip, on && s.chipOn, pressed && !on && s.chipPressed]}>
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
                  {g.title ? <Text style={s.listGroupTitle}>{g.title}</Text> : null}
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

export function MultiChoice<T extends string | number>({ label, options, value, onChange }: {
  label: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void;
}) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={s.chips}>
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <Pressable key={String(o.value)} accessibilityRole="checkbox" accessibilityLabel={o.label} accessibilityState={{ checked: on }}
              onPress={() => onChange(options.filter((x) => (x.value === o.value ? !on : value.includes(x.value))).map((x) => x.value))}
              style={({ pressed }) => [s.chip, on && s.chipOn, pressed && !on && s.chipPressed]}>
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
        <Pressable accessibilityRole="button" accessibilityLabel={`Less ${label}`} onPress={() => onChange(Math.max(min, +(value - step).toFixed(2)))}
          style={({ pressed }) => [s.stepBtn, pressed && s.chipPressed]}><Text style={s.stepSign}>−</Text></Pressable>
        <Text style={s.stepValue}>{format ? format(value) : value}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`More ${label}`} onPress={() => onChange(Math.min(max, +(value + step).toFixed(2)))}
          style={({ pressed }) => [s.stepBtn, pressed && s.chipPressed]}><Text style={s.stepSign}>+</Text></Pressable>
      </View>
    </View>
  );
}

// ---------- status and info ----------

type PillTone = 'ok' | 'lamp' | 'bad' | 'muted' | 'coral' | 'info';
const pillColors: Record<PillTone, [string, string]> = {
  ok: [colors.okSoft, colors.ok], lamp: [colors.honeySoft, colors.honeyInk], bad: [colors.badSoft, colors.bad],
  coral: [colors.accentSoft, colors.accentDeep], muted: ['#efeae1', colors.muted], info: [colors.infoSoft, colors.info],
};
/** A small rounded status label. `dot` adds a colored dot in front (for live statuses). */
export function Pill({ text, tone = 'muted', dot }: { text: string; tone?: PillTone; dot?: boolean }) {
  const [bg, fg] = pillColors[tone];
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      {dot ? <View style={[s.pillDot, { backgroundColor: fg }]} /> : null}
      <Text style={[s.pillText, { color: fg }]}>{text}</Text>
    </View>
  );
}

/** A round badge with the first letter of a name. */
export function Avatar({ name, size = 48, tone = 'green' }: { name: string; size?: number; tone?: 'green' | 'gold' }) {
  const bg = tone === 'gold' ? colors.honeySoft : colors.primarySoft;
  const fg = tone === 'gold' ? colors.honeyInk : colors.primary;
  return (
    <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]} accessibilityElementsHidden importantForAccessibility="no">
      <Text style={{ fontFamily: fonts.display, fontSize: size * 0.46, color: fg }}>{(name.trim()[0] ?? '?').toUpperCase()}</Text>
    </View>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A calendar-style block for a date ("DEC / 14"). `iso` is YYYY-MM-DD. */
export function DateBlock({ iso, tone = 'green' }: { iso: string; tone?: 'green' | 'gold' | 'muted' }) {
  const [, m, d] = iso.split('-').map(Number);
  const c = tone === 'gold' ? [colors.honeySoft, colors.honeyInk] : tone === 'muted' ? ['#efeae1', colors.muted] : [colors.primarySoft, colors.primary];
  return (
    <View style={[s.dateBlock, { backgroundColor: c[0] }]} accessibilityElementsHidden importantForAccessibility="no">
      <Text style={[s.dateMonth, { color: c[1] }]}>{MONTHS[(m || 1) - 1]?.toUpperCase()}</Text>
      <Text style={[s.dateDay, { color: c[1] }]}>{d || ''}</Text>
    </View>
  );
}

/** A big number with a small label under it (pay, walking minutes). */
export function Stat({ value, label, tone = 'green' }: { value: string; label: string; tone?: 'green' | 'gold' | 'plain' }) {
  const fg = tone === 'gold' ? colors.honeyInk : tone === 'plain' ? colors.text : colors.primary;
  return (
    <View style={s.stat}>
      <Text style={[s.statValue, { color: fg }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

/** A row of steps with dots, for "Booked → Arrived → Finished". */
export function Progress({ steps, current }: { steps: string[]; current: number }) {
  return (
    <View style={s.progress} accessibilityLabel={`Step ${current + 1} of ${steps.length}: ${steps[current] ?? ''}`}>
      {steps.map((label, i) => {
        const done = i <= current;
        return (
          <View key={label} style={s.progressItem}>
            <View style={s.progressTrack}>
              <View style={[s.progressDot, done && s.progressDotOn]}>{i < current ? <Text style={s.progressCheck}>✓</Text> : null}</View>
              {i < steps.length - 1 ? <View style={[s.progressLine, i < current && s.progressLineOn]} /> : null}
            </View>
            <Text style={[s.progressLabel, done && s.progressLabelOn]} numberOfLines={1}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function ErrorText({ text }: { text: string | null }) {
  if (!text) return null;
  return <Card tone="bad"><Text style={{ color: colors.bad, fontFamily: fonts.bold, fontSize: 15, lineHeight: 21 }}>{text}</Text></Card>;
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

// ---------- styles ----------

const toneCard: Record<Tone, ViewStyle> = {
  lamp: { backgroundColor: colors.honeySoft, borderColor: '#eadbb4' },
  gold: { backgroundColor: colors.honeySoft, borderColor: '#eadbb4' },
  ok: { backgroundColor: colors.okSoft, borderColor: '#c3dccc' },
  bad: { backgroundColor: colors.badSoft, borderColor: '#ebc3bb' },
  coral: { backgroundColor: colors.accentSoft, borderColor: '#e6d2c4' },
  info: { backgroundColor: colors.infoSoft, borderColor: '#cddbe8' },
  plum: { backgroundColor: colors.deep, borderColor: colors.deepDeep },
};
const btn: Record<ButtonKind, { box: ViewStyle; text: string }> = {
  primary: { box: { backgroundColor: colors.primary, boxShadow: shadow.button }, text: '#fff' },
  dark: { box: { backgroundColor: colors.accent }, text: '#fff' },
  sun: { box: { backgroundColor: colors.gold }, text: '#3d2e0c' },
  gold: { box: { backgroundColor: colors.gold }, text: '#3d2e0c' },
  danger: { box: { backgroundColor: colors.bad }, text: '#fff' },
  ghost: { box: { backgroundColor: colors.panel, borderColor: colors.lineStrong, borderWidth: 1 }, text: colors.text },
  outline: { box: { backgroundColor: 'transparent', borderColor: colors.primary, borderWidth: 1.5 }, text: colors.primary },
};

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.deep },
  scroll: { flexGrow: 1, backgroundColor: colors.bg },
  heroInner: { flex: 1, paddingHorizontal: 20, paddingBottom: 44, gap: 12, width: '100%', maxWidth: maxWidth + 40, alignSelf: 'center' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40, marginBottom: 2 },
  dialogBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 420, gap: 12, backgroundColor: colors.panel },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: { width: 28, height: 28, borderRadius: 8, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  brandMarkText: { fontFamily: fonts.display, color: colors.deepDeep, fontSize: 18, lineHeight: 22 },
  brand: { fontFamily: fonts.display, color: '#fff', fontSize: 20, letterSpacing: 0.2 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  backText: { color: '#fff', fontSize: 28, lineHeight: 30, marginTop: -3, fontFamily: fonts.body },
  title: { fontFamily: fonts.display, color: '#fff', ...type.title, letterSpacing: -0.2 },
  titleTall: { ...type.hero },
  subtitle: { fontFamily: fonts.body, color: '#d9e6de', ...type.body, marginTop: -4 },
  sheet: { flexGrow: 1, backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, marginTop: -30 },
  inner: { width: '100%', maxWidth, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 26, paddingBottom: 36, gap: space.lg },

  h1: { fontFamily: fonts.display, ...type.h1, color: colors.text },
  h2: { fontFamily: fonts.bold, ...type.h2, color: colors.text },
  h3: { fontFamily: fonts.bold, ...type.h3, color: colors.text },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.honeyDeep },
  p: { fontFamily: fonts.body, ...type.body, color: colors.text },
  muted: { color: colors.muted },

  card: {
    backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line,
    padding: 20, gap: space.md, boxShadow: shadow.card, overflow: 'hidden',
  },
  cardAccent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  section: { gap: space.md, marginTop: space.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  sectionTitle: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, color: colors.text },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 2 },

  btn: { borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  btnLg: { minHeight: 58, borderRadius: 16 },
  btnOff: { opacity: 0.45, boxShadow: 'none' },
  btnPressed: { opacity: 0.86, transform: [{ scale: 0.99 }] },
  btnText: { fontSize: 16, fontFamily: fonts.bold, letterSpacing: 0.1 },
  btnTextLg: { fontSize: 17 },

  listGroup: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', boxShadow: shadow.card },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: 18, paddingVertical: 15, minHeight: 56 },
  listRowLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  listRowTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.text },
  listRowSub: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.muted },
  chev: { fontSize: 24, color: colors.faint, marginTop: -2 },

  field: { gap: 7 },
  label: { fontSize: 14, fontFamily: fonts.semi, color: colors.muted },
  hint: { fontSize: 13, lineHeight: 18, fontFamily: fonts.body, color: colors.muted },
  input: {
    borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.panel, borderRadius: radius.md,
    paddingHorizontal: 15, paddingVertical: 13, fontSize: 16, fontFamily: fonts.body, color: colors.text, minHeight: 50,
  },
  required: { color: colors.honeyDeep, fontFamily: fonts.bold },
  inputError: { borderColor: colors.bad, backgroundColor: '#fffafa' },
  fieldError: { fontSize: 14, lineHeight: 19, fontFamily: fonts.semi, color: colors.bad },
  inputFocus: { borderColor: colors.primary, boxShadow: `0px 0px 0px 3px ${colors.primarySoft}` },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipsRow: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  chip: { borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.panel, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, minHeight: 42, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipPressed: { backgroundColor: colors.primarySoft },
  chipText: { fontSize: 15, fontFamily: fonts.semi, color: colors.text },
  chipTextOn: { color: '#fff' },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  selectText: { flex: 1, fontSize: 16, fontFamily: fonts.body, color: colors.text },
  selectArrow: { fontSize: 16, color: colors.primary, fontFamily: fonts.bold },
  backdrop: { flex: 1, backgroundColor: 'rgba(20,52,42,0.45)', justifyContent: 'flex-end', alignItems: 'center' },
  listBox: { width: '100%', maxWidth: maxWidth + 40, maxHeight: '80%', backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: 'hidden' },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  listClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  listCloseText: { fontSize: 15, color: colors.text, fontFamily: fonts.bold },
  listBody: { paddingHorizontal: 12, paddingBottom: 24 },
  listGroupTitle: { fontSize: 13, fontFamily: fonts.bold, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.8, paddingHorizontal: 8, paddingTop: 18, paddingBottom: 6 },
  listItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 14, borderRadius: radius.md, minHeight: 50 },
  listItemOn: { backgroundColor: colors.primary },
  listItemPressed: { backgroundColor: colors.primarySoft },
  listItemText: { fontSize: 17, fontFamily: fonts.body, color: colors.text },
  listItemTextOn: { color: '#fff', fontSize: 17, fontFamily: fonts.semi },

  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontSize: 22, fontFamily: fonts.semi, color: colors.primary, lineHeight: 26 },
  stepValue: { fontSize: 24, fontFamily: fonts.bold, minWidth: 84, textAlign: 'center', color: colors.text, fontVariant: ['tabular-nums'] },

  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, paddingHorizontal: 11, paddingVertical: 5, alignSelf: 'flex-start' },
  pillDot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 13, lineHeight: 17, fontFamily: fonts.bold },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  dateBlock: { width: 56, height: 60, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dateMonth: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1 },
  dateDay: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30 },
  stat: { gap: 1 },
  statValue: { fontFamily: fonts.display, fontSize: 28, lineHeight: 32, fontVariant: ['tabular-nums'] },
  statLabel: { fontFamily: fonts.semi, fontSize: 13, color: colors.muted },

  progress: { flexDirection: 'row' },
  progressItem: { flex: 1, gap: 6 },
  progressTrack: { flexDirection: 'row', alignItems: 'center' },
  progressDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.lineStrong, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  progressDotOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  progressCheck: { color: '#fff', fontSize: 10, lineHeight: 12, fontFamily: fonts.heavy },
  progressLine: { flex: 1, height: 2, backgroundColor: colors.line, marginHorizontal: 4 },
  progressLineOn: { backgroundColor: colors.primary },
  progressLabel: { fontFamily: fonts.semi, fontSize: 12, color: colors.faint },
  progressLabelOn: { color: colors.primary },

  num: { fontVariant: ['tabular-nums'] },
  moneyTotal: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, marginTop: 4 },
});
