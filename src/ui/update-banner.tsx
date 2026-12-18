/**
 * On the website: notices when a newer version was put online (for example while the page stayed open
 * on a phone) and offers a one-tap update. Checks every 5 minutes and whenever the page comes back.
 */
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from './theme';

const ENTRY = /\/_expo\/static\/js\/web\/entry-[\w-]+\.js/;

export function UpdateBanner() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const mine = [...document.scripts].map((s) => s.src).find((src) => ENTRY.test(src));
    if (!mine) return; // e.g. the development server
    const check = async () => {
      try {
        const html = await (await fetch('/', { cache: 'no-store' })).text();
        const now = html.match(ENTRY)?.[0];
        if (now && !mine.endsWith(now)) setReady(true);
      } catch { /* offline: try again later */ }
    };
    const timer = setInterval(check, 5 * 60_000);
    const back = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', back); };
  }, []);
  if (!ready) return null;
  return (
    <View style={s.wrap} pointerEvents="box-none">
      <View style={s.bar} accessibilityRole="alert">
        <Text style={s.text}>✨ A new version of Babysitkinder.com is ready.</Text>
        <Pressable accessibilityRole="button" onPress={() => window.location.reload()} style={({ pressed }) => [s.btn, pressed && { opacity: 0.8 }]}>
          <Text style={s.btnText}>Update</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 16, alignItems: 'center', paddingHorizontal: 16, zIndex: 50 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.primaryDeep, borderRadius: 16, paddingVertical: 10, paddingLeft: 16, paddingRight: 10, maxWidth: 520, width: '100%', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  text: { flex: 1, color: '#fff', fontFamily: fonts.semi, fontSize: 14, lineHeight: 19 },
  btn: { backgroundColor: colors.gold, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  btnText: { color: colors.primaryDeep, fontFamily: fonts.bold, fontSize: 14 },
});
