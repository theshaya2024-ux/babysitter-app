import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/lib/session';
import { Button, Card, Eyebrow, H2, Loading, P, Screen } from '@/ui/kit';
import { SignInBox } from '@/ui/sign-in-box';
import { colors, fonts, radius, shadow } from '@/ui/theme';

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

  const signIn = (
    <Card>
      <H2>Sign in</H2>
      <SignInBox />
    </Card>
  );

  // The separate "Babysitter.com Sitters" store app opens on this page instead.
  if (Constants.expoConfig?.extra?.variant === 'sitter') {
    return (
      <Screen home tall title="Babysit near home" subtitle="Jobs within walking distance, paid to your own bank.">
        <BigChoice kind="gold" eyebrow="18 or older" title="Become a Babysitter" text="Send your photo ID once. Choose your pay and how far you walk."
          onPress={() => router.push({ pathname: '/sign-up', params: { role: 'sitter' } })} />
        {signIn}
        <Trust />
      </Screen>
    );
  }

  return (
    <Screen home tall title="Trusted babysitters, close to home" subtitle="Checked families. Girls from your own neighborhood.">
      <BigChoice kind="green" eyebrow="For families" title="Find a Babysitter" text="Book in a minute. Your card is only charged after the job."
        onPress={() => router.push({ pathname: '/sign-up', params: { role: 'family' } })} />
      <BigChoice kind="gold" eyebrow="18 or older" title="Become a Babysitter" text="Jobs near home, at the pay you choose, paid to your bank."
        onPress={() => router.push({ pathname: '/sign-up', params: { role: 'sitter' } })} />
      <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'parent' } })} style={s.under18} hitSlop={6}>
        <Text style={s.under18Text}>Under 18? <Text style={s.under18Link}>A parent signs her up →</Text></Text>
      </Pressable>

      <View style={s.or}><View style={s.orLine} /><Text style={s.orText}>Already have an account?</Text><View style={s.orLine} /></View>
      {signIn}
      <Trust />
    </Screen>
  );
}

/** One of the two big choices on the welcome page. */
function BigChoice({ kind, eyebrow, title, text, onPress }: { kind: 'green' | 'gold'; eyebrow: string; title: string; text: string; onPress: () => void }) {
  const green = kind === 'green';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={text} onPress={onPress}
      style={({ pressed }) => [s.choice, green ? s.choiceGreen : s.choiceWhite, pressed && s.pressed]}>
      {!green && <View style={s.goldBar} />}
      <View style={{ flex: 1, gap: 6 }}>
        <Eyebrow light={green}>{eyebrow}</Eyebrow>
        <Text style={[s.choiceTitle, { color: green ? '#fff' : colors.text }]}>{title}</Text>
        <Text style={[s.choiceText, { color: green ? '#d9e6de' : colors.muted }]}>{text}</Text>
      </View>
      <View style={[s.arrow, green ? s.arrowGreen : s.arrowGold]}>
        <Text style={[s.arrowText, { color: green ? colors.primaryDeep : colors.honeyInk }]}>→</Text>
      </View>
    </Pressable>
  );
}

/** Three short reasons to trust the service. */
function Trust() {
  return (
    <View style={s.trust}>
      {['Every family is ID-checked', 'Cards held, charged after the job', 'Babysitters within walking distance'].map((t) => (
        <View key={t} style={s.trustItem}>
          <View style={s.trustCheck}><Text style={s.trustCheckText}>✓</Text></View>
          <Text style={s.trustText}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  choice: { borderRadius: radius.lg, padding: 22, flexDirection: 'row', alignItems: 'center', gap: 16, overflow: 'hidden', minHeight: 132 },
  choiceGreen: { backgroundColor: colors.primary, boxShadow: shadow.raised },
  choiceWhite: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, boxShadow: shadow.card },
  goldBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, backgroundColor: colors.gold },
  pressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  choiceTitle: { fontFamily: fonts.display, fontSize: 28, lineHeight: 33 },
  choiceText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21 },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  arrowGreen: { backgroundColor: colors.gold },
  arrowGold: { backgroundColor: colors.honeySoft },
  arrowText: { fontSize: 20, fontFamily: fonts.bold, marginTop: -2 },
  under18: { alignSelf: 'center', paddingVertical: 2 },
  under18Text: { fontFamily: fonts.body, fontSize: 15, color: colors.muted, textAlign: 'center' },
  under18Link: { fontFamily: fonts.bold, color: colors.primary },
  or: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.line },
  orText: { fontFamily: fonts.semi, fontSize: 14, color: colors.muted },
  trust: { gap: 12, paddingHorizontal: 4, paddingTop: 4 },
  trustItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  trustCheck: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.honeySoft, borderWidth: 1, borderColor: '#eadbb4', alignItems: 'center', justifyContent: 'center' },
  trustCheckText: { color: colors.honeyDeep, fontSize: 13, fontFamily: fonts.heavy },
  trustText: { fontFamily: fonts.semi, fontSize: 15, color: colors.text },
});
