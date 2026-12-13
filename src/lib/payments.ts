import { useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { Linking, Platform } from 'react-native';

import { functions } from './firebase';

/**
 * Card and bank set-up happen on Stripe's own secure pages. We never see card or bank numbers.
 * The server answers either { done: true } (test mode) or { url } (open Stripe's page).
 */
export async function openStripeStep(name: 'startCardSetup' | 'startPayoutSetup'): Promise<boolean> {
  const res = await httpsCallable<object, { done?: boolean; url?: string }>(functions, name)({});
  if (res.data.done) return true;
  if (res.data.url) {
    if (Platform.OS === 'web') window.location.assign(res.data.url);
    else await Linking.openURL(res.data.url);
  }
  return false;
}

export const PAYMENT_TEXT: Record<string, string> = {
  scheduled: 'Your card will be held 6 days before the job',
  held: 'Held on your card. Not charged yet',
  hold_failed: 'Your card didn’t go through. Please update it',
  capturing: 'Charging…',
  captured: 'Paid',
  capture_failed: 'Payment problem. We’re looking into it',
  released: 'Hold released. Nothing charged',
};

/** The current time, refreshed every minute (so "Job done" appears once the job starts). */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
