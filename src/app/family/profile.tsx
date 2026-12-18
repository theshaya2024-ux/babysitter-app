import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { ref, uploadBytes } from 'firebase/storage';
import { useEffect, useState } from 'react';

import { db, functions, storage } from '@/lib/firebase';
import { cleanCode, forgetRef, rememberedRef } from '@/lib/referral';
import { NEIGHBORHOOD_GROUPS, NEIGHBORHOOD_NAMES } from '@/lib/format';
import { useTestMode } from '@/lib/config';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, ErrorText, Field, H2, Loading, P, Pill, Row, Screen, Select } from '@/ui/kit';
import { ID_CHECK_NOTE } from '@/ui/trust';

type Who = 'husband' | 'wife';

/** Family sign-up: names, address, and both IDs. Only the admin can see the ID photos. */
export default function FamilyProfile() {
  const { user } = useSession();
  const test = useTestMode();
  const [loaded, setLoaded] = useState(false);
  const [exists, setExists] = useState(false);
  const [status, setStatus] = useState<string>('incomplete');
  const [familyName, setFamilyName] = useState('');
  const [husbandName, setHusband] = useState('');
  const [wifeName, setWife] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState<string>(NEIGHBORHOOD_NAMES[0]);
  const [ids, setIds] = useState<{ husband: boolean; wife: boolean }>({ husband: false, wife: false });
  const [uploading, setUploading] = useState<Who | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [referredBy, setReferredBy] = useState<string | null>(null);
  const [invite, setInvite] = useState(rememberedRef);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'families', user.uid)).then((snap) => {
      const d = snap.data();
      if (d) {
        setExists(true); setStatus(d.status); setFamilyName(d.familyName ?? ''); setHusband(d.husbandName ?? '');
        setWife(d.wifeName ?? ''); setPhone(d.phone ?? ''); setAddress(d.address ?? '');
        setNeighborhood(d.neighborhood ?? NEIGHBORHOOD_NAMES[0]); setIds(d.idsUploaded ?? { husband: false, wife: false });
        setReferredBy(d.referredBy ?? null);
      }
      setLoaded(true);
    }).catch((e) => { setError(errorText(e)); setLoaded(true); });
  }, [user]);

  if (!user) return <Screen><P>Please sign in.</P></Screen>;
  if (!loaded) return <Screen><Loading /></Screen>;
  const locked = status === 'verified' || status === 'suspended';

  function fields() {
    return {
      familyName: familyName.trim(), husbandName: husbandName.trim(), wifeName: wifeName.trim(),
      phone: phone.trim(), email: user!.email ?? '', address: address.trim(), neighborhood,
    };
  }

  async function ensureDoc() {
    if (exists) return;
    await setDoc(doc(db, 'families', user!.uid), {
      ...fields(), status: 'incomplete', idsUploaded: { husband: false, wife: false }, freeBookingsUsed: 0, updatedAt: serverTimestamp(),
    });
    setExists(true);
  }

  async function pickId(who: Who) {
    setError(null);
    if (!husbandName.trim() || !wifeName.trim() || !phone.trim() || !address.trim()) {
      setError('Fill in the names, phone and address first.'); return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    setUploading(who);
    try {
      await ensureDoc();
      const blob = await (await fetch(asset.uri)).blob();
      await uploadBytes(ref(storage, `ids/${user!.uid}/${who}.jpg`), blob, { contentType: asset.mimeType ?? 'image/jpeg' });
      const next = { ...ids, [who]: true };
      await updateDoc(doc(db, 'families', user!.uid), { idsUploaded: next, updatedAt: serverTimestamp() });
      setIds(next);
    } catch (e) { setError(errorText(e)); } finally { setUploading(null); }
  }

  async function save() {
    setError(null);
    const f = fields();
    if (!f.husbandName || !f.wifeName || !f.phone || !f.address) { setError('Fill in every field.'); return; }
    if (!test && (!ids.husband || !ids.wife)) { setError('Add a photo of both IDs.'); return; }
    setBusy(true);
    try {
      await ensureDoc();
      const nextStatus = test ? status : ['incomplete', 'rejected', 'needs_info'].includes(status) ? 'pending' : status;
      await updateDoc(doc(db, 'families', user!.uid), { ...f, idsUploaded: ids, status: nextStatus, updatedAt: serverTimestamp() });
      // A friend's invite code (typed here, or remembered from their invite link).
      const code = cleanCode(invite);
      if (code && !referredBy) {
        try { await httpsCallable(functions, 'applyReferral')({ code }); forgetRef(); }
        catch (e) { setError(`Your details were saved, but the invite code didn’t work: ${errorText(e)}`); setInvite(''); forgetRef(); return; }
      }
      router.replace('/family');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Screen title="Family details">
      {locked && <Card tone="ok"><P>You’re approved. To change your address, contact us.</P></Card>}
      <Field label="Family name" placeholder="Weiss" value={familyName} onChangeText={setFamilyName} />
      <Field label="Husband’s full name" value={husbandName} onChangeText={setHusband} />
      <Field label="Wife’s full name" value={wifeName} onChangeText={setWife} />
      <Field label="Phone for updates (texts)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
      <Field label="Home address" placeholder="1456 52nd St, Brooklyn, NY" value={address} onChangeText={setAddress} editable={!locked} />
      <Select label="Neighborhood" value={neighborhood} onChange={setNeighborhood} groups={NEIGHBORHOOD_GROUPS} />

      {!test && <>
      <H2>IDs for the girls’ safety</H2>
      <P muted>A photo of a driver’s license or passport for each of you. Only the Babysitkinder.com admin sees them. Babysitters only see a “Verified” badge. {ID_CHECK_NOTE}</P>
      {(['husband', 'wife'] as Who[]).map((who) => (
        <Card key={who} tone={ids[who] ? 'ok' : undefined}>
          <Row>
            <P style={{ fontWeight: '700' }}>{who === 'husband' ? 'Husband’s ID' : 'Wife’s ID'}</P>
            {ids[who] ? <Pill text="Added ✓" tone="ok" /> : <Pill text="Needed" tone="lamp" />}
          </Row>
          <Button kind={ids[who] ? 'ghost' : 'dark'} title={ids[who] ? 'Replace photo' : 'Add photo'} busy={uploading === who} onPress={() => pickId(who)} />
        </Card>
      ))}
      </>}

      {!referredBy && !locked && (
        <Field label="Invite code from a friend (optional)" value={invite} onChangeText={(v) => setInvite(cleanCode(v))} autoCapitalize="characters"
          hint="When you’re approved and finish your first booking, you both get a booking with no transaction fee." />
      )}

      <ErrorText text={error} />
      <Button title={status === 'verified' || test ? 'Save' : 'Send for checking'} onPress={save} busy={busy} />
    </Screen>
  );
}
