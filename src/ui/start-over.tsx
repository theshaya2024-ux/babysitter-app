/**
 * "Start over" for the first page after sign-up (where there is no page to go back to).
 * It removes the account that was just made, so the person can go back to the beginning.
 */
import { router } from 'expo-router';
import { httpsCallable } from 'firebase/functions';
import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { functions } from '@/lib/firebase';
import { errorText, logError, useSession } from '@/lib/session';
import { Button, Card, ErrorText, H2, P } from './kit';
import { colors } from './theme';

export function StartOverDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { logOut } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open) return null;

  async function startOver() {
    setBusy(true); setError(null);
    try {
      await httpsCallable(functions, 'deleteMyAccount')({});
      await logOut().catch(() => undefined);
      onClose();
      router.replace('/');
    } catch (e) { logError('startOver', e); setError(errorText(e)); setBusy(false); }
  }

  return (
    <Modal transparent animationType="none" visible onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Card style={s.box}>
          <H2>Start over?</H2>
          <P muted>This removes the account you just made and takes you back to the beginning, so you can sign up again. You can use the same email.</P>
          <ErrorText text={error} />
          <Button kind="danger" title="Yes, start over" busy={busy} onPress={startOver} />
          <Button kind="ghost" title="Stay here" disabled={busy} onPress={onClose} />
        </Card>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 420, gap: 12, backgroundColor: colors.panel },
});
