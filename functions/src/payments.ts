/**
 * Card payments and payouts through Stripe.
 *
 * Money flow ("separate charges and transfers"):
 *   1. The family saves a card once (Stripe Checkout in "setup" mode; we never see the card number).
 *   2. A HOLD is placed on the card for the booking total (PaymentIntent with manual capture).
 *   3. When the job is done the hold is CAPTURED (charged).
 *   4. The girl's pay is TRANSFERRED to her father's Stripe account (bank). The app fee stays with us.
 *
 * Set the secret STRIPE_SECRET_KEY to "fake" to use FakePayments (emulator and tests): every call
 * succeeds instantly, except cards whose id contains "declined".
 */
import Stripe from "stripe";

export interface SavedCard { customerId: string; paymentMethodId: string; brand: string; last4: string }
export interface HoldResult { ok: boolean; intentId?: string; error?: string }

export interface Payments {
  readonly fake: boolean;
  ensureCustomer(existingId: string | undefined, info: { email?: string; name: string; uid: string }): Promise<string>;
  /** A Stripe page where the family enters a card. Returns its URL. */
  cardSetupUrl(customerId: string, uid: string, successUrl: string, cancelUrl: string): Promise<string>;
  /** After that page: which card was saved. */
  cardFromCheckout(sessionId: string): Promise<SavedCard & { uid: string }>;
  hold(a: { jobId: string; amountCents: number; customerId: string; paymentMethodId: string; description: string }): Promise<HoldResult>;
  capture(intentId: string, jobId: string): Promise<{ chargeId: string }>;
  release(intentId: string): Promise<void>;
  transfer(a: { jobId: string; amountCents: number; accountId: string; chargeId: string }): Promise<string>;
  ensureAccount(existingId: string | undefined, info: { email?: string; uid: string }): Promise<string>;
  onboardingUrl(accountId: string, returnUrl: string, refreshUrl: string): Promise<string>;
  accountReady(accountId: string): Promise<boolean>;
  event(rawBody: Buffer, signature: string, webhookSecret: string): Stripe.Event;
}

export function makePayments(secretKey: string, onEmulator = process.env.FUNCTIONS_EMULATOR === "true"): Payments {
  const pretend = !secretKey || secretKey === "fake";
  // Pretend payments only ever run on the test computer. Live, a missing key means payments fail safely.
  if (pretend && !onEmulator) return new StripePayments("not_set");
  return pretend ? new FakePayments() : new StripePayments(secretKey);
}

class StripePayments implements Payments {
  readonly fake = false;
  private s: Stripe;
  constructor(key: string) { this.s = new Stripe(key); }

  async ensureCustomer(existingId: string | undefined, info: { email?: string; name: string; uid: string }) {
    if (existingId) return existingId;
    const c = await this.s.customers.create({ email: info.email, name: info.name, metadata: { uid: info.uid } }, { idempotencyKey: `customer-${info.uid}` });
    return c.id;
  }

  async cardSetupUrl(customerId: string, uid: string, successUrl: string, cancelUrl: string) {
    const session = await this.s.checkout.sessions.create({
      mode: "setup", currency: "usd", customer: customerId, client_reference_id: uid,
      success_url: successUrl, cancel_url: cancelUrl, metadata: { uid },
    });
    if (!session.url) throw new Error("Stripe did not return a page address.");
    return session.url;
  }

  async cardFromCheckout(sessionId: string) {
    const session = await this.s.checkout.sessions.retrieve(sessionId, { expand: ["setup_intent.payment_method"] });
    const si = session.setup_intent as Stripe.SetupIntent | null;
    const pm = si?.payment_method as Stripe.PaymentMethod | null;
    if (!pm || !session.customer) throw new Error("No card on this checkout.");
    const customerId = typeof session.customer === "string" ? session.customer : session.customer.id;
    await this.s.customers.update(customerId, { invoice_settings: { default_payment_method: pm.id } });
    return { uid: session.client_reference_id ?? "", customerId, paymentMethodId: pm.id, brand: pm.card?.brand ?? "card", last4: pm.card?.last4 ?? "" };
  }

  async hold(a: { jobId: string; amountCents: number; customerId: string; paymentMethodId: string; description: string }): Promise<HoldResult> {
    try {
      const pi = await this.s.paymentIntents.create({
        amount: a.amountCents, currency: "usd", customer: a.customerId, payment_method: a.paymentMethodId,
        capture_method: "manual", confirm: true, off_session: true, description: a.description,
        transfer_group: `job_${a.jobId}`, metadata: { jobId: a.jobId },
      }, { idempotencyKey: `hold-${a.jobId}` });
      if (pi.status === "requires_capture") return { ok: true, intentId: pi.id };
      return { ok: false, intentId: pi.id, error: `Card hold not approved (${pi.status}).` };
    } catch (e) {
      const err = e as Stripe.errors.StripeError;
      return { ok: false, error: err.message || "The card was declined." };
    }
  }

  async capture(intentId: string, jobId: string) {
    const pi = await this.s.paymentIntents.capture(intentId, {}, { idempotencyKey: `capture-${jobId}` });
    const chargeId = typeof pi.latest_charge === "string" ? pi.latest_charge : pi.latest_charge?.id;
    if (!chargeId) throw new Error("Captured, but Stripe returned no charge.");
    return { chargeId };
  }

  async release(intentId: string) {
    const pi = await this.s.paymentIntents.retrieve(intentId);
    if (pi.status === "requires_capture" || pi.status === "requires_payment_method" || pi.status === "requires_confirmation") {
      await this.s.paymentIntents.cancel(intentId);
    }
  }

  async transfer(a: { jobId: string; amountCents: number; accountId: string; chargeId: string }) {
    const t = await this.s.transfers.create({
      amount: a.amountCents, currency: "usd", destination: a.accountId, source_transaction: a.chargeId,
      transfer_group: `job_${a.jobId}`, metadata: { jobId: a.jobId },
    }, { idempotencyKey: `transfer-${a.jobId}` });
    return t.id;
  }

  async ensureAccount(existingId: string | undefined, info: { email?: string; uid: string }) {
    if (existingId) return existingId;
    const acct = await this.s.accounts.create({
      type: "express", country: "US", email: info.email, business_type: "individual",
      capabilities: { transfers: { requested: true } }, metadata: { uid: info.uid },
    }, { idempotencyKey: `account-${info.uid}` });
    return acct.id;
  }

  async onboardingUrl(accountId: string, returnUrl: string, refreshUrl: string) {
    const link = await this.s.accountLinks.create({ account: accountId, type: "account_onboarding", return_url: returnUrl, refresh_url: refreshUrl });
    return link.url;
  }

  async accountReady(accountId: string) {
    const a = await this.s.accounts.retrieve(accountId);
    return Boolean(a.details_submitted && a.payouts_enabled);
  }

  event(rawBody: Buffer, signature: string, webhookSecret: string) {
    return this.s.webhooks.constructEvent(rawBody, signature, webhookSecret);
  }
}

/** Stand-in used on the emulator and in tests. Never talks to Stripe. */
class FakePayments implements Payments {
  readonly fake = true;
  private n = 0;
  private id(p: string) { return `${p}_fake_${Date.now().toString(36)}${(this.n++).toString(36)}`; }
  async ensureCustomer(existingId: string | undefined) { return existingId ?? this.id("cus"); }
  async cardSetupUrl(_c: string, _u: string, successUrl: string) { return successUrl; }
  async cardFromCheckout(): Promise<SavedCard & { uid: string }> { throw new Error("Fake mode saves cards directly."); }
  async hold(a: { jobId: string; paymentMethodId: string }): Promise<HoldResult> {
    if (a.paymentMethodId.includes("declined")) return { ok: false, error: "Your card was declined." };
    return { ok: true, intentId: `pi_fake_${a.jobId}` };
  }
  async capture(_i: string, jobId: string) { return { chargeId: `ch_fake_${jobId}` }; }
  async release() { /* nothing held for real */ }
  async transfer(a: { jobId: string }) { return `tr_fake_${a.jobId}`; }
  async ensureAccount(existingId: string | undefined) { return existingId ?? this.id("acct"); }
  async onboardingUrl(_a: string, returnUrl: string) { return returnUrl; }
  async accountReady() { return true; }
  event(): Stripe.Event { throw new Error("No webhooks in fake mode."); }
}
