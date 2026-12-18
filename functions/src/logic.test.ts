import { test } from "node:test";
import assert from "node:assert/strict";
import { quote, PriceError } from "./pricing";
import { findMatches, dayOfWeek, overlaps, partsOf, SitterForMatch } from "./matching";
import { walkingMinutes, NEIGHBORHOODS } from "./geo";
import { parseReply, normalizePhone, sign, keyMatches, offerMessage, kidsLabel } from "./gateway";
import { localToDate, timeLabel, dateLabel } from "./time";
import { statsDelta, takeRate } from "./stats";

test("no free bookings: the $3/hour fee applies from the very first booking", () => {
  const q0 = quote({ rateCents: 1500, hours: 4, feeMode: "on_top", freeBookingsUsed: 0 });
  assert.equal(q0.isFreeBooking, false);
  assert.equal(q0.familyTotalCents, 7200);
  assert.equal(q0.sitterTotalCents, 6000);
  assert.equal(q0.feeTotalCents, 1200);
});

test("fee on top: girl gets $15, family pays $18 an hour", () => {
  const q = quote({ rateCents: 1500, hours: 4, feeMode: "on_top", freeBookingsUsed: 5 });
  assert.equal(q.sitterPerHourCents, 1500);
  assert.equal(q.familyPerHourCents, 1800);
  assert.equal(q.sitterTotalCents, 6000);
  assert.equal(q.feeTotalCents, 1200);
  assert.equal(q.familyTotalCents, 7200);
});

test("fee included: family pays $15, girl gets $12 an hour", () => {
  const q = quote({ rateCents: 1500, hours: 4, feeMode: "included", freeBookingsUsed: 5 });
  assert.equal(q.sitterPerHourCents, 1200);
  assert.equal(q.familyTotalCents, 6000);
  assert.equal(q.sitterTotalCents, 4800);
  assert.equal(q.feeTotalCents, 1200);
});

test("half hours and bad input", () => {
  assert.equal(quote({ rateCents: 1500, hours: 3.5, feeMode: "on_top", freeBookingsUsed: 9 }).familyTotalCents, 6300);
  assert.throws(() => quote({ rateCents: 500, hours: 3, feeMode: "on_top", freeBookingsUsed: 0 }), PriceError);
  assert.throws(() => quote({ rateCents: 1500, hours: 3.3, feeMode: "on_top", freeBookingsUsed: 0 }), PriceError);
  assert.throws(() => quote({ rateCents: 1500, hours: 3, feeMode: "x" as never, freeBookingsUsed: 0 }), PriceError);
});

test("walking minutes are sensible", () => {
  // About 5 avenue blocks in Boro Park (~1 km) should be roughly 15 minutes.
  const m = walkingMinutes({ lat: 40.6339, lng: -73.9927 }, { lat: 40.6339 + 0.009, lng: -73.9927 });
  assert.ok(m >= 13 && m <= 18, `got ${m}`);
  assert.ok(walkingMinutes(NEIGHBORHOODS["Boro Park"], NEIGHBORHOODS.Williamsburg) > 60);
});

test("matching respects status, pay, days, distance and busy", () => {
  const home = { lat: 40.6339, lng: -73.9927 };
  const near = { lat: 40.6349, lng: -73.9927 }; // ~2 min
  const mid = { lat: 40.6339 + 0.008, lng: -73.9927 }; // ~13 min
  const base: SitterForMatch = { id: "a", parentId: "p", status: "approved", location: near, maxWalkMinutes: 10, minRateCents: 1200, days: [], channel: "text" };
  const sitters: SitterForMatch[] = [
    base,
    { ...base, id: "pending", status: "pending" },
    { ...base, id: "tooFar", location: mid, maxWalkMinutes: 10 },
    { ...base, id: "farOk", location: mid, maxWalkMinutes: 20 },
    { ...base, id: "tooExpensive", minRateCents: 2000 },
    { ...base, id: "wrongDay", days: [1] },
    { ...base, id: "busy" },
  ];
  const job = { location: home, sitterPerHourCents: 1500, day: 3 };
  const ids = findMatches(job, sitters, new Set(["busy"])).map((m) => m.sitter.id);
  assert.deepEqual(ids, ["a", "farOk"]);
});

test("day of week", () => {
  assert.equal(dayOfWeek("2026-12-13"), 0); // Sunday
  assert.equal(dayOfWeek("2026-12-16"), 3); // Wednesday
});

test("text replies are understood", () => {
  assert.deepEqual(parseReply("1"), { action: "accept", jobCode: undefined });
  assert.deepEqual(parseReply(" Yes "), { action: "accept", jobCode: undefined });
  assert.deepEqual(parseReply("1 4821"), { action: "accept", jobCode: "4821" });
  assert.equal(parseReply("2").action, "arrived");
  assert.equal(parseReply("0").action, "decline");
  assert.equal(parseReply("STOP").action, "stop");
  assert.equal(parseReply("hello").action, "unknown");
});

test("phones and signatures", () => {
  assert.equal(normalizePhone("(718) 555-0142"), "+17185550142");
  assert.equal(normalizePhone("1-718-555-0142"), "+17185550142");
  assert.equal(normalizePhone("555"), null);
  assert.equal(sign("s", "1", "{}"), sign("s", "1", "{}"));
  assert.notEqual(sign("s", "1", "{}"), sign("s", "2", "{}"));
  assert.equal(keyMatches("abc", "abc"), true);
  assert.equal(keyMatches("abc", "abd"), false);
  assert.equal(keyMatches("abc", undefined), false);
});

test("offer text has what a girl needs and no address", () => {
  const msg = offerMessage({ code: "4821", dateLabel: "tonight", startLabel: "7:00 PM", hours: 4, kids: 3, area: "Boro Park", sitterPerHourCents: 1500, sitterTotalCents: 6000 }, 8);
  assert.match(msg, /8 minutes walk/);
  assert.match(msg, /\$15 an hour, \$60 total/);
  assert.match(msg, /Reply 1/);
  assert.match(msg, /4821/);
});

test("children's ages in the offer text", () => {
  assert.equal(kidsLabel(1), "1 child");
  assert.equal(kidsLabel(3, { u2: 1, a5: 2 }), "3 children (1 under 2, 2 age 5-7)");
  const msg = offerMessage({ code: "1", dateLabel: "tonight", startLabel: "7:00 PM", hours: 3, kids: 2, ages: { a2: 1, a8: 1 }, area: "Midwood", sitterPerHourCents: 1500, sitterTotalCents: 4500 }, 5);
  assert.match(msg, /2 children \(1 age 2-4, 1 age 8\+\)/);
});

test("New York times", () => {
  assert.equal(localToDate("2026-12-16", "19:00").toISOString(), "2026-12-17T00:00:00.000Z"); // winter, UTC-5
  assert.equal(localToDate("2026-07-01", "19:00").toISOString(), "2026-07-01T23:00:00.000Z"); // summer, UTC-4
  assert.equal(timeLabel("19:30"), "7:30 PM");
  assert.equal(timeLabel("00:15"), "12:15 AM");
  assert.equal(dateLabel("2026-12-16", new Date("2026-12-16T20:00:00Z")), "tonight");
  assert.equal(dateLabel("2026-12-17", new Date("2026-12-16T20:00:00Z")), "tomorrow");
});


test("stats: a job's life adds up", () => {
  const job = { neighborhood: "Boro Park", isFreeBooking: false, familyTotalCents: 7200, feeTotalCents: 1200, sitterTotalCents: 6000 };
  assert.deepEqual(statsDelta(undefined, { ...job, status: "open" })?.totals, { posted: 1 });
  assert.deepEqual(statsDelta({ ...job, status: "open" }, { ...job, status: "accepted" })?.totals, { taken: 1 });
  assert.equal(statsDelta({ ...job, status: "accepted" }, { ...job, status: "arrived" }), null);
  const done = statsDelta({ ...job, status: "arrived" }, { ...job, status: "completed" });
  assert.deepEqual(done?.totals, { completed: 1, grossCents: 7200, feeCents: 1200, sitterCents: 6000 });
  assert.equal(done?.area, "Boro Park");
  assert.deepEqual(statsDelta(undefined, { ...job, status: "open", isFreeBooking: true })?.totals, { posted: 1, freeBookings: 1 });
  assert.deepEqual(statsDelta({ ...job, status: "open" }, { ...job, status: "expired" })?.totals, { expired: 1 });
  assert.equal(statsDelta({ ...job, status: "open" }, { ...job, status: "open" }), null);
  assert.equal(takeRate({ posted: 8, taken: 6 }), 75);
  assert.equal(takeRate({}), 0);
});

test("billing: hold within 6 days, charge when both say done or 12h after the end", async () => {
  const b = await import("./billing");
  const day = 864e5, start = Date.UTC(2027, 0, 10, 0);
  assert.equal(b.holdNow(start, start - 5 * day), true);
  assert.equal(b.holdNow(start, start - 7 * day), false);
  const end = b.endOf(start, 4);
  assert.equal(end - start, 4 * 3600e3);
  const base = { status: "arrived", endAtMs: end };
  assert.equal(b.readyToCharge({ ...base, doneBySitter: true }, end).charge, false);
  assert.deepEqual(b.readyToCharge({ ...base, doneBySitter: true, doneByFamily: true }, end), { charge: true, reason: "both_confirmed" });
  assert.equal(b.readyToCharge(base, end + 11 * 3600e3).charge, false);
  assert.deepEqual(b.readyToCharge(base, end + 12 * 3600e3), { charge: true, reason: "auto_after_12h" });
  assert.equal(b.readyToCharge({ ...base, problem: { note: "late" } }, end + 30 * 3600e3).charge, false);
  assert.equal(b.readyToCharge({ ...base, status: "cancelled", doneBySitter: true, doneByFamily: true }, end).charge, false);
});

test("gateway: 3 means finished", async () => {
  const g = await import("./gateway");
  assert.equal(g.parseReply("3").action, "done");
  assert.equal(g.parseReply("Done!").action, "done");
});

test("parts of the day and time-of-day availability", () => {
  assert.deepEqual(partsOf("09:00", 2), ["morning"]);
  assert.deepEqual(partsOf("11:00", 3), ["morning", "afternoon"]);
  assert.deepEqual(partsOf("19:30", 3), ["evening"]);
  assert.deepEqual(partsOf("15:00", 4), ["afternoon", "evening"]);
  const base: SitterForMatch = { id: "a", parentId: "p", status: "approved", location: { lat: 40.634, lng: -73.994 }, maxWalkMinutes: 20, minRateCents: 0, days: [], channel: "app" };
  const job = { location: { lat: 40.634, lng: -73.994 }, sitterPerHourCents: 1500, day: 2 };
  assert.equal(findMatches({ ...job, parts: ["evening"] }, [{ ...base, times: ["evening"] }]).length, 1);
  assert.equal(findMatches({ ...job, parts: ["afternoon", "evening"] }, [{ ...base, times: ["evening"] }]).length, 0);
  assert.equal(findMatches({ ...job, parts: ["morning"] }, [{ ...base, times: [] }]).length, 1, "no times chosen = any time");
});

test("overlapping jobs", () => {
  const h = 3600e3;
  assert.equal(overlaps(0, 3 * h, 2 * h, 5 * h), true);
  assert.equal(overlaps(0, 2 * h, 3 * h, 5 * h), false, "an hour apart is fine");
  assert.equal(overlaps(0, 2 * h, 2 * h + 10 * 60e3, 4 * h), true, "10 minutes is too tight to walk over");
});
