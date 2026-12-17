// Live check-up robot: on the REAL website, a pretend parent adds a daughter and a pretend
// 18+ babysitter uploads an ID. Prints exactly what went wrong, then deletes its pretend accounts.
// Run from GitHub: Actions → Live check-up → Run workflow. Needs GOOGLE_APPLICATION_CREDENTIALS (for cleanup).
import { chromium } from 'playwright';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const B = 'https://babysitter-com.web.app';
const stamp = Date.now().toString(36);
const OUT = process.env.OUT || '/tmp/shots/';
const emails = { dad: `robot-dad-${stamp}@example.com`, sit: `robot-sit-${stamp}@example.com`, fam: `robot-fam-${stamp}@example.com` };
let problems = 0;

initializeApp({ credential: applicationDefault(), projectId: 'babysitter-com', storageBucket: 'babysitter-com.firebasestorage.app' });
const db = getFirestore();
const cfg = (await db.doc('config/app').get()).data();
console.log('Test mode is', cfg?.testMode ? 'ON' : 'OFF');

const browser = await chromium.launch();
async function page(name) {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', (e) => console.log(`  [${name}] page error:`, e.message.slice(0, 300)));
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`  [${name}] console ${m.type()}:`, m.text().slice(0, 400)); });
  p.on('response', async (r) => {
    if (r.status() >= 400 && /googleapis|cloudfunctions|run\.app/.test(r.url())) {
      let body = ''; try { body = (await r.text()).slice(0, 300); } catch { /* streamed */ }
      console.log(`  [${name}] HTTP ${r.status()} ${r.url().split('?')[0].slice(0, 140)} ${body}`);
    }
  });
  return p;
}
const btn = (p, name) => p.getByRole('button', { name, exact: true }).locator('visible=true').first();
const see = (p, text, timeout = 20000) => p.getByText(text).locator('visible=true').first().waitFor({ timeout });
const fill = (p, label, v) => p.getByLabel(label).locator('visible=true').first().fill(v);
async function step(p, who, label, fn) {
  try { await fn(); console.log('✓', who, label); }
  catch (e) {
    problems++;
    console.log('✗', who, label, '—', e.message.split('\n')[0]);
    await p.screenshot({ path: `${OUT}${who}-FAIL.png`, fullPage: true }).catch(() => {});
    const text = await p.evaluate(() => document.body.innerText).catch(() => '');
    console.log(`  [${who}] what the page says:\n    ` + text.split('\n').filter(Boolean).slice(0, 80).join('\n    '));
  }
}

// ---- is the newest version served (no stale copies)? ----
for (const u of ['/', '/sign-up']) {
  const r = await fetch(B + u); console.log(`cache rule for ${u}:`, r.headers.get('cache-control'));
}

// ---- the "Under 18? A parent signs her up" link works on the first tap ----
const kid = await page('under18');
await step(kid, 'under18', 'first tap on the under-18 link', async () => {
  await kid.goto(B); await see(kid, 'Become a Babysitter');
  await kid.getByText('A parent signs her up', { exact: false }).locator('visible=true').first().click({ timeout: 8000 });
  await see(kid, 'Create your account', 8000);
  console.log('  says "A parent signing up my daughter":', await kid.getByText('A parent signing up my daughter').locator('visible=true').count() > 0);
});
await kid.close();

// ---- parent adds a daughter ----
const dad = await page('father');
await step(dad, 'father', 'sign up', async () => {
  await dad.goto(B); await dad.getByText('A parent signs her up', { exact: false }).locator('visible=true').first().click();
  await see(dad, 'Create your account'); await btn(dad, 'A parent signing up my daughter').click();
  await fill(dad, 'Your full name', 'Robot Test'); await fill(dad, 'Phone number', '718-555-0710');
  await fill(dad, 'Home address', '1400 52nd St, Brooklyn');
  await fill(dad, 'Email', emails.dad); await fill(dad, 'Password', 'secret123x');
  await dad.getByRole('checkbox').filter({ hasText: 'I have read and agree' }).click(); await btn(dad, 'Create account').click();
  await see(dad, 'Add your first daughter');
});
await step(dad, 'father', 'add daughter', async () => {
  await fill(dad, 'Her first name', 'Robotina');
  await btn(dad, 'App (smartphone)').click();
  await dad.getByRole('checkbox', { name: 'Yiddish', exact: true }).locator('visible=true').first().click();
  await dad.getByRole('checkbox').filter({ hasText: 'I am her parent' }).click();
  await btn(dad, 'Add her').click();
  await see(dad, 'Waiting for approval');
});
await dad.screenshot({ path: `${OUT}father-end.png`, fullPage: true }).catch(() => {});

// ---- babysitter 18+ uploads an ID ----
const sit = await page('sitter');
await sit.setContent('<div style="width:600px;height:380px;background:#cde;font:40px sans-serif">PRETEND ID</div>');
await sit.screenshot({ path: '/tmp/pretend-id.png' });
await step(sit, 'sitter', 'sign up', async () => {
  await sit.goto(B); await btn(sit, 'Become a Babysitter').click(); await see(sit, 'Create your account'); await btn(sit, 'A babysitter, 18 or older').click();
  await fill(sit, 'Your full name', 'Robot Sitter'); await fill(sit, 'Phone number', '718-555-0720');
  await fill(sit, 'Home address', '1350 49th St, Brooklyn');
  await fill(sit, 'Email', emails.sit); await fill(sit, 'Password', 'secret123x');
  await sit.getByRole('checkbox').filter({ hasText: 'I have read and agree' }).click(); await btn(sit, 'Create account').click();
  await see(sit, 'Your babysitter profile');
});
await step(sit, 'sitter', 'upload ID', async () => {
  if (cfg?.testMode) { console.log('  (test mode is on, so there is no ID box to try)'); return; }
  const [chooser] = await Promise.all([sit.waitForEvent('filechooser', { timeout: 15000 }), btn(sit, 'Add photo of my ID').click()]);
  await chooser.setFiles('/tmp/pretend-id.png');
  await see(sit, '✓ Sent', 30000);
});
await sit.screenshot({ path: `${OUT}sitter-end.png`, fullPage: true }).catch(() => {});

// ---- a family opens the Stripe page to add a card (checks the Stripe key works; nothing is charged) ----
const fam = await page('family');
await step(fam, 'family', 'sign up', async () => {
  await fam.goto(B + '/sign-up?role=family'); await see(fam, 'Create your account');
  await fill(fam, 'Husband’s full name', 'Robot Family'); await fill(fam, 'Wife’s full name', 'Robota Family');
  await fill(fam, 'Phone number', '718-555-0730'); await fill(fam, 'Home address', '1300 50th St, Brooklyn');
  await fill(fam, 'Email', emails.fam); await fill(fam, 'Password', 'secret123x');
  await fam.getByRole('checkbox').filter({ hasText: 'I have read and agree' }).click(); await btn(fam, 'Create account').click();
  await see(fam, 'Verification');
});
await step(fam, 'family', 'Add a card opens Stripe', async () => {
  await btn(fam, 'Add a card').click();
  await fam.waitForURL(/checkout\.stripe\.com/, { timeout: 30000 });
  await fam.waitForTimeout(4000);
  console.log('  Stripe page title:', await fam.title());
  await fam.screenshot({ path: `${OUT}family-stripe.png`, fullPage: true });
});
await browser.close();

// ---- clean up the pretend accounts ----
for (const email of Object.values(emails)) {
  try {
    const u = await getAuth().getUserByEmail(email);
    const custId = (await db.doc(`families/${u.uid}`).get()).data()?.stripeCustomerId;
    if (custId && process.env.STRIPE_KEY) {
      const r = await fetch(`https://api.stripe.com/v1/customers/${custId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${process.env.STRIPE_KEY}` } });
      console.log('removed the pretend Stripe customer:', r.ok);
    }
    const kids = await db.collection('sitters').where('parentId', '==', u.uid).get();
    await Promise.all([...kids.docs.map((d) => d.ref.delete()), ...['users', 'parents', 'families', 'sitters'].map((c) => db.doc(`${c}/${u.uid}`).delete())]);
    await getStorage().bucket().deleteFiles({ prefix: `ids/${u.uid}/` }).catch(() => {});
    await getAuth().deleteUser(u.uid);
    console.log('cleaned up', email);
  } catch (e) { console.log('nothing to clean for', email, '-', e.code || e.message); }
}
console.log(problems ? `\n${problems} PROBLEM(S) FOUND` : '\nALL GOOD');
process.exit(0);
