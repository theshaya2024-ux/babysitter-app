/**
 * Babysitter.com server (Firebase Cloud Functions).
 *
 * Everything that involves money, matching or trust runs here, never in the app:
 *   - createJob      family books; prices are recomputed here
 *   - dispatch       finds girls within walking distance and sends offers
 *   - acceptOffer    first girl to accept gets the job (in the app or by text/call)
 *   - gatewayInbound the phone/text company sends replies here
 *   - sendOutbox     every outgoing text/call goes to the phone/text company
 *   - admin tools    approve families (after checking IDs) and babysitters
 */
import { initializeApp } from "firebase-admin/app";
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
import { dateLabel, isHhmm, isIsoDate, localToDate, nowLabel, timeLabel, todayLocal } from "./time";

initializeApp();
const db = getFirestore();
setGlobalOptions({ maxInstances: 10, region: "us-east4" });

const GATEWAY_URL = defineString("GATEWAY_OUTBOUND_URL", { default: "", description: "Where we POST texts/calls for the phone company. Empty = keep them in the outbox only." });
const GATEWAY_SIGNING_SECRET = defineSecret("GATEWAY_SIGNING_SECRET");
const GATEWAY_INBOUND_KEY = defineSecret("GATEWAY_INBOUND_KEY");
const MAPS_KEY = defineSecret("GOOGLE_MAPS_API_KEY");

// ---------- helpers ----------
async function isAdmin(uid: string | undefined): Promise<boolean> {
  if (!uid) return false;
  return (await db.doc(`admins/${uid}`).get()).exists;
}
function requireAuth(req: CallableRequest): string {
  if (!req.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
  return req.auth.uid;
}
async function requireAdmin(req: CallableRequest): Promise<string> {
  const uid = requireAuth(req);
  if (!(await isAdmin(uid))) throw new HttpsError("permission-denied", "Admins only.");
  return uid;
}

interface JobDoc {
  familyId: string; familyName: string; code: string;
  date: string; startTime: string; startAt: Timestamp; hours: number; kids: number;
  neighborhood: string; location: LatLng;
  feeMode: FeeMode; rateCents: number; isFreeBooking: boolean;
  feePerHourCents: number; sitterPerHourCents: number; familyPerHourCents: number;
  sitterTotalCents: number; feeTotalCents: number; familyTotalCents: number;
  status: "open" | "accepted" | "arrived" | "completed" | "cancelled" | "expired";
  sitterId: string | null; parentId: string | null; sitterName: string | null;
  offersSent: number;
}

function summaryOf(job: JobDoc): gw.JobSummary {
  return {
    code: job.code, dateLabel: dateLabel(job.date), startLabel: timeLabel(job.startTime),
    hours: job.hours, kids: job.kids, area: job.neighborhood,
    sitterPerHourCents: job.sitterPerHourCents, sitterTotalCents: job.sitterTotalCents,
  };
}

/** Queue a text or call. The sendOutbox trigger delivers it to the phone/text company. */
function queue(tx: Transaction | null, msg: Omit<gw.Outbound, "id" | "createdAt">) {
  const ref = db.collection("outbox").doc();
  const data = { ...msg, id: ref.id, createdAt: new Date().toISOString(), status: "queued", attempts: 0 };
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
  // Daughters live with their father: copy the location to each of them.
  const sitters = await db.collection("sitters").where("parentId", "==", event.params.uid).get();
  await Promise.all(sitters.docs.map((d) => d.ref.update({ location, neighborhood: after.neighborhood })));
});

/** New daughter: normalize her phone and copy her father's location. */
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
interface CreateJobInput { date: string; startTime: string; hours: number; kids: number; rateCents: number; feeMode: FeeMode; notes?: string }

export const createJob = onCall(async (req: CallableRequest<CreateJobInput>) => {
  const uid = requireAuth(req);
  const d = req.data ?? ({} as CreateJobInput);
  if (!isIsoDate(d.date) || !isHhmm(d.startTime)) throw new HttpsError("invalid-argument", "Pick a date and a start time.");
  if (d.date < todayLocal()) throw new HttpsError("invalid-argument", "That date has passed.");
  const kids = Number(d.kids);
  if (!Number.isInteger(kids) || kids < 1 || kids > 12) throw new HttpsError("invalid-argument", "Number of children must be 1 to 12.");
  const startAt = localToDate(d.date, d.startTime);
  if (startAt.getTime() < Date.now() - 5 * 60_000) throw new HttpsError("invalid-argument", "That start time has passed.");

  const familyRef = db.doc(`families/${uid}`);
  const jobRef = db.collection("jobs").doc();
  const job = await db.runTransaction(async (tx) => {
    const fam = (await tx.get(familyRef)).data();
    if (!fam) throw new HttpsError("failed-precondition", "Finish your family sign-up first.");
    if (fam.status !== "verified") throw new HttpsError("failed-precondition", "Your IDs are still being checked. You can book once you're approved.");
    if (!fam.location) throw new HttpsError("failed-precondition", "We couldn't find your address. Check it in your profile.");
    let q;
    try {
      q = quote({ rateCents: Number(d.rateCents), hours: Number(d.hours), feeMode: d.feeMode, freeBookingsUsed: fam.freeBookingsUsed ?? 0 });
    } catch (e) {
      if (e instanceof PriceError) throw new HttpsError("invalid-argument", e.message);
      throw e;
    }
    const doc: JobDoc = {
      familyId: uid,
      familyName: `${String(fam.familyName || fam.husbandName || "").trim()} family`.trim(),
      code: gw.randomJobCode(),
      date: d.date, startTime: d.startTime, startAt: Timestamp.fromDate(startAt),
      hours: Number(d.hours), kids,
      neighborhood: fam.neighborhood, location: fam.location,
      feeMode: d.feeMode, rateCents: Number(d.rateCents), ...q,
      status: "open", sitterId: null, parentId: null, sitterName: null, offersSent: 0,
    };
    tx.set(jobRef, { ...doc, createdAt: FieldValue.serverTimestamp() });
    tx.set(jobRef.collection("private").doc("details"), {
      address: fam.address, familyPhone: fam.phone, notes: String(d.notes ?? "").slice(0, 500),
    });
    if (q.isFreeBooking) tx.update(familyRef, { freeBookingsUsed: FieldValue.increment(1) });
    return doc;
  });

  const sent = await dispatch(jobRef.id, job);
  return { jobId: jobRef.id, offersSent: sent };
});

/** Find girls who fit and offer them the job. Returns how many offers went out. */
async function dispatch(jobId: string, job: JobDoc): Promise<number> {
  const snap = await db.collection("sitters").where("status", "==", "approved").get();
  const sitters: (SitterForMatch & { firstName: string; phone: string })[] = snap.docs.map((d) => {
    const s = d.data();
    return {
      id: d.id, parentId: s.parentId, status: s.status, location: s.location ?? null,
      maxWalkMinutes: s.maxWalkMinutes ?? 10, minRateCents: s.minRateCents ?? 0, days: s.days ?? [],
      channel: s.channel ?? "text", firstName: s.firstName, phone: s.phone,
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
      phone: s.phone ?? null, channel: s.channel, walkMinutes: m.walkMinutes, status: "sent",
      summary: { ...summary, date: job.date, startTime: job.startTime },
      createdAt: FieldValue.serverTimestamp(),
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
    // her father,
    if (parent?.phone) {
      queue(tx, { type: "parent_update", to: { phone: parent.phone, channel: "text", name: parent.name },
        message: `${gw.BRAND}: ${offer.sitterName} took a job ${summary.dateLabel} at ${summary.startLabel} with the ${job.familyName}, ${details.address ?? job.neighborhood}. ${gw.hoursLabel(job.hours)}, ${dollarsOf(job.sitterTotalCents)} to your account.`,
        replyOptions: [], jobCode: job.code });
    }
    // and the family.
    if (details.familyPhone) {
      queue(tx, { type: "family_update", to: { phone: details.familyPhone, channel: "text" },
        message: `${gw.BRAND}: Good news! ${offer.sitterName} is coming ${summary.dateLabel} at ${summary.startLabel}. She lives about ${offer.walkMinutes} minutes away.`,
        replyOptions: [], jobCode: job.code });
    }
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
    if (parent?.phone) queue(tx, { type: "parent_update", to: { phone: parent.phone, channel: "text" }, message: `${gw.BRAND}: ${job.sitterName} arrived at the ${job.familyName} at ${t}.`, replyOptions: [], jobCode: job.code });
    if (details?.familyPhone) queue(tx, { type: "family_update", to: { phone: details.familyPhone, channel: "text" }, message: `${gw.BRAND}: ${job.sitterName} checked in at ${t}.`, replyOptions: [], jobCode: job.code });
    return gw.checkinMessage(job.sitterName ?? "", t);
  });
}

export const respondToOffer = onCall(async (req: CallableRequest<{ offerId: string; accept: boolean }>) => {
  const uid = requireAuth(req);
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
  const message = await markArrived(String(req.data?.jobId ?? ""), { parentId: uid, familyId: uid });
  return { message };
});

export const completeJob = onCall(async (req: CallableRequest<{ jobId: string }>) => {
  const uid = requireAuth(req);
  const ref = db.doc(`jobs/${String(req.data?.jobId ?? "")}`);
  const job = (await ref.get()).data() as JobDoc | undefined;
  if (!job || job.familyId !== uid) throw new HttpsError("permission-denied", "Not your job.");
  if (job.status !== "arrived" && job.status !== "accepted") throw new HttpsError("failed-precondition", "This job can't be finished now.");
  // Payment step (Stripe) plugs in here: charge familyTotalCents, send sitterTotalCents to the father's account.
  await ref.update({ status: "completed", completedAt: FieldValue.serverTimestamp(), payment: { status: "pending_setup" } });
  return { ok: true };
});

export const cancelJob = onCall(async (req: CallableRequest<{ jobId: string }>) => {
  const uid = requireAuth(req);
  const admin = await isAdmin(uid); // the admin app may cancel any job
  const jobRef = db.doc(`jobs/${String(req.data?.jobId ?? "")}`);
  await db.runTransaction(async (tx) => {
    const job = (await tx.get(jobRef)).data() as JobDoc | undefined;
    if (!job || (job.familyId !== uid && !admin)) throw new HttpsError("permission-denied", "Not your job.");
    if (!["open", "accepted"].includes(job.status)) throw new HttpsError("failed-precondition", "This job can't be cancelled now.");
    const offers = await tx.get(db.collection("offers").where("jobId", "==", jobRef.id).where("status", "in", ["sent", "accepted"]));
    tx.update(jobRef, { status: "cancelled", cancelledAt: FieldValue.serverTimestamp() });
    if (job.isFreeBooking) tx.update(db.doc(`families/${uid}`), { freeBookingsUsed: FieldValue.increment(-1) });
    for (const o of offers.docs) {
      const od = o.data();
      tx.update(o.ref, { status: "cancelled" });
      if (od.status === "accepted" && od.channel !== "app" && od.phone) {
        queue(tx, { type: "job_cancelled", to: { phone: od.phone, channel: od.channel, name: od.sitterName }, message: gw.cancelledMessage(summaryOf(job)), replyOptions: [], jobCode: job.code });
      }
    }
  });
  return { ok: true };
});

// ---------- the phone/text company calls this ----------
/**
 * POST /gatewayInbound   Authorization: Bearer <GATEWAY_INBOUND_KEY>
 * Body: { "phone": "+17185550142", "text": "1", "offerId"?: "...", "channel"?: "text" | "call" }
 * Answer: { "ok": true, "reply": "text to send back / read out", "action": "accept" }
 */
export const gatewayInbound = onRequest({ secrets: [GATEWAY_INBOUND_KEY] }, async (req, res) => {
  if (req.method !== "POST") { res.status(405).json({ ok: false, error: "Use POST." }); return; }
  const auth = String(req.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!gw.keyMatches(GATEWAY_INBOUND_KEY.value(), auth)) { res.status(401).json({ ok: false, error: "Bad key." }); return; }

  const phone = gw.normalizePhone(req.body?.phone);
  if (!phone) { res.status(400).json({ ok: false, error: "Missing or invalid phone." }); return; }
  const { action, jobCode } = gw.parseReply(req.body?.text ?? "");
  const reply = (text: string, extra: Record<string, unknown> = {}) => res.json({ ok: true, action, reply: text, ...extra });

  try {
    const sitterSnap = await db.collection("sitters").where("phone", "==", phone).limit(1).get();
    if (sitterSnap.empty) return void reply(`${gw.BRAND}: We don't know this number. Ask your father to sign you up at babysitter.com.`);
    const sitter = { id: sitterSnap.docs[0].id, ...sitterSnap.docs[0].data() } as { id: string; firstName: string; status: string };

    if (action === "stop") {
      if (sitter.status === "approved") await db.doc(`sitters/${sitter.id}`).update({ status: "paused", pausedBy: "stop_reply" });
      return void reply(`${gw.BRAND}: You won't get more job messages. Your father can turn them back on at babysitter.com.`);
    }
    if (action === "arrived") {
      const jobs = await db.collection("jobs").where("sitterId", "==", sitter.id).where("status", "in", ["accepted", "arrived"]).get();
      const target = jobs.docs.find((d) => !jobCode || d.data().code === jobCode) ?? jobs.docs[0];
      if (!target) return void reply(`${gw.BRAND}: We don't see a job for you right now.`);
      return void reply(await markArrived(target.id, { sitterId: sitter.id }), { jobId: target.id });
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
    return void reply(`${gw.BRAND}: Reply 1 to take a job, 0 to skip, 2 when you arrive, or STOP to stop messages.`);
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

/** Every 15 minutes: close jobs nobody took whose start time has passed. */
export const expireJobs = onSchedule({ schedule: "every 15 minutes", timeZone: "America/New_York" }, async () => {
  const late = await db.collection("jobs").where("status", "==", "open").where("startAt", "<", Timestamp.now()).get();
  for (const j of late.docs) {
    await j.ref.update({ status: "expired" });
    const offers = await db.collection("offers").where("jobId", "==", j.id).where("status", "==", "sent").get();
    await Promise.all(offers.docs.map((o) => o.ref.update({ status: "expired" })));
    const job = j.data() as JobDoc;
    if (job.isFreeBooking) await db.doc(`families/${job.familyId}`).update({ freeBookingsUsed: FieldValue.increment(-1) });
  }
});

// ---------- admin ----------
export const reviewFamily = onCall(async (req: CallableRequest<{ familyId: string; approve: boolean; note?: string }>) => {
  await requireAdmin(req);
  const { familyId, approve, note } = req.data ?? ({} as { familyId: string; approve: boolean });
  const ref = db.doc(`families/${familyId}`);
  const fam = (await ref.get()).data();
  if (!fam) throw new HttpsError("not-found", "Family not found.");
  await ref.update({ status: approve ? "verified" : "rejected", reviewNote: String(note ?? ""), reviewedAt: FieldValue.serverTimestamp() });
  if (fam.phone) {
    await queue(null, { type: "family_update", to: { phone: fam.phone, channel: "text" }, replyOptions: [],
      message: approve ? `${gw.BRAND}: You're approved! You can book a babysitter now.` : `${gw.BRAND}: We couldn't approve your sign-up yet. ${note ?? "Please check your ID photos."}` });
  }
  return { ok: true };
});

export const reviewSitter = onCall(async (req: CallableRequest<{ sitterId: string; approve: boolean }>) => {
  await requireAdmin(req);
  const { sitterId, approve } = req.data ?? ({} as { sitterId: string; approve: boolean });
  const ref = db.doc(`sitters/${sitterId}`);
  if (!(await ref.get()).exists) throw new HttpsError("not-found", "Babysitter not found.");
  await ref.update({ status: approve ? "approved" : "blocked", reviewedAt: FieldValue.serverTimestamp() });
  return { ok: true };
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
