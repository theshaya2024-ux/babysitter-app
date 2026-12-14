import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { firebaseConfigured } from '@/lib/firebase';
import { SessionProvider, useSession } from '@/lib/session';
import { P, Screen } from '@/ui/kit';
import { colors } from '@/ui/theme';

const TITLES: Record<string, string> = {
  index: 'Babysitkinder.com', 'sign-in': 'Sign in', 'sign-up': 'Sign up', 'family/index': 'My family', 'family/profile': 'Family details',
  'family/book': 'Book a babysitter', 'family/job/[id]': 'Booking', 'parent/index': 'My daughters', 'parent/profile': 'Your details', 'parent/daughter': 'Daughter', 'sitter/index': 'My jobs', 'sitter/profile': 'My settings', 'delete-account': 'Delete account',
};

/** Private pages: someone who is not signed in is sent to the welcome page. */
const PRIVATE = ['family', 'parent', 'sitter', 'delete-account'];
function SignInGuard() {
  const { loading, user } = useSession();
  const segments = useSegments();
  const top = segments[0] as string | undefined;
  useEffect(() => {
    if (!loading && !user && top && PRIVATE.includes(top)) router.replace('/');
  }, [loading, user, top]);
  return null;
}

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
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, gestureEnabled: true, fullScreenGestureEnabled: true, animation: 'slide_from_right' }}>
          {Object.entries(TITLES).map(([name, title]) => <Stack.Screen key={name} name={name} options={{ title }} />)}
        </Stack>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
