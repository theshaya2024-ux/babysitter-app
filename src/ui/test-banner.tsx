/** A small notice shown while test mode is on. */
import { Text, View } from 'react-native';

import { colors, fonts, radius } from './theme';

export function TestBanner({ text }: { text?: string }) {
  return (
    <View style={{ backgroundColor: colors.infoSoft, borderRadius: radius.md, borderWidth: 1, borderColor: '#c9d9e6', padding: 12, gap: 2 }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.info }}>TEST MODE</Text>
      <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.text }}>
        {text ?? 'We’re testing the app. No IDs, card or bank needed, and no real money is charged or paid.'}
      </Text>
    </View>
  );
}
