import { router } from 'expo-router';

import { Button, P, Screen } from '@/ui/kit';

/** Someone typed or followed a wrong address. */
export default function NotFound() {
  return (
    <Screen title="Page not found">
      <P>This page doesn’t exist. It may have moved, or the address has a typo.</P>
      <Button title="Go to the start page" onPress={() => router.replace('/')} />
    </Screen>
  );
}
