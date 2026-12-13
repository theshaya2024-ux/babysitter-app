import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useSession } from '@/lib/session';
import { Button, Loading, P, Screen } from '@/ui/kit';
import { colors, fonts } from '@/ui/theme';

/** Welcome page: pick a side, or go straight home if already signed in. */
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

  // The separate "Babysitter.com Sitters" store app opens on this page instead.
  if (Constants.expoConfig?.extra?.variant === 'sitter') {
    return (
      <Screen home tall title="Babysit near home" subtitle="For babysitters 18 and older. Your jobs, your pay, your bank.">
        <Button title="Sign up as a babysitter" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'sitter' } })} />
        <View style={s.steps}>
          {[
            { c: colors.primary, t: 'Send your photo ID', d: 'We check it once. Families never see it.' },
            { c: colors.honey, t: 'Get jobs within your walk', d: 'Only families within the minutes you choose, at your lowest pay or more.' },
            { c: colors.accent, t: 'Paid to your own bank', d: 'After each job, straight to your account.' },
          ].map((x) => (
            <View key={x.t} style={s.step}>
              <View style={[s.dot, { backgroundColor: x.c }]} />
              <View style={{ flex: 1 }}><Text style={s.stepTitle}>{x.t}</Text><Text style={s.stepText}>{x.d}</Text></View>
            </View>
          ))}
        </View>
        <Button kind="ghost" title="I have an account: Sign in" onPress={() => router.push('/sign-in')} />
      </Screen>
    );
  }

  return (
    <Screen home tall title="A babysitter for tonight" subtitle="From your own neighborhood, a short walk away.">
      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'family' } })}
        style={({ pressed }) => [s.big, { backgroundColor: colors.primary, borderBottomColor: colors.primaryDeep }, pressed && s.pressed]}>
        <View style={s.bigText}>
          <Text style={s.bigTitle}>I need a babysitter</Text>
          <Text style={s.bigSub}>Sign up your family once, then book in a minute.</Text>
        </View>
        <Svg width={64} height={64} viewBox="0 0 64 64">
          <Path d="M8 30 L32 10 L56 30 V56 H8 Z" fill="#fff" />
          <Rect x="26" y="38" width="12" height="18" rx="2" fill={colors.primary} />
          <Rect x="14" y="32" width="9" height="9" rx="2" fill={colors.honey} />
          <Rect x="41" y="32" width="9" height="9" rx="2" fill={colors.honey} />
        </Svg>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'parent' } })}
        style={({ pressed }) => [s.big, { backgroundColor: colors.accent, borderBottomColor: colors.accentDeep }, pressed && s.pressed]}>
        <View style={s.bigText}>
          <Text style={s.bigTitle}>Sign up my daughter</Text>
          <Text style={s.bigSub}>For fathers. No smartphone needed: jobs come by text or phone call.</Text>
        </View>
        <Svg width={64} height={64} viewBox="0 0 64 64">
          <Rect x="18" y="6" width="28" height="52" rx="6" fill="#fff" />
          <Rect x="22" y="12" width="20" height="30" rx="2" fill={colors.accentSoft} />
          <Rect x="25" y="17" width="14" height="5" rx="2.5" fill={colors.honey} />
          <Rect x="25" y="25" width="10" height="5" rx="2.5" fill={colors.accent} />
          <Circle cx="32" cy="50" r="3" fill={colors.accent} />
        </Svg>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'sitter' } })}
        style={({ pressed }) => [s.small, pressed && s.pressed]}>
        <Text style={s.smallTitle}>I’m a babysitter, 18 or older</Text>
        <Text style={s.smallSub}>Sign yourself up with a photo ID. Pay goes to your own bank.</Text>
      </Pressable>

      <View style={s.steps}>
        {[
          { c: colors.primary, t: 'The family books', d: 'Date, time, how many children and the pay.' },
          { c: colors.honey, t: 'Girls nearby get a text', d: 'Only girls within their walking distance. First to reply 1 gets it.' },
          { c: colors.accent, t: 'Pay goes to her father', d: 'Straight to his bank account, and he gets every update.' },
        ].map((x) => (
          <View key={x.t} style={s.step}>
            <View style={[s.dot, { backgroundColor: x.c }]} />
            <View style={{ flex: 1 }}>
              <Text style={s.stepTitle}>{x.t}</Text>
              <Text style={s.stepText}>{x.d}</Text>
            </View>
          </View>
        ))}
      </View>

      <Button kind="ghost" title="I have an account: Sign in" onPress={() => router.push('/sign-in')} />
    </Screen>
  );
}

const s = StyleSheet.create({
  big: { borderRadius: 18, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 14 },
  pressed: { opacity: 0.9 },
  small: { borderRadius: 16, padding: 16, borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.panel, gap: 2 },
  smallTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.primary },
  smallSub: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted },
  bigText: { flex: 1, gap: 4 },
  bigTitle: { fontFamily: fonts.display, fontSize: 26, color: '#fff' },
  bigSub: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: 'rgba(255,255,255,0.88)' },
  steps: { backgroundColor: colors.panel, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 16 },
  step: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 7 },
  stepTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  stepText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.muted },
});
