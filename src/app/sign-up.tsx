import { router, useLocalSearchParams } from 'expo-router';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, DocumentData, DocumentReference, serverTimestamp, setDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { auth, db } from '@/lib/firebase';
import { NEIGHBORHOOD_GROUPS, NEIGHBORHOOD_NAMES } from '@/lib/format';
import { errorText, Role, useSession } from '@/lib/session';
import { TERMS_VERSION } from '@/lib/terms';
import { rememberRef } from '@/lib/referral';
import { Button, Card, ErrorText, Field, P, Screen, Select } from '@/ui/kit';
import { Step } from '@/ui/steps';
import { colors, fonts, radius, space } from '@/ui/theme';

/** The three kinds of account. The labels are what people tap (keep them exact). */
const ROLES: { value: Role; label: string; note: string; icon: string }[] = [
  { value: 'family', label: 'A family that needs a babysitter', note: 'Book trusted local babysitters for your children.', icon: '⌂' },
  { value: 'parent', label: 'A parent signing up my daughter', note: 'For girls under 18. You manage her jobs and payments.', icon: '♡' },
  { value: 'sitter', label: 'A babysitter, 18 or older', note: 'Find babysitting jobs within walking distance.', icon: '★' },
];

type FieldKey = 'name' | 'husband' | 'wife' | 'phone' | 'address' | 'email' | 'password' | 'terms';

/**
 * Create an account, in 5 clear steps. Everyone gives their name(s), phone and address here.
 * Families can then look around the app; to book they add both IDs and a card.
 * (What is saved to Firebase and where people go next is unchanged — only the layout and messages are new.)
 */
export default function SignUp() {
  const params = useLocalSearchParams<{ role?: string; ref?: string }>();
  // Came from a friend's invite link: keep the code for the family details page.
  useEffect(() => { if (params.ref) rememberRef(params.ref); }, [params.ref]);
  const { refresh } = useSession();
  const [role, setRole] = useState<Role>(params.role === 'parent' || params.role === 'sitter' ? params.role : 'family');
  const [name, setName] = useState('');
  const [husband, setHusband] = useState('');
  const [wife, setWife] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState<string>(NEIGHBORHOOD_NAMES[0]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errs, setErrs] = useState<Partial<Record<FieldKey, string>>>({});
  const family = role === 'family';

  /** Clear a field's red message as soon as the person starts fixing it. */
  const edit = (k: FieldKey, set: (v: string) => void) => (v: string) => {
    set(v);
    if (errs[k]) setErrs((e) => ({ ...e, [k]: undefined }));
  };

  /** Same checks as before, but every problem is shown next to its own box, all at once. */
  function check() {
    const e: Partial<Record<FieldKey, string>> = {};
    if (family) {
      if (!husband.trim()) e.husband = 'Please type the husband’s full name.';
      if (!wife.trim()) e.wife = 'Please type the wife’s full name.';
    } else if (!name.trim()) e.name = 'Please type your full name.';
    const digits = phone.replace(/\D/g, '').length;
    if (digits < 10) e.phone = digits === 0 ? 'Please type your phone number.' : 'This number looks too short. Use all 10 digits, like 718 555 0123.';
    if (!address.trim()) e.address = 'Please type your home address (street and number).';
    if (!email.trim()) e.email = 'Please type your email address.';
    if (!agreeTerms) e.terms = 'Please read the Terms of Use and tick the box to agree.';
    if (password.length < 8) e.password = password ? `Your password needs at least 8 characters (now ${password.length}).` : 'Please choose a password (at least 8 characters).';
    return e;
  }

  async function go() {
    const e = check();
    setErrs(e);
    if (Object.keys(e).length) {
      const n = Object.keys(e).length;
      setError(n === 1 ? 'One thing still needs fixing — see the red message above.' : `${n} things still need fixing — see the red messages above.`);
      return;
    }
    setBusy(true); setError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const uid = cred.user.uid;
      // Right after the account is made, the database can take a moment to recognise it.
      // If a save is refused then, refresh the sign-in and try again (up to 3 times).
      const save = async (ref: DocumentReference, data: DocumentData) => {
        for (let i = 0; ; i++) {
          try { return await setDoc(ref, data); }
          catch (err) {
            if ((err as { code?: string })?.code !== 'permission-denied' || i >= 2) throw err;
            await new Promise((r) => setTimeout(r, 800 * (i + 1)));
            await cred.user.getIdToken(true).catch(() => undefined);
          }
        }
      };
      const base = { phone: phone.trim(), email: email.trim(), address: address.trim(), neighborhood, updatedAt: serverTimestamp() };
      const mainName = family ? husband.trim() : name.trim();
      await save(doc(db, 'users', uid), { role, name: mainName, phone: phone.trim(), createdAt: serverTimestamp(), termsVersion: TERMS_VERSION, termsAcceptedAt: serverTimestamp() });
      if (family) {
        const last = husband.trim().split(/\s+/).slice(-1)[0] ?? '';
        await save(doc(db, 'families', uid), {
          ...base, husbandName: husband.trim(), wifeName: wife.trim(), familyName: last,
          status: 'incomplete', idsUploaded: { husband: false, wife: false }, freeBookingsUsed: 0,
        });
      } else {
        await save(doc(db, 'parents', uid), { ...base, name: name.trim() });
      }
      await refresh();
      router.replace(family ? '/family' : role === 'sitter' ? '/sitter/profile' : { pathname: '/parent/daughter', params: { first: '1' } });
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  const done = {
    2: family ? !!husband.trim() && !!wife.trim() : !!name.trim(),
    3: phone.replace(/\D/g, '').length >= 10 && !!address.trim(),
    5: !!email.trim() && password.length >= 8,
  };

  return (
    <Screen title="Create your account" subtitle="5 short steps · about 2 minutes">
      <Text style={st.legendText}><Text style={st.star}>*</Text> means the box must be filled in.</Text>

      <Step n={1} of={5} title="Choose account type" done>
        <View style={st.roles} accessibilityRole="radiogroup">
          {ROLES.map((r) => {
            const on = r.value === role;
            return (
              <Pressable key={r.value} accessibilityRole="button" accessibilityLabel={r.label} accessibilityState={{ selected: on }}
                onPress={() => { setRole(r.value); setErrs({}); setError(null); }}
                style={({ pressed }) => [st.role, on && st.roleOn, pressed && !on && st.rolePressed]}>
                <View style={[st.roleIcon, on && st.roleIconOn]}><Text style={[st.roleIconText, on && { color: colors.primaryDeep }]}>{r.icon}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={[st.roleTitle, on && { color: '#fff' }]}>{r.label}</Text>
                  <Text style={[st.roleNote, on && { color: 'rgba(255,255,255,0.82)' }]}>{r.note}</Text>
                </View>
                <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
              </Pressable>
            );
          })}
        </View>
      </Step>

      <Step n={2} of={5} title="Personal details" done={done[2]}
        note={family ? 'Both parents’ names, the way they appear on your IDs.' : role === 'parent' ? 'Your own name (the parent). You’ll add your daughter next.' : 'Your name, the way it appears on your ID.'}>
        {family ? (
          <>
            <Field label="Husband’s full name" required placeholder="e.g. Moshe Klein" value={husband} onChangeText={edit('husband', setHusband)} error={errs.husband} autoComplete="name" />
            <Field label="Wife’s full name" required placeholder="e.g. Rivky Klein" value={wife} onChangeText={edit('wife', setWife)} error={errs.wife} />
          </>
        ) : <Field label="Your full name" required placeholder="First and last name" value={name} onChangeText={edit('name', setName)} error={errs.name} autoComplete="name" />}
      </Step>

      <Step n={3} of={5} title="Phone and address" done={done[3]}>
        <Field label="Phone number" required placeholder="718 555 0123" hint="We text booking updates here." value={phone} onChangeText={edit('phone', setPhone)} error={errs.phone} keyboardType="phone-pad" autoComplete="tel" />
        <Field label="Home address" required placeholder="1456 52nd St, Brooklyn, NY" hint={family ? 'Only the babysitter who takes your job sees it.' : 'Used to find jobs within walking distance. Families never see it.'}
          value={address} onChangeText={edit('address', setAddress)} error={errs.address} autoComplete="street-address" />
      </Step>

      <Step n={4} of={5} title="Neighborhood" done note="Tap the box to choose from the list.">
        <Select label="Neighborhood" value={neighborhood} onChange={setNeighborhood} groups={NEIGHBORHOOD_GROUPS} />
      </Step>

      <Step n={5} of={5} title="Sign-in details" done={done[5]} note="You’ll use these to sign in next time." last>
        <Field label="Email" required placeholder="name@example.com" value={email} onChangeText={edit('email', setEmail)} error={errs.email} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field label="Password" required hint="At least 8 characters" value={password} onChangeText={edit('password', setPassword)} error={errs.password} secureTextEntry autoComplete="new-password" />
      </Step>

      {family && (
        <Card tone="gold" accent="gold">
          <Text style={st.noteTitle}>Before your first booking</Text>
          <P muted>You can look around right away. Before your first booking you’ll add both IDs (husband and wife) and a card.</P>
        </Card>
      )}
      <Card style={{ gap: 10 }}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agreeTerms }}
          onPress={() => { setAgreeTerms(!agreeTerms); if (errs.terms) setErrs((e) => ({ ...e, terms: undefined })); }}
          style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: agreeTerms ? colors.ok : errs.terms ? colors.bad : colors.lineStrong, backgroundColor: agreeTerms ? colors.ok : colors.panel, alignItems: 'center', justifyContent: 'center' }}>
            {agreeTerms ? <Text style={{ color: '#fff', fontWeight: '800' }}>✓</Text> : null}
          </View>
          <Text style={{ flex: 1, color: colors.text, lineHeight: 22, fontFamily: fonts.semi, fontSize: 15 }}>
            I have read and agree to the Terms of Use. I understand Babysitkinder.com only helps find babysitters and is not responsible for anything that happens.
          </Text>
        </Pressable>
        <Button kind="outline" title="Read the Terms of Use" onPress={() => router.push('/terms')} />
        <ErrorText text={errs.terms ?? null} />
      </Card>
      <ErrorText text={error} />
      <Button title="Create account" onPress={go} busy={busy} size="lg" />
    </Screen>
  );
}

const st = StyleSheet.create({
  legendText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  star: { color: colors.honeyDeep, fontFamily: fonts.bold },
  roles: { gap: space.sm },
  role: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.panelAlt },
  roleOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  rolePressed: { borderColor: colors.gold },
  roleIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center' },
  roleIconOn: { backgroundColor: colors.gold },
  roleIconText: { fontSize: 18, color: colors.honeyDeep },
  roleTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: colors.text },
  roleNote: { fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.muted, marginTop: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.gold, backgroundColor: '#fff' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.gold },
  noteTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text, marginBottom: 2 },
});
