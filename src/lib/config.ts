/** App switches set by the admin (saved in config/app). */
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';

import { db } from './firebase';

/**
 * True while TEST MODE is on: no IDs, no card and no bank are needed, and no real money moves.
 * The server checks the same switch, so this only changes what the screens show.
 */
export function useTestMode(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => onSnapshot(doc(db, 'config', 'app'), (s) => setOn(s.data()?.testMode === true), () => setOn(false)), []);
  return on;
}
