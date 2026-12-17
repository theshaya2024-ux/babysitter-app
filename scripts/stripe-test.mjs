// Stripe fake-card robot: uses Stripe's TEST mode (sk_test_ key) with the app's real payment code.
// A family saves card 4242 on Stripe's real card page, a booking is held and charged, a second one is
// held and released, and a declined card is refused. Nothing touches the live site or real money.
// Run from GitHub: Actions → Stripe fake-card test → Run workflow.
import { chromium } from 'playwright';
import Stripe from 'stripe';
import { makePayments } from './lib/payments.js';

const key = process.env.STRIPE_TEST_KEY || '';
if (!/^(sk|rk)_test_/.test(key)) { console.log('✗ No Stripe TEST key found (it must start with sk_test_). Nothing was tried.'); process.exit(1); }
const pay = makePayments(key, false);
const s = new Stripe(key);
const OUT = process.env.OUT || '/tmp/shots/';
let problems = 0;
const ok = (c, what) => { if (c) console.log('✓', what); else { problems++; console.log('✗', what); } };
async function step(what, fn) { try { await fn(); } catch (e) { problems++; console.log('✗', what, '—', String(e.message || e).split('\n')[0]); } }
const stamp = Date.now().toString(36);
let customerId, card, acct;

await step('make a pretend family in Stripe', async () => {
  customerId = await pay.ensureCustomer(undefined, { email: `robot-${stamp}@example.com`, name: 'Robot family', uid: `robot-${stamp}` });
  ok(customerId.startsWith('cus_'), `pretend family made in Stripe (${customerId})`);
});

await step('save card 4242 on Stripe’s card page', async () => {
  const url = await pay.cardSetupUrl(customerId, `robot-${stamp}`, 'https://babysitkinder.com/family?card={CHECKOUT_SESSION_ID}', 'https://babysitkinder.com/family');
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 420, height: 900 } });
  await p.goto(url); await p.waitForLoadState('networkidle');
  const num = p.locator('#cardNumber');
  if (!(await num.isVisible().catch(() => false))) await p.getByText(/^Card$/).first().click().catch(() => {});
  await num.waitFor({ timeout: 20000 });
  await num.fill('4242 4242 4242 4242'); await p.locator('#cardExpiry').fill('12 / 34'); await p.locator('#cardCvc').fill('123');
  if (await p.locator('#billingName').isVisible().catch(() => false)) await p.locator('#billingName').fill('Robot Family');
  if (await p.locator('#billingPostalCode').isVisible().catch(() => false)) await p.locator('#billingPostalCode').fill('11219');
  await p.screenshot({ path: `${OUT}stripe-card-page.png`, fullPage: true });
  await p.locator('button[type=submit], .SubmitButton').first().click();
  await p.waitForURL(/babysitkinder\.com\/family\?card=/, { timeout: 60000 });
  const sessionId = new URL(p.url()).searchParams.get('card');
  await browser.close();
  card = await pay.cardFromCheckout(sessionId);
  ok(card.last4 === '4242', `card saved: ${card.brand} ending ${card.last4}`);
});

if (card) {
  await step('booking 1: hold, then charge', async () => {
    const h = await pay.hold({ jobId: `robot1-${stamp}`, amountCents: 5400, customerId, paymentMethodId: card.paymentMethodId, description: 'Robot booking 1' });
    ok(h.ok, '$54.00 held on the card (not charged yet)');
    const { chargeId } = await pay.capture(h.intentId, `robot1-${stamp}`);
    const ch = await s.charges.retrieve(chargeId);
    ok(ch.paid && ch.captured && ch.amount === 5400, `job done: $${(ch.amount / 100).toFixed(2)} charged (${chargeId})`);
  });
  await step('booking 2: hold, then cancel', async () => {
    const h = await pay.hold({ jobId: `robot2-${stamp}`, amountCents: 3000, customerId, paymentMethodId: card.paymentMethodId, description: 'Robot booking 2' });
    await pay.release(h.intentId);
    ok((await s.paymentIntents.retrieve(h.intentId)).status === 'canceled', 'cancelled booking: hold released, nothing charged');
  });
}

await step('declined card is refused', async () => {
  const pm = await s.paymentMethods.attach('pm_card_chargeDeclined', { customer: customerId });
  const h = await pay.hold({ jobId: `robot3-${stamp}`, amountCents: 3000, customerId, paymentMethodId: pm.id, description: 'Robot declined' });
  ok(!h.ok, `declined card refused with: "${h.error}"`);
});

await step('babysitter bank page opens', async () => {
  acct = await pay.ensureAccount(undefined, { email: `robot-sit-${stamp}@example.com`, uid: `robot-sit-${stamp}` });
  const url = await pay.onboardingUrl(acct, 'https://babysitkinder.com/sitter', 'https://babysitkinder.com/sitter');
  ok(/^https:\/\/connect\.stripe\.com\//.test(url), 'babysitter "Connect your bank" page made by Stripe');
  ok((await pay.accountReady(acct)) === false, 'until she finishes it, no pay is sent (correct)');
});

// Clean up the pretend family and babysitter in Stripe test mode.
if (customerId) await s.customers.del(customerId).catch(() => {});
if (acct) await s.accounts.del(acct).catch(() => {});
console.log(problems ? `\n${problems} PROBLEM(S) FOUND` : '\nALL GOOD');
process.exit(problems ? 1 : 0);
