import { Redirect, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { firebaseConfigured } from '@/lib/firebase';
import { useSession } from '@/lib/session';
import { Button, Card, Loading, P, Screen } from '@/ui/kit';
import { colors, space } from '@/ui/theme';

/** Welcome page: pick a side, or go straight home if already signed in. */
export default function Welcome() {
  const { loading, user, role, isAdmin } = useSession();
  if (loading) return <Screen><Loading /></Screen>;
  if (user && isAdmin && !role) return <Redirect href="/admin" />;
  if (user && role === 'family') return <Redirect href="/family" />;
  if (user && role === 'parent') return <Redirect href="/parent" />;

  return (
    <Screen>
      <View style={s.hero}>
        <Text style={s.brand}>Babysitter.com</Text>
        <Text style={s.title}>A trusted babysitter, tonight.</Text>
        <Text style={s.sub}>Families book in a minute. Girls get the job by text, phone call or the app, and the pay goes straight to their father’s bank account.</Text>
      </View>

      {!firebaseConfigured && (
        <Card tone="bad"><P>Setup needed: add the Firebase keys in the .env file (see docs/SETUP.md).</P></Card>
      )}

      <Card>
        <Text style={s.cardTitle}>I need a babysitter</Text>
        <P muted>Sign up your family once (both IDs, for the girls’ safety), then book whenever you need.</P>
        <Button title="Sign up as a family" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'family' } })} />
      </Card>

      <Card>
        <Text style={s.cardTitle}>Sign up my daughter to babysit</Text>
        <P muted>For fathers. Add your daughters, choose how far they can walk and their lowest pay. No smartphone needed: they get jobs by text or phone call.</P>
        <Button kind="dark" title="Sign up as a parent" onPress={() => router.push({ pathname: '/sign-up', params: { role: 'parent' } })} />
      </Card>

      <Button kind="ghost" title="I already have an account: Sign in" onPress={() => router.push('/sign-in')} />
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.night, borderRadius: 20, padding: space.xl, gap: space.sm, marginTop: space.lg },
  brand: { color: colors.lamp, fontWeight: '800', letterSpacing: 1, fontSize: 13, textTransform: 'uppercase' },
  title: { color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  sub: { color: '#c6cce3', fontSize: 15, lineHeight: 22 },
  cardTitle: { fontSize: 19, fontWeight: '800', color: colors.text },
});
