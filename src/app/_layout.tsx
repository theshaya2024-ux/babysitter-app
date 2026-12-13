import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { firebaseConfigured } from '@/lib/firebase';
import { SessionProvider } from '@/lib/session';
import { H1, P, Screen } from '@/ui/kit';
import { colors } from '@/ui/theme';

export default function RootLayout() {
  if (!firebaseConfigured) {
    return (
      <SafeAreaProvider>
        <Screen>
          <H1>Babysitter.com</H1>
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
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.night },
            headerTintColor: '#fff',
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false, title: 'Babysitter.com' }} />
          <Stack.Screen name="sign-in" options={{ title: 'Sign in' }} />
          <Stack.Screen name="sign-up" options={{ title: 'Sign up' }} />
          <Stack.Screen name="family/index" options={{ title: 'My family', headerBackVisible: false }} />
          <Stack.Screen name="family/profile" options={{ title: 'Family details' }} />
          <Stack.Screen name="family/book" options={{ title: 'Book a babysitter' }} />
          <Stack.Screen name="family/job/[id]" options={{ title: 'Booking' }} />
          <Stack.Screen name="parent/index" options={{ title: 'My daughters', headerBackVisible: false }} />
          <Stack.Screen name="parent/profile" options={{ title: 'Your details' }} />
          <Stack.Screen name="parent/daughter" options={{ title: 'Daughter' }} />
          <Stack.Screen name="admin/index" options={{ title: 'Admin' }} />
        </Stack>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
