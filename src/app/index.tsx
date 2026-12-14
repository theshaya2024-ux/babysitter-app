import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/lib/session';
import { Button, Card, H2, Loading, P, Screen } from '@/ui/kit';
import { SignInBox } from '@/ui/sign-in-box';
import { colors, fonts } from '@/ui/theme';

/** Home page: sign in with email and password, or create an account. Signed-in people go straight to their page. */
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
        <Card>
          <H2>Sign in</H2>
          <SignInBox />
        </Card>
        <Button kind="sun" title="Create my babysitter account" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'sitter' } })} />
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
      </Screen>
    );
  }

  return (
    <Screen home tall title="A babysitter for tonight" subtitle="From your own neighborhood, a short walk away.">
      <Card>
        <H2>Sign in</H2>
        <SignInBox />
      </Card>

      <View style={s.newHere}>
        <Text style={s.newTitle}>New here?</Text>
        <Text style={s.newText}>One account for everyone: families who need a babysitter, fathers signing up a daughter, and babysitters 18 or older.</Text>
        <Button kind="sun" title="Create an account" onPress={() => router.push('/sign-up')} />
      </View>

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
    </Screen>
  );
}

const s = StyleSheet.create({
  newHere: { backgroundColor: colors.honeySoft, borderRadius: 16, borderWidth: 1, borderColor: '#eadcb3', padding: 18, gap: 10 },
  newTitle: { fontFamily: fonts.display, fontSize: 24, color: colors.text },
  newText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
  steps: { backgroundColor: colors.panel, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 16 },
  step: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 7 },
  stepTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  stepText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.muted },
});
