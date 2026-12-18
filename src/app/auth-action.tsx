import { applyActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { auth } from '@/lib/firebase';
import { errorText, logError } from '@/lib/session';
import { Button, Card, ErrorText, Field, Loading, P, Screen } from '@/ui/kit';

/** Only send people back to our own websites after the link is used. */
const OURS = ['babysitkinder.com', 'admin.babysitkinder.com', 'babysitter-com.web.app', 'babysitter-com-admin.web.app', 'babysitter-com.firebaseapp.com', 'localhost'];
function safeBack(url?: string) {
  try {
    const u = new URL(url ?? '');
    if (OURS.includes(u.hostname)) return u.toString();
  } catch { /* not a link */ }
  return null;
}
function one(v: string | string[] | undefined) { return Array.isArray(v) ? v[0] : v; }

/**
 * The page the emailed links open (Firebase's "action URL"): pick a new password,
 * or confirm an email. It checks the link with Firebase first and only says "done"
 * after Firebase confirms the change.
 */
export default function AuthAction() {
  const params = useLocalSearchParams<{ mode?: string; oobCode?: string; continueUrl?: string }>();
  const mode = one(params.mode);
  const code = one(params.oobCode) ?? '';
  const back = safeBack(one(params.continueUrl));
  const toAdmin = back ? new URL(back).hostname.startsWith('admin') || new URL(back).hostname.includes('-admin') : false;

  const [state, setState] = useState<'checking' | 'ready' | 'done' | 'bad'>('checking');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!code) { setState('bad'); setError('This link is not complete. Please open the newest email, or ask for a new link on the sign-in page.'); return; }
      try {
        if (mode === 'resetPassword') {
          const who = await verifyPasswordResetCode(auth, code);
          if (live) { setEmail(who); setState('ready'); }
        } else if (mode === 'verifyEmail' || mode === 'recoverEmail' || mode === 'verifyAndChangeEmail') {
          await applyActionCode(auth, code);
          if (live) setState('done');
        } else { setState('bad'); setError('This link is not one we know. Please ask for a new one on the sign-in page.'); }
      } catch (e) {
        logError('authAction', e);
        if (live) { setState('bad'); setError(errorText(e)); }
      }
    })();
    return () => { live = false; };
  }, [code, mode]);

  async function save() {
    if (pw.length < 8) { setError('Pick a password with at least 8 characters.'); return; }
    if (pw !== pw2) { setError('The two passwords are not the same.'); return; }
    setBusy(true); setError(null);
    try {
      await confirmPasswordReset(auth, code, pw);
      setState('done');
    } catch (e) {
      logError('confirmPasswordReset', e);
      setError(errorText(e));
    } finally { setBusy(false); }
  }

  function goSignIn() {
    if (back && typeof window !== 'undefined' && !back.startsWith(window.location.origin)) { window.location.href = back; return; }
    router.replace('/sign-in');
  }

  if (state === 'checking') return <Screen title="One moment"><Loading /></Screen>;

  if (state === 'bad') {
    return (
      <Screen title="This link doesn’t work">
        <ErrorText text={error} />
        <P muted>Password links work once, and only for about an hour. On the sign-in page, type your email and tap “Forgot password” to get a fresh one.</P>
        <Button title="Go to sign in" onPress={goSignIn} />
      </Screen>
    );
  }

  if (state === 'done') {
    return (
      <Screen title={mode === 'resetPassword' ? 'Your new password is saved' : 'All set'}>
        <Card tone="info"><P>{mode === 'resetPassword' ? `You can now sign in${email ? ` as ${email}` : ''} with your new password.` : 'Thank you, your email is confirmed.'}</P></Card>
        <Button title={toAdmin ? 'Go to the admin sign in' : 'Sign in'} onPress={goSignIn} />
      </Screen>
    );
  }

  return (
    <Screen title="Choose a new password" subtitle={email ? `For ${email}` : undefined}>
      <Field label="New password" hint="At least 8 characters" value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" />
      <Field label="Type it again" value={pw2} onChangeText={setPw2} secureTextEntry autoComplete="new-password" onSubmitEditing={save} />
      <ErrorText text={error} />
      <Button title="Save new password" onPress={save} busy={busy} />
    </Screen>
  );
}
