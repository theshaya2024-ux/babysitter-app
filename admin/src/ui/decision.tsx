/** The admin's verification buttons: approve, ask for more info, reject, suspend, reinstate. Every choice is written to the audit log. */
import { httpsCallable } from 'firebase/functions';
import { useState } from 'react';
import { View } from 'react-native';

import { functions } from '@/lib/firebase';
import { errorText } from '@/lib/session';
import { Btn, ErrorText, Field, Row, Txt } from './kit';
import { c } from './theme';

type Action = 'approve' | 'reject' | 'needs_info' | 'suspend' | 'reinstate';
const LABEL: Record<Action, string> = { approve: 'Approve', needs_info: 'Ask for more info', reject: 'Reject', suspend: 'Suspend', reinstate: 'Reinstate' };

/** Which buttons make sense for a status. */
export function actionsFor(status: string): Action[] {
  if (status === 'suspended') return ['reinstate', 'reject'];
  if (status === 'verified' || status === 'approved' || status === 'paused') return ['suspend'];
  if (status === 'rejected' || status === 'blocked') return ['approve', 'needs_info'];
  if (status === 'incomplete') return ['needs_info', 'reject'];
  return ['approve', 'needs_info', 'reject'];
}

export function Decision({ kind, id, status, onDone }: { kind: 'family' | 'sitter'; id: string; status: string; onDone?: (msg: string) => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Action | null>(null);
  async function go(action: Action) {
    if ((action === 'suspend' || action === 'reject') && confirm !== action) { setConfirm(action); return; }
    setBusy(action); setError(null);
    try {
      const r = await httpsCallable<object, { message: string }>(functions, 'adminSetStatus')({ kind, id, action, note });
      setNote(''); setConfirm(null); onDone?.(r.data.message);
    } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  }
  const actions = actionsFor(status);
  return (
    <View style={{ gap: 8 }}>
      <Field label={actions.includes('needs_info') ? 'Note to them (needed for “Ask for more info”, shown to them)' : 'Reason (shown to them, saved in the audit log)'} value={note} onChangeText={setNote} />
      <ErrorText text={error} />
      {confirm ? <Txt bold color={c.bad}>{confirm === 'suspend' ? 'Suspend this account? They can’t book or get jobs until you reinstate it.' : 'Reject this account?'} Tap again to confirm.</Txt> : null}
      <Row style={{ justifyContent: 'flex-start' }}>
        {actions.map((a) => (
          <Btn key={a} small kind={a === 'approve' || a === 'reinstate' ? 'ok' : a === 'suspend' || (a === 'reject' && confirm === 'reject') ? 'danger' : 'ghost'}
            title={confirm === a ? `Yes, ${LABEL[a].toLowerCase()}` : LABEL[a]} onPress={() => go(a)} busy={busy === a} />
        ))}
        {confirm ? <Btn small kind="ghost" title="Cancel" onPress={() => setConfirm(null)} /> : null}
      </Row>
    </View>
  );
}
