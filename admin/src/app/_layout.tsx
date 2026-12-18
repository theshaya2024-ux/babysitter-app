import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, useFonts } from '@expo-google-fonts/inter';
import { Slot, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { auth, db, firebaseConfigured } from '@/lib/firebase';
import { useProblems } from '@/lib/problems';
import { errorText, SessionProvider, useSession } from '@/lib/session';
import { Btn, ErrorText, Field, Loading, Txt } from '@/ui/kit';
import { c, f } from '@/ui/theme';
import { UpdateBanner } from '@/ui/update-banner';

const NAV = [
  { href: '/', label: 'Overview', short: 'Home' },
  { href: '/review', label: 'To check', short: 'Check' },
  { href: '/bookings', label: 'Bookings', short: 'Jobs' },
  { href: '/people', label: 'People', short: 'People' },
  { href: '/support', label: 'Support', short: 'Help' },
  { href: '/messages', label: 'Texts & calls', short: 'Texts' },
  { href: '/more', label: 'Reviews, invites & log', short: 'More' },
] as const;

export default function Root() {
  const [loaded, err] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  if (!loaded && !err) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {firebaseConfigured ? <SessionProvider><Gate /><UpdateBanner /></SessionProvider> : (
        <Center><Txt bold size={20}>Babysitkinder Admin</Txt><Txt muted>Fill in the .env file (see docs/SETUP.md) to connect the database.</Txt></Center>
      )}
    </SafeAreaProvider>
  );
}

function Gate() {
  const { loading, user, isAdmin, logOut } = useSession();
  if (loading) return <Center><Loading /></Center>;
  if (!user) return <SignIn />;
  if (!isAdmin) return (
    <Center>
      <Txt bold size={20}>Admins only</Txt>
      <Txt muted>{user.email} is not on the admin list.</Txt>
      <Btn kind="ghost" title="Sign out" onPress={logOut} />
    </Center>
  );
  return <Shell />;
}

function Center({ children }: { children: React.ReactNode }) {
  return <SafeAreaView style={s.center}><View style={s.centerBox}>{children}</View></SafeAreaView>;
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [wait, setWait] = useState(0); // seconds before another reset email may be asked for

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function go() {
    setBusy(true); setError(null); setInfo(null);
    try { await signInWithEmailAndPassword(auth, email.trim(), password); } catch (e) { setError(errorText(e)); setBusy(false); }
  }

  /** Email a link to pick a new password (same as in the main app). */
  async function forgot() {
    if (wait > 0 || resetBusy) return;
    const to = email.trim();
    if (!to) { setInfo(null); setError('Type your email above first, then tap “Forgot password?”.'); return; }
    setResetBusy(true); setError(null); setInfo(null);
    try {
      const back = { url: `${typeof window !== 'undefined' ? window.location.origin : 'https://admin.babysitkinder.com'}/` };
      try { await sendPasswordResetEmail(auth, to, back); } catch (e) {
        const code = (e as { code?: string })?.code;
        if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') await sendPasswordResetEmail(auth, to); else throw e;
      }
      setInfo(`If an account uses ${to}, a link to pick a new password is on its way. It can take a few minutes, so please check your Spam or Junk folder too.`);
      setWait(60);
    } catch (e) {
      setError(errorText(e));
      if ((e as { code?: string })?.code === 'auth/too-many-requests') setWait(60);
    } finally { setResetBusy(false); }
  }
  return (
    <Center>
      <View style={s.logo}><Text style={s.logoText}>B</Text></View>
      <Txt bold size={24}>Babysitkinder Admin</Txt>
      <Txt muted>Only for the owner and staff.</Txt>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry onSubmitEditing={go} />
      <ErrorText text={error} />
      {info ? <View style={s.info}><Txt>{info}</Txt></View> : null}
      <Btn title="Sign in" onPress={go} busy={busy} />
      <Btn kind="ghost" title={wait > 0 ? `Send the link again in ${wait}s` : 'Forgot password?'} onPress={forgot} busy={resetBusy} />
    </Center>
  );
}

/** Number of families and girls waiting to be checked, for the menu badge. */
function useToCheck() {
  const [n, setN] = useState({ f: 0, s: 0 });
  const problems = useProblems().length;
  useEffect(() => {
    const a = onSnapshot(query(collection(db, 'families'), where('status', '==', 'pending')), (q) => setN((p) => ({ ...p, f: q.size })));
    const b = onSnapshot(query(collection(db, 'sitters'), where('status', '==', 'pending')), (q) => setN((p) => ({ ...p, s: q.size })));
    return () => { a(); b(); };
  }, []);
  return n.f + n.s + problems;
}

/** Support requests with a new message from the person (safety reports count only for owners). */
function useSupportBadge() {
  const [n, setN] = useState({ a: 0, b: 0 });
  useEffect(() => {
    const t = collection(db, 'tickets');
    const a = onSnapshot(query(t, where('restricted', '==', false), where('unreadForAdmin', '==', true)), (q) => setN((p) => ({ ...p, a: q.size })), () => undefined);
    const b = onSnapshot(query(t, where('restricted', '==', true), where('unreadForAdmin', '==', true)), (q) => setN((p) => ({ ...p, b: q.size })), () => undefined);
    return () => { a(); b(); };
  }, []);
  return n.a + n.b;
}

function Shell() {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const path = usePathname();
  const toCheck = useToCheck();
  const support = useSupportBadge();
  const { user, logOut } = useSession();
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));

  const items = NAV.map((n) => (
    <Pressable key={n.href} accessibilityRole="link" accessibilityState={{ selected: active(n.href) }} onPress={() => router.navigate(n.href)}
      style={[wide ? s.side : s.bottom, active(n.href) && (wide ? s.sideOn : s.bottomOn)]}>
      <Text style={[wide ? s.sideText : s.bottomText, active(n.href) && { color: wide ? '#fff' : c.plum }]}>{wide ? n.label : n.short}</Text>
      {n.href === '/review' && toCheck > 0 ? <View style={s.badge}><Text style={s.badgeText}>{toCheck}</Text></View> : null}
      {n.href === '/support' && support > 0 ? <View style={s.badge}><Text style={s.badgeText}>{support}</Text></View> : null}
    </Pressable>
  ));

  if (wide) return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}>
      <SafeAreaView edges={['top', 'left', 'bottom']} style={s.sidebar}>
        <View style={s.brandRow}><View style={s.logoSmall}><Text style={s.logoSmallText}>B</Text></View><Text style={s.brand}>Babysitkinder Admin</Text></View>
        <View style={{ gap: 4, flex: 1 }}>{items}</View>
        <View style={s.liveSide}><View style={s.liveDot} /><Text style={s.liveSideText}>Live · updates by itself</Text></View>
        <Text style={s.who} numberOfLines={1}>{user?.email}</Text>
        <Pressable onPress={logOut} style={s.side}><Text style={s.sideText}>Sign out</Text></Pressable>
      </SafeAreaView>
      <View style={{ flex: 1 }}><Slot /></View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: c.plum }}>
        <View style={s.topBar}>
          <View style={s.brandRow}><View style={s.logoSmall}><Text style={s.logoSmallText}>B</Text></View><Text style={s.brand}>Admin</Text></View>
          <Pressable onPress={logOut} hitSlop={10}><Text style={[s.sideText, { fontSize: 14 }]}>Sign out</Text></Pressable>
        </View>
      </SafeAreaView>
      <View style={{ flex: 1 }}><Slot /></View>
      <SafeAreaView edges={['bottom']} style={s.bottomBar}><View style={{ flexDirection: 'row' }}>{items}</View></SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  info: { backgroundColor: c.tealSoft, borderRadius: 12, padding: 14, alignSelf: 'stretch' },
  center: { flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', padding: 20 },
  centerBox: { width: '100%', maxWidth: 380, gap: 14, backgroundColor: c.panel, borderRadius: 20, borderWidth: 1, borderColor: c.line, padding: 24 },
  logo: { width: 52, height: 52, borderRadius: 16, backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center' },
  logoText: { fontFamily: f.heavy, fontSize: 28, color: c.plum },
  sidebar: { width: 232, backgroundColor: c.plum, padding: 14, gap: 18 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingTop: 6 },
  logoSmall: { width: 30, height: 30, borderRadius: 9, backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center' },
  logoSmallText: { fontFamily: f.heavy, fontSize: 17, color: c.plum },
  brand: { fontFamily: f.bold, fontSize: 16, color: '#fff' },
  side: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 11, borderRadius: 10 },
  sideOn: { backgroundColor: c.plum2, borderLeftWidth: 3, borderLeftColor: c.gold, paddingLeft: 9 },
  sideText: { fontFamily: f.semi, fontSize: 15, color: '#c4d6cc' },
  liveSide: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#7fd1a4' },
  liveSideText: { fontFamily: f.medium, fontSize: 12, color: '#c4d6cc' },
  who: { fontFamily: f.regular, fontSize: 12, color: '#93ab9e', paddingHorizontal: 12 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  bottomBar: { backgroundColor: c.panel, borderTopWidth: 1, borderTopColor: c.line },
  bottom: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, gap: 3 },
  bottomOn: { borderTopWidth: 3, borderTopColor: c.gold, marginTop: -1 },
  bottomText: { fontFamily: f.semi, fontSize: 12, color: c.muted },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.coral, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: f.bold, fontSize: 12, color: '#fff' },
});
