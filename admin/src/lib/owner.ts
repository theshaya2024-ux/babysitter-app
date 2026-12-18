import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';

import { functions } from './firebase';

/** Is this admin an owner (sees safety reports) or staff? null while checking. */
export function useIsOwner(): boolean | null {
  const [owner, setOwner] = useState<boolean | null>(null);
  useEffect(() => {
    httpsCallable<object, { owner: boolean }>(functions, 'adminWhoAmI')({}).then((r) => setOwner(r.data.owner)).catch(() => setOwner(false));
  }, []);
  return owner;
}
