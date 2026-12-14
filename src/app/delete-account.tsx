import { router } from 'expo-router';
import { httpsCallable } from 'firebase/functions';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { functions } from '@/lib/firebase';
import { errorText, logError, useSession } from '@/lib/session';
import { Button, Card, ErrorText, P, Screen } from '@/ui/kit';
import { colors, fonts } from '@/ui/theme';

/** Delete my account, in two clear steps. The server checks nothing is still in progress. */
export default function DeleteAccount() {
  const { user, role, logOut } = useSession();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function erase() {
    setBusy(true); setError(null);
    try {
      await httpsCallable(functions, 'deleteMyAccount')({});
      await logOut().catch(() => undefined);
      router.replace('/');
    } catch (e) { logError('deleteMyAccount', e); setError(errorText(e)); setBusy(false); }
  }

  const what = role === 'family'
    ? ['Your family details', 'Your ID photos', 'Your alerts', 'Your sign-in (email and password)']
    : role === 'parent'
      ? ['Your details', 'Your daughters’ babysitter profiles', 'Their job offers and alerts', 'Your sign-in (email and password)']
      : ['Your babysitter profile and settings', 'Your ID photo', 'Your job offers and alerts', 'Your sign-in (email and password)'];

  return (
    <Screen title="Delete account" subtitle={user?.email ?? undefined}>
      <Card accent="gold">
        <Text style={st.h}>This deletes forever:</Text>
        {what.map((w) => (
          <View key={w} style={st.item}><Text style={st.x}>✕</Text><Text style={st.t}>{w}</Text></View>
        ))}
        <P muted>Past bookings are kept as payment records. You can’t delete your account while a booking or job is still open, or while pay is waiting to be sent. The app will tell you if so.</P>
      </Card>
      <ErrorText text={error} />
      {!sure ? (
        <>
          <Button kind="outline" title="Delete my account" onPress={() => setSure(true)} />
          <Button kind="ghost" title="Keep my account" onPress={() => router.back()} />
        </>
      ) : (
        <Card tone="bad">
          <Text style={st.h}>Are you sure? This can’t be undone.</Text>
          <Button kind="dark" title="Yes, delete my account forever" onPress={erase} busy={busy} />
          <Button kind="ghost" title="No, keep it" onPress={() => setSure(false)} />
        </Card>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  h: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  item: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  x: { color: colors.bad, fontFamily: fonts.bold, fontSize: 14, width: 16 },
  t: { fontFamily: fonts.body, fontSize: 15, color: colors.text, flex: 1 },
});
