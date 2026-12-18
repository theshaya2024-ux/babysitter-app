import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { firebaseConfigured } from '@/lib/firebase';
import { SessionProvider, useSession } from '@/lib/session';
import { Button, Card, H2, P, Screen } from '@/ui/kit';
import { colors } from '@/ui/theme';
import { UpdateBanner } from '@/ui/update-banner';

const TITLES: Record<string, string> = {
  index: 'Babysitkinder.com', 'sign-in': 'Sign in', 'sign-up': 'Sign up', 'family/index': 'My family', 'family/profile': 'Family details',
  'family/book': 'Book a babysitter', 'family/job/[id]': 'Booking', 'parent/index': 'My daughters', 'parent/profile': 'Your details', 'parent/daughter': 'Daughter', 'sitter/index': 'My jobs', 'sitter/profile': 'My settings', 'delete-account': 'Delete account', terms: 'Terms of Use', '+not-found': 'Page not found',
  'help/index': 'Help Center', 'help/new': 'New request', 'help/[id]': 'Your request', 'family/invite': 'Invite a family', 'auth-action': 'Choose a new password',
};

/** Private pages: someone who is not signed in is sent to the welcome page. */
const PRIVATE = ['family', 'parent', 'sitter', 'delete-account', 'help'];
const AREAS = ['family', 'parent', 'sitter'];
function SignInGuard() {
  const { loading, user, role } = useSession();
  const segments = useSegments();
  const top = segments[0] as string | undefined;
  useEffect(() => {
    if (loading || !top) return;
    if (!user && PRIVATE.includes(top)) router.replace('/');
    // Each person stays in their own area: a family can't open babysitter pages and so on.
    else if (user && role && AREAS.includes(top) && top !== role) router.replace(`/${role}`);
  }, [loading, user, role, top]);
  return null;
}

/** Shown when the app finds that this account was deleted (for example by the admin). */
function AccountRemovedNotice() {
  const { accountRemoved, dismissRemoved } = useSession();
  if (!accountRemoved) return null;
  const ok = () => { dismissRemoved(); router.replace('/'); };
  return (
    <Modal transparent animationType="none" visible onRequestClose={ok}>
      <View style={s.backdrop}>
        <Card style={s.box}>
          {accountRemoved === 'sure' ? (
            <>
              <H2>Your account has been deleted</H2>
              <P muted>This account no longer exists, so you have been signed out. If you think this is a mistake, please contact us. You can always sign up again.</P>
            </>
          ) : (
            <>
              <H2>You have been signed out</H2>
              <P muted>Your account may have been deleted, or you signed out on another device. If you still have an account, just sign in again. You can always sign up again.</P>
            </>
          )}
          <Button title="OK" onPress={ok} />
        </Card>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 420, gap: 12, backgroundColor: colors.panel, opacity: 1 },
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    DMSerifDisplay_400Regular, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
  });
  if (!fontsLoaded && !fontError) return null;

  if (!firebaseConfigured) {
    return (
      <SafeAreaProvider>
        <Screen title="Babysitkinder.com" home>
          <P>The app is not connected to its database yet.</P>
          <P muted>Copy .env.example to .env and fill in the Firebase values (see docs/SETUP.md), then start the app again.</P>
        </Screen>
      </SafeAreaProvider>
    );
  }
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <SignInGuard />
        <AccountRemovedNotice />
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, gestureEnabled: true, fullScreenGestureEnabled: true, animation: 'slide_from_right' }}>
          {Object.entries(TITLES).map(([name, title]) => <Stack.Screen key={name} name={name} options={{ title }} />)}
        </Stack>
        <UpdateBanner />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
