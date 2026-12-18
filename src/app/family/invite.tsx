import { Redirect } from 'expo-router';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { functions } from '@/lib/firebase';
import { inviteLink } from '@/lib/referral';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, ErrorText, H2, Loading, P, Pill, Row, Screen, Section } from '@/ui/kit';
import { colors, fonts, radius } from '@/ui/theme';

interface Info {
  code: string; joined: number; rewarded: number; bonusFreeBookings: number;
  config: { enabled: boolean; referrerFreeBookings: number; refereeFreeBookings: number; maxPerFamily: number };
  friends: { name: string; status: string }[];
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Invite another family: your code, a share button, the reward and the families who joined. */
export default function Invite() {
  const { user } = useSession();
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!user) return;
    httpsCallable<object, Info>(functions, 'getMyReferral')({}).then((r) => setInfo(r.data)).catch((e) => setError(errorText(e)));
  }, [user]);
  if (!user) return <Redirect href="/" />;
  if (!info) return <Screen title="Invite a family">{error ? <ErrorText text={error} /> : <Loading />}</Screen>;

  const link = inviteLink(info.code);
  const message = `We use Babysitkinder.com to book ID-checked babysitters from our neighborhood, even the same day. Sign up with our invite code ${info.code}: ${link}`;
  async function share() {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && 'share' in navigator) await navigator.share({ title: 'Babysitkinder.com', text: message, url: link });
      else if (Platform.OS !== 'web') await Share.share({ message });
      else await copy();
    } catch { /* closed the share sheet */ }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setError('Copy didn’t work here. Press and hold the code to copy it.'); }
  }
  const c = info.config;
  const left = Math.max(0, c.maxPerFamily - info.joined);

  return (
    <Screen title="Invite a family" subtitle="Spread the word in your community. You both get rewarded.">
      {!c.enabled && <Card tone="lamp"><P>Invites are paused right now. Your code still works once they’re back.</P></Card>}
      <View style={st.codeCard}>
        <View style={st.ring} pointerEvents="none" />
        <Text style={st.eyebrow}>YOUR INVITE CODE</Text>
        <Text style={st.code} selectable accessibilityLabel={`Invite code ${info.code.split('').join(' ')}`}>{info.code}</Text>
        <Text style={st.codeSub}>Friends type it when they sign up, or just open your link.</Text>
        <Button kind="gold" size="lg" title="Share with a family" onPress={share} />
        <Pressable accessibilityRole="button" onPress={copy} style={st.copy}><Text style={st.copyText}>{copied ? '✓ Copied' : 'Copy invite message'}</Text></Pressable>
      </View>

      <Section title="The reward">
        <Card>
          <Row><H2>For you</H2><Pill text={plural(c.referrerFreeBookings, 'booking')} tone="lamp" /></Row>
          <P muted>{plural(c.referrerFreeBookings, 'booking')} with no transaction fee for each family you invite.</P>
          <Row><H2>For your friend</H2><Pill text={plural(c.refereeFreeBookings, 'booking')} tone="lamp" /></Row>
          <P muted>{plural(c.refereeFreeBookings, 'booking')} with no transaction fee for them too.</P>
          <P muted>You both get it after they are approved (IDs checked) and finish their first paid booking. One code per family. Each code works for up to {c.maxPerFamily} families.</P>
        </Card>
      </Section>

      <Section title="Your invites">
        <View style={st.stats}>
          <Num n={info.joined} label="joined" />
          <Num n={info.rewarded} label="rewarded" />
          <Num n={info.bonusFreeBookings} label="free bookings earned" />
        </View>
        {info.friends.map((f, i) => (
          <Row key={i} style={st.friend}>
            <Text style={st.friendName}>{f.name}</Text>
            <Pill text={f.status === 'rewarded' ? '✓ Rewarded' : 'Joined, waiting for first booking'} tone={f.status === 'rewarded' ? 'ok' : 'muted'} />
          </Row>
        ))}
        {info.friends.length === 0 && <P muted>Nobody yet. Share your code with a family you know!</P>}
        {left === 0 && <P muted>Your code reached its limit. Thank you for spreading the word!</P>}
      </Section>
    </Screen>
  );
}

function Num({ n, label }: { n: number; label: string }) {
  return <View style={st.num}><Text style={st.numBig}>{n}</Text><Text style={st.numLabel}>{label}</Text></View>;
}

const st = StyleSheet.create({
  codeCard: { backgroundColor: colors.primary, borderRadius: radius.xl, padding: 24, gap: 10, overflow: 'hidden', alignItems: 'stretch' },
  ring: { position: 'absolute', right: -70, top: -70, width: 200, height: 200, borderRadius: 100, borderWidth: 1.5, borderColor: 'rgba(196,160,90,0.5)' },
  eyebrow: { fontFamily: fonts.heavy, fontSize: 12, letterSpacing: 1.4, color: colors.gold },
  code: { fontFamily: fonts.display, fontSize: 40, letterSpacing: 4, color: '#fff' },
  codeSub: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: '#d9e6de' },
  copy: { alignItems: 'center', paddingVertical: 10 },
  copyText: { fontFamily: fonts.bold, fontSize: 15, color: '#fff', textDecorationLine: 'underline' },
  stats: { flexDirection: 'row', gap: 10 },
  num: { flex: 1, backgroundColor: colors.panel, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 12, alignItems: 'center' },
  numBig: { fontFamily: fonts.display, fontSize: 28, color: colors.primary },
  numLabel: { fontFamily: fonts.semi, fontSize: 12, color: colors.muted, textAlign: 'center' },
  friend: { backgroundColor: colors.panel, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 12 },
  friendName: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
});
