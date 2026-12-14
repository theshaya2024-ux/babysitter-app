import { router } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { APP_FEE_PER_HOUR_CENTS, dateLabel, dollars, FeeMode, nextDays, quote, startTimes, timeLabel } from '@/lib/format';
import { useTestMode } from '@/lib/config';
import { errorText, useSession } from '@/lib/session';
import { Button, Card, Choice, ErrorText, Field, Loading, MoneyLine, P, Screen, Stepper } from '@/ui/kit';
import { Step } from '@/ui/steps';
import { TestBanner } from '@/ui/test-banner';
import { colors, fonts, radius, space } from '@/ui/theme';

const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Minutes since midnight for "HH:MM". */
const mins = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/**
 * Booking form, in clear steps with a calendar.
 * The price shown is a preview made with the same rules as the server; the server
 * works out the real price again when you confirm, and the booking page shows that one.
 */
export default function Book() {
  const { user } = useSession();
  const test = useTestMode();
  const days = useMemo(() => nextDays(14), []);
  const times = useMemo(() => startTimes(), []);
  const [pickedDate, setDate] = useState(days[0].value);
  const [pickedStart, setStart] = useState('19:00');
  const [hours, setHours] = useState(4);
  const [kids, setKids] = useState(2);
  const [rate, setRate] = useState(15);
  const [feeMode, setFeeMode] = useState<FeeMode>('on_top');
  const [notes, setNotes] = useState('');
  const [freeUsed, setFreeUsed] = useState(0);
  const [verified, setReady] = useState<boolean | null>(null);
  const ready = verified === null ? null : test || verified;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'families', user.uid)).then((s) => {
      const f = s.data();
      setFreeUsed(f?.freeBookingsUsed ?? 0);
      setReady(f?.status === 'verified' && Boolean(f?.card));
    }).catch(() => setReady(false));
  }, [user]);

  // Times that have already passed today can't be picked (the server refuses them too).
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const isToday = (iso: string) => iso === days[0].value;
  const timeOk = (iso: string, t: string) => !isToday(iso) || mins(t) > nowMins + 15;
  const dayOk = (iso: string) => times.some((t) => timeOk(iso, t.value));

  // If the chosen date/time is no longer available (time passed), use the next one that works.
  const date = dayOk(pickedDate) ? pickedDate : days.find((d) => dayOk(d.value))!.value;
  const start = timeOk(date, pickedStart) ? pickedStart : times.find((t) => timeOk(date, t.value))!.value;

  const q = quote({ rateCents: rate * 100, hours, feeMode, freeBookingsUsed: freeUsed });
  const fee = dollars(APP_FEE_PER_HOUR_CENTS);
  const endM = mins(start) + hours * 60;
  const endHHMM = `${String(Math.floor(endM / 60) % 24).padStart(2, '0')}:${String(endM % 60).padStart(2, '0')}`;
  const endText = `${timeLabel(endHHMM)}${endM >= 24 * 60 ? ' (next day)' : ''}`;
  const hoursText = `${hours} ${hours === 1 ? 'hour' : 'hours'}`;

  async function submit() {
    if (!timeOk(date, start)) { setError('That start time has passed. Please pick a later time.'); return; }
    setBusy(true); setError(null);
    try {
      const res = await httpsCallable<object, { jobId: string; offersSent: number }>(functions, 'createJob')({
        date, startTime: start, hours, kids, rateCents: rate * 100, feeMode, notes: notes.trim(),
      });
      router.replace({ pathname: '/family/job/[id]', params: { id: res.data.jobId } });
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  if (ready === null) return <Screen title="Book a Babysitter"><Loading /></Screen>;
  if (!ready) {
    return (
      <Screen title="Book a Babysitter">
        <Card tone="lamp" accent="gold"><P>Before your first booking, add both IDs and a card, and wait for approval. Your home page shows what’s left.</P></Card>
        <Button title="Back to my home page" onPress={() => router.replace('/family')} />
      </Screen>
    );
  }

  const groups = [
    { title: 'Morning', from: 0, to: 12 * 60 },
    { title: 'Afternoon', from: 12 * 60, to: 17 * 60 },
    { title: 'Evening and night', from: 17 * 60, to: 24 * 60 },
  ];

  return (
    <Screen title="Book a Babysitter" subtitle="A few taps. You review everything before you confirm.">
      <Step n={1} of={7} title="Babysitter" done note="How we find her.">
        <View style={st.how}>
          <Text style={st.howIcon}>✦</Text>
          <Text style={st.howText}>We offer your job to approved babysitters who live within walking distance and are free that day. The first one to accept is booked, and you get her name right away.</Text>
        </View>
      </Step>

      <Step n={2} of={7} title="Choose a date" done>
        <Calendar days={days} value={date} onChange={setDate} enabled={dayOk} />
      </Step>

      <Step n={3} of={7} title="Choose a start time" done note={isToday(date) ? 'Times that already passed are greyed out.' : undefined}>
        {groups.map((g) => {
          const list = times.filter((t) => mins(t.value) >= g.from && mins(t.value) < g.to);
          if (!list.length) return null;
          return (
            <View key={g.title} style={{ gap: 8 }}>
              <Text style={st.groupTitle}>{g.title}</Text>
              <View style={st.slots}>
                {list.map((t) => {
                  const ok = timeOk(date, t.value);
                  const on = t.value === start;
                  return (
                    <Pressable key={t.value} accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: on, disabled: !ok }}
                      disabled={!ok} onPress={() => setStart(t.value)}
                      style={({ pressed }) => [st.slot, on && st.slotOn, !ok && st.slotOff, pressed && ok && !on && st.slotPressed]}>
                      <Text style={[st.slotText, on && { color: '#fff' }, !ok && { color: colors.faint, textDecorationLine: 'line-through' }]}>{t.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
      </Step>

      <Step n={4} of={7} title="How many hours" done note={`Ends at ${endText}.`}>
        <Stepper label="How many hours" value={hours} onChange={setHours} min={1} max={12} step={0.5} format={(v) => `${v} h`} />
      </Step>

      <Step n={5} of={7} title="Number of children" done>
        <Stepper label="Children" value={kids} onChange={setKids} min={1} max={12} />
      </Step>

      <Step n={6} of={7} title="Pay and notes" done>
        <Stepper label="Pay per hour" value={rate} onChange={setRate} min={10} max={50} format={(v) => `$${v}`} />
        <Choice<FeeMode> label={`Transaction fee (${fee} an hour, for card processing and payouts)`} value={feeMode} onChange={setFeeMode} options={[
          { value: 'on_top', label: `I pay it on top: she gets $${rate}` },
          { value: 'included', label: `Take it out of the $${rate}` },
        ]} />
        <Field label="Notes for the babysitter (optional)" placeholder="Bedtimes, allergies, buzzer…" value={notes} onChangeText={setNotes} multiline />
        <P muted>The exact address is only given to the babysitter who accepts.</P>
      </Step>

      <Step n={7} of={7} title="Review and confirm" last>
        <View style={st.sumHead}>
          <View style={st.sumDate}>
            <Text style={st.sumDateDay}>{WEEK[new Date(date + 'T12:00').getDay()]}</Text>
            <Text style={st.sumDateNum}>{Number(date.slice(8))}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={st.sumWhen}>{dateLabel(date)}</Text>
            <Text style={st.sumSub}>{timeLabel(start)} – {endText}</Text>
            <Text style={st.sumSub}>{hoursText} · {kids} {kids === 1 ? 'child' : 'children'}</Text>
          </View>
        </View>
        <View style={st.lines}>
          <MoneyLine label="Hourly rate" value={`${dollars(q.familyPerHourCents)} an hour`} />
          <MoneyLine label="Duration" value={hoursText} />
          <MoneyLine label="Babysitter gets" value={`${dollars(q.sitterPerHourCents)} × ${hours} = ${dollars(q.sitterTotalCents)}`} />
          <MoneyLine label="Transaction fee" value={q.isFreeBooking ? 'FREE (free booking)' : dollars(q.feeTotalCents)} />
          <View style={st.totalLine} />
          <MoneyLine label="Total" value={dollars(q.familyTotalCents)} strong />
        </View>
        <Text style={st.fine}>Our server checks this price again when you confirm. Your booking page then shows the final amount.</Text>
        {test ? <TestBanner text="This is a test booking. Nothing is held or charged on any card." /> : <Card tone="lamp">
          <P>{dollars(q.familyTotalCents)} will be held on your card{date > days[5].value ? ' 6 days before the job' : ''}. It is only charged after the babysitter and you both say the job is done (or 12 hours after it ends if nobody reports a problem). If you cancel or nobody is free, the hold is released.</P>
        </Card>}
        <ErrorText text={error} />
        <Button size="lg" title="Confirm booking" onPress={submit} busy={busy} />
      </Step>
    </Screen>
  );
}

/** A two-week calendar: weekday headings, then the days. Past or unavailable days can't be tapped. */
function Calendar({ days, value, onChange, enabled }: {
  days: { value: string; label: string }[]; value: string; onChange: (v: string) => void; enabled: (iso: string) => boolean;
}) {
  const first = new Date(days[0].value + 'T12:00');
  const lead = first.getDay(); // empty boxes before the first day
  const cells: ({ value: string; label: string } | null)[] = [...Array(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const months = [...new Set(days.map((d) => MONTHS[Number(d.value.slice(5, 7)) - 1]))].join(' – ');
  return (
    <View style={{ gap: 10 }}>
      <Text style={st.month}>{months} {days[0].value.slice(0, 4)}</Text>
      <View style={st.grid}>
        {WEEK.map((w) => <Text key={w} style={st.week}>{w}</Text>)}
        {cells.map((c, i) => {
          if (!c) return <View key={`e${i}`} style={st.cell} />;
          const on = c.value === value;
          const ok = enabled(c.value);
          const today = i === lead;
          return (
            <View key={c.value} style={st.cell}>
              <Pressable accessibilityRole="button" accessibilityLabel={c.label} accessibilityState={{ selected: on, disabled: !ok }}
                disabled={!ok} onPress={() => onChange(c.value)}
                style={({ pressed }) => [st.day, today && st.dayToday, on && st.dayOn, !ok && { opacity: 0.35 }, pressed && ok && !on && st.slotPressed]}>
                <Text style={[st.dayNum, on && { color: '#fff' }]}>{Number(c.value.slice(8))}</Text>
                {today ? <Text style={[st.dayTag, on && { color: colors.gold }]}>today</Text> : null}
              </Pressable>
            </View>
          );
        })}
      </View>
      <Text style={st.picked}>Selected: <Text style={{ fontFamily: fonts.bold, color: colors.primaryDeep }}>{dateLabel(value)}</Text></Text>
    </View>
  );
}

const st = StyleSheet.create({
  how: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  howIcon: { fontSize: 18, color: colors.honeyDeep, marginTop: 1 },
  howText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
  month: { fontFamily: fonts.display, fontSize: 18, color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  week: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: fonts.bold, fontSize: 12, color: colors.muted, paddingBottom: 6 },
  cell: { width: `${100 / 7}%`, padding: 3 },
  day: { aspectRatio: 1, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panelAlt, borderWidth: 1, borderColor: colors.line },
  dayToday: { borderColor: colors.gold },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayNum: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  dayTag: { fontFamily: fonts.semi, fontSize: 9, color: colors.honeyDeep, marginTop: -2 },
  picked: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  groupTitle: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: { minWidth: 92, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panelAlt, alignItems: 'center' },
  slotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotOff: { backgroundColor: colors.bg, borderStyle: 'dashed' },
  slotPressed: { borderColor: colors.gold },
  slotText: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
  sumHead: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  sumDate: { width: 58, height: 64, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  sumDateDay: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.gold },
  sumDateNum: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: '#fff' },
  sumWhen: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, color: colors.text },
  sumSub: { fontFamily: fonts.semi, fontSize: 15, color: colors.muted },
  lines: { backgroundColor: colors.panelAlt, borderRadius: radius.md, padding: space.md, gap: 6 },
  totalLine: { height: 1, backgroundColor: colors.line, marginVertical: 4 },
  fine: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
});
