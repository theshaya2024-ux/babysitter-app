import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { firebaseConfigured } from '@/lib/firebase';
import { SessionProvider } from '@/lib/session';
import { P, Screen } from '@/ui/kit';
import { colors } from '@/ui/theme';

const TITLES: Record<string, string> = {
  index: 'Babysitter.com', 'sign-in': 'Sign in', 'sign-up': 'Sign up', 'family/index': 'My family', 'family/profile': 'Family details',
  'family/book': 'Book a babysitter', 'family/job/[id]': 'Booking', 'parent/index': 'My daughters', 'parent/profile': 'Your details', 'parent/daughter': 'Daughter', 'sitter/index': 'My jobs', 'sitter/profile': 'My settings',
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    DMSerifDisplay_400Regular, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
  });
  if (!fontsLoaded && !fontError) return null;

  if (!firebaseConfigured) {
    return (
      <SafeAreaProvider>
        <Screen title="Babysitter.com" home>
          <P>The app is not connected to its database yet.</P>
          <P muted>Copy .env.example to .env and fill in the Firebase values (see docs/SETUP.md), then start the app again.</P>
        </Screen>
      </SafeAreaProvider>
    );
  }
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          {Object.entries(TITLES).map(([name, title]) => <Stack.Screen key={name} name={name} options={{ title }} />)}
        </Stack>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
