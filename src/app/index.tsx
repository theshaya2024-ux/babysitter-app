import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/lib/session';
import { Button, Card, Eyebrow, H2, Loading, P, Screen } from '@/ui/kit';
import { SignInBox } from '@/ui/sign-in-box';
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
      <BigChoice kind="green" eyebrow="For families" title="Find a Babysitter" text="Book in a minute. Your card is only charged after the job."
        onPress={() => goSignUp('family')} />
      <BigChoice kind="gold" eyebrow="18 or older" title="Become a Babysitter" text="Jobs near home, at the pay you choose, paid to your bank."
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
              <View style={s.brandRow} accessibilityRole="header" accessibilityLabel="Babysitkinder.com">
                <View style={s.brandMark}><Text style={s.brandMarkText}>B</Text></View>
                <Text style={s.brand}>Babysitkinder<Text style={s.brandDot}>.com</Text></Text>
              </View>
              <Pressable accessibilityRole="link" onPress={() => router.push('/sign-in')} hitSlop={8}
                style={({ pressed }) => [s.navLink, pressed && { opacity: 0.7 }]}>
                <Text style={s.navLinkText}>Sign in</Text>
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
          <View style={[s.choices, wide && s.choicesWide]}>{children}</View>
          {under18 && (
            <Pressable accessibilityRole="link" onPress={under18} style={s.under18} hitSlop={6}>
              <Text style={s.under18Text}>Under 18? <Text style={s.under18Link}>A parent signs her up →</Text></Text>
            </Pressable>
          )}

          <Trust wide={wide} />

          <View style={s.signInWrap}>
            <View style={s.or}><View style={s.orLine} /><Text style={s.orText}>Already have an account?</Text><View style={s.orLine} /></View>
            <Card>
              <H2>Sign in</H2>
              <SignInBox />
            </Card>
          </View>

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
      <View style={s.choiceTop}>
        <View style={[s.choiceIcon, green ? s.choiceIconGreen : s.choiceIconGold]}>
          <Text style={[s.choiceIconText, { color: green ? colors.primaryDeep : colors.honeyDeep }]}>{green ? '⌂' : '★'}</Text>
        </View>
        <Eyebrow light={green}>{eyebrow}</Eyebrow>
      </View>
      <Text style={[s.choiceTitle, { color: green ? '#fff' : colors.text }]}>{title}</Text>
      <Text style={[s.choiceText, { color: green ? '#d9e6de' : colors.muted }]}>{text}</Text>
      <View style={[s.cta, green ? s.ctaGreen : s.ctaGold]}>
        <Text style={[s.ctaText, { color: green ? colors.primaryDeep : '#fff' }]}>{green ? 'Get started' : 'Apply now'}</Text>
        <Text style={[s.ctaText, { color: green ? colors.primaryDeep : '#fff' }]}>→</Text>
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

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.deep },
  scroll: { flexGrow: 1, backgroundColor: colors.bg },
  band: { flex: 1, width: '100%', maxWidth: 1000, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 90 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 14px rgba(0,0,0,0.25)' },
  brandMarkText: { fontFamily: fonts.display, color: colors.deep, fontSize: 23, lineHeight: 28 },
  brand: { fontFamily: fonts.display, color: '#fff', fontSize: 25, letterSpacing: 0.2 },
  brandDot: { color: colors.gold },
  navLink: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8 },
  navLinkText: { fontFamily: fonts.bold, fontSize: 14, color: '#fff' },
  headline: { flex: 1, justifyContent: 'center', gap: 14 },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(196,160,90,0.45)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  kickerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gold },
  kickerText: { fontFamily: fonts.semi, fontSize: 12, letterSpacing: 0.4, color: '#e9dcc0' },
  title: { fontFamily: fonts.display, color: '#fff', fontSize: 40, lineHeight: 46, letterSpacing: -0.4 },
  titleWide: { fontSize: 56, lineHeight: 62, textAlign: 'center', maxWidth: 760 },
  subtitle: { fontFamily: fonts.body, color: '#d9e6de', fontSize: 17, lineHeight: 25 },
  body: { width: '100%', alignSelf: 'center', paddingHorizontal: 20, marginTop: -64, paddingBottom: 40, gap: 22 },
  choices: { gap: 14 },
  choicesWide: { flexDirection: 'row', alignItems: 'stretch' },
  choice: { flex: 1, borderRadius: radius.xl, padding: 24, gap: 10, overflow: 'hidden', minHeight: 220 },
  choiceGreen: { backgroundColor: colors.primary, boxShadow: '0 18px 40px rgba(18,48,38,0.35)', borderWidth: 1, borderColor: '#2f6a58' },
  choiceWhite: { backgroundColor: colors.panel, borderWidth: 1, borderColor: '#eadbb4', boxShadow: '0 18px 40px rgba(18,48,38,0.14)' },
  choiceRing: { position: 'absolute', right: -50, top: -50, width: 160, height: 160, borderRadius: 80, borderWidth: 1.5, borderColor: 'rgba(196,160,90,0.5)' },
  goldBar: { position: 'absolute', left: 0, top: 0, right: 0, height: 5, backgroundColor: colors.gold },
  hovered: { transform: [{ translateY: -2 }] },
  pressed: { opacity: 0.93, transform: [{ scale: 0.99 }] },
  choiceTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  choiceIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  choiceIconGreen: { backgroundColor: colors.gold },
  choiceIconGold: { backgroundColor: colors.goldSoft },
  choiceIconText: { fontSize: 20 },
  choiceTitle: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38 },
  choiceText: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, flexGrow: 1 },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: radius.pill, paddingHorizontal: 20, paddingVertical: 13, marginTop: 6 },
  ctaGreen: { backgroundColor: colors.gold },
  ctaGold: { backgroundColor: colors.primary },
  ctaText: { fontFamily: fonts.bold, fontSize: 16 },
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
  signInWrap: { gap: 14, width: '100%', maxWidth: 480, alignSelf: 'center' },
  or: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.line },
  orText: { fontFamily: fonts.semi, fontSize: 14, color: colors.muted },
  footer: { fontFamily: fonts.body, fontSize: 13, color: colors.faint, textAlign: 'center' },
  footerLink: { textDecorationLine: 'underline', color: colors.muted },
});
