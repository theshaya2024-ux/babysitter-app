/** Shared server pieces: the database, secrets, sign-in checks, limits, texts and alerts. */
import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore, Timestamp, Transaction } from "firebase-admin/firestore";
import { setGlobalOptions } from "firebase-functions/v2";
import { HttpsError, CallableRequest } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";

import * as gw from "./gateway";
import { makePayments, Payments } from "./payments";

initializeApp();
export const db = getFirestore();
setGlobalOptions({ maxInstances: 10, region: "us-east4" });

export const GATEWAY_URL = defineString("GATEWAY_OUTBOUND_URL", { default: "", description: "Where we POST texts/calls for the phone company. Empty = keep them in the outbox only." });
export const GATEWAY_SIGNING_SECRET = defineSecret("GATEWAY_SIGNING_SECRET");
export const GATEWAY_INBOUND_KEY = defineSecret("GATEWAY_INBOUND_KEY");
export const MAPS_KEY = defineSecret("GOOGLE_MAPS_API_KEY");
export const STRIPE_KEY = defineSecret("STRIPE_SECRET_KEY"); // "fake" on the emulator
export const STRIPE_WEBHOOK_SECRET = defineSecret("STRIPE_WEBHOOK_SECRET");
// Optional settings in functions/.env (with sensible defaults, so nothing asks at deploy time).
export const EXPO_PUSH_URL = { value: () => process.env.EXPO_PUSH_URL || "https://exp.host/--/api/v2/push/send" }; // Expo's phone-alert service
export const APP_URL = { value: () => process.env.APP_URL || "https://babysitkinder.com" }; // the public website (Stripe sends people back here)
export const PAY = { secrets: [STRIPE_KEY] };
let payments: Payments | null = null;
export const pay = () => (payments ??= makePayments(STRIPE_KEY.value()));

let testCache: { on: boolean; at: number } | null = null;
export async function testMode(): Promise<boolean> {
  if (testCache && Date.now() - testCache.at < 15_000) return testCache.on;
  const on = (await db.doc("config/app").get()).data()?.testMode === true;
  testCache = { on, at: Date.now() };
  return on;
}
export async function isAdmin(uid: string | undefined): Promise<boolean> {
  if (!uid) return false;
  return (await db.doc(`admins/${uid}`).get()).exists;
}
export function requireAuth(req: CallableRequest): string {
  if (!req.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
  return req.auth.uid;
}
/**
 * Simple limit on how often one person (or phone) may do something, so nobody can flood
 * the app with bookings, texts or card pages. Throws "Too many tries" when over the limit.
 */
export async function rateLimit(who: string, action: string, max: number, windowMs: number): Promise<void> {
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

export async function requireAdmin(req: CallableRequest): Promise<string> {
  const uid = requireAuth(req);
  if (!(await isAdmin(uid))) throw new HttpsError("permission-denied", "Admins only.");
  return uid;
}

/** Queue a text or call. The sendOutbox trigger delivers it to the phone/text company. */
export function queue(tx: Transaction | null, msg: Omit<gw.Outbound, "id" | "createdAt">) {
  const ref = db.collection("outbox").doc();
  const data = { ...msg, id: ref.id, createdAt: new Date().toISOString(), status: "queued", attempts: 0 };
  return tx ? tx.set(ref, data) : ref.set(data);
}

/**
 * An alert for one person: shown in their app (alerts box) and sent to their phone.
 * `link` is the app page to open when they tap it.
 */
export function notify(tx: Transaction | null, uid: string | null | undefined, a: { title: string; body: string; link?: string; jobId?: string }) {
  if (!uid) return;
  const ref = db.collection("notifications").doc();
  const data = { uid, ...a, read: false, createdAt: FieldValue.serverTimestamp() };
  return tx ? tx.set(ref, data) : ref.set(data);
}

/** Forget the cached test-mode switch (after the admin flips it). */
export function resetTestCache() { testCache = null; }
