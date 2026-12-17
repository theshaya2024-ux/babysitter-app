/**
 * Babysitkinder.com server (Firebase Cloud Functions).
 *
 * Everything that involves money, matching or trust runs here, never in the app:
 *   - createJob      family books; prices are recomputed here
 *   - dispatch       finds girls within walking distance and sends offers
 *   - acceptOffer    first girl to accept gets the job (in the app or by text/call)
 *   - gatewayInbound the phone/text company sends replies here
 *   - sendOutbox     every outgoing text/call goes to the phone/text company
 *   - payments       card hold when booking, charge when both say "done", pay the parent
 *   - admin tools    approve families (after checking IDs) and babysitters
 */
import { initializeApp } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, Timestamp, Transaction } from "firebase-admin/firestore";
import { setGlobalOptions } from "firebase-functions/v2";
import { HttpsError, onCall, onRequest, CallableRequest } from "firebase-functions/v2/https";
import { onDocumentCreated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret, defineString } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";

import { quote, FeeMode, PriceError } from "./pricing";
import { findMatches, dayOfWeek, SitterForMatch } from "./matching";
import { LatLng, NEIGHBORHOODS } from "./geo";
import * as gw from "./gateway";
import { statsDelta } from "./stats";
import { makePayments, Payments } from "./payments";
import { endOf, holdNow, readyToCharge, HOLD_WINDOW_MS, AUTO_CONFIRM_MS } from "./billing";
import { dateLabel, isHhmm, isIsoDate, localToDate, nowLabel, timeLabel, todayLocal } from "./time";

initializeApp();
const db = getFirestore();
setGlobalOptions({ maxInstances: 10, region: "us-east4" });

const GATEWAY_URL = defineString("GATEWAY_OUTBOUND_URL", { default: "", description: "Where we POST texts/calls for the phone company. Empty = keep them in the outbox only." });
const GATEWAY_SIGNING_SECRET = defineSecret("GATEWAY_SIGNING_SECRET");
const GATEWAY_INBOUND_KEY = defineSecret("GATEWAY_INBOUND_KEY");
const MAPS_KEY = defineSecret("GOOGLE_MAPS_API_KEY");
const STRIPE_KEY = defineSecret("STRIPE_SECRET_KEY"); // "fake" on the emulator
const STRIPE_WEBHOOK_SECRET = defineSecret("STRIPE_WEBHOOK_SECRET");
// Optional settings in functions/.env (with sensible defaults, so nothing asks at deploy time).
const EXPO_PUSH_URL = { value: () => process.env.EXPO_PUSH_URL || "https://exp.host/--/api/v2/push/send" }; // Expo's phone-alert service
const APP_URL = { value: () => process.env.APP_URL || "https://babysitkinder.com" }; // the public website (Stripe sends people back here)
const PAY = { secrets: [STRIPE_KEY] };
let payments: Payments | null = null;
const pay = () => (payments ??= makePayments(STRIPE_KEY.value()));

// ---------- helpers ----------

/**
 * TEST MODE (switched on/off by the admin, saved in config/app): for trying the app with real
 * people before going live. No IDs, no card and no bank are needed, and no real money moves:
 * bookings made in test mode are marked payment.test and never touch Stripe.
 */
let testCache: { on: boolean; at: number } | null = null;
async function testMode(): Promise<boolean> {
  if (testCache && Date.now() - testCache.at < 15_000) return testCache.on;
  const on = (await db.doc("config/app").get()).data()?.testMode === true;
  testCache = { on, at: Date.now() };
  return on;
}
async function isAdmin(uid: string | undefined): Promise<boolean> {
  if (!uid) return false;
  return (await db.doc(`admins/${uid}`).get()).exists;
}
function requireAuth(req: CallableRequest): string {
  if (!req.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
  return req.auth.uid;
}
/**
 * Simple limit on how often one person (or phone) may do something, so nobody can flood
 * the app with bookings, texts or card pages. Throws "Too many tries" when over the limit.
 */
async function rateLimit(who: string, action: string, max: number, windowMs: number): Promise<void> {
  const ref = db.doc(`rateLimits/${action}_${who.replace(/[^\w+-]/g, "_")}`);
  const ok = await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    const now = Date.now();
    const fresh = !d || now - d.start > windowMs;
    const count = fresh ? 1 : d.count + 1;
    tx.set(ref, { start: fresh ? now : d.start, count, expireAt: Timestamp.fromMillis(now + windowMs + 864e5) });
    return count <= max;
  });
  if (!ok) throw new HttpsError("resource-exhausted", "Too many tries. Please wait a little and try again.");
}

async function requireAdmin(req: CallableRequest): Promise<string> {
  const uid = requireAuth(req);
  if (!(await isAdmin(uid))) throw new HttpsError("permission-denied", "Admins only.");
  return uid;
}

interface JobDoc {
  familyId: string; familyName: string; code: string;
  date: string; startTime: string; startAt: Timestamp; hours: number; kids: number; ages?: gw.Ages;
  neighborhood: string; location: LatLng;
  feeMode: FeeMode; rateCents: number; isFreeBooking: boolean;
  feePerHourCents: number; sitterPerHourCents: number; familyPerHourCents: number;
  sitterTotalCents: number; feeTotalCents: number; familyTotalCents: number;
  status: "open" | "accepted" | "arrived" | "completed" | "cancelled" | "expired";
  sitterId: string | null; parentId: string | null; sitterName: string | null;
  offersSent: number;
  endAt: Timestamp;
  payment: { status: string; amountCents: number; intentId?: string; chargeId?: string; error?: string; test?: boolean };
  doneBySitter?: boolean; doneByFamily?: boolean;
  sitterChannel?: string; sitterSelf?: boolean;
  problem?: { by: "family" | "parent"; note: string } | null;
}

function summaryOf(job: JobDoc): gw.JobSummary {
  return {
    code: job.code, dateLabel: dateLabel(job.date), startLabel: timeLabel(job.startTime),
    hours: job.hours, kids: job.kids, ...(job.ages ? { ages: job.ages } : {}), area: job.neighborhood,
    sitterPerHourCents: job.sitterPerHourCents, sitterTotalCents: job.sitterTotalCents,
    rateCents: job.rateCents, feeMode: job.feeMode, isFreeBooking: job.isFreeBooking,
  };
}

/** Queue a text or call. The sendOutbox trigger delivers it to the phone/text company. */
function queue(tx: Transaction | null, msg: Omit<gw.Outbound, "id" | "createdAt">) {
  const ref = db.collection("outbox").doc();
  const data = { ...msg, id: ref.id, createdAt: new Date().toISOString(), status: "queued", attempts: 0 };
  return tx ? tx.set(ref, data) : ref.set(data);
}

/** "1 minute", "5 minutes". */
const walkText = (m: number) => `${m} minute${m === 1 ? "" : "s"}`;
/** First letter uppercase, for alert text that starts with a word like "tomorrow". */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * An alert for one person: shown in their app (alerts box) and sent to their phone.
 * `link` is the app page to open when they tap it.
 */
function notify(tx: Transaction | null, uid: string | null | undefined, a: { title: string; body: string; link?: string; jobId?: string }) {
  if (!uid) return;
  const ref = db.collection("notifications").doc();
  const data = { uid, ...a, read: false, createdAt: FieldValue.serverTimestamp() };
  return tx ? tx.set(ref, data) : ref.set(data);
}

async function geocode(address: string, neighborhood: string): Promise<{ location: LatLng | null; exact: boolean }> {
  const key = MAPS_KEY.value();
  if (key && key !== "none" && address) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${key}`;
      const res = await fetch(url);
      const body = (await res.json()) as { status: string; results?: { geometry: { location: LatLng } }[] };
      if (body.status === "OK" && body.results?.[0]) return { location: body.results[0].geometry.location, exact: true };
      logger.warn("Geocoding failed", { status: body.status });
    } catch (e) {
      logger.warn("Geocoding error", e as Error);
    }
  }
  return { location: NEIGHBORHOODS[neighborhood] ?? null, exact: false };
}

// ---------- look up addresses when families and parents save their profile ----------
export const geocodeFamily = onDocumentWritten({ document: "families/{uid}", secrets: [MAPS_KEY] }, async (event) => {
  const after = event.data?.after.data();
  const before = event.data?.before.data();
  if (!after) return;
  if (before && before.address === after.address && before.neighborhood === after.neighborhood) return;
  const { location, exact } = await geocode(after.address, after.neighborhood);
  await event.data!.after.ref.update({ location, locationExact: exact });
});

export const geocodeParent = onDocumentWritten({ document: "parents/{uid}", secrets: [MAPS_KEY] }, async (event) => {
  const after = event.data?.after.data();
  const before = event.data?.before.data();
  if (!after) return;
  if (before && before.address === after.address && before.neighborhood === after.neighborhood) return;
  const { location, exact } = await geocode(after.address, after.neighborhood);
  await event.data!.after.ref.update({ location, locationExact: exact });
  // Daughters live with their parent: copy the location to each of them.
  const sitters = await db.collection("sitters").where("parentId", "==", event.params.uid).get();
  await Promise.all(sitters.docs.map((d) => d.ref.update({ location, neighborhood: after.neighborhood })));
});

/** New daughter: normalize her phone and copy her parent's location. */
export const prepareSitter = onDocumentWritten("sitters/{id}", async (event) => {
  const after = event.data?.after.data();
  if (!after) return;
  const before = event.data?.before.data();
  const updates: Record<string, unknown> = {};
  const phone = gw.normalizePhone(after.phone);
  if (phone && phone !== after.phone) updates.phone = phone;
  if (!before || !after.location) {
    const parent = (await db.doc(`parents/${after.parentId}`).get()).data();
    if (parent?.location) { updates.location = parent.location; updates.neighborhood = parent.neighborhood; }
  }
  if (Object.keys(updates).length) await event.data!.after.ref.update(updates);
});

// ---------- families book a babysitter ----------
/** The children's age groups from the booking form: whole numbers that add up to the number of children. */
function cleanAges(raw: unknown, kids: number): gw.Ages | undefined {
  if (raw === undefined || raw === null) return undefined; // older app versions don't send ages
  const keys = gw.AGE_GROUPS.map(([k]) => k as string);
  if (typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).some((k) => !keys.includes(k))) {
    throw new HttpsError("invalid-argument", "Please choose the children's ages again.");
  }
  const out: gw.Ages = {};
  let sum = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 12) throw new HttpsError("invalid-argument", "Please choose the children's ages again.");
    if (n > 0) out[k as gw.AgeKey] = n;
    sum += n;
  }
  if (sum !== kids) throw new HttpsError("invalid-argument", "The children's ages don't add up. Please check them again.");
  return out;
}

interface CreateJobInput { date: string; startTime: string; hours: number; kids: number; ages?: unknown; rateCents: number; feeMode: FeeMode; notes?: string }

export const createJob = onCall(PAY, async (req: CallableRequest<CreateJobInput>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "createJob", 20, 3600e3);
  const d = req.data ?? ({} as CreateJobInput);
  if (!isIsoDate(d.date) || !isHhmm(d.startTime)) throw new HttpsError("invalid-argument", "Pick a date and a start time.");
  if (d.date < todayLocal()) throw new HttpsError("invalid-argument", "That date has passed.");
  const kids = Number(d.kids);
  if (!Number.isInteger(kids) || kids < 1 || kids > 12) throw new HttpsError("invalid-argument", "Number of children must be 1 to 12.");
  const ages = cleanAges(d.ages, kids);
  const startAt = localToDate(d.date, d.startTime);
  if (startAt.getTime() < Date.now() - 5 * 60_000) throw new HttpsError("invalid-argument", "That start time has passed.");

  const familyRef = db.doc(`families/${uid}`);
  const jobRef = db.collection("jobs").doc();
  const priceFor = (fam: FirebaseFirestore.DocumentData) => {
    try {
      return quote({ rateCents: Number(d.rateCents), hours: Number(d.hours), feeMode: d.feeMode, freeBookingsUsed: fam.freeBookingsUsed ?? 0 });
    } catch (e) {
      if (e instanceof PriceError) throw new HttpsError("invalid-argument", e.message);
      throw e;
    }
  };
  const test = await testMode();
  const check = (fam: FirebaseFirestore.DocumentData | undefined) => {
    if (!fam) throw new HttpsError("failed-precondition", "Finish your family sign-up first.");
    if (test) { // test mode: no IDs or card needed
      if (!fam.location) throw new HttpsError("failed-precondition", "We couldn't find your address. Check it in your profile.");
      return fam;
    }
    if (fam.status !== "verified") throw new HttpsError("failed-precondition", "Your IDs are still being checked. You can book once you're approved.");
    if (!fam.location) throw new HttpsError("failed-precondition", "We couldn't find your address. Check it in your profile.");
    if (!fam.card?.paymentMethodId || !fam.stripeCustomerId) throw new HttpsError("failed-precondition", "Add a card first. Nothing is charged until the job is done.");
    return fam;
  };

  const active = await db.collection("jobs").where("familyId", "==", uid).where("status", "in", ["open", "accepted", "arrived"]).count().get();
  if (active.data().count >= 10) throw new HttpsError("resource-exhausted", "You have 10 bookings waiting. Please finish or cancel some first.");

  // 1. Hold the money on the card (only if the job is within 6 days; otherwise we hold it later).
  const fam0 = check((await familyRef.get()).data());
  const q0 = priceFor(fam0);
  const holdLater = !test && !holdNow(startAt.getTime(), Date.now());
  let intentId: string | undefined;
  if (!holdLater && !test) {
    const h = await pay().hold({
      jobId: jobRef.id, amountCents: q0.familyTotalCents, customerId: fam0.stripeCustomerId, paymentMethodId: fam0.card.paymentMethodId,
      description: `Babysitter ${d.date} ${d.startTime}, ${d.hours}h`,
    });
    if (!h.ok) throw new HttpsError("failed-precondition", `Your card didn't go through: ${h.error ?? "declined"}. Try another card.`);
    intentId = h.intentId;
  }

  // 2. Save the job. If anything goes wrong here, give the hold back.
  let job: JobDoc;
  try {
    job = await db.runTransaction(async (tx) => {
      const fam = check((await tx.get(familyRef)).data());
      const q = priceFor(fam);
      if (q.familyTotalCents !== q0.familyTotalCents) throw new HttpsError("aborted", "The price changed while booking. Please try again.");
      const doc: JobDoc = {
        familyId: uid,
        familyName: `${String(fam.familyName || fam.husbandName || "").trim()} family`.trim(),
        code: gw.randomJobCode(),
        date: d.date, startTime: d.startTime, startAt: Timestamp.fromDate(startAt),
        endAt: Timestamp.fromMillis(endOf(startAt.getTime(), Number(d.hours))),
        hours: Number(d.hours), kids, ...(ages ? { ages } : {}),
        neighborhood: fam.neighborhood, location: fam.location,
        feeMode: d.feeMode, rateCents: Number(d.rateCents), ...q,
        status: "open", sitterId: null, parentId: null, sitterName: null, offersSent: 0,
        payment: test
          ? { status: "held", amountCents: q.familyTotalCents, intentId: "test_no_money", test: true }
          : holdLater
            ? { status: "scheduled", amountCents: q.familyTotalCents }
            : { status: "held", amountCents: q.familyTotalCents, intentId },
        doneBySitter: false, doneByFamily: false, problem: null,
      };
      tx.set(jobRef, { ...doc, createdAt: FieldValue.serverTimestamp() });
      tx.set(jobRef.collection("private").doc("details"), {
        address: fam.address, familyPhone: fam.phone, notes: String(d.notes ?? "").slice(0, 500),
      });
      if (q.isFreeBooking) tx.update(familyRef, { freeBookingsUsed: FieldValue.increment(1) });
      return doc;
    });
  } catch (e) {
    if (intentId) await pay().release(intentId).catch((err) => logger.error("Could not release hold", err));
    throw e;
  }

  const sent = await dispatch(jobRef.id, job);
  return { jobId: jobRef.id, offersSent: sent, payment: job.payment.status };
});

/** Find girls who fit and offer them the job. Returns how many offers went out. */
async function dispatch(jobId: string, job: JobDoc): Promise<number> {
  const snap = await db.collection("sitters").where("status", "==", "approved").get();
  const sitters: (SitterForMatch & { firstName: string; phone: string; selfManaged: boolean })[] = snap.docs.map((d) => {
    const s = d.data();
    return {
      id: d.id, parentId: s.parentId, status: s.status, location: s.location ?? null,
      maxWalkMinutes: s.maxWalkMinutes ?? 10, minRateCents: s.minRateCents ?? 0, days: s.days ?? [],
      channel: s.channel ?? "text", firstName: s.firstName, phone: s.phone, selfManaged: s.selfManaged === true,
    };
  });
  // Skip girls already booked that night.
  const booked = await db.collection("jobs").where("date", "==", job.date).where("status", "in", ["accepted", "arrived"]).get();
  const busy = new Set(booked.docs.map((d) => d.data().sitterId as string));

  const matches = findMatches({ location: job.location, sitterPerHourCents: job.sitterPerHourCents, day: dayOfWeek(job.date) }, sitters, busy);
  const summary = summaryOf(job);
  const batch = db.batch();
  for (const m of matches) {
    const s = m.sitter as (typeof sitters)[number];
    const offerRef = db.collection("offers").doc();
    batch.set(offerRef, {
      jobId, jobCode: job.code, sitterId: s.id, parentId: s.parentId, sitterName: s.firstName,
      phone: s.phone ?? null, channel: s.channel, selfManaged: s.selfManaged, walkMinutes: m.walkMinutes, status: "sent",
      summary: { ...summary, date: job.date, startTime: job.startTime },
      createdAt: FieldValue.serverTimestamp(),
    });
    batch.set(db.collection("notifications").doc(), {
      uid: s.parentId, read: false, createdAt: FieldValue.serverTimestamp(), jobId,
      link: s.selfManaged ? "/sitter" : "/parent",
      title: s.selfManaged ? `New job ${m.walkMinutes} min from you` : `New job for ${s.firstName}, ${m.walkMinutes} min walk`,
      body: `${cap(summary.dateLabel)} at ${summary.startLabel}, ${gw.hoursLabel(job.hours)}, ${job.neighborhood}. ${dollarsOf(job.sitterPerHourCents)}/hour, ${dollarsOf(job.sitterTotalCents)} total.`,
    });
    if (s.channel !== "app" && s.phone) {
      const outRef = db.collection("outbox").doc();
      batch.set(outRef, {
        id: outRef.id, type: "job_offer", to: { phone: s.phone, channel: s.channel, name: s.firstName },
        message: gw.offerMessage(summary, m.walkMinutes), replyOptions: gw.OFFER_OPTIONS,
        jobCode: job.code, offerId: offerRef.id, createdAt: new Date().toISOString(), status: "queued", attempts: 0,
      });
    }
  }
  batch.update(db.doc(`jobs/${jobId}`), { offersSent: matches.length });
  await batch.commit();
  logger.info("Dispatched job", { jobId, offers: matches.length });
  return matches.length;
}

// ---------- accepting, declining, arriving ----------
type Via = "app" | "gateway";

/** First one wins. Returns the text to read back to the girl. */
async function acceptOffer(offerId: string, via: Via, actorParentId?: string): Promise<string> {
  return db.runTransaction(async (tx) => {
    const offerRef = db.doc(`offers/${offerId}`);
    const offer = (await tx.get(offerRef)).data();
    if (!offer) throw new HttpsError("not-found", "Offer not found.");
    if (actorParentId && offer.parentId !== actorParentId) throw new HttpsError("permission-denied", "This offer is for someone else.");
    const jobRef = db.doc(`jobs/${offer.jobId}`);
    const job = (await tx.get(jobRef)).data() as JobDoc | undefined;
    if (!job) throw new HttpsError("not-found", "Job not found.");
    const details = (await tx.get(jobRef.collection("private").doc("details"))).data() ?? {};
    const summary = summaryOf(job);

    if (job.status !== "open" || offer.status !== "sent") {
      if (offer.status === "sent") tx.update(offerRef, { status: "taken", respondedAt: FieldValue.serverTimestamp() });
      return gw.takenMessage(summary);
    }
    const others = await tx.get(db.collection("offers").where("jobId", "==", offer.jobId).where("status", "==", "sent"));
    const parent = (await tx.get(db.doc(`parents/${offer.parentId}`))).data();
    // All reads are done; writes start here (Firestore requires this order).

    tx.update(jobRef, {
      status: "accepted", sitterId: offer.sitterId, parentId: offer.parentId, sitterName: offer.sitterName,
      sitterChannel: offer.channel ?? "text", sitterSelf: offer.selfManaged === true,
      acceptedVia: via, acceptedAt: FieldValue.serverTimestamp(),
    });
    tx.update(offerRef, { status: "accepted", respondedAt: FieldValue.serverTimestamp() });
    for (const o of others.docs) {
      if (o.id === offerId) continue;
      tx.update(o.ref, { status: "taken" });
      const od = o.data();
      if (od.channel !== "app" && od.phone) {
        queue(tx, { type: "job_taken", to: { phone: od.phone, channel: od.channel, name: od.sitterName }, message: gw.takenMessage(summary), replyOptions: [], jobCode: job.code, offerId: o.id });
      }
    }
    const confirmed = gw.confirmedMessage(summary, job.familyName, details.address ?? "");
    // Tell the girl (if she accepted in the app, her text/call still gets the address),
    if (via === "app" && offer.channel !== "app" && offer.phone) {
      queue(tx, { type: "job_confirmed", to: { phone: offer.phone, channel: offer.channel, name: offer.sitterName }, message: confirmed, replyOptions: gw.CONFIRMED_OPTIONS, jobCode: job.code, offerId });
    }
    // her parent (a babysitter 18+ is her own "parent": she already knows),
    if (parent?.phone && !offer.selfManaged) {
      queue(tx, { type: "parent_update", to: { phone: parent.phone, channel: "text", name: parent.name },
        message: `${gw.BRAND}: ${offer.sitterName} took a job ${summary.dateLabel} at ${summary.startLabel} with the ${job.familyName}, ${details.address ?? job.neighborhood}. ${gw.hoursLabel(job.hours)}, ${dollarsOf(job.sitterTotalCents)} to your account.`,
        replyOptions: [], jobCode: job.code });
    }
    // and the family.
    if (details.familyPhone) {
      queue(tx, { type: "family_update", to: { phone: details.familyPhone, channel: "text" },
        message: `${gw.BRAND}: Good news! ${offer.sitterName} is coming ${summary.dateLabel} at ${summary.startLabel}. She lives about ${walkText(offer.walkMinutes)} away.`,
        replyOptions: [], jobCode: job.code });
    }
    notify(tx, job.familyId, { title: `${offer.sitterName} is coming`, body: `${cap(summary.dateLabel)} at ${summary.startLabel}. She lives about ${walkText(offer.walkMinutes)} away.`, link: `/family/job/${offer.jobId}`, jobId: offer.jobId });
    return confirmed;
  });
}
const dollarsOf = (c: number) => (c % 100 === 0 ? `$${c / 100}` : `$${(c / 100).toFixed(2)}`);

async function declineOffer(offerId: string, actorParentId?: string): Promise<void> {
  const ref = db.doc(`offers/${offerId}`);
  const offer = (await ref.get()).data();
  if (!offer) throw new HttpsError("not-found", "Offer not found.");
  if (actorParentId && offer.parentId !== actorParentId) throw new HttpsError("permission-denied", "This offer is for someone else.");
  if (offer.status === "sent") await ref.update({ status: "declined", respondedAt: FieldValue.serverTimestamp() });
}

async function markArrived(jobId: string, actor: { parentId?: string; familyId?: string; sitterId?: string }): Promise<string> {
  return db.runTransaction(async (tx) => {
    const jobRef = db.doc(`jobs/${jobId}`);
    const job = (await tx.get(jobRef)).data() as JobDoc | undefined;
    if (!job) throw new HttpsError("not-found", "Job not found.");
    const allowed = (actor.parentId && actor.parentId === job.parentId) || (actor.familyId && actor.familyId === job.familyId) || (actor.sitterId && actor.sitterId === job.sitterId);
    if (!allowed) throw new HttpsError("permission-denied", "Not your job.");
    if (job.status === "arrived") return gw.checkinMessage(job.sitterName ?? "", "earlier");
    if (job.status !== "accepted") throw new HttpsError("failed-precondition", "This job isn't waiting for a check-in.");
    const parent = job.parentId ? (await tx.get(db.doc(`parents/${job.parentId}`))).data() : undefined;
    const details = (await tx.get(jobRef.collection("private").doc("details"))).data();
    const t = nowLabel();
    tx.update(jobRef, { status: "arrived", arrivedAt: FieldValue.serverTimestamp() });
    if (parent?.phone && !job.sitterSelf) queue(tx, { type: "parent_update", to: { phone: parent.phone, channel: "text" }, message: `${gw.BRAND}: ${job.sitterName} arrived at the ${job.familyName} at ${t}.`, replyOptions: [], jobCode: job.code });
    if (details?.familyPhone) queue(tx, { type: "family_update", to: { phone: details.familyPhone, channel: "text" }, message: `${gw.BRAND}: ${job.sitterName} checked in at ${t}.`, replyOptions: [], jobCode: job.code });
    notify(tx, job.familyId, { title: `${job.sitterName} arrived`, body: `She checked in at ${t}.`, link: `/family/job/${jobId}`, jobId });
    return gw.checkinMessage(job.sitterName ?? "", t);
  });
}

export const respondToOffer = onCall(async (req: CallableRequest<{ offerId: string; accept: boolean }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "respondToOffer", 60, 3600e3);
  const { offerId, accept } = req.data ?? ({} as { offerId: string; accept: boolean });
  if (typeof offerId !== "string") throw new HttpsError("invalid-argument", "Missing offer.");
  if (accept) {
    const msg = await acceptOffer(offerId, "app", uid);
    const offer = (await db.doc(`offers/${offerId}`).get()).data();
    return { accepted: offer?.status === "accepted", message: msg };
  }
  await declineOffer(offerId, uid);
  return { accepted: false };
});

export const checkIn = onCall(async (req: CallableRequest<{ jobId: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "checkIn", 60, 3600e3);
  const message = await markArrived(String(req.data?.jobId ?? ""), { parentId: uid, familyId: uid });
  return { message };
});

// ---------- finishing a job and paying ----------
type Side = "family" | "parent" | "sitter";

/** The girl (or her parent) or the family says the job is done. Charges once both have said so. */
async function markDone(jobId: string, side: Side, actorId: string): Promise<{ message: string; charged: boolean }> {
  const jobRef = db.doc(`jobs/${jobId}`);
  const job = (await jobRef.get()).data() as JobDoc | undefined;
  if (!job) throw new HttpsError("not-found", "Job not found.");
  const mine = side === "family" ? job.familyId === actorId : side === "parent" ? job.parentId === actorId : job.sitterId === actorId;
  if (!mine) throw new HttpsError("permission-denied", "Not your job.");
  if (job.status === "completed") return { message: "This job is already finished. Thank you!", charged: true };
  if (!["accepted", "arrived"].includes(job.status)) throw new HttpsError("failed-precondition", "This job can't be finished now.");
  if (Date.now() < job.startAt.toMillis()) throw new HttpsError("failed-precondition", "The job hasn't started yet.");
  // Only the girl says she finished (by text, or in the app). Her parent presses it only if she uses the parent's app.
  if (side === "parent" && !job.sitterSelf && job.sitterChannel && job.sitterChannel !== "app") {
    throw new HttpsError("failed-precondition", `${job.sitterName} tells us herself: she replies 3 when she finishes.`);
  }

  const field = side === "family" ? "doneByFamily" : "doneBySitter";
  await jobRef.update({ [field]: true, [`${field}At`]: FieldValue.serverTimestamp() });
  const fresh = { ...job, [field]: true };
  const details = (await jobRef.collection("private").doc("details").get()).data();
  if (readyToCharge({ status: fresh.status, doneBySitter: fresh.doneBySitter, doneByFamily: fresh.doneByFamily, problem: fresh.problem, endAtMs: job.endAt.toMillis(), paymentStatus: job.payment?.status }, Date.now()).charge) {
    await finishJob(jobId, "both_confirmed");
    return { message: `${gw.BRAND}: Thank you! The job is finished and paid.`, charged: true };
  }
  // Let the family know right away.
  if (side !== "family") {
    await notify(null, job.familyId, { title: `${job.sitterName} says she finished`, body: `Tap here and press “Job done”. Or report a problem. If you do nothing, it is finished 12 hours after the end time.`, link: `/family/job/${jobId}`, jobId });
  }
  if (side !== "family" && details?.familyPhone) {
    await queue(null, { type: "family_update", to: { phone: details.familyPhone, channel: "text" }, replyOptions: [], jobCode: job.code,
      message: `${gw.BRAND}: ${job.sitterName} says the job is done. Please open the app and tap "Job done" (or "Report a problem"). If we don't hear from you, it is finished automatically 12 hours after the end time.` });
  }
  return { message: `${gw.BRAND}: Thank you ${job.sitterName ?? ""}! We marked it done. ${side === "family" ? "" : "Once the family confirms, the pay goes to your parent's account."}`.trim(), charged: false };
}

/** Take the held money, then send the girl's pay to her parent. Safe to run twice. */
async function finishJob(jobId: string, reason: string): Promise<void> {
  const jobRef = db.doc(`jobs/${jobId}`);
  const claimed = await db.runTransaction(async (tx) => {
    const job = (await tx.get(jobRef)).data() as JobDoc | undefined;
    if (!job || !["held", "capturing"].includes(job.payment?.status)) return null;
    tx.update(jobRef, { "payment.status": "capturing", "payment.reason": reason });
    return job;
  });
  if (!claimed) return;
  if (claimed.payment.test) { // test booking: no money moves
    await jobRef.update({
      status: "completed", completedAt: FieldValue.serverTimestamp(),
      "payment.status": "captured", "payment.chargeId": "test_no_money", "payment.capturedAt": FieldValue.serverTimestamp(),
      payout: { status: "test", amountCents: claimed.sitterTotalCents },
    });
    await notify(null, claimed.familyId, { title: "Job finished", body: "Test booking: no money was charged. Thank you for testing!", link: `/family/job/${jobId}`, jobId });
    return;
  }
  let chargeId: string;
  try {
    ({ chargeId } = await pay().capture(claimed.payment.intentId!, jobId));
  } catch (e) {
    logger.error("Capture failed", { jobId, e });
    await jobRef.update({ "payment.status": "capture_failed", "payment.error": (e as Error).message });
    return;
  }
  await jobRef.update({
    status: "completed", completedAt: FieldValue.serverTimestamp(),
    "payment.status": "captured", "payment.chargeId": chargeId, "payment.capturedAt": FieldValue.serverTimestamp(),
    payout: { status: "waiting_for_bank", amountCents: claimed.sitterTotalCents },
  });
  await sendPayout(jobId);
  const details = (await jobRef.collection("private").doc("details").get()).data();
  if (details?.familyPhone) {
    await queue(null, { type: "family_update", to: { phone: details.familyPhone, channel: "text" }, replyOptions: [], jobCode: claimed.code,
      message: `${gw.BRAND}: Job finished. ${dollarsOf(claimed.familyTotalCents)} was charged to your card. Thank you!` });
  }
  await notify(null, claimed.familyId, { title: "Job finished", body: `${dollarsOf(claimed.familyTotalCents)} was charged to your card. Thank you!`, link: `/family/job/${jobId}`, jobId });
}

/** Send the girl's pay to her parent's bank, if it is connected. Otherwise it waits. */
async function sendPayout(jobId: string): Promise<void> {
  const jobRef = db.doc(`jobs/${jobId}`);
  const job = (await jobRef.get()).data() as (JobDoc & { payout?: { status: string; told?: boolean } }) | undefined;
  if (!job || job.payout?.status !== "waiting_for_bank" || !job.payment.chargeId || !job.parentId) return;
  const parent = (await db.doc(`parents/${job.parentId}`).get()).data();
  if (!parent?.payouts?.accountId || !parent.payouts.ready) {
    if (parent?.phone && !job.payout.told) {
      await jobRef.update({ "payout.told": true });
      await queue(null, { type: "parent_update", to: { phone: parent.phone, channel: "text" }, replyOptions: [], jobCode: job.code,
        message: `${gw.BRAND}: ${job.sitterName} earned ${dollarsOf(job.sitterTotalCents)}. Connect your bank at babysitkinder.com to receive it.` });
    }
    return;
  }
  try {
    const transferId = await pay().transfer({ jobId, amountCents: job.sitterTotalCents, accountId: parent.payouts.accountId, chargeId: job.payment.chargeId });
    await jobRef.update({ payout: { status: "sent", amountCents: job.sitterTotalCents, transferId, sentAt: FieldValue.serverTimestamp() } });
    await notify(null, job.parentId, { title: "Pay sent", body: `${dollarsOf(job.sitterTotalCents)} for ${job.sitterSelf ? "your" : `${job.sitterName}'s`} job is on its way to your bank.`, link: job.sitterSelf ? "/sitter" : "/parent", jobId });
    if (parent.phone) {
      await queue(null, { type: "parent_update", to: { phone: parent.phone, channel: "text" }, replyOptions: [], jobCode: job.code,
        message: `${gw.BRAND}: ${dollarsOf(job.sitterTotalCents)} for ${job.sitterName}'s job is on its way to your bank.` });
    }
  } catch (e) {
    logger.error("Transfer failed", { jobId, e });
    await jobRef.update({ "payout.error": (e as Error).message });
  }
}

/** Give the held money back (cancelled, nobody free, or the admin refunded). */
async function releaseHold(jobId: string): Promise<void> {
  const jobRef = db.doc(`jobs/${jobId}`);
  const job = (await jobRef.get()).data() as JobDoc | undefined;
  if (!job?.payment) return;
  if (job.payment.status === "held" && job.payment.intentId && !job.payment.test) {
    try { await pay().release(job.payment.intentId); } catch (e) {
      logger.error("Release failed", { jobId, e });
      await jobRef.update({ "payment.error": (e as Error).message });
      return;
    }
  }
  if (["held", "scheduled", "hold_failed"].includes(job.payment.status)) await jobRef.update({ "payment.status": "released" });
}

function sideOf(job: JobDoc, uid: string): "family" | "parent" | null {
  if (job.familyId === uid) return "family";
  if (job.parentId === uid) return "parent";
  return null;
}

export const confirmDone = onCall(PAY, async (req: CallableRequest<{ jobId: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "confirmDone", 60, 3600e3);
  const jobId = String(req.data?.jobId ?? "");
  const job = (await db.doc(`jobs/${jobId}`).get()).data() as JobDoc | undefined;
  const side = job && sideOf(job, uid);
  if (!side) throw new HttpsError("permission-denied", "Not your job.");
  return markDone(jobId, side, uid);
});

/** Kept for older app versions: the family's "Job done" button. */
export const completeJob = confirmDone;

export const reportProblem = onCall(async (req: CallableRequest<{ jobId: string; note: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "reportProblem", 60, 3600e3);
  const ref = db.doc(`jobs/${String(req.data?.jobId ?? "")}`);
  const job = (await ref.get()).data() as JobDoc | undefined;
  const side = job && sideOf(job, uid);
  if (!job || !side) throw new HttpsError("permission-denied", "Not your job.");
  if (job.payment?.status === "captured") throw new HttpsError("failed-precondition", "This job was already paid. Contact us and we'll help.");
  const note = String(req.data?.note ?? "").trim().slice(0, 1000);
  if (!note) throw new HttpsError("invalid-argument", "Please write what happened.");
  await ref.update({ problem: { by: side, note, at: Timestamp.now() } });
  return { ok: true };
});

/** Admin decides a reported problem: charge the family, or give the money back. */
export const resolveJob = onCall(PAY, async (req: CallableRequest<{ jobId: string; action: "charge" | "release" }>) => {
  await requireAdmin(req);
  const jobId = String(req.data?.jobId ?? "");
  const ref = db.doc(`jobs/${jobId}`);
  const job = (await ref.get()).data() as JobDoc | undefined;
  if (!job) throw new HttpsError("not-found", "Job not found.");
  if (req.data?.action === "charge") {
    if (job.payment?.status === "capture_failed") await ref.update({ "payment.status": "held" });
    await ref.update({ "problem.resolved": "charged" });
    await finishJob(jobId, "admin");
  } else if (req.data?.action === "release") {
    await releaseHold(jobId);
    await ref.update({ status: "cancelled", cancelledAt: FieldValue.serverTimestamp(), cancelReason: "refunded_by_admin", "problem.resolved": "released" });
  } else throw new HttpsError("invalid-argument", "Choose charge or release.");
  return { ok: true };
});

// ---------- saving a card (family) and connecting a bank (parent) ----------
export const startCardSetup = onCall(PAY, async (req: CallableRequest<{ testCard?: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "startCardSetup", 60, 3600e3);
  const ref = db.doc(`families/${uid}`);
  const fam = (await ref.get()).data();
  if (!fam) throw new HttpsError("failed-precondition", "Finish your family sign-up first.");
  const customerId = await pay().ensureCustomer(fam.stripeCustomerId, { email: fam.email, name: `${fam.familyName || fam.husbandName} family`, uid });
  if (customerId !== fam.stripeCustomerId) await ref.update({ stripeCustomerId: customerId });
  if (pay().fake) {
    const declined = req.data?.testCard === "declined";
    await ref.update({ card: { paymentMethodId: declined ? "pm_fake_declined" : "pm_fake_visa", brand: "visa", last4: declined ? "0002" : "4242" } });
    return { done: true };
  }
  const base = APP_URL.value();
  const url = await pay().cardSetupUrl(customerId, uid, `${base}/family?card={CHECKOUT_SESSION_ID}`, `${base}/family`);
  return { url };
});

/** Save the card the family entered on Stripe's page. Also done by the webhook; whichever comes first. */
async function saveCardFromCheckout(sessionId: string, expectUid?: string) {
  const c = await pay().cardFromCheckout(sessionId);
  if (!c.uid || (expectUid && c.uid !== expectUid)) throw new HttpsError("permission-denied", "That card page belongs to someone else.");
  await db.doc(`families/${c.uid}`).update({ stripeCustomerId: c.customerId, card: { paymentMethodId: c.paymentMethodId, brand: c.brand, last4: c.last4 } });
}

export const finishCardSetup = onCall(PAY, async (req: CallableRequest<{ sessionId: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "finishCardSetup", 60, 3600e3);
  const sessionId = String(req.data?.sessionId ?? "");
  if (!sessionId.startsWith("cs_")) throw new HttpsError("invalid-argument", "Missing card page.");
  await saveCardFromCheckout(sessionId, uid);
  return { ok: true };
});

export const startPayoutSetup = onCall(PAY, async (req: CallableRequest) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "startPayoutSetup", 60, 3600e3);
  const ref = db.doc(`parents/${uid}`);
  const parent = (await ref.get()).data();
  if (!parent) throw new HttpsError("failed-precondition", "Finish your sign-up first.");
  const accountId = await pay().ensureAccount(parent.payouts?.accountId, { email: parent.email, uid });
  await ref.update({ "payouts.accountId": accountId, "payouts.ready": parent.payouts?.ready ?? false });
  if (pay().fake) { await setPayoutReady(uid, accountId); return { done: true }; }
  const base = APP_URL.value();
  return { url: await pay().onboardingUrl(accountId, `${base}/parent?bank=done`, `${base}/parent?bank=retry`) };
});

export const refreshPayoutStatus = onCall(PAY, async (req: CallableRequest) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "refreshPayoutStatus", 60, 3600e3);
  const parent = (await db.doc(`parents/${uid}`).get()).data();
  const accountId = parent?.payouts?.accountId;
  if (!accountId) return { ready: false };
  const ready = await pay().accountReady(accountId);
  if (ready) await setPayoutReady(uid, accountId);
  return { ready };
});

async function setPayoutReady(uid: string, accountId: string) {
  await db.doc(`parents/${uid}`).update({ payouts: { accountId, ready: true } });
  const waiting = await db.collection("jobs").where("parentId", "==", uid).where("payout.status", "==", "waiting_for_bank").get();
  for (const j of waiting.docs) await sendPayout(j.id);
}

/** Stripe tells us when a card was saved or a parent's bank is ready. */
export const stripeWebhook = onRequest({ secrets: [STRIPE_KEY, STRIPE_WEBHOOK_SECRET] }, async (req, res) => {
  let event;
  try {
    event = pay().event(req.rawBody, String(req.get("stripe-signature") ?? ""), STRIPE_WEBHOOK_SECRET.value());
  } catch {
    res.status(400).send("Bad signature");
    return;
  }
  try {
    if (event.type === "checkout.session.completed" && event.data.object.mode === "setup") {
      await saveCardFromCheckout(event.data.object.id);
    } else if (event.type === "account.updated") {
      const a = event.data.object;
      if (a.details_submitted && a.payouts_enabled && a.metadata?.uid) await setPayoutReady(a.metadata.uid, a.id);
    }
    res.json({ received: true });
  } catch (e) {
    logger.error("stripeWebhook failed", e as Error);
    res.status(500).send("error");
  }
});

export const cancelJob = onCall(PAY, async (req: CallableRequest<{ jobId: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "cancelJob", 60, 3600e3);
  const admin = await isAdmin(uid); // the admin app may cancel any job
  const jobRef = db.doc(`jobs/${String(req.data?.jobId ?? "")}`);
  await db.runTransaction(async (tx) => {
    const job = (await tx.get(jobRef)).data() as JobDoc | undefined;
    if (!job || (job.familyId !== uid && !admin)) throw new HttpsError("permission-denied", "Not your job.");
    if (!["open", "accepted"].includes(job.status)) throw new HttpsError("failed-precondition", "This job can't be cancelled now.");
    const offers = await tx.get(db.collection("offers").where("jobId", "==", jobRef.id).where("status", "in", ["sent", "accepted"]));
    tx.update(jobRef, { status: "cancelled", cancelledAt: FieldValue.serverTimestamp() });
    if (job.isFreeBooking) tx.update(db.doc(`families/${job.familyId}`), { freeBookingsUsed: FieldValue.increment(-1) });
    for (const o of offers.docs) {
      const od = o.data();
      tx.update(o.ref, { status: "cancelled" });
      if (od.status === "accepted") notify(tx, od.parentId, { title: "Job cancelled", body: `The ${job.familyName} cancelled ${dateLabel(job.date)} at ${timeLabel(job.startTime)}.`, link: od.selfManaged ? "/sitter" : "/parent", jobId: jobRef.id });
      if (od.status === "accepted" && od.channel !== "app" && od.phone) {
        queue(tx, { type: "job_cancelled", to: { phone: od.phone, channel: od.channel, name: od.sitterName }, message: gw.cancelledMessage(summaryOf(job)), replyOptions: [], jobCode: job.code });
      }
    }
  });
  await releaseHold(jobRef.id);
  return { ok: true };
});

// ---------- the phone/text company calls this ----------
/**
 * POST /gatewayInbound   Authorization: Bearer <GATEWAY_INBOUND_KEY>
 * Body: { "phone": "+17185550142", "text": "1", "offerId"?: "...", "channel"?: "text" | "call" }
 * Answer: { "ok": true, "reply": "text to send back / read out", "action": "accept" }
 */
export const gatewayInbound = onRequest({ secrets: [GATEWAY_INBOUND_KEY, STRIPE_KEY] }, async (req, res) => {
  if (req.method !== "POST") { res.status(405).json({ ok: false, error: "Use POST." }); return; }
  const auth = String(req.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!gw.keyMatches(GATEWAY_INBOUND_KEY.value(), auth)) { res.status(401).json({ ok: false, error: "Bad key." }); return; }

  const phone = gw.normalizePhone(req.body?.phone);
  if (!phone) { res.status(400).json({ ok: false, error: "Missing or invalid phone." }); return; }
  try { await rateLimit(phone, "gateway", 40, 600e3); } catch { res.status(429).json({ ok: false, error: "Too many messages." }); return; }
  const { action, jobCode } = gw.parseReply(String(req.body?.text ?? "").slice(0, 200));
  const reply = (text: string, extra: Record<string, unknown> = {}) => res.json({ ok: true, action, reply: text, ...extra });

  try {
    const sitterSnap = await db.collection("sitters").where("phone", "==", phone).limit(1).get();
    if (sitterSnap.empty) return void reply(`${gw.BRAND}: We don't know this number. Ask a parent to sign you up at babysitkinder.com.`);
    const sitter = { id: sitterSnap.docs[0].id, ...sitterSnap.docs[0].data() } as { id: string; firstName: string; status: string };

    if (action === "stop") {
      if (sitter.status === "approved") await db.doc(`sitters/${sitter.id}`).update({ status: "paused", pausedBy: "stop_reply" });
      return void reply(`${gw.BRAND}: You won't get more job messages. Your parent can turn them back on at babysitkinder.com.`);
    }
    if (action === "arrived") {
      const jobs = await db.collection("jobs").where("sitterId", "==", sitter.id).where("status", "in", ["accepted", "arrived"]).get();
      const target = jobs.docs.find((d) => !jobCode || d.data().code === jobCode) ?? jobs.docs[0];
      if (!target) return void reply(`${gw.BRAND}: We don't see a job for you right now.`);
      return void reply(await markArrived(target.id, { sitterId: sitter.id }), { jobId: target.id });
    }
    if (action === "done") {
      const jobs = await db.collection("jobs").where("sitterId", "==", sitter.id).where("status", "in", ["accepted", "arrived"]).get();
      const target = jobs.docs.find((d) => !jobCode || d.data().code === jobCode) ?? jobs.docs[0];
      if (!target) return void reply(`${gw.BRAND}: We don't see a job for you right now.`);
      const r = await markDone(target.id, "sitter", sitter.id);
      return void reply(r.message, { jobId: target.id });
    }
    if (action === "accept" || action === "decline") {
      let offerId: string | undefined = typeof req.body?.offerId === "string" ? req.body.offerId : undefined;
      if (!offerId) {
        const offers = await db.collection("offers").where("sitterId", "==", sitter.id).where("status", "==", "sent").get();
        const sorted = offers.docs.sort((a, b) => (b.data().createdAt?.toMillis?.() ?? 0) - (a.data().createdAt?.toMillis?.() ?? 0));
        offerId = (jobCode ? sorted.find((d) => d.data().jobCode === jobCode) : sorted[0])?.id;
      }
      if (!offerId) return void reply(`${gw.BRAND}: That job is no longer available. We'll send you the next one.`);
      if (action === "decline") { await declineOffer(offerId); return void reply(`${gw.BRAND}: OK, skipped.`, { offerId }); }
      return void reply(await acceptOffer(offerId, "gateway"), { offerId });
    }
    return void reply(`${gw.BRAND}: Reply 1 to take a job, 0 to skip, 2 when you arrive, 3 when you finish, or STOP to stop messages.`);
  } catch (e) {
    logger.error("gatewayInbound failed", e as Error);
    res.status(500).json({ ok: false, error: "Something went wrong. Try again." });
  }
});

/** Deliver each queued text/call to the phone/text company. Retries on failure. */
export const sendOutbox = onDocumentCreated({ document: "outbox/{id}", secrets: [GATEWAY_SIGNING_SECRET], retry: true }, async (event) => {
  const snap = event.data;
  if (!snap) return;
  const msg = snap.data() as gw.Outbound & { status: string; attempts: number };
  if (msg.status === "sent") return;
  const url = GATEWAY_URL.value();
  if (!url) { await snap.ref.update({ status: "not_configured" }); return; }
  const { status: _s, attempts: _a, ...payload } = msg as unknown as Record<string, unknown>;
  const body = JSON.stringify(payload);
  const ts = String(Math.floor(Date.now() / 1000));
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-timestamp": ts, "x-signature": gw.sign(GATEWAY_SIGNING_SECRET.value(), ts, body) },
    body,
  }).catch((e: Error) => ({ ok: false, status: 0, statusText: e.message }) as Response);
  if (res.ok) { await snap.ref.update({ status: "sent", sentAt: FieldValue.serverTimestamp(), attempts: FieldValue.increment(1) }); return; }
  await snap.ref.update({ status: "failed", lastError: `${res.status} ${res.statusText}`, attempts: FieldValue.increment(1) });
  if ((msg.attempts ?? 0) < 4) throw new Error(`Gateway answered ${res.status}`); // Firebase retries
});

/**
 * Every 15 minutes:
 *   - close jobs nobody took whose start time has passed, and give the hold back
 *   - place card holds for jobs that are now 6 days away
 *   - charge jobs that ended 12+ hours ago with no problem reported
 */
async function tick(nowMs: number): Promise<Record<string, number>> {
  const now = Timestamp.fromMillis(nowMs);
  const done = { expired: 0, held: 0, holdFailed: 0, charged: 0 };

  const late = await db.collection("jobs").where("status", "==", "open").where("startAt", "<", now).get();
  for (const j of late.docs) {
    await j.ref.update({ status: "expired" });
    const offers = await db.collection("offers").where("jobId", "==", j.id).where("status", "==", "sent").get();
    await Promise.all(offers.docs.map((o) => o.ref.update({ status: "expired" })));
    const job = j.data() as JobDoc;
    if (job.isFreeBooking) await db.doc(`families/${job.familyId}`).update({ freeBookingsUsed: FieldValue.increment(-1) });
    await releaseHold(j.id);
    const details = (await j.ref.collection("private").doc("details").get()).data();
    if (details?.familyPhone) await queue(null, { type: "family_update", to: { phone: details.familyPhone, channel: "text" }, replyOptions: [], jobCode: job.code,
      message: `${gw.BRAND}: Sorry, nobody was free for ${dateLabel(job.date)} at ${timeLabel(job.startTime)}. Nothing was charged.` });
    await notify(null, job.familyId, { title: "Nobody was free", body: `Sorry, nobody was free for ${dateLabel(job.date)} at ${timeLabel(job.startTime)}. Nothing was charged.`, link: `/family/job/${j.id}`, jobId: j.id });
    done.expired++;
  }

  const due = await db.collection("jobs").where("payment.status", "==", "scheduled").where("startAt", "<=", Timestamp.fromMillis(nowMs + HOLD_WINDOW_MS)).get();
  for (const j of due.docs) {
    const job = j.data() as JobDoc;
    if (!["open", "accepted"].includes(job.status)) continue;
    const fam = (await db.doc(`families/${job.familyId}`).get()).data();
    const h = fam?.card?.paymentMethodId && fam.stripeCustomerId
      ? await pay().hold({ jobId: j.id, amountCents: job.payment.amountCents, customerId: fam.stripeCustomerId, paymentMethodId: fam.card.paymentMethodId, description: `Babysitter ${job.date} ${job.startTime}, ${job.hours}h` })
      : { ok: false, error: "No card saved." };
    if (h.ok) { await j.ref.update({ "payment.status": "held", "payment.intentId": h.intentId }); done.held++; continue; }
    await j.ref.update({ "payment.status": "hold_failed", "payment.error": h.error ?? "declined" });
    done.holdFailed++;
    if (fam?.phone) await queue(null, { type: "family_update", to: { phone: fam.phone, channel: "text" }, replyOptions: [], jobCode: job.code,
      message: `${gw.BRAND}: Your card didn't go through for ${dateLabel(job.date)} at ${timeLabel(job.startTime)}. Please update your card in the app within 24 hours, or the booking will be cancelled.` });
  }

  const ended = await db.collection("jobs").where("status", "in", ["accepted", "arrived"]).where("endAt", "<=", Timestamp.fromMillis(nowMs - AUTO_CONFIRM_MS)).get();
  for (const j of ended.docs) {
    const job = j.data() as JobDoc;
    const r = readyToCharge({ status: job.status, doneBySitter: job.doneBySitter, doneByFamily: job.doneByFamily, problem: job.problem, endAtMs: job.endAt.toMillis() }, nowMs);
    if (r.charge && job.payment?.status === "held") { await finishJob(j.id, r.reason ?? "auto"); done.charged++; }
  }

  // A charge that stopped half-way (server restarted) is finished here. Stripe won't charge twice.
  const stuck = await db.collection("jobs").where("payment.status", "==", "capturing").get();
  for (const j of stuck.docs) await finishJob(j.id, "retry");
  return done;
}

export const expireJobs = onSchedule({ schedule: "every 15 minutes", timeZone: "America/New_York", secrets: [STRIPE_KEY] }, async () => {
  const r = await tick(Date.now());
  logger.info("tick", r);
});

/** Emulator only: run the 15-minute check now, pretending the time is ?now=<ms>. */
export const devTick = onRequest({ secrets: [STRIPE_KEY] }, async (req, res) => {
  if (process.env.FUNCTIONS_EMULATOR !== "true") { res.status(404).send("Not found"); return; }
  res.json(await tick(Number(req.query.now) || Date.now()));
});

// ---------- admin ----------
// ---------- deleting accounts ----------

const ACTIVE = ["open", "accepted", "arrived"];

/**
 * The admin removes someone who still has bookings: cancel each booking first. The card hold is
 * released, the babysitter's side and the family are told, then the account can be deleted.
 */
async function adminCancelJob(jobId: string): Promise<void> {
  const jobRef = db.doc(`jobs/${jobId}`);
  await db.runTransaction(async (tx) => {
    const job = (await tx.get(jobRef)).data() as JobDoc | undefined;
    if (!job || !ACTIVE.includes(job.status)) return;
    const offers = await tx.get(db.collection("offers").where("jobId", "==", jobId).where("status", "in", ["sent", "accepted"]));
    tx.update(jobRef, { status: "cancelled", cancelledAt: FieldValue.serverTimestamp(), cancelledBy: "admin" });
    notify(tx, job.familyId, { title: "Booking cancelled", body: `Babysitkinder.com cancelled your booking ${dateLabel(job.date)} at ${timeLabel(job.startTime)}. Nothing is charged.`, link: "/family", jobId });
    for (const o of offers.docs) {
      const od = o.data();
      tx.update(o.ref, { status: "cancelled" });
      if (od.status === "accepted") notify(tx, od.parentId, { title: "Job cancelled", body: `The job ${dateLabel(job.date)} at ${timeLabel(job.startTime)} with the ${job.familyName} was cancelled.`, link: od.selfManaged ? "/sitter" : "/parent", jobId });
      if (od.status === "accepted" && od.channel !== "app" && od.phone) {
        queue(tx, { type: "job_cancelled", to: { phone: od.phone, channel: od.channel, name: od.sitterName }, message: gw.cancelledMessage(summaryOf(job)), replyOptions: [], jobCode: job.code });
      }
    }
  });
  await releaseHold(jobId);
}

/** Cancel every booking this account is part of (as the family, or as the babysitter's side). */
async function adminCancelAllFor(uid: string): Promise<number> {
  const [asFamily, asSitter] = await Promise.all([
    db.collection("jobs").where("familyId", "==", uid).where("status", "in", ACTIVE).get(),
    db.collection("jobs").where("parentId", "==", uid).where("status", "in", ACTIVE).get(),
  ]);
  const ids = [...new Set([...asFamily.docs, ...asSitter.docs].map((d) => d.id))];
  for (const id of ids) await adminCancelJob(id);
  return ids.length;
}

/** Stop if this account still has bookings or jobs in progress, or pay waiting for her bank. */
async function assertNothingPending(uid: string): Promise<void> {
  const fam = await db.collection("jobs").where("familyId", "==", uid).where("status", "in", ACTIVE).limit(1).get();
  if (!fam.empty) throw new HttpsError("failed-precondition", "There are bookings that are still open. Cancel them, or wait until they are finished, then delete the account.");
  const mine = await db.collection("jobs").where("parentId", "==", uid).limit(500).get();
  if (mine.docs.some((d) => ["accepted", "arrived"].includes(d.data().status))) {
    throw new HttpsError("failed-precondition", "There are babysitting jobs coming up. Finish them first, then delete the account.");
  }
  if (mine.docs.some((d) => d.data().payout?.status === "waiting_for_bank")) {
    throw new HttpsError("failed-precondition", "There is pay waiting to be sent. Connect a bank to receive it first, then delete the account.");
  }
}

/** Delete in groups of up to 400 (Firestore's batch limit is 500). */
async function deleteRefs(refs: FirebaseFirestore.DocumentReference[]): Promise<void> {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch();
    refs.slice(i, i + 400).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}

/**
 * Erase an account: its profile, its babysitter cards, open job offers, alerts, ID photos
 * and the sign-in itself. Past bookings stay (they are payment records) but no longer link to a profile.
 */
async function eraseAccount(uid: string, byAdmin = false): Promise<void> {
  if (await isAdmin(uid)) throw new HttpsError("failed-precondition", "Admin accounts can't be deleted here.");
  // The person themselves must finish or cancel first; the admin can delete at any time.
  if (byAdmin) await adminCancelAllFor(uid);
  else await assertNothingPending(uid);
  const [sitters, offers, alerts] = await Promise.all([
    db.collection("sitters").where("parentId", "==", uid).get(),
    db.collection("offers").where("parentId", "==", uid).where("status", "==", "sent").get(),
    db.collection("notifications").where("uid", "==", uid).get(),
  ]);
  await deleteRefs([
    db.doc(`users/${uid}`), db.doc(`families/${uid}`), db.doc(`parents/${uid}`),
    ...sitters.docs.map((d) => d.ref), ...offers.docs.map((d) => d.ref), ...alerts.docs.map((d) => d.ref),
  ]);
  await getStorage().bucket().deleteFiles({ prefix: `ids/${uid}/` }).catch((e) => logger.warn("Could not delete ID photos", e));
  await getAuth().deleteUser(uid).catch((e) => { if (e?.code !== "auth/user-not-found") throw e; });
  logger.info("Account deleted", { uid });
}

/** Someone deletes their own account (from their settings). */
export const deleteMyAccount = onCall(async (req: CallableRequest) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "deleteMyAccount", 5, 3600e3);
  await eraseAccount(uid);
  return { ok: true };
});

/** The admin deletes an account (uid), or one girl's babysitter card signed up by her parent (sitterId). */
export const adminDeleteAccount = onCall(PAY, async (req: CallableRequest<{ uid?: string; sitterId?: string }>) => {
  await requireAdmin(req);
  const { uid, sitterId } = req.data ?? {};
  if (typeof sitterId === "string" && sitterId) {
    const ref = db.doc(`sitters/${sitterId}`);
    const s = (await ref.get()).data();
    if (!s) throw new HttpsError("not-found", "Babysitter not found.");
    if (s.selfManaged) { await eraseAccount(s.parentId, true); return { ok: true }; }
    const busy = await db.collection("jobs").where("sitterId", "==", sitterId).where("status", "in", ["accepted", "arrived"]).get();
    for (const j of busy.docs) await adminCancelJob(j.id);
    const offers = await db.collection("offers").where("sitterId", "==", sitterId).where("status", "==", "sent").get();
    await deleteRefs([ref, ...offers.docs.map((d) => d.ref)]);
    return { ok: true };
  }
  if (typeof uid !== "string" || !uid) throw new HttpsError("invalid-argument", "Missing account.");
  await eraseAccount(uid, true);
  return { ok: true };
});

/**
 * For the admin: accounts that were started but never finished (no IDs sent, no babysitter
 * profile, no daughter added, or the sign-up broke halfway), so they can be cleaned up.
 */
export const adminUnfinishedAccounts = onCall(async (req: CallableRequest) => {
  await requireAdmin(req);
  const authUsers: import("firebase-admin/auth").UserRecord[] = [];
  let token: string | undefined;
  do {
    const page = await getAuth().listUsers(1000, token);
    authUsers.push(...page.users);
    token = page.pageToken;
  } while (token && authUsers.length < 10000);
  const [users, fams, parents, sitters, admins] = await Promise.all(
    ["users", "families", "parents", "sitters", "admins"].map((c) => db.collection(c).get()));
  const byId = (s: FirebaseFirestore.QuerySnapshot) => new Map(s.docs.map((d) => [d.id, d.data()]));
  const U = byId(users), F = byId(fams), P = byId(parents);
  const A = new Set(admins.docs.map((d) => d.id));
  const withGirls = new Set(sitters.docs.map((d) => d.data().parentId as string));

  const out: { uid: string; email: string; name: string; role: string | null; createdAt: string; reason: string }[] = [];
  for (const u of authUsers) {
    if (A.has(u.uid)) continue;
    const ud = U.get(u.uid);
    const role = (ud?.role as string | undefined) ?? null;
    let reason: string | null = null;
    if (!ud) reason = "Sign-up didn’t finish";
    else if (role === "family") {
      const f = F.get(u.uid);
      if (!f) reason = "No family details";
      else if (f.status === "incomplete") reason = f.idsUploaded?.husband || f.idsUploaded?.wife ? "Sent only one ID" : "Never sent the IDs";
    } else if (role === "sitter") {
      if (!withGirls.has(u.uid)) reason = "Never sent her babysitter profile and ID";
    } else if (role === "parent") {
      if (!withGirls.has(u.uid)) reason = "Never added a daughter";
    }
    if (reason) {
      out.push({ uid: u.uid, email: u.email ?? "", name: String(ud?.name ?? P.get(u.uid)?.name ?? ""), role, createdAt: u.metadata.creationTime, reason });
    }
  }
  out.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { accounts: out };
});

/**
 * For testing before going live: remove ALL bookings, offers, texts and dashboard numbers.
 * Card holds are released first. Accounts stay.
 */
export const adminClearBookings = onCall(PAY, async (req: CallableRequest<{ confirm?: string }>) => {
  await requireAdmin(req);
  if (req.data?.confirm !== "CLEAR") throw new HttpsError("invalid-argument", "Not confirmed.");
  const active = await db.collection("jobs").where("status", "in", ACTIVE).get();
  for (const j of active.docs) await releaseHold(j.id).catch((e) => logger.warn("Release failed while clearing", { id: j.id, e }));
  const jobs = (await db.collection("jobs").count().get()).data().count;
  for (const name of ["jobs", "offers", "outbox", "statsDays", "statsEvents", "stats"]) await db.recursiveDelete(db.collection(name));
  const alerts = await db.collection("notifications").where("jobId", "!=", null).get();
  await deleteRefs(alerts.docs.map((d) => d.ref));
  logger.info("Admin cleared all bookings", { jobs });
  return { ok: true, jobs };
});

/** The admin turns test mode on or off (no IDs, no card, no bank, no real money while on). */
export const adminSetTestMode = onCall(async (req: CallableRequest<{ on: boolean }>) => {
  const uid = await requireAdmin(req);
  if (typeof req.data?.on !== "boolean") throw new HttpsError("invalid-argument", "Say on or off.");
  await db.doc("config/app").set({ testMode: req.data.on, testModeBy: uid, testModeAt: FieldValue.serverTimestamp() }, { merge: true });
  testCache = null;
  return { ok: true, testMode: req.data.on };
});

export const reviewFamily = onCall(async (req: CallableRequest<{ familyId: string; approve: boolean; note?: string }>) => {
  await requireAdmin(req);
  const { familyId, approve } = req.data ?? ({} as { familyId: string; approve: boolean });
  const note = String(req.data?.note ?? "").slice(0, 300);
  if (typeof familyId !== "string" || typeof approve !== "boolean") throw new HttpsError("invalid-argument", "Missing family.");
  const ref = db.doc(`families/${familyId}`);
  const fam = (await ref.get()).data();
  if (!fam) throw new HttpsError("not-found", "Family not found.");
  if (approve) {
    const bucket = getStorage().bucket();
    const [[h], [w]] = await Promise.all([bucket.file(`ids/${familyId}/husband.jpg`).exists(), bucket.file(`ids/${familyId}/wife.jpg`).exists()]);
    if (!h || !w) throw new HttpsError("failed-precondition", "Both ID photos are needed before approving.");
  }
  await ref.update({ status: approve ? "verified" : "rejected", reviewNote: note, reviewedAt: FieldValue.serverTimestamp() });
  if (fam.phone) {
    await queue(null, { type: "family_update", to: { phone: fam.phone, channel: "text" }, replyOptions: [],
      message: approve ? `${gw.BRAND}: You're approved! You can book a babysitter now.` : `${gw.BRAND}: We couldn't approve your sign-up yet. ${note || "Please check your ID photos."}` });
  }
  return { ok: true };
});

export const reviewSitter = onCall(async (req: CallableRequest<{ sitterId: string; approve: boolean }>) => {
  await requireAdmin(req);
  const { sitterId, approve } = req.data ?? ({} as { sitterId: string; approve: boolean });
  if (typeof sitterId !== "string" || typeof approve !== "boolean") throw new HttpsError("invalid-argument", "Missing babysitter.");
  const ref = db.doc(`sitters/${sitterId}`);
  const sitter = (await ref.get()).data();
  if (!sitter) throw new HttpsError("not-found", "Babysitter not found.");
  // A babysitter who signed herself up (18+) must have sent a photo ID.
  if (approve && sitter.selfManaged) {
    if (!(sitter.age >= 18)) throw new HttpsError("failed-precondition", "She must be 18 or older to sign up herself.");
    if (!(await testMode())) { // in test mode no ID is needed
      const [hasId] = await getStorage().bucket().file(`ids/${sitter.parentId}/self.jpg`).exists();
      if (!hasId) throw new HttpsError("failed-precondition", "She hasn't sent a photo ID yet.");
    }
  }
  await ref.update({ status: approve ? "approved" : "blocked", reviewedAt: FieldValue.serverTimestamp() });
  return { ok: true };
});

// ---------- phone alerts ----------
/** Send each new alert to the person's phones through Expo's push service. */
export const sendPush = onDocumentCreated({ document: "notifications/{id}", retry: false }, async (event) => {
  const n = event.data?.data();
  if (!n?.uid) return;
  const user = (await db.doc(`users/${n.uid}`).get()).data();
  const tokens: string[] = (user?.pushTokens ?? []).filter((t: unknown) => typeof t === "string" && t.startsWith("ExponentPushToken"));
  if (!tokens.length) return;
  const res = await fetch(EXPO_PUSH_URL.value(), {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(tokens.map((to) => ({ to, title: n.title, body: n.body, sound: "default", data: { link: n.link ?? null } }))),
  }).catch((e: Error) => ({ ok: false, status: 0, statusText: e.message, json: async () => ({}) }) as Response);
  const body = (await res.json().catch(() => ({}))) as { data?: { status: string; details?: { error?: string } }[] };
  // Forget phones that uninstalled the app.
  const dead = tokens.filter((_t, i) => body.data?.[i]?.details?.error === "DeviceNotRegistered");
  if (dead.length) await db.doc(`users/${n.uid}`).update({ pushTokens: FieldValue.arrayRemove(...dead) });
  await event.data!.ref.update({ pushed: res.ok ? tokens.length - dead.length : 0 });
});

// ---------- running totals for the admin app ----------
/** Keep the admin counters up to date. Each change is counted once, even if Firebase retries. */
export const jobStats = onDocumentWritten({ document: "jobs/{id}", retry: true }, async (event) => {
  const delta = statsDelta(event.data?.before.data(), event.data?.after.data());
  if (!delta) return;
  const day = todayLocal();
  const inc = (c: Record<string, number | undefined>) =>
    Object.fromEntries(Object.entries(c).map(([k, v]) => [k, FieldValue.increment(v ?? 0)]));
  const mark = db.doc(`statsEvents/${event.id}`);
  await db.runTransaction(async (tx) => {
    if ((await tx.get(mark)).exists) return;
    tx.set(mark, { at: FieldValue.serverTimestamp(), expireAt: Timestamp.fromMillis(Date.now() + 7 * 864e5) });
    const body = { ...inc(delta.totals as Record<string, number>), byArea: { [delta.area]: inc(delta.byArea as Record<string, number>) } };
    tx.set(db.doc(`statsDays/${day}`), { day, ...body }, { merge: true });
    tx.set(db.doc("stats/all"), body, { merge: true });
  });
});
