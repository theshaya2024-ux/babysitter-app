import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/lib/session';
import { Button, Eyebrow, Loading, P, Screen } from '@/ui/kit';
import { Scene } from '@/ui/scene';
import { colors, fonts, radius } from '@/ui/theme';

/** Welcome page: two clear choices and sign-in. Signed-in people go straight to their page. */
export default function Welcome() {
  const { loading, user, role, logOut } = useSession();
  if (loading) return <Screen><Loading /></Screen>;
  if (user && role === 'family') return <Redirect href="/family" />;
  if (user && role === 'parent') return <Redirect href="/parent" />;
  if (user && role === 'sitter') return <Redirect href="/sitter" />;
  if (user && !role) {
    // Signed in, but the sign-up didn't finish (for example the connection dropped).
    return (
      <Screen title="Almost there">
        <P>Your account was created but the sign-up didn’t finish. Please sign out and sign up again with a different email, or contact us.</P>
        <Button title="Sign out" onPress={() => logOut()} />
      </Screen>
    );
  }

  const goSignUp = (r: 'family' | 'sitter' | 'parent') => router.push({ pathname: '/sign-up', params: { role: r } });
  const sitterApp = Constants.expoConfig?.extra?.variant === 'sitter';

  return sitterApp ? (
    // The separate "Babysitkinder.com Sitters" store app opens on this page instead.
    <Landing title="Babysit near home" subtitle="Jobs within walking distance, paid to your own bank.">
      <BigChoice kind="gold" eyebrow="18 or older" title="Become a Babysitter" text="Send your photo ID once. Choose your pay and how far you walk."
        onPress={() => goSignUp('sitter')} />
    </Landing>
  ) : (
    <Landing title="Trusted babysitters, close to home" subtitle="ID-checked families and babysitters from your own neighborhood. Book in a minute."
      under18={() => goSignUp('parent')}>
      <BigChoice kind="green" eyebrow="For families" title="Find a Babysitter" text="Book in a minute. Pay only after the job."
        onPress={() => goSignUp('family')} />
      <BigChoice kind="gold" eyebrow="18 or older" title="Become a Babysitter" text="Jobs near home, at the pay you choose."
        onPress={() => goSignUp('sitter')} />
    </Landing>
  );
}

/**
 * The welcome page layout: a deep-green brand band with the headline, the big choices
 * floating over its edge, then sign-in (secondary), and the trust points.
 * On a wide screen (computer) the choices sit side by side.
 */
function Landing({ title, subtitle, under18, children }: { title: string; subtitle: string; under18?: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const bandH = (wide ? 470 : 420) + insets.top;
  return (
    <SafeAreaView style={s.screen} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={{ height: bandH }}>
          <View style={StyleSheet.absoluteFill}><Scene height={bandH} /></View>
          <View style={[s.band, { paddingTop: insets.top + 16 }]}>
            <View style={s.nav}>
              <View style={[s.brandRow, { flexShrink: 1 }]} accessibilityRole="header" accessibilityLabel="Babysitkinder.com">
                <View style={s.brandMark}><Text style={s.brandMarkText}>B</Text></View>
                <Text style={[s.brand, !wide && s.brandSmall]} numberOfLines={1}>Babysitkinder<Text style={s.brandDot}>.com</Text></Text>
              </View>
              <Pressable accessibilityRole="link" onPress={() => router.push('/sign-in')} hitSlop={8}
                style={({ pressed }) => [s.navLink, pressed && { opacity: 0.8 }]}>
                <Text style={s.navLinkText}>Sign in</Text>
                <Text style={s.navLinkArrow}>→</Text>
              </Pressable>
            </View>
            <View style={[s.headline, wide && { alignItems: 'center' }]}>
              <View style={[s.kicker, wide && { alignSelf: 'center' }]}><View style={s.kickerDot} /><Text style={s.kickerText}>Brooklyn · Monsey · Lakewood · Five Towns</Text></View>
              <Text style={[s.title, wide && s.titleWide]} accessibilityRole="header">{title}</Text>
              <Text style={[s.subtitle, wide && { textAlign: 'center', maxWidth: 560 }]}>{subtitle}</Text>
            </View>
          </View>
        </View>

        <View style={[s.body, { maxWidth: wide ? 960 : 600 }]}>
          <View style={s.choices}>{children}</View>
          {under18 && (
            <Pressable accessibilityRole="link" onPress={under18} style={s.under18} hitSlop={6}>
              <Text style={s.under18Text}>Under 18? <Text style={s.under18Link}>A parent signs her up →</Text></Text>
            </Pressable>
          )}

          <Trust wide={wide} />

          <About wide={wide} />

          <Text style={s.footer}>© {new Date().getFullYear()} Babysitkinder.com · <Text style={s.footerLink} accessibilityRole="link" onPress={() => router.push('/terms')}>Terms of Use & Privacy</Text></Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** One of the two big choices on the welcome page. */
function BigChoice({ kind, eyebrow, title, text, onPress }: { kind: 'green' | 'gold'; eyebrow: string; title: string; text: string; onPress: () => void }) {
  const green = kind === 'green';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={text} onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [s.choice, green ? s.choiceGreen : s.choiceWhite, hovered && s.hovered, pressed && s.pressed]}>
      {green ? <View style={s.choiceRing} pointerEvents="none" /> : <View style={s.goldBar} />}
      <View style={[s.choiceIcon, green ? s.choiceIconGreen : s.choiceIconGold]}>
        <Text style={[s.choiceIconText, { color: green ? colors.primaryDeep : colors.honeyDeep }]}>{green ? '⌂' : '★'}</Text>
      </View>
      <Eyebrow light={green}>{eyebrow}</Eyebrow>
      <Text style={[s.choiceTitle, { color: green ? '#fff' : colors.text }]}>{title}</Text>
      <Text style={[s.choiceText, { color: green ? '#d9e6de' : colors.muted }]}>{text}</Text>
      <View style={[s.cta, green ? s.ctaGreen : s.ctaGold]}>
        <Text style={[s.ctaText, { color: green ? colors.primaryDeep : '#fff' }]}>{green ? 'Book' : 'Apply'} →</Text>
      </View>
    </Pressable>
  );
}

/** Three short reasons to trust the service. */
function Trust({ wide }: { wide: boolean }) {
  const items = [
    { t: 'Every family is ID-checked', d: 'Husband and wife, checked by our team.' },
    { t: 'Charged only after the job', d: 'Your card is held, never charged early.' },
    { t: 'Within walking distance', d: 'Babysitters from your own neighborhood.' },
  ];
  return (
    <View style={[s.trust, wide && s.trustWide]}>
      {items.map((i) => (
        <View key={i.t} style={[s.trustItem, wide && { flex: 1 }]}>
          <View style={s.trustCheck}><Text style={s.trustCheckText}>✓</Text></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.trustText}>{i.t}</Text>
            <Text style={s.trustSub}>{i.d}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Numbered steps used in the About section. */
function Steps({ items, tone }: { items: { t: string; d: string }[]; tone: 'green' | 'gold' }) {
  return (
    <View style={{ gap: 14 }}>
      {items.map((i, n) => (
        <View key={i.t} style={s.stepRow}>
          <View style={[s.stepNum, tone === 'green' ? s.stepNumGreen : s.stepNumGold]}><Text style={[s.stepNumText, { color: tone === 'green' ? '#fff' : colors.primaryDeep }]}>{n + 1}</Text></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.trustText}>{i.t}</Text>
            <Text style={s.trustSub}>{i.d}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** What the app is and how it works, for families and for babysitters. */
function About({ wide }: { wide: boolean }) {
  const families = [
    { t: 'Sign up once', d: 'Add your details and both IDs (husband and wife). Our team checks them.' },
    { t: 'Book in a minute', d: 'Pick the day, the time and how many children. The job goes to babysitters near you who are free that day.' },
    { t: 'The first to accept comes', d: 'As soon as a babysitter says yes, you see her name and she walks over.' },
    { t: 'Pay after the job', d: 'Your card is only held when you book, and charged after the job is done.' },
  ];
  const sitters = [
    { t: 'Sign up', d: '18 or older: sign up yourself with a photo ID. Under 18: a parent signs her up.' },
    { t: 'Choose what suits you', d: 'Your days, how far you walk and the lowest pay you take.' },
    { t: 'Get job offers', d: 'By text, phone call or the app. Accept with one tap, or skip.' },
    { t: 'Get paid to the bank', d: 'Pay goes straight to your bank (a parent’s bank for girls under 18).' },
  ];
  return (
    <View style={s.about}>
      <View style={{ gap: 8 }}>
        <Text style={s.aboutTitle} accessibilityRole="header">What is Babysitkinder.com?</Text>
        <Text style={s.aboutText}>
          Babysitkinder.com connects families with babysitters who live close by: girls from your own neighborhood, within walking distance.
          Families post a job, it goes to the babysitters nearby who are free, and the first one to accept gets it. No calling around, no waiting.
        </Text>
      </View>
      <View style={[{ gap: 16 }, wide && { flexDirection: 'row', gap: 24 }]}>
        <View style={[s.aboutCard, wide && { flex: 1 }]}>
          <Text style={s.aboutCardTitle}>For families</Text>
          <Steps items={families} tone="green" />
        </View>
        <View style={[s.aboutCard, wide && { flex: 1 }]}>
          <Text style={s.aboutCardTitle}>For babysitters</Text>
          <Steps items={sitters} tone="gold" />
        </View>
      </View>
      <Text style={s.aboutNote}>Each booking has a $3 an hour transaction fee, for card processing and sending the pay to the bank. The family decides whether to add it on top or take it from the pay, and every job offer shows which.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.deep },
  scroll: { flexGrow: 1, backgroundColor: colors.bg },
  band: { flex: 1, width: '100%', maxWidth: 1000, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 90 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 14px rgba(0,0,0,0.25)' },
  brandMarkText: { fontFamily: fonts.display, color: colors.deep, fontSize: 23, lineHeight: 28 },
  brand: { fontFamily: fonts.display, color: '#fff', fontSize: 25, letterSpacing: 0.2 },
  brandSmall: { fontSize: 20 },
  brandDot: { color: colors.gold },
  navLink: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 10, boxShadow: '0 6px 18px rgba(0,0,0,0.3)' },
  navLinkText: { fontFamily: fonts.heavy, fontSize: 15, color: colors.deep },
  navLinkArrow: { fontFamily: fonts.heavy, fontSize: 15, color: colors.deep },
  headline: { flex: 1, justifyContent: 'center', gap: 14 },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(196,160,90,0.45)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  kickerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gold },
  kickerText: { fontFamily: fonts.semi, fontSize: 12, letterSpacing: 0.4, color: '#e9dcc0' },
  title: { fontFamily: fonts.display, color: '#fff', fontSize: 40, lineHeight: 46, letterSpacing: -0.4 },
  titleWide: { fontSize: 56, lineHeight: 62, textAlign: 'center', maxWidth: 760 },
  subtitle: { fontFamily: fonts.body, color: '#d9e6de', fontSize: 17, lineHeight: 25 },
  body: { width: '100%', alignSelf: 'center', paddingHorizontal: 20, marginTop: -64, paddingBottom: 40, gap: 22 },
  choices: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  choice: { flex: 1, borderRadius: radius.lg, padding: 16, gap: 6, overflow: 'hidden' },
  choiceGreen: { backgroundColor: colors.primary, boxShadow: '0 18px 40px rgba(18,48,38,0.35)', borderWidth: 1, borderColor: '#2f6a58' },
  choiceWhite: { backgroundColor: colors.panel, borderWidth: 1, borderColor: '#eadbb4', boxShadow: '0 18px 40px rgba(18,48,38,0.14)' },
  choiceRing: { position: 'absolute', right: -50, top: -50, width: 160, height: 160, borderRadius: 80, borderWidth: 1.5, borderColor: 'rgba(196,160,90,0.5)' },
  goldBar: { position: 'absolute', left: 0, top: 0, right: 0, height: 5, backgroundColor: colors.gold },
  hovered: { transform: [{ translateY: -2 }] },
  pressed: { opacity: 0.93, transform: [{ scale: 0.99 }] },
  choiceIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  choiceIconGreen: { backgroundColor: colors.gold },
  choiceIconGold: { backgroundColor: colors.goldSoft },
  choiceIconText: { fontSize: 17 },
  choiceTitle: { fontFamily: fonts.display, fontSize: 21, lineHeight: 25 },
  choiceText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, flexGrow: 1 },
  cta: { alignItems: 'center', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 10, marginTop: 6 },
  ctaGreen: { backgroundColor: colors.gold },
  ctaGold: { backgroundColor: colors.primary },
  ctaText: { fontFamily: fonts.bold, fontSize: 15 },
  under18: { alignSelf: 'center', paddingVertical: 2 },
  under18Text: { fontFamily: fonts.body, fontSize: 15, color: colors.muted, textAlign: 'center' },
  under18Link: { fontFamily: fonts.bold, color: colors.primary },
  trust: { gap: 14, backgroundColor: colors.panelAlt, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 18 },
  trustWide: { flexDirection: 'row', gap: 20 },
  trustItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  trustCheck: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.honeySoft, borderWidth: 1, borderColor: '#eadbb4', alignItems: 'center', justifyContent: 'center' },
  trustCheckText: { color: colors.honeyDeep, fontSize: 13, fontFamily: fonts.heavy },
  trustText: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  trustSub: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.muted },
  about: { gap: 18, paddingTop: 6 },
  aboutTitle: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: colors.text },
  aboutText: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: colors.text },
  aboutCard: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 14 },
  aboutCardTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.primaryDeep },
  aboutNote: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepNum: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepNumGreen: { backgroundColor: colors.primary },
  stepNumGold: { backgroundColor: colors.gold },
  stepNumText: { fontFamily: fonts.heavy, fontSize: 14 },
  footer: { fontFamily: fonts.body, fontSize: 13, color: colors.faint, textAlign: 'center' },
  footerLink: { textDecorationLine: 'underline', color: colors.muted },
});
