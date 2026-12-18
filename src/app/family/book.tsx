import { router } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { db, functions } from '@/lib/firebase';
import { AGE_GROUPS, Ages, APP_FEE_PER_HOUR_CENTS, dateLabel, dollars, FeeMode, kidsLabel, nextDays, quote, startTimes, timeLabel } from '@/lib/format';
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
  const [ages, setAges] = useState<Ages>({});
  const kids = AGE_GROUPS.reduce((n, g) => n + (ages[g.key] ?? 0), 0);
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
      setFreeUsed((f?.freeBookingsUsed ?? 0) - (f?.bonusFreeBookings ?? 0)); // invite rewards = extra bookings with no fee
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
    if (kids < 1) { setError('Tap + next to each child’s age (step 5).'); return; }
    setBusy(true); setError(null);
    try {
      const res = await httpsCallable<object, { jobId: string; offersSent: number }>(functions, 'createJob')({
        date, startTime: start, hours, kids, ages, rateCents: rate * 100, feeMode, notes: notes.trim(),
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

      <Step n={3} of={7} title="Choose a start time" done note={isToday(date) ? 'Times that already passed can’t be picked.' : undefined}>
        <TimePicker times={times} value={start} onChange={setStart} ok={(t) => timeOk(date, t)} />
      </Step>

      <Step n={4} of={7} title="How many hours" done note={`Ends at ${endText}.`}>
        <Stepper label="How many hours" value={hours} onChange={setHours} min={1} max={12} step={0.5} format={(v) => `${v} h`} />
      </Step>

      <Step n={5} of={7} title="Children and their ages" done={kids > 0} note="Tap + once for each child, in the right age.">
        <View style={st.ages}>
          {AGE_GROUPS.map((g, i) => {
            const n = ages[g.key] ?? 0;
            const set = (v: number) => setAges((a) => ({ ...a, [g.key]: v }));
            return (
              <View key={g.key} style={[st.ageRow, i > 0 && st.ageRowLine]}>
                <View style={{ flex: 1 }}>
                  <Text style={st.ageLabel}>{g.label}</Text>
                  <Text style={st.ageNote}>{g.note}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`One less child ${g.label}`} disabled={n === 0} onPress={() => set(n - 1)}
                  style={({ pressed }) => [st.ageBtn, n === 0 && { opacity: 0.35 }, pressed && st.slotPressed]}>
                  <Text style={st.ageBtnText}>−</Text>
                </Pressable>
                <Text style={[st.ageCount, n > 0 && { color: colors.primaryDeep }]}>{n}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`One more child ${g.label}`} disabled={kids >= 12} onPress={() => set(n + 1)}
                  style={({ pressed }) => [st.ageBtn, st.ageBtnPlus, kids >= 12 && { opacity: 0.35 }, pressed && st.slotPressed]}>
                  <Text style={[st.ageBtnText, { color: '#fff' }]}>+</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
        <Text style={st.picked}>{kids ? <>Total: <Text style={{ fontFamily: fonts.bold, color: colors.primaryDeep }}>{kidsLabel(kids, ages)}</Text></> : 'No children added yet.'}</Text>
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
            <Text style={st.sumSub}>{hoursText} · {kids ? kidsLabel(kids, ages) : 'no children added yet'}</Text>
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

/** The next two weeks as day cards, starting today (one row per week). Days with no times left can't be tapped. */
function Calendar({ days, value, onChange, enabled }: {
  days: { value: string; label: string }[]; value: string; onChange: (v: string) => void; enabled: (iso: string) => boolean;
}) {
  const weeks = [days.slice(0, 7), days.slice(7, 14)];
  return (
    <View style={{ gap: 10 }}>
      {weeks.map((w, wi) => (
        <View key={wi} style={{ gap: 6 }}>
          <Text style={st.groupTitle}>{wi === 0 ? 'This week' : 'Next week'}</Text>
          <View style={st.dayRow}>
            {w.map((d, i) => {
              const dt = new Date(d.value + 'T12:00');
              const on = d.value === value;
              const ok = enabled(d.value);
              const today = wi === 0 && i === 0;
              return (
                <Pressable key={d.value} accessibilityRole="button" accessibilityLabel={dateLabel(d.value)} accessibilityState={{ selected: on, disabled: !ok }}
                  disabled={!ok} onPress={() => onChange(d.value)}
                  style={({ pressed }) => [st.dayCard, on && st.dayOn, !ok && { opacity: 0.35 }, pressed && ok && !on && st.slotPressed]}>
                  <Text style={[st.dayTag, on && { color: colors.gold }]}>{WEEK[dt.getDay()]}</Text>
                  <Text style={[st.dayNum, on && { color: '#fff' }]}>{dt.getDate()}</Text>
                  {today
                    ? <View style={[st.todayDot, on && { backgroundColor: colors.gold }]} accessibilityLabel="today" />
                    : <Text numberOfLines={1} style={[st.dayMonth, on && { color: 'rgba(255,255,255,0.8)' }]}>{MONTHS[dt.getMonth()].slice(0, 3)}</Text>}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <Text style={st.picked}><Text style={{ color: colors.honeyDeep }}>●</Text> = today · Selected: <Text style={{ fontFamily: fonts.bold, color: colors.primaryDeep }}>{dateLabel(value)}</Text></Text>
    </View>
  );
}

const PARTS = [
  { key: 'morning', title: 'Morning', hours: '8 – 12', from: 0, to: 12 * 60 },
  { key: 'afternoon', title: 'Afternoon', hours: '12 – 5', from: 12 * 60, to: 17 * 60 },
  { key: 'evening', title: 'Evening', hours: '5 – 12', from: 17 * 60, to: 24 * 60 },
] as const;

/** First choose morning, afternoon or evening; then only those few times show. */
function TimePicker({ times, value, onChange, ok }: {
  times: { value: string; label: string }[]; value: string; onChange: (v: string) => void; ok: (t: string) => boolean;
}) {
  const partOf = (t: string) => PARTS.find((p) => mins(t) >= p.from && mins(t) < p.to)!.key;
  const [part, setPart] = useState<string>(partOf(value));
  const p = PARTS.find((x) => x.key === part)!;
  const list = times.filter((t) => mins(t.value) >= p.from && mins(t.value) < p.to);
  return (
    <View style={{ gap: 12 }}>
      <View style={st.parts} accessibilityRole="tablist">
        {PARTS.map((x) => {
          const on = x.key === part;
          const any = times.some((t) => mins(t.value) >= x.from && mins(t.value) < x.to && ok(t.value));
          return (
            <Pressable key={x.key} accessibilityRole="tab" accessibilityLabel={x.title} accessibilityState={{ selected: on, disabled: !any }} disabled={!any}
              onPress={() => setPart(x.key)} style={({ pressed }) => [st.part, on && st.partOn, !any && { opacity: 0.35 }, pressed && !on && st.slotPressed]}>
              <Text style={[st.partText, on && { color: '#fff' }]}>{x.title}</Text>
              <Text style={[st.partHours, on && { color: colors.gold }]}>{x.hours}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={st.slots}>
        {list.map((t) => {
          const can = ok(t.value);
          const on = t.value === value;
          return (
            <View key={t.value} style={st.slotCell}>
              <Pressable accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: on, disabled: !can }}
                disabled={!can} onPress={() => onChange(t.value)}
                style={({ pressed }) => [st.slot, on && st.slotOn, !can && st.slotOff, pressed && can && !on && st.slotPressed]}>
                <Text style={[st.slotText, on && { color: '#fff' }, !can && { color: colors.faint }]}>{t.label.replace(' AM', '').replace(' PM', '')}</Text>
                <Text style={[st.slotAmPm, on && { color: 'rgba(255,255,255,0.8)' }, !can && { color: colors.faint }]}>{t.label.endsWith('AM') ? 'AM' : 'PM'}</Text>
              </Pressable>
            </View>
          );
        })}
      </View>
      <Text style={st.picked}>Starts at <Text style={{ fontFamily: fonts.bold, color: colors.primaryDeep }}>{timeLabel(value)}</Text></Text>
    </View>
  );
}

const st = StyleSheet.create({
  how: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  howIcon: { fontSize: 18, color: colors.honeyDeep, marginTop: 1 },
  howText: { flex: 1, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
  dayRow: { flexDirection: 'row', gap: 6 },
  dayCard: { flex: 1, minWidth: 0, paddingVertical: 8, borderRadius: radius.md, alignItems: 'center', backgroundColor: colors.panelAlt, borderWidth: 1, borderColor: colors.line },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayTag: { fontFamily: fonts.bold, fontSize: 11, color: colors.honeyDeep },
  dayNum: { fontFamily: fonts.display, fontSize: 20, lineHeight: 26, color: colors.text },
  dayMonth: { fontFamily: fonts.semi, fontSize: 10, color: colors.muted },
  todayDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.honeyDeep, marginVertical: 4 },
  picked: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  groupTitle: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted },
  parts: { flexDirection: 'row', gap: 8 },
  part: { flex: 1, paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panelAlt, alignItems: 'center', gap: 2 },
  partOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  partHours: { fontFamily: fonts.semi, fontSize: 12, color: colors.muted },
  partText: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
  slots: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  slotCell: { width: '25%', padding: 4 },
  slot: { paddingVertical: 8, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panelAlt, alignItems: 'center' },
  slotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotOff: { backgroundColor: colors.bg, borderStyle: 'dashed' },
  slotPressed: { borderColor: colors.gold },
  slotText: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  slotAmPm: { fontFamily: fonts.semi, fontSize: 11, color: colors.muted },
  ages: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panelAlt, paddingHorizontal: space.md },
  ageRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  ageRowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  ageLabel: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  ageNote: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  ageBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel },
  ageBtnPlus: { backgroundColor: colors.primary, borderColor: colors.primary },
  ageBtnText: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 22, color: colors.text },
  ageCount: { width: 26, textAlign: 'center', fontFamily: fonts.display, fontSize: 20, color: colors.faint },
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
