/** Overview: how many jobs came up, how many were taken, how much money came in. */
import { collection, doc, getCountFromServer, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { db } from '@/lib/firebase';
import { count, Counters, dayNum, money, shortDate, takeRate, todayNY } from '@/lib/format';
import { Btn, Grid, LivePill, Page, Panel, Row, Stat, Tabs, Txt } from '@/ui/kit';
import { ClearBookings, TestModeSwitch } from '@/ui/test-mode';
import { c, f } from '@/ui/theme';

type Period = 'today' | '7' | '30' | 'all';
type Day = Counters & { day: string; byArea?: Record<string, Counters> };
const KEYS: (keyof Counters)[] = ['posted', 'taken', 'completed', 'cancelled', 'expired', 'freeBookings', 'grossCents', 'feeCents', 'sitterCents'];

function sum(days: (Counters & { byArea?: Record<string, Counters> })[]) {
  const t: Counters = {};
  const areas: Record<string, Counters> = {};
  for (const d of days) {
    for (const k of KEYS) t[k] = (t[k] ?? 0) + (d[k] ?? 0);
    for (const [a, v] of Object.entries(d.byArea ?? {})) {
      areas[a] ??= {};
      for (const k of KEYS) areas[a][k] = (areas[a][k] ?? 0) + (v[k] ?? 0);
    }
  }
  return { t, areas };
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Overview() {
  const [period, setPeriod] = useState<Period>('30');
  const [days, setDays] = useState<Day[]>([]);
  const [all, setAll] = useState<Day | null>(null);
  const [live, setLive] = useState({ open: 0, onWay: 0, there: 0 });
  const [people, setPeople] = useState<Record<string, number>>({});
  const { width } = useWindowDimensions();
  const [tick, setTick] = useState(0); // bump to load everything again
  const [updated, setUpdated] = useState(new Date());
  // The people counts don't update live by themselves, so load them again every 30 seconds.
  useEffect(() => { const t = setInterval(() => { setTick((n) => n + 1); setUpdated(new Date()); }, 30_000); return () => clearInterval(t); }, []);

  useEffect(() => {
    const a = onSnapshot(query(collection(db, 'statsDays'), where('day', '>=', todayNY(-29)), orderBy('day')), (q) => setDays(q.docs.map((d) => d.data() as Day)));
    const b = onSnapshot(doc(db, 'stats', 'all'), (d) => setAll((d.data() as Day) ?? null));
    const lv = onSnapshot(query(collection(db, 'jobs'), where('status', 'in', ['open', 'accepted', 'arrived'])), (q) => {
      const st = q.docs.map((d) => d.data().status as string);
      setLive({ open: st.filter((x) => x === 'open').length, onWay: st.filter((x) => x === 'accepted').length, there: st.filter((x) => x === 'arrived').length });
    });
    const counts: [string, string, string?][] = [
      ['familiesVerified', 'families', 'verified'], ['familiesPending', 'families', 'pending'],
      ['girlsApproved', 'sitters', 'approved'], ['girlsPending', 'sitters', 'pending'], ['fathers', 'parents'],
    ];
    Promise.all(counts.map(async ([key, col, status]) => {
      const q = status ? query(collection(db, col), where('status', '==', status)) : collection(db, col);
      return [key, (await getCountFromServer(q)).data().count] as const;
    })).then((r) => setPeople(Object.fromEntries(r))).catch(() => {});
    return () => { a(); b(); lv(); };
  }, [tick]);

  const { t, areas } = useMemo(() => {
    if (period === 'all') return sum(all ? [all] : []);
    const from = todayNY(period === 'today' ? 0 : period === '7' ? -6 : -29);
    return sum(days.filter((d) => d.day >= from));
  }, [period, days, all]);

  const chartDays = width < 700 ? 14 : 30;
  const series = Array.from({ length: chartDays }, (_, i) => {
    const day = todayNY(i - chartDays + 1);
    const d = days.find((x) => x.day === day);
    return { day, posted: d?.posted ?? 0, taken: d?.taken ?? 0 };
  });
  const max = Math.max(1, ...series.map((x) => x.posted));
  const periodName = { today: 'today', '7': 'in the last 7 days', '30': 'in the last 30 days', all: 'since the start' }[period];

  return (
    <Page title="Overview" right={<Tabs value={period} onChange={setPeriod} options={[
      { value: 'today', label: 'Today' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: 'all', label: 'All time' },
    ]} />}>
      <View style={s.hello}>
        <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
          <Text style={s.helloSmall}>{new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
          <Text style={s.helloBig}>{greeting()} 👋</Text>
        </View>
        <Row style={{ gap: 10 }}>
          <LivePill text="Live · updates by itself" />
          <Txt muted size={13}>{updated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</Txt>
          <Btn small kind="ghost" title="↻ Refresh" onPress={() => { setTick((n) => n + 1); setUpdated(new Date()); }} />
        </Row>
      </View>
      <TestModeSwitch />
      <View style={s.lead}>
        <View style={s.leadRing} pointerEvents="none" />
        <Text style={s.leadEyebrow}>{periodName.toUpperCase()}</Text>
        <Text style={s.leadBig}><Text style={{ color: c.gold }}>{count(t.posted)}</Text> jobs came up</Text>
        <Text style={s.leadSmall}>{count(t.taken)} were taken ({takeRate(t)}%), {count(t.completed)} finished. Families paid {money(t.grossCents)}; your fees were {money(t.feeCents)}.</Text>
      </View>

      <Grid>
        <Stat accent={c.gold} label="Jobs came up" value={count(t.posted)} sub={`${count(t.freeBookings)} free bookings`} />
        <Stat accent={c.teal} label="Taken by a girl" value={count(t.taken)} sub={`${takeRate(t)}% of jobs`} color={c.tealDeep} />
        <Stat accent={c.plum2} label="Finished" value={count(t.completed)} sub={`${count((t.cancelled ?? 0))} cancelled · ${count(t.expired)} nobody free`} />
        <Stat accent={c.sun} label="Money in" value={money(t.grossCents)} sub="paid by families" />
        <Stat accent={c.coral} label="Your fees" value={money(t.feeCents)} sub="$3 an hour" color={c.coral} />
        <Stat accent={c.tealDeep} label="Paid to girls" value={money(t.sitterCents)} sub="to parents’ accounts" />
      </Grid>

      <Panel title={`Jobs per day, last ${chartDays} days`} right={<Row style={{ gap: 14 }}><Key color={c.line} text="Came up" /><Key color={c.teal} text="Taken" /></Row>}>
        <View style={s.chart}>
          {series.map((d, i) => (
            <View key={d.day} style={s.col} accessibilityLabel={`${shortDate(d.day)}: ${d.posted} came up, ${d.taken} taken`}>
              <Text style={s.colVal}>{d.posted || ''}</Text>
              <View style={[s.bar, { height: Math.max(2, (d.posted / max) * 150) }]}>
                <View style={[s.barTaken, { height: d.posted ? `${(d.taken / d.posted) * 100}%` : 0 }]} />
              </View>
              <Text style={s.colDay}>{i % (chartDays > 14 ? 3 : 2) === (chartDays - 1) % (chartDays > 14 ? 3 : 2) ? dayNum(d.day) : ''}</Text>
            </View>
          ))}
        </View>
      </Panel>

      <View style={s.two}>
        <Panel title="Right now" style={{ flex: 1, minWidth: 260 }}>
          <LiveRow color={c.sun} label="Looking for a babysitter" n={live.open} />
          <LiveRow color={c.teal} label="Girls on the way" n={live.onWay} />
          <LiveRow color={c.plum} label="Girls at a family now" n={live.there} />
        </Panel>
        <Panel title="People" style={{ flex: 1, minWidth: 260 }}>
          <LiveRow color={c.coral} label="Families approved" n={people.familiesVerified ?? 0} />
          <LiveRow color={c.sun} label="Families waiting for a check" n={people.familiesPending ?? 0} />
          <LiveRow color={c.teal} label="Girls approved" n={people.girlsApproved ?? 0} />
          <LiveRow color={c.sun} label="Girls waiting for approval" n={people.girlsPending ?? 0} />
          <LiveRow color={c.plum} label="Parents signed up" n={people.fathers ?? 0} />
        </Panel>
      </View>

      <Panel title={`By neighborhood, ${periodName}`}>
        <View style={s.tr}>
          <Text style={[s.th, { flex: 2 }]}>Area</Text><Text style={s.th}>Came up</Text><Text style={s.th}>Taken</Text><Text style={s.th}>Money in</Text>
        </View>
        {Object.entries(areas).sort((a, b) => (b[1].posted ?? 0) - (a[1].posted ?? 0)).map(([name, v]) => (
          <View key={name} style={s.tr}>
            <Text style={[s.td, { flex: 2, fontFamily: f.semi }]}>{name}</Text>
            <Text style={s.td}>{count(v.posted)}</Text>
            <Text style={s.td}>{count(v.taken)} <Text style={{ color: c.muted }}>({takeRate(v)}%)</Text></Text>
            <Text style={s.td}>{money(v.grossCents)}</Text>
          </View>
        ))}
        {Object.keys(areas).length === 0 ? <Txt muted>No jobs in this time.</Txt> : null}
      </Panel>
      <ClearBookings onDone={() => { setTick((n) => n + 1); setUpdated(new Date()); }} />
    </Page>
  );
}

function Key({ color, text }: { color: string; text: string }) {
  return <Row style={{ gap: 6 }}><View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: color }} /><Txt size={13} muted>{text}</Txt></Row>;
}
function LiveRow({ color, label, n }: { color: string; label: string; n: number }) {
  return (
    <Row style={{ flexWrap: 'nowrap' }}>
      <Row style={{ gap: 10, flexShrink: 1 }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} /><Txt>{label}</Txt></Row>
      <Text style={{ fontFamily: f.heavy, fontSize: 20, color: c.ink, fontVariant: ['tabular-nums'] }}>{count(n)}</Text>
    </Row>
  );
}

const s = StyleSheet.create({
  hello: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  helloSmall: { fontFamily: f.semi, fontSize: 13, color: c.muted, textTransform: 'uppercase', letterSpacing: 0.8 },
  helloBig: { fontFamily: f.heavy, fontSize: 22, color: c.ink, letterSpacing: -0.4 },
  lead: { backgroundColor: c.plum, borderRadius: 20, padding: 24, gap: 6, overflow: 'hidden' },
  leadRing: { position: 'absolute', right: -60, top: -80, width: 240, height: 240, borderRadius: 120, borderWidth: 1, borderColor: 'rgba(196,160,90,0.45)' },
  leadEyebrow: { fontFamily: f.bold, fontSize: 12, letterSpacing: 1.2, color: c.gold },
  leadBig: { fontFamily: f.heavy, fontSize: 28, color: '#fff', letterSpacing: -0.5 },
  leadSmall: { fontFamily: f.regular, fontSize: 16, lineHeight: 23, color: '#cfe0d6' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  col: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  colVal: { fontFamily: f.semi, fontSize: 11, color: c.muted, marginBottom: 2 },
  bar: { width: '100%', maxWidth: 26, backgroundColor: c.line, borderRadius: 5, justifyContent: 'flex-end', overflow: 'hidden' },
  barTaken: { width: '100%', backgroundColor: c.teal },
  colDay: { fontFamily: f.medium, fontSize: 11, color: c.muted, marginTop: 4, height: 14 },
  two: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  tr: { flexDirection: 'row', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: c.soft, gap: 8 },
  th: { flex: 1, fontFamily: f.semi, fontSize: 13, color: c.muted },
  td: { flex: 1, fontFamily: f.regular, fontSize: 15, color: c.ink, fontVariant: ['tabular-nums'] },
});
