import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { ReactNode, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/lib/session';
import { Button, Eyebrow, Loading, P, Screen } from '@/ui/kit';
import { HomeScene } from '@/ui/home-scene';
import { StartOverDialog } from '@/ui/start-over';
import { colors, fonts, radius } from '@/ui/theme';

/** The sign-up broke halfway: let the person remove the half-made account and use the same email again. */
function Unfinished({ onSignOut }: { onSignOut: () => void }) {
  const [ask, setAsk] = useState(false);
  return (
    <Screen title="Almost there">
      <P>Your account was made, but the sign-up didn’t finish. Tap “Start over” to sign up again (you can use the same email).</P>
      <Button title="Start over" onPress={() => setAsk(true)} />
      <Button kind="ghost" title="Sign out" onPress={onSignOut} />
      <StartOverDialog open={ask} onClose={() => setAsk(false)} />
    </Screen>
  );
}

/** Welcome page: two clear choices and sign-in. Signed-in people go straight to their page. */
export default function Welcome() {
  const { loading, user, role, logOut } = useSession();
  if (loading) return <Screen><Loading /></Screen>;
  if (user && role === 'family') return <Redirect href="/family" />;
  if (user && role === 'parent') return <Redirect href="/parent" />;
  if (user && role === 'sitter') return <Redirect href="/sitter" />;
  // Signed in, but the sign-up didn't finish (for example the connection dropped).
  if (user && !role) return <Unfinished onSignOut={() => logOut()} />;

  const goSignUp = (r: 'family' | 'sitter' | 'parent') => router.push({ pathname: '/sign-up', params: { role: r } });
  const sitterApp = Constants.expoConfig?.extra?.variant === 'sitter';

  return sitterApp ? (
    // The separate "Babysitkinder.com Sitters" store app opens on this page instead.
    <Landing title="Babysit near home" subtitle="Jobs within walking distance, paid to your own bank.">
      <BigChoice kind="gold" eyebrow="18 or older" title="Become a Babysitter" text="Send your photo ID once. Choose your pay and how far you walk."
        onPress={() => goSignUp('sitter')} />
    </Landing>
  ) : (
    <Landing title="Trusted babysitters, close to home" subtitle="No more searching for a babysitter weeks before the wedding or the simcha. Book an ID-checked babysitter from your own neighborhood, even the same day, just a few hours ahead."
      under18={() => goSignUp('parent')}>
      <BigChoice kind="green" eyebrow="For families" title="Find a Babysitter" text="Book in a minute. Pay only after the job."
        onPress={() => goSignUp('family')} />
      <BigChoice kind="gold" eyebrow="18 or older" title="Become a Babysitter" text="Jobs near home, at the pay you choose."
        onPress={() => goSignUp('sitter')} />
    </Landing>
  );
}

/**
 * The welcome page: a premium evergreen-and-gold hero with the headline and quick trust points,
 * the two big choices floating over its edge, then how it works, families, babysitters,
 * trust and safety, and a full footer. On a computer the menu can jump to each part.
 */
type Part = 'how' | 'families' | 'sitters' | 'safety';
function Landing({ title, subtitle, under18, children }: { title: string; subtitle: string; under18?: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const [bandH, setBandH] = useState((wide ? 560 : 560) + insets.top);
  const scroller = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const at = useRef<Partial<Record<Part, number>>>({});
  const mark = (p: Part, y: number) => { at.current[p] = y; };
  const jump = (p: Part) => scroller.current?.scrollTo({ y: Math.max(0, (at.current[p] ?? 0) + bandH - 84), animated: true });
  const full = Boolean(under18); // the family site (not the babysitters-only app)
  return (
    <SafeAreaView style={s.screen} edges={['bottom', 'left', 'right']}>
      <ScrollView ref={scroller as never} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={{ minHeight: (wide ? 560 : 480) + insets.top }} onLayout={(e) => setBandH(Math.round(e.nativeEvent.layout.height))}>
          <View style={StyleSheet.absoluteFill}><HomeScene height={bandH} /></View>
          <View style={[s.band, { paddingTop: insets.top + 16 }]}>
            <View style={s.nav}>
              <View style={[s.brandRow, { flexShrink: 1 }]} accessibilityRole="header" accessibilityLabel="Babysitkinder.com">
                <View style={s.brandMark}><Text style={s.brandMarkText}>B</Text></View>
                <Text style={[s.brand, !wide && s.brandSmall]} numberOfLines={1}>Babysitkinder<Text style={s.brandDot}>.com</Text></Text>
              </View>
              {wide && full ? (
                <View style={s.menu}>
                  {([['how', 'How it works'], ['families', 'Families'], ['sitters', 'Babysitters'], ['safety', 'Trust & safety']] as [Part, string][]).map(([p, label]) => (
                    <Pressable key={p} accessibilityRole="link" onPress={() => jump(p)} style={(st) => [s.menuItem, (st as { hovered?: boolean }).hovered && s.menuItemHover]}>
                      <Text style={s.menuText}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <Pressable accessibilityRole="link" onPress={() => router.push('/sign-in')} hitSlop={8}
                style={({ pressed }) => [s.navLink, pressed && { opacity: 0.8 }]}>
                <Text style={s.navLinkText}>Sign in</Text>
                <Text style={s.navLinkArrow}>→</Text>
              </Pressable>
            </View>
            <View style={[s.headline, wide && { alignItems: 'center' }]}>
              <View style={[s.kicker, wide && { alignSelf: 'center' }]}><View style={s.kickerDot} /><Text style={s.kickerText}>Your community’s babysitting service</Text></View>
              <Text style={[s.title, wide && s.titleWide]} accessibilityRole="header">{title}</Text>
              <Text style={[s.subtitle, wide && { textAlign: 'center', maxWidth: 620 }]}>{subtitle}</Text>
              <View style={[s.chips, wide && { justifyContent: 'center' }]}>
                {['ID-checked', 'Same-day bookings', 'Pay after the job'].map((t) => (
                  <View key={t} style={s.chip}><Text style={s.chipCheck}>✓</Text><Text style={s.chipText}>{t}</Text></View>
                ))}
              </View>
            </View>
          </View>
        </View>

        <View style={[s.body, { maxWidth: wide ? 1040 : 600 }]}>
          <View style={s.choices}>{children}</View>
          {under18 && (
            <Pressable accessibilityRole="link" onPress={under18} style={s.under18} hitSlop={6}>
              <Text style={s.under18Text}>Under 18? <Text style={s.under18Link}>A parent signs her up →</Text></Text>
            </Pressable>
          )}

          {full ? (
            <>
              <View onLayout={(e) => mark('how', e.nativeEvent.layout.y)}><HowItWorks wide={wide} /></View>
              <View onLayout={(e) => mark('families', e.nativeEvent.layout.y)} style={[s.sides, wide && { flexDirection: 'row' }]}>
                <Side wide={wide} tone="green" eyebrow="For families" title="A babysitter in minutes, not weeks"
                  points={['Book for tonight or next week, a few hours ahead is enough', 'Choose the pay, the hours and the children’s ages', 'See who is coming the moment she accepts', 'Your card is held, and charged only after the job']}
                  cta="Get started as a family" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'family' } })} />
                <View onLayout={(e) => mark('sitters', e.nativeEvent.layout.y)} style={wide ? { flex: 1 } : undefined}>
                  <Side wide={wide} tone="gold" eyebrow="For babysitters" title="Jobs around the corner, at your pay"
                    points={['Pick your days, your times and how far you walk', 'Get offers by text, phone call or the app', 'Accept with one tap, or simply skip', 'Pay goes to your bank (a parent’s for girls under 18)']}
                    cta="Apply as a babysitter" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'sitter' } })} />
                </View>
              </View>
              <View onLayout={(e) => mark('safety', e.nativeEvent.layout.y)}><Safety wide={wide} /></View>
              <Text style={s.feeNote}>Each booking has a $3 an hour transaction fee, for card processing and sending the pay to the bank. The family decides whether to add it on top or take it from the pay, and every job offer shows which.</Text>
            </>
          ) : <Trust wide={wide} />}
        </View>

        <Footer wide={wide} onJump={full ? jump : undefined} />
      </ScrollView>
    </SafeAreaView>
  );
}

/** One of the two big choices on the welcome page. */
function BigChoice({ kind, eyebrow, title, text, onPress }: { kind: 'green' | 'gold'; eyebrow: string; title: string; text: string; onPress: () => void }) {
  const green = kind === 'green';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={text} onPress={onPress}
      style={(st) => [s.choice, green ? s.choiceGreen : s.choiceWhite, (st as { hovered?: boolean }).hovered && s.hovered, st.pressed && s.pressed]}>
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

/** Short trust points (used on the babysitters-only app). */
function Trust({ wide }: { wide: boolean }) {
  const items = [
    { t: 'Every family is ID-checked', d: 'Husband and wife, checked by our team.' },
    { t: 'Paid after every job', d: 'Straight to your bank, secured by Stripe.' },
    { t: 'Within walking distance', d: 'Families from your own neighborhood.' },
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

/** A section heading with a gold eyebrow. */
function Heading({ eyebrow, title, text, center }: { eyebrow: string; title: string; text?: string; center?: boolean }) {
  return (
    <View style={[{ gap: 8 }, center && { alignItems: 'center' }]}>
      <Text style={s.secEyebrow}>{eyebrow.toUpperCase()}</Text>
      <Text style={[s.secTitle, center && { textAlign: 'center' }]} accessibilityRole="header">{title}</Text>
      {text ? <Text style={[s.secText, center && { textAlign: 'center', maxWidth: 640 }]}>{text}</Text> : null}
    </View>
  );
}

/** What it is, in four steps. */
function HowItWorks({ wide }: { wide: boolean }) {
  const steps = [
    { n: '1', t: 'Sign up once', d: 'Families send both IDs (husband and wife). Babysitters send a photo ID, or a parent signs up a girl under 18.' },
    { n: '2', t: 'Book in a minute', d: 'Pick the day, the time, the pay, and how many children and their ages.' },
    { n: '3', t: 'Nearby babysitters are asked', d: 'Only approved babysitters who are free then, live within walking distance and take that pay.' },
    { n: '4', t: 'The first to accept comes', d: 'You see her name right away. The card is charged only after the job.' },
  ];
  return (
    <View style={s.section}>
      <Heading center={wide} eyebrow="How it works" title="What is Babysitkinder.com?"
        text="Babysitkinder.com connects families with babysitters who live close by: girls from your own neighborhood, within walking distance. No calling around, no waiting." />
      <View style={[s.steps, wide && { flexDirection: 'row' }]}>
        {steps.map((st, i) => (
          <View key={st.n} style={[s.step, wide && { flex: 1 }]}>
            <View style={s.stepTop}>
              <View style={s.stepNum}><Text style={s.stepNumText}>{st.n}</Text></View>
              {wide && i < steps.length - 1 ? <View style={s.stepLine} /> : null}
            </View>
            <Text style={s.stepTitle}>{st.t}</Text>
            <Text style={s.stepText}>{st.d}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The family and babysitter sections. */
function Side({ wide, tone, eyebrow, title, points, cta, onPress }: { wide: boolean; tone: 'green' | 'gold'; eyebrow: string; title: string; points: string[]; cta: string; onPress: () => void }) {
  const green = tone === 'green';
  return (
    <View style={[s.side, green ? s.sideGreen : s.sideGold, wide && { flex: 1 }]}>
      <View style={[s.sideArch, { borderColor: green ? 'rgba(196,160,90,0.22)' : 'rgba(37,89,74,0.08)' }]} pointerEvents="none" />
      <Text style={[s.secEyebrow, green && { color: colors.gold }]}>{eyebrow.toUpperCase()}</Text>
      <Text style={[s.sideTitle, { color: green ? '#fff' : colors.text }]}>{title}</Text>
      <View style={{ gap: 10 }}>
        {points.map((p) => (
          <View key={p} style={s.point}>
            <View style={[s.pointDot, { backgroundColor: green ? colors.gold : colors.primary }]}><Text style={[s.pointCheck, { color: green ? colors.primaryDeep : '#fff' }]}>✓</Text></View>
            <Text style={[s.pointText, { color: green ? '#e3ece6' : colors.text }]}>{p}</Text>
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [s.sideBtn, green ? s.sideBtnGreen : s.sideBtnGold, pressed && { opacity: 0.9 }]}>
        <Text style={[s.sideBtnText, { color: green ? colors.primaryDeep : '#fff' }]}>{cta} →</Text>
      </Pressable>
    </View>
  );
}

/** Trust and safety: what we check, and what we don't claim. */
function Safety({ wide }: { wide: boolean }) {
  const items = [
    { i: '◈', t: 'Every family is ID-checked', d: 'Both parents send a photo ID. Our team checks every family once, before the first booking.' },
    { i: '◈', t: 'Every babysitter is approved', d: 'Babysitters 18+ send a photo ID. Girls under 18 are signed up by a parent, who gives consent and gets updates.' },
    { i: '◈', t: 'Money handled safely', d: 'Cards and bank details are handled by Stripe. The amount is held when you book and charged only after the job.' },
    { i: '◈', t: 'Real reviews only', d: 'Only people who finished a booking together can review each other, once per booking.' },
    { i: '◈', t: 'Help when you need it', d: 'Report a problem or a safety concern in the app. Safety reports go straight to the owner and come first.' },
    { i: '◈', t: 'Private by design', d: 'ID photos are seen only by our admin. Babysitters see your neighborhood, and your address only after accepting.' },
  ];
  return (
    <View style={s.safety}>
      <View style={s.safetyRing} pointerEvents="none" />
      <Text style={[s.secEyebrow, { color: colors.gold }]}>TRUST & SAFETY</Text>
      <Text style={[s.secTitle, { color: '#fff' }]} accessibilityRole="header">Peace of mind, built in</Text>
      <View style={[s.safetyGrid, wide && { flexDirection: 'row', flexWrap: 'wrap' }]}>
        {items.map((x) => (
          <View key={x.t} style={[s.safetyItem, wide && { width: '31%' }]}>
            <Text style={s.safetyIcon}>{x.i}</Text>
            <Text style={s.safetyTitle}>{x.t}</Text>
            <Text style={s.safetyText}>{x.d}</Text>
          </View>
        ))}
      </View>
      <Text style={s.safetyNote}>An ID check confirms who someone is. It is not a criminal background check, and we never call it one. Please always use your own judgment.</Text>
    </View>
  );
}

function Footer({ wide, onJump }: { wide: boolean; onJump?: (p: Part) => void }) {
  return (
    <View style={s.footer}>
      <View style={[s.footerInner, wide && { flexDirection: 'row', justifyContent: 'space-between' }]}>
        <View style={{ gap: 8, maxWidth: 360 }}>
          <View style={s.brandRow}>
            <View style={s.brandMark}><Text style={s.brandMarkText}>B</Text></View>
            <Text style={s.brandSmall}><Text style={{ color: '#fff' }}>Babysitkinder</Text><Text style={s.brandDot}>.com</Text></Text>
          </View>
          <Text style={s.footText}>Trusted babysitters from your own neighborhood, for families in our community.</Text>
        </View>
        <View style={[s.footCols, !wide && { flexWrap: 'wrap' }]}>
          <View style={s.footCol}>
            <Text style={s.footHead}>Get started</Text>
            <FootLink text="Sign in" onPress={() => router.push('/sign-in')} />
            <FootLink text="Join as a family" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'family' } })} />
            <FootLink text="Become a babysitter (18+)" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'sitter' } })} />
          </View>
          <View style={s.footCol}>
            <Text style={s.footHead}>Learn more</Text>
            {onJump ? <FootLink text="How it works" onPress={() => onJump('how')} /> : null}
            {onJump ? <FootLink text="Trust & safety" onPress={() => onJump('safety')} /> : null}
            <FootLink text="Help & support" onPress={() => router.push('/sign-in')} />
          </View>
        </View>
      </View>
      <View style={s.footBottom}>
        <Text style={s.footSmall}>© {new Date().getFullYear()} Babysitkinder.com · <Text style={s.footerLink} accessibilityRole="link" onPress={() => router.push('/terms')}>Terms of Use & Privacy</Text></Text>
      </View>
    </View>
  );
}
function FootLink({ text, onPress }: { text: string; onPress: () => void }) {
  return <Pressable accessibilityRole="link" onPress={onPress} hitSlop={4}><Text style={s.footLink}>{text}</Text></Pressable>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.deep },
  scroll: { flexGrow: 1, backgroundColor: colors.bg },
  band: { flex: 1, width: '100%', maxWidth: 1080, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 96 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 14px rgba(0,0,0,0.25)' },
  brandMarkText: { fontFamily: fonts.display, color: colors.deep, fontSize: 23, lineHeight: 28 },
  brand: { fontFamily: fonts.display, color: '#fff', fontSize: 25, letterSpacing: 0.2 },
  brandSmall: { fontFamily: fonts.display, color: '#fff', fontSize: 20 },
  brandDot: { color: colors.gold },
  menu: { flexDirection: 'row', gap: 4, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: radius.pill, padding: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  menuItem: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  menuItemHover: { backgroundColor: 'rgba(255,255,255,0.1)' },
  menuText: { fontFamily: fonts.bold, fontSize: 14, color: '#e3ece6' },
  navLink: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 10, boxShadow: '0 6px 18px rgba(0,0,0,0.3)' },
  navLinkText: { fontFamily: fonts.heavy, fontSize: 15, color: colors.deep },
  navLinkArrow: { fontFamily: fonts.heavy, fontSize: 15, color: colors.deep },
  headline: { flex: 1, justifyContent: 'center', gap: 14, paddingTop: 28 },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: 'rgba(196,160,90,0.14)', borderWidth: 1, borderColor: 'rgba(196,160,90,0.45)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
  kickerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gold },
  kickerText: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.8, color: '#ead7aa', textTransform: 'uppercase' },
  title: { fontFamily: fonts.display, color: '#fff', fontSize: 40, lineHeight: 46, letterSpacing: -0.4 },
  titleWide: { fontSize: 60, lineHeight: 66, textAlign: 'center', maxWidth: 800 },
  subtitle: { fontFamily: fonts.body, color: '#d9e6de', fontSize: 17, lineHeight: 26 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radius.pill, paddingHorizontal: 11, paddingVertical: 6 },
  chipCheck: { fontFamily: fonts.heavy, fontSize: 12, color: colors.gold },
  chipText: { fontFamily: fonts.bold, fontSize: 13, color: '#f2f6f3' },
  body: { width: '100%', alignSelf: 'center', paddingHorizontal: 20, marginTop: -70, paddingBottom: 48, gap: 28 },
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
  under18: { alignSelf: 'center', paddingVertical: 2, marginTop: -12 },
  under18Text: { fontFamily: fonts.body, fontSize: 15, color: colors.muted, textAlign: 'center' },
  under18Link: { fontFamily: fonts.bold, color: colors.primary },
  trust: { gap: 14, backgroundColor: colors.panelAlt, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 18 },
  trustWide: { flexDirection: 'row', gap: 20 },
  trustItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  trustCheck: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.honeySoft, borderWidth: 1, borderColor: '#eadbb4', alignItems: 'center', justifyContent: 'center' },
  trustCheckText: { color: colors.honeyDeep, fontSize: 13, fontFamily: fonts.heavy },
  trustText: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  trustSub: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.muted },
  section: { gap: 22, paddingTop: 8 },
  secEyebrow: { fontFamily: fonts.heavy, fontSize: 12, letterSpacing: 1.6, color: colors.honeyDeep },
  secTitle: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38, color: colors.text },
  secText: { fontFamily: fonts.body, fontSize: 16, lineHeight: 25, color: colors.muted },
  steps: { gap: 16 },
  step: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 8, boxShadow: '0 8px 24px rgba(18,48,38,0.06)' },
  stepTop: { flexDirection: 'row', alignItems: 'center' },
  stepNum: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: fonts.display, fontSize: 18, color: '#fff' },
  stepLine: { flex: 1, height: 1, backgroundColor: colors.lineStrong, marginLeft: 10 },
  stepTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  stepText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.muted },
  sides: { gap: 16 },
  side: { borderRadius: radius.xl, padding: 24, gap: 14, overflow: 'hidden' },
  sideGreen: { backgroundColor: colors.primary, borderWidth: 1, borderColor: '#2f6a58', boxShadow: '0 18px 40px rgba(18,48,38,0.25)' },
  sideGold: { backgroundColor: colors.panel, borderWidth: 1, borderColor: '#eadbb4', boxShadow: '0 18px 40px rgba(18,48,38,0.08)' },
  sideArch: { position: 'absolute', right: -30, bottom: -90, width: 180, height: 260, borderTopLeftRadius: 90, borderTopRightRadius: 90, borderWidth: 1.5 },
  sideTitle: { fontFamily: fonts.display, fontSize: 26, lineHeight: 31 },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  pointDot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  pointCheck: { fontFamily: fonts.heavy, fontSize: 11 },
  pointText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  sideBtn: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 12, marginTop: 4 },
  sideBtnGreen: { backgroundColor: colors.gold },
  sideBtnGold: { backgroundColor: colors.primary },
  sideBtnText: { fontFamily: fonts.heavy, fontSize: 15 },
  safety: { backgroundColor: colors.deep, borderRadius: radius.xl, padding: 24, gap: 18, overflow: 'hidden' },
  safetyRing: { position: 'absolute', left: -80, top: -80, width: 240, height: 240, borderRadius: 120, borderWidth: 1.5, borderColor: 'rgba(196,160,90,0.18)' },
  safetyGrid: { gap: 14, justifyContent: 'space-between' },
  safetyItem: { backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: radius.lg, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', padding: 16, gap: 6 },
  safetyIcon: { fontSize: 18, color: colors.gold },
  safetyTitle: { fontFamily: fonts.bold, fontSize: 16, color: '#fff' },
  safetyText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: '#c9d9cf' },
  safetyNote: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: '#a9c2b5' },
  feeNote: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  footer: { backgroundColor: colors.deepDeep, paddingTop: 32, paddingHorizontal: 20, paddingBottom: 24, gap: 24 },
  footerInner: { width: '100%', maxWidth: 1040, alignSelf: 'center', gap: 24 },
  footText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: '#a9c2b5' },
  footCols: { flexDirection: 'row', gap: 40 },
  footCol: { gap: 10, minWidth: 150 },
  footHead: { fontFamily: fonts.heavy, fontSize: 12, letterSpacing: 1.4, color: colors.gold, textTransform: 'uppercase' },
  footLink: { fontFamily: fonts.semi, fontSize: 14, color: '#e3ece6' },
  footBottom: { width: '100%', maxWidth: 1040, alignSelf: 'center', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', paddingTop: 16 },
  footSmall: { fontFamily: fonts.body, fontSize: 13, color: '#93ab9e', textAlign: 'center' },
  footerLink: { textDecorationLine: 'underline', color: '#c9d9cf' },
});
