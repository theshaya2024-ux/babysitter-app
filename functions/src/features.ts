/**
 * Trust, support and growth features (server side, so nobody can cheat from the app):
 *   - verification   admin approves, rejects, asks for more info, suspends or reinstates (with an audit log)
 *   - reviews        families and babysitters rate each other after a finished booking
 *   - help center    support tickets with replies; safety reports go only to owner admins
 *   - referrals      every family gets an invite code; both families earn free bookings
 *   - admin tools    retry a failed text, change referral rewards
 */
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError, onCall, CallableRequest } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";

import * as gw from "./gateway";
import { db, isAdmin, notify, queue, rateLimit, requireAdmin, requireAuth, testMode } from "./core";

// ---------- audit log ----------

/** Every decision an admin makes is written down: who, when, what changed and why. */
export async function audit(adminUid: string, a: { action: string; targetKind: string; targetId: string; targetName?: string; from?: string | null; to?: string | null; note?: string }) {
  const email = (await getAuth().getUser(adminUid).catch(() => null))?.email ?? "";
  await db.collection("auditLogs").add({
    adminUid, adminEmail: email, ...a, targetName: a.targetName ?? "", from: a.from ?? null, to: a.to ?? null, note: a.note ?? "",
    at: FieldValue.serverTimestamp(),
  });
}

/** Owner admins see everything. Staff admins (admins/{uid}.role == "staff") don't see safety reports. */
export async function isOwnerAdmin(uid: string): Promise<boolean> {
  const d = await db.doc(`admins/${uid}`).get();
  return d.exists && d.data()?.role !== "staff";
}

// ---------- verification ----------

export type VerifyAction = "approve" | "reject" | "needs_info" | "suspend" | "reinstate";
const ACTIONS: VerifyAction[] = ["approve", "reject", "needs_info", "suspend", "reinstate"];

/**
 * What a decision changes the status to. Families: verified / rejected / needs_info / suspended.
 * Babysitters: approved / rejected / needs_info / suspended. ("blocked" is the old word for rejected.)
 */
export function nextStatus(kind: "family" | "sitter", action: VerifyAction, from: string): string {
  const ok = kind === "family" ? "verified" : "approved";
  if (action === "approve") return ok;
  if (action === "reinstate") {
    if (from !== "suspended") throw new HttpsError("failed-precondition", "Only a suspended account can be reinstated.");
    return ok;
  }
  if (action === "reject") return "rejected";
  if (action === "needs_info") return "needs_info";
  return "suspended";
}

const STATUS_WORD: Record<string, string> = {
  verified: "approved", approved: "approved", rejected: "not approved", needs_info: "waiting for more information", suspended: "on hold",
};

/** The admin's one place for verification decisions. */
export async function setVerification(adminUid: string, kind: "family" | "sitter", id: string, action: VerifyAction, noteRaw: unknown): Promise<string> {
  if (!ACTIONS.includes(action)) throw new HttpsError("invalid-argument", "Choose approve, reject, ask for more info, suspend or reinstate.");
  const note = String(noteRaw ?? "").trim().slice(0, 300);
  if (action === "needs_info" && !note) throw new HttpsError("invalid-argument", "Write what information is missing, so they know what to send.");
  const ref = db.doc(`${kind === "family" ? "families" : "sitters"}/${id}`);
  const doc = (await ref.get()).data();
  if (!doc) throw new HttpsError("not-found", kind === "family" ? "Family not found." : "Babysitter not found.");
  const from = String(doc.status ?? "");
  const to = nextStatus(kind, action, from);

  if (to === "verified" || to === "approved") {
    const bucket = getStorage().bucket();
    if (kind === "family") {
      const [[h], [w]] = await Promise.all([bucket.file(`ids/${id}/husband.jpg`).exists(), bucket.file(`ids/${id}/wife.jpg`).exists()]);
      if (!h || !w) throw new HttpsError("failed-precondition", "Both ID photos are needed before approving.");
    } else if (doc.selfManaged) { // a babysitter 18+ who signed herself up must have sent a photo ID
      if (!(doc.age >= 18)) throw new HttpsError("failed-precondition", "She must be 18 or older to sign up herself.");
      if (!(await testMode())) {
        const [hasId] = await bucket.file(`ids/${doc.parentId}/self.jpg`).exists();
        if (!hasId) throw new HttpsError("failed-precondition", "She hasn't sent a photo ID yet.");
      }
    } else if (doc.parentalConsent !== true) {
      throw new HttpsError("failed-precondition", "Her parent's consent is missing.");
    }
  }

  await ref.update({
    status: to, reviewNote: note, reviewedAt: FieldValue.serverTimestamp(), reviewedBy: adminUid,
    ...(to === "suspended" ? { suspendedAt: FieldValue.serverTimestamp() } : {}),
  });
  // A suspended babysitter's open job offers are taken away at once.
  if (kind === "sitter" && to !== "approved") {
    const offers = await db.collection("offers").where("sitterId", "==", id).where("status", "==", "sent").get();
    await Promise.all(offers.docs.map((o) => o.ref.update({ status: "withdrawn" })));
  }

  const name = kind === "family" ? `${doc.familyName || doc.husbandName || ""} family`.trim() : String(doc.firstName ?? "");
  await audit(adminUid, { action: `${kind}_${action}`, targetKind: kind, targetId: id, targetName: name, from, to, note });

  // Tell them (app alert and a text).
  const ownerUid = kind === "family" ? id : String(doc.parentId);
  const self = kind === "sitter" && doc.selfManaged === true;
  const who = kind === "family" || self ? "Your account" : `${doc.firstName}'s babysitter profile`;
  const link = kind === "family" ? "/family" : self ? "/sitter" : "/parent";
  let title: string, body: string;
  if (to === "verified") { title = "You're approved!"; body = "Your IDs were checked. You can book a babysitter now."; }
  else if (to === "approved") { title = self ? "You're approved!" : `${doc.firstName} is approved`; body = self ? "You'll now get job offers from families nearby." : `${doc.firstName} will now get job offers from families nearby.`; }
  else if (to === "needs_info") { title = "We need a little more information"; body = note; }
  else if (to === "rejected") { title = `${who} was not approved`; body = note || "Please check your details and ID photos, or contact us through Help."; }
  else { title = `${who} is on hold`; body = `${note ? note + " " : ""}Please contact us through Help in the app.`; }
  await notify(null, ownerUid, { title, body, link });
  const phone = kind === "family" ? doc.phone : (await db.doc(`parents/${doc.parentId}`).get()).data()?.phone;
  if (phone) {
    await queue(null, { type: kind === "family" ? "family_update" : "parent_update", to: { phone, channel: "text" }, replyOptions: [],
      message: `${gw.BRAND}: ${title}. ${body}`.slice(0, 480) });
  }
  return `${name || "Account"} is now ${STATUS_WORD[to] ?? to}.`;
}

export const adminSetStatus = onCall(async (req: CallableRequest<{ kind: "family" | "sitter"; id: string; action: VerifyAction; note?: string }>) => {
  const uid = await requireAdmin(req);
  const { kind, id, action, note } = req.data ?? ({} as { kind: "family"; id: string; action: VerifyAction });
  if ((kind !== "family" && kind !== "sitter") || typeof id !== "string" || !id) throw new HttpsError("invalid-argument", "Missing account.");
  return { ok: true, message: await setVerification(uid, kind, id, action, note) };
});

// ---------- reviews ----------

const REVIEW_DAYS = 30;
interface Rating { sum: number; count: number; avg: number }
const addRating = (r: Partial<Rating> | undefined, stars: number, sign = 1): Rating => {
  const sum = Math.max(0, (r?.sum ?? 0) + sign * stars);
  const count = Math.max(0, (r?.count ?? 0) + sign);
  return { sum, count, avg: count ? Math.round((sum / count) * 10) / 10 : 0 };
};

/** After a finished booking, the family rates the babysitter and the babysitter (or her parent) rates the family. Once each. */
export const submitReview = onCall(async (req: CallableRequest<{ jobId: string; stars: number; text?: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "submitReview", 20, 3600e3);
  const jobId = String(req.data?.jobId ?? "");
  const stars = Number(req.data?.stars);
  const text = String(req.data?.text ?? "").trim().replace(/\s+/g, " ").slice(0, 300);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new HttpsError("invalid-argument", "Choose 1 to 5 stars.");
  const jobRef = db.doc(`jobs/${jobId}`);
  return db.runTransaction(async (tx) => {
    const job = jobId ? (await tx.get(jobRef)).data() : undefined;
    const by = job?.familyId === uid ? "family" : job?.parentId === uid ? "sitter" : null;
    if (!job || !by) throw new HttpsError("permission-denied", "You can only review people you booked through Babysitkinder.com.");
    if (job.status !== "completed") throw new HttpsError("failed-precondition", "You can leave a review after the booking is finished.");
    const done = job.completedAt?.toMillis?.() ?? 0;
    if (done && Date.now() - done > REVIEW_DAYS * 864e5) throw new HttpsError("failed-precondition", `Reviews can be left up to ${REVIEW_DAYS} days after the booking.`);
    const reviewRef = db.doc(`reviews/${jobId}_${by}`);
    if ((await tx.get(reviewRef)).exists) throw new HttpsError("already-exists", "You already reviewed this booking.");
    const targetRef = by === "family" ? db.doc(`sitters/${job.sitterId}`) : db.doc(`families/${job.familyId}`);
    const target = job.sitterId || by === "sitter" ? await tx.get(targetRef) : null;
    // writes
    tx.set(reviewRef, {
      jobId, by, fromUid: uid, fromName: by === "family" ? job.familyName : job.sitterName,
      aboutKind: by === "family" ? "sitter" : "family", aboutId: by === "family" ? job.sitterId : job.familyId,
      aboutUid: by === "family" ? job.parentId : job.familyId, aboutName: by === "family" ? job.sitterName : job.familyName,
      stars, text, status: "visible", jobDate: job.date, createdAt: FieldValue.serverTimestamp(),
    });
    if (target?.exists) tx.update(targetRef, { rating: addRating(target.data()?.rating, stars) });
    tx.update(jobRef, { [by === "family" ? "reviewedByFamily" : "reviewedBySitter"]: true });
    return { ok: true };
  });
});

/** The person a review is about can report it (rude, untrue, private details). The admin then decides. */
export const reportReview = onCall(async (req: CallableRequest<{ reviewId: string; reason: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "reportReview", 10, 3600e3);
  const ref = db.doc(`reviews/${String(req.data?.reviewId ?? "") || "x"}`);
  const r = (await ref.get()).data();
  if (!r || r.aboutUid !== uid) throw new HttpsError("permission-denied", "You can only report reviews about you.");
  const reason = String(req.data?.reason ?? "").trim().slice(0, 500);
  if (!reason) throw new HttpsError("invalid-argument", "Please write what is wrong with this review.");
  if (r.status === "hidden") return { ok: true };
  await ref.update({ status: "reported", report: { reason, at: FieldValue.serverTimestamp() } });
  return { ok: true };
});

/** Admin: hide a review (it stops counting in the average) or keep it. */
export const adminReviewDecision = onCall(async (req: CallableRequest<{ reviewId: string; action: "hide" | "keep"; note?: string }>) => {
  const adminUid = await requireAdmin(req);
  const action = req.data?.action;
  if (action !== "hide" && action !== "keep") throw new HttpsError("invalid-argument", "Choose hide or keep.");
  const ref = db.doc(`reviews/${String(req.data?.reviewId ?? "") || "x"}`);
  const note = String(req.data?.note ?? "").slice(0, 300);
  const r = await db.runTransaction(async (tx) => {
    const rev = (await tx.get(ref)).data();
    if (!rev) throw new HttpsError("not-found", "Review not found.");
    const targetRef = db.doc(`${rev.aboutKind === "sitter" ? "sitters" : "families"}/${rev.aboutId}`);
    const target = await tx.get(targetRef);
    const wasCounted = rev.status !== "hidden";
    const counted = action === "keep";
    if (target.exists && wasCounted !== counted) tx.update(targetRef, { rating: addRating(target.data()?.rating, rev.stars, counted ? 1 : -1) });
    tx.update(ref, { status: counted ? "visible" : "hidden", decision: { action, note, by: adminUid, at: FieldValue.serverTimestamp() } });
    return rev;
  });
  await audit(adminUid, { action: `review_${action}`, targetKind: "review", targetId: ref.id, targetName: `${r.fromName} → ${r.aboutName}`, from: r.status, to: action === "keep" ? "visible" : "hidden", note });
  if (r.report && r.aboutUid) await notify(null, r.aboutUid, { title: "We looked at the review you reported", body: action === "hide" ? "It was removed. Thank you for telling us." : "It follows our rules, so it stays. Contact us through Help with any questions." });
  return { ok: true };
});

// ---------- help center ----------

export const TICKET_CATEGORIES = ["problem", "cancellation", "safety", "payment", "account", "contact"] as const;
type Category = (typeof TICKET_CATEGORIES)[number];
const CATEGORY_NAME: Record<Category, string> = {
  problem: "Problem", cancellation: "Cancellation", safety: "Safety concern", payment: "Payment problem", account: "Account problem", contact: "Message",
};

async function whoIs(uid: string) {
  const [user, fam, par, auth] = await Promise.all([
    db.doc(`users/${uid}`).get(), db.doc(`families/${uid}`).get(), db.doc(`parents/${uid}`).get(), getAuth().getUser(uid).catch(() => null),
  ]);
  const f = fam.data(), p = par.data();
  return {
    role: String(user.data()?.role ?? ""),
    name: f ? `${f.familyName || f.husbandName || ""} family`.trim() : String(p?.name ?? user.data()?.name ?? ""),
    phone: String(f?.phone ?? p?.phone ?? ""), email: auth?.email ?? "",
  };
}

/** Anyone signed in can open a support request. Safety reports are urgent and only owner admins can read them. */
export const createTicket = onCall(async (req: CallableRequest<{ category: Category; subject?: string; message: string; jobId?: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "createTicket", 10, 3600e3);
  const category = req.data?.category;
  if (!TICKET_CATEGORIES.includes(category)) throw new HttpsError("invalid-argument", "Choose what your request is about.");
  const message = String(req.data?.message ?? "").trim().slice(0, 2000);
  if (message.length < 5) throw new HttpsError("invalid-argument", "Please tell us a little more about what happened.");
  const subject = String(req.data?.subject ?? "").trim().slice(0, 120) || CATEGORY_NAME[category];
  let jobId: string | null = null;
  if (req.data?.jobId) {
    const job = (await db.doc(`jobs/${String(req.data.jobId)}`).get()).data();
    if (!job || (job.familyId !== uid && job.parentId !== uid)) throw new HttpsError("permission-denied", "That booking isn't yours.");
    jobId = String(req.data.jobId);
  }
  const me = await whoIs(uid);
  const ref = db.collection("tickets").doc();
  const batch = db.batch();
  batch.set(ref, {
    uid, ...me, category, subject, jobId, status: "open", priority: category === "safety" ? "urgent" : "normal",
    restricted: category === "safety", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    lastFrom: "user", unreadForUser: false, unreadForAdmin: true, messages: 1,
  });
  batch.set(ref.collection("messages").doc(), { from: "user", text: message, at: FieldValue.serverTimestamp() });
  await batch.commit();
  logger.info("Support ticket", { id: ref.id, category });
  return { ok: true, ticketId: ref.id };
});

/** The person writes more on their own request. A resolved request opens again. */
export const replyTicket = onCall(async (req: CallableRequest<{ ticketId: string; text: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "replyTicket", 30, 3600e3);
  const ref = db.doc(`tickets/${String(req.data?.ticketId ?? "") || "x"}`);
  const t = (await ref.get()).data();
  if (!t || t.uid !== uid) throw new HttpsError("permission-denied", "Not your request.");
  const text = String(req.data?.text ?? "").trim().slice(0, 2000);
  if (!text) throw new HttpsError("invalid-argument", "Write a message first.");
  await ref.collection("messages").add({ from: "user", text, at: FieldValue.serverTimestamp() });
  await ref.update({ status: t.status === "resolved" ? "open" : t.status, lastFrom: "user", unreadForAdmin: true, updatedAt: FieldValue.serverTimestamp(), messages: FieldValue.increment(1) });
  return { ok: true };
});

/** Admin answers a request and/or moves it to In progress or Resolved. The person is told. */
export const adminTicket = onCall(async (req: CallableRequest<{ ticketId: string; status?: string; reply?: string }>) => {
  const adminUid = await requireAdmin(req);
  const ref = db.doc(`tickets/${String(req.data?.ticketId ?? "") || "x"}`);
  const t = (await ref.get()).data();
  if (!t) throw new HttpsError("not-found", "Request not found.");
  if (t.restricted && !(await isOwnerAdmin(adminUid))) throw new HttpsError("permission-denied", "Only the owner can open safety reports.");
  const status = req.data?.status;
  if (status !== undefined && !["open", "in_progress", "resolved"].includes(status)) throw new HttpsError("invalid-argument", "Unknown status.");
  const reply = String(req.data?.reply ?? "").trim().slice(0, 2000);
  if (!reply && !status) throw new HttpsError("invalid-argument", "Write an answer or change the status.");
  if (reply) await ref.collection("messages").add({ from: "admin", text: reply, at: FieldValue.serverTimestamp(), adminUid });
  await ref.update({
    ...(status ? { status } : {}), ...(reply ? { lastFrom: "admin", unreadForUser: true, messages: FieldValue.increment(1) } : {}),
    unreadForAdmin: false, updatedAt: FieldValue.serverTimestamp(),
  });
  if (status && status !== t.status) await audit(adminUid, { action: "ticket_status", targetKind: "ticket", targetId: ref.id, targetName: `${CATEGORY_NAME[t.category as Category] ?? t.category}: ${t.subject}`, from: t.status, to: status });
  const word = status === "resolved" ? "is resolved" : status === "in_progress" ? "is being looked at" : "has an update";
  await notify(null, t.uid, { title: `Your request ${reply ? "has a new answer" : word}`, body: reply ? reply.slice(0, 140) : t.subject, link: `/help/${ref.id}` });
  return { ok: true };
});

// ---------- referrals ----------

export interface ReferralConfig { enabled: boolean; referrerFreeBookings: number; refereeFreeBookings: number; maxPerFamily: number }
export const REFERRAL_DEFAULTS: ReferralConfig = { enabled: true, referrerFreeBookings: 1, refereeFreeBookings: 1, maxPerFamily: 10 };
export async function referralConfig(): Promise<ReferralConfig> {
  return { ...REFERRAL_DEFAULTS, ...((await db.doc("config/referrals").get()).data() as Partial<ReferralConfig> | undefined) };
}
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const cleanCode = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);

async function requireFamily(uid: string) {
  const fam = (await db.doc(`families/${uid}`).get()).data();
  if (!fam) throw new HttpsError("failed-precondition", "Only families can invite other families. Finish your family sign-up first.");
  return fam;
}

/** The family's own invite code (made the first time), its rewards and how many friends joined. */
export const getMyReferral = onCall(async (req: CallableRequest) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "getMyReferral", 60, 3600e3);
  const fam = await requireFamily(uid);
  let code: string = fam.referral?.code;
  if (!code) {
    const base = (norm(fam.familyName || fam.husbandName).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "FAMILY");
    for (let i = 0; i < 8 && !code; i++) {
      const tail = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
      const tryCode = `${base}${tail}`;
      code = await db.runTransaction(async (tx) => {
        const ref = db.doc(`referralCodes/${tryCode}`);
        if ((await tx.get(ref)).exists) return "";
        tx.set(ref, { uid, createdAt: FieldValue.serverTimestamp() });
        tx.update(db.doc(`families/${uid}`), { referral: { code: tryCode } });
        return tryCode;
      });
    }
    if (!code) throw new HttpsError("unavailable", "Please try again.");
  }
  const mine = await db.collection("referrals").where("referrerUid", "==", uid).get();
  const list = mine.docs.map((d) => d.data());
  return {
    code, config: await referralConfig(),
    joined: list.length, rewarded: list.filter((r) => r.status === "rewarded").length,
    bonusFreeBookings: fam.bonusFreeBookings ?? 0,
    friends: list.map((r) => ({ name: String(r.refereeName ?? "A family"), status: r.status })).slice(0, 50),
  };
});

/**
 * A new family enters the code of the family that invited them. Checks against cheating:
 * not your own code, a family only once, only new accounts, not the same phone, email or address
 * as the inviter, and a limit per inviting family. The reward only comes after the new family
 * is approved (IDs checked) and finishes a real, paid booking.
 */
export const applyReferral = onCall(async (req: CallableRequest<{ code: string }>) => {
  const uid = requireAuth(req);
  await rateLimit(uid, "applyReferral", 8, 3600e3);
  const cfg = await referralConfig();
  if (!cfg.enabled) throw new HttpsError("failed-precondition", "Invites are paused right now.");
  const code = cleanCode(req.data?.code);
  if (code.length < 5) throw new HttpsError("invalid-argument", "Please check the invite code.");
  const fam = await requireFamily(uid);
  const user = await getAuth().getUser(uid);
  if (Date.now() - Date.parse(user.metadata.creationTime) > 14 * 864e5) throw new HttpsError("failed-precondition", "Invite codes are for new families (within 14 days of signing up).");
  const owner = (await db.doc(`referralCodes/${code}`).get()).data();
  if (!owner) throw new HttpsError("not-found", "We don't know this invite code. Please check it.");
  if (owner.uid === uid) throw new HttpsError("failed-precondition", "That is your own invite code. Share it with another family.");
  const inviter = (await db.doc(`families/${owner.uid}`).get()).data();
  if (!inviter) throw new HttpsError("not-found", "We don't know this invite code. Please check it.");
  const inviterEmail = (await getAuth().getUser(owner.uid).catch(() => null))?.email;
  const same = (a: unknown, b: unknown) => norm(a) !== "" && norm(a) === norm(b);
  if (same(fam.phone, inviter.phone) || same(fam.address, inviter.address) || same(user.email, inviterEmail)) {
    throw new HttpsError("failed-precondition", "An invite code can't be used by the same household.");
  }
  const refRef = db.doc(`referrals/${uid}`);
  await db.runTransaction(async (tx) => {
    if ((await tx.get(refRef)).exists) throw new HttpsError("already-exists", "You already used an invite code.");
    const count = (await tx.get(db.collection("referrals").where("referrerUid", "==", owner.uid))).size;
    if (count >= cfg.maxPerFamily) throw new HttpsError("resource-exhausted", "This invite code has been used the most times allowed.");
    tx.set(refRef, {
      referrerUid: owner.uid, refereeUid: uid, code, status: "joined",
      refereeName: `${fam.familyName || fam.husbandName || ""} family`.trim(), createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(db.doc(`families/${uid}`), { referredBy: code });
  });
  await notify(null, owner.uid, { title: "A family used your invite", body: "You both get your reward after they are approved and finish their first booking.", link: "/family/invite" });
  return { ok: true, message: `Invite code accepted! After you're approved and finish your first booking, you get ${cfg.refereeFreeBookings} extra booking${cfg.refereeFreeBookings === 1 ? "" : "s"} with no transaction fee.` };
});

/** Called after a real, paid booking is finished: reward the invite (once). */
export async function rewardReferral(familyId: string): Promise<void> {
  const ref = db.doc(`referrals/${familyId}`);
  const cfg = await referralConfig();
  const r = await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (!d || d.status !== "joined") return null;
    const fam = (await tx.get(db.doc(`families/${familyId}`))).data();
    if (fam?.status !== "verified") return null;
    const inviter = await tx.get(db.doc(`families/${d.referrerUid}`));
    tx.update(ref, { status: "rewarded", rewardedAt: FieldValue.serverTimestamp(), referrerReward: cfg.referrerFreeBookings, refereeReward: cfg.refereeFreeBookings });
    if (cfg.refereeFreeBookings) tx.update(db.doc(`families/${familyId}`), { bonusFreeBookings: FieldValue.increment(cfg.refereeFreeBookings) });
    if (cfg.referrerFreeBookings && inviter.exists) tx.update(inviter.ref, { bonusFreeBookings: FieldValue.increment(cfg.referrerFreeBookings) });
    return d;
  });
  if (!r) return;
  const n = (k: number) => `${k} booking${k === 1 ? "" : "s"} with no transaction fee`;
  if (cfg.referrerFreeBookings) await notify(null, r.referrerUid, { title: "You earned an invite reward!", body: `${r.refereeName} finished their first booking. You get ${n(cfg.referrerFreeBookings)}.`, link: "/family/invite" });
  if (cfg.refereeFreeBookings) await notify(null, familyId, { title: "Your invite reward is ready", body: `You get ${n(cfg.refereeFreeBookings)}. Thank you for joining!`, link: "/family" });
}

/** Admin: change the rewards and the limit (or pause invites). */
export const adminSetReferralConfig = onCall(async (req: CallableRequest<Partial<ReferralConfig>>) => {
  const adminUid = await requireAdmin(req);
  const d = req.data ?? {};
  const int = (v: unknown, min: number, max: number, label: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new HttpsError("invalid-argument", `${label} must be a whole number from ${min} to ${max}.`);
    return n;
  };
  const before = await referralConfig();
  const next: ReferralConfig = {
    enabled: typeof d.enabled === "boolean" ? d.enabled : before.enabled,
    referrerFreeBookings: d.referrerFreeBookings === undefined ? before.referrerFreeBookings : int(d.referrerFreeBookings, 0, 10, "The inviting family's reward"),
    refereeFreeBookings: d.refereeFreeBookings === undefined ? before.refereeFreeBookings : int(d.refereeFreeBookings, 0, 10, "The new family's reward"),
    maxPerFamily: d.maxPerFamily === undefined ? before.maxPerFamily : int(d.maxPerFamily, 0, 100, "The limit"),
  };
  await db.doc("config/referrals").set({ ...next, updatedAt: FieldValue.serverTimestamp(), updatedBy: adminUid });
  await audit(adminUid, { action: "referral_settings", targetKind: "config", targetId: "referrals", from: JSON.stringify(before), to: JSON.stringify(next) });
  return { ok: true, config: next };
});

// ---------- texts and calls ----------

/** Admin: send a failed text or call again. */
export const adminRetryMessage = onCall(async (req: CallableRequest<{ id: string }>) => {
  const adminUid = await requireAdmin(req);
  const ref = db.doc(`outbox/${String(req.data?.id ?? "") || "x"}`);
  const m = (await ref.get()).data();
  if (!m) throw new HttpsError("not-found", "Message not found.");
  if (m.status === "sent") throw new HttpsError("failed-precondition", "This message was already sent.");
  if (m.retriedAs) throw new HttpsError("failed-precondition", "This message was already sent again.");
  const { id: _id, status: _s, attempts: _a, lastError: _e, sentAt: _t, ...rest } = m;
  const copy = db.collection("outbox").doc();
  await copy.set({ ...rest, id: copy.id, retryOf: ref.id, createdAt: new Date().toISOString(), status: "queued", attempts: 0 });
  await ref.update({ retriedAs: copy.id });
  await audit(adminUid, { action: "message_retry", targetKind: "outbox", targetId: ref.id, to: copy.id });
  return { ok: true };
});

/** Small helper for the admin app: is this admin allowed to read safety reports? */
export const adminWhoAmI = onCall(async (req: CallableRequest) => {
  const uid = requireAuth(req);
  if (!(await isAdmin(uid))) throw new HttpsError("permission-denied", "Admins only.");
  return { owner: await isOwnerAdmin(uid) };
});

