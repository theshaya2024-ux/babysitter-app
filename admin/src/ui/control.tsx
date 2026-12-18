/** The business control center on the Overview page: every key number, and what needs attention now. */
import { router } from 'expo-router';
import { collection, doc, getCountFromServer, getDoc, query, where, Query } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { db } from '@/lib/firebase';
import { count, money } from '@/lib/format';
import { Grid, Panel, Stat } from './kit';
import { c, f } from './theme';

type N = Record<string, number>;
const jobs = collection(db, 'jobs');
const QUERIES: Record<string, () => Query> = {
  families: () => collection(db, 'families'),
  sitters: () => collection(db, 'sitters'),
  famPending: () => query(collection(db, 'families'), where('status', '==', 'pending')),
  sitPending: () => query(collection(db, 'sitters'), where('status', '==', 'pending')),
  famInfo: () => query(collection(db, 'families'), where('status', '==', 'needs_info')),
  sitInfo: () => query(collection(db, 'sitters'), where('status', '==', 'needs_info')),
  famOk: () => query(collection(db, 'families'), where('status', '==', 'verified')),
  sitOk: () => query(collection(db, 'sitters'), where('status', '==', 'approved')),
  famSusp: () => query(collection(db, 'families'), where('status', '==', 'suspended')),
  sitSusp: () => query(collection(db, 'sitters'), where('status', '==', 'suspended')),
  active: () => query(jobs, where('status', 'in', ['open', 'accepted', 'arrived'])),
  completed: () => query(jobs, where('status', '==', 'completed')),
  cancelled: () => query(jobs, where('status', '==', 'cancelled')),
  expired: () => query(jobs, where('status', '==', 'expired')),
  payFail: () => query(jobs, where('payment.status', 'in', ['hold_failed', 'capture_failed'])),
  payoutFail: () => query(jobs, where('payout.error', '!=', null)),
  textSent: () => query(collection(db, 'outbox'), where('status', '==', 'sent'), where('to.channel', '==', 'text')),
  callSent: () => query(collection(db, 'outbox'), where('status', '==', 'sent'), where('to.channel', '==', 'call')),
  msgFailed: () => query(collection(db, 'outbox'), where('status', '==', 'failed')),
  msgWaiting: () => query(collection(db, 'outbox'), where('status', 'in', ['queued', 'not_configured'])),
  tickets: () => query(collection(db, 'tickets'), where('restricted', '==', false), where('status', 'in', ['open', 'in_progress'])),
  safety: () => query(collection(db, 'tickets'), where('restricted', '==', true), where('status', 'in', ['open', 'in_progress'])),
  reported: () => query(collection(db, 'reviews'), where('status', '==', 'reported')),
};

export function useControlNumbers(tick: number): { n: N; money: { gross: number; fee: number } } {
  const [n, setN] = useState<N>({});
  const [m, setM] = useState({ gross: 0, fee: 0 });
  useEffect(() => {
    let live = true;
    Promise.all(Object.entries(QUERIES).map(async ([k, q]) => {
      try { return [k, (await getCountFromServer(q())).data().count] as const; } catch { return [k, 0] as const; } // e.g. staff can't count safety reports
    })).then((r) => { if (live) setN(Object.fromEntries(r)); });
    getDoc(doc(db, 'stats', 'all')).then((d) => { if (live) setM({ gross: d.data()?.grossCents ?? 0, fee: d.data()?.feeCents ?? 0 }); }).catch(() => undefined);
    return () => { live = false; };
  }, [tick]);
  return { n, money: m };
}

export function ControlCenter({ tick }: { tick: number }) {
  const { n, money: m } = useControlNumbers(tick);
  const v = (k: string) => n[k] ?? 0;
  const attention = [
    { n: v('famPending') + v('sitPending'), text: 'accounts waiting for an ID check', href: '/review', tone: c.sun },
    { n: v('safety'), text: 'open safety reports (urgent)', href: '/support', tone: c.bad },
    { n: v('tickets'), text: 'open support requests', href: '/support', tone: c.sun },
    { n: v('payFail') + v('payoutFail'), text: 'payment problems', href: '/review', tone: c.bad },
    { n: v('msgFailed'), text: 'texts or calls that failed', href: '/messages', tone: c.coral },
    { n: v('reported'), text: 'reported reviews', href: '/more', tone: c.coral },
  ].filter((a) => a.n > 0);
  return (
    <>
      <Panel title="Needs attention">
        {attention.length === 0 ? <Text style={s.calm}>✓ All caught up. Nothing needs you right now.</Text> : attention.map((a) => (
          <Pressable key={a.text} accessibilityRole="link" onPress={() => router.navigate(a.href as never)} style={({ pressed }) => [s.todo, pressed && { opacity: 0.8 }]}>
            <View style={[s.todoNum, { backgroundColor: a.tone }]}><Text style={s.todoNumText}>{count(a.n)}</Text></View>
            <Text style={s.todoText}>{a.text}</Text>
            <Text style={s.chev}>›</Text>
          </Pressable>
        ))}
      </Panel>
      <Text style={s.group}>PEOPLE</Text>
      <Grid>
        <Stat accent={c.plum} label="Registered families" value={count(v('families'))} sub={`${count(v('famOk'))} approved`} />
        <Stat accent={c.teal} label="Registered babysitters" value={count(v('sitters'))} sub={`${count(v('sitOk'))} approved`} />
        <Stat accent={c.sun} label="Pending ID checks" value={count(v('famPending') + v('sitPending'))} sub={`${count(v('famInfo') + v('sitInfo'))} waiting for more info`} color={c.sunInk} />
        <Stat accent={c.tealDeep} label="Approved accounts" value={count(v('famOk') + v('sitOk'))} sub={`${count(v('famOk'))} families · ${count(v('sitOk'))} babysitters`} />
        <Stat accent={c.bad} label="Suspended accounts" value={count(v('famSusp') + v('sitSusp'))} sub={`${count(v('famSusp'))} families · ${count(v('sitSusp'))} babysitters`} color={v('famSusp') + v('sitSusp') ? c.bad : c.ink} />
      </Grid>
      <Text style={s.group}>BOOKINGS</Text>
      <Grid>
        <Stat accent={c.sun} label="Active bookings" value={count(v('active'))} sub="looking, booked or in progress" />
        <Stat accent={c.teal} label="Completed bookings" value={count(v('completed'))} sub="all time" />
        <Stat accent={c.coral} label="Cancelled bookings" value={count(v('cancelled'))} sub={`${count(v('expired'))} more where nobody was free`} />
      </Grid>
      <Text style={s.group}>MONEY</Text>
      <Grid>
        <Stat accent={c.gold} label="Total platform revenue" value={money(m.gross)} sub="paid by families, all time" />
        <Stat accent={c.coral} label="Transaction fees collected" value={money(m.fee)} sub="your income, all time" color={c.coral} />
        <Stat accent={c.bad} label="Payment failures" value={count(v('payFail') + v('payoutFail'))} sub={`${count(v('payFail'))} card · ${count(v('payoutFail'))} payout`} color={v('payFail') + v('payoutFail') ? c.bad : c.ink} />
      </Grid>
      <Text style={s.group}>TEXTS AND PHONE CALLS</Text>
      <Grid>
        <Stat accent={c.teal} label="Texts delivered" value={count(v('textSent'))} sub="sent to the phone company" />
        <Stat accent={c.plum2} label="Phone calls placed" value={count(v('callSent'))} sub="sent to the phone company" />
        <Stat accent={c.bad} label="Failed" value={count(v('msgFailed'))} sub="tap Texts & calls to resend" color={v('msgFailed') ? c.bad : c.ink} />
        <Stat accent={c.sun} label="Waiting" value={count(v('msgWaiting'))} sub="phone company not connected yet" />
      </Grid>
    </>
  );
}

const s = StyleSheet.create({
  group: { fontFamily: f.bold, fontSize: 12, letterSpacing: 1.2, color: c.muted, marginTop: 4 },
  calm: { fontFamily: f.semi, fontSize: 15, color: c.tealDeep },
  todo: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.soft },
  todoNum: { minWidth: 34, height: 28, borderRadius: 14, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  todoNumText: { fontFamily: f.heavy, fontSize: 14, color: '#fff' },
  todoText: { flex: 1, fontFamily: f.semi, fontSize: 15, color: c.ink },
  chev: { fontSize: 22, color: c.muted },
});
