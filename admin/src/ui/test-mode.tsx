/** The TEST MODE switch: no IDs, no card, no bank and no real money while it is on. */
import { doc, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useState } from 'react';

import { db, functions } from '@/lib/firebase';
import { errorText } from '@/lib/session';
import { Btn, ErrorText, Panel, Pill, Row, Txt } from '@/ui/kit';

export function TestModeSwitch() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => onSnapshot(doc(db, 'config', 'app'), (s) => setOn(s.data()?.testMode === true), () => setOn(false)), []);

  async function flip() {
    setBusy(true); setError(null);
    try { await httpsCallable(functions, 'adminSetTestMode')({ on: !on }); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Panel title="Test mode" right={on === null ? null : <Pill text={on ? 'ON' : 'Off'} tone={on ? 'warn' : 'muted'} />}>
      <Txt muted size={14}>
        {on
          ? 'ON: people can try the app without IDs, a card or a bank. No real money is charged or paid. Families can book right away; you still approve babysitters.'
          : 'Off: the normal app. Families need both IDs, approval and a card; babysitters 18+ need a photo ID; pay goes to their bank.'}
      </Txt>
      <ErrorText text={error} />
      <Row style={{ justifyContent: 'flex-start' }}>
        <Btn small kind={on ? 'ok' : 'ghost'} title={on ? 'Turn test mode off' : 'Turn test mode on'} onPress={flip} busy={busy} />
      </Row>
    </Panel>
  );
}

/** For testing: delete every booking and set the dashboard numbers back to zero. Accounts stay. */
export function ClearBookings({ onDone }: { onDone: () => void }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function clear() {
    setBusy(true); setError(null); setInfo(null);
    try {
      const r = await httpsCallable<object, { jobs: number }>(functions, 'adminClearBookings')({ confirm: 'CLEAR' });
      setInfo(`Cleared ${r.data.jobs} ${r.data.jobs === 1 ? 'booking' : 'bookings'}. The numbers start from zero again.`);
      setAsk(false); onDone();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Panel title="Start fresh">
      <Txt muted size={14}>Deletes all bookings, job offers and texts, and sets the dashboard numbers back to zero. Card holds are released. Accounts stay. Use this only while testing, before real families book.</Txt>
      <ErrorText text={error} />
      {info ? <Txt bold size={14}>✓ {info}</Txt> : null}
      <Row style={{ justifyContent: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
        {ask ? (
          <>
            <Txt bold size={14}>Delete ALL bookings? This can’t be undone.</Txt>
            <Btn small kind="danger" title="Yes, clear everything" onPress={clear} busy={busy} />
            <Btn small kind="ghost" title="No" onPress={() => setAsk(false)} />
          </>
        ) : <Btn small kind="ghost" title="Clear test bookings" onPress={() => { setAsk(true); setInfo(null); }} />}
      </Row>
    </Panel>
  );
}
