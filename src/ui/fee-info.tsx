/** Explains the $3/hour transaction fee to babysitters (and parents) when they sign up. */
import { Text, View } from 'react-native';

import { APP_FEE_PER_HOUR_CENTS, dollars, FREE_BOOKINGS } from '@/lib/format';

import { colors, fonts, radius } from './theme';

export function FeeInfo({ who }: { who: 'you' | 'her' }) {
  const fee = dollars(APP_FEE_PER_HOUR_CENTS);
  const pay = who === 'you' ? 'your pay' : 'her pay';
  const gets = who === 'you' ? 'you get' : 'she gets';
  return (
    <View style={{ backgroundColor: colors.goldSoft, borderRadius: radius.md, borderWidth: 1, borderColor: '#eadbb4', padding: 14, gap: 6 }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.text }}>About the {fee}/hour transaction fee</Text>
      <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text }}>
        Every booked hour has a {fee} transaction fee. It covers card processing and sending the pay to the bank.
      </Text>
      <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text }}>
        The family who books decides who pays it, and each job offer shows which one:
      </Text>
      <Text style={{ fontFamily: fonts.semi, fontSize: 15, lineHeight: 22, color: colors.text }}>
        • <Text style={{ fontFamily: fonts.bold }}>Family added it on top:</Text> {gets} the full pay.{'\n'}
        • <Text style={{ fontFamily: fonts.bold }}>Taken out of the pay:</Text> {fee} an hour comes off {pay}.
      </Text>
      {FREE_BOOKINGS > 0 ? (
        <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted }}>
          A family’s first {FREE_BOOKINGS} bookings have no transaction fee at all.
        </Text>
      ) : null}
    </View>
  );
}
