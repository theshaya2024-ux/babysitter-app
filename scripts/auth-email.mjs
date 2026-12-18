// Used by .github/workflows/auth-email.yml. Prints no email addresses or secrets.
import admin from 'firebase-admin';
import { chromium } from 'playwright';

const P = 'babysitter-com';
const KEY = 'AIzaSyCSspnVe_aJjRqAB47VMs2C28fW86kdi-I'; // the public web key (already in the website)
const SITE = 'https://babysitkinder.com';
const WANT_DOMAINS = ['babysitkinder.com', 'admin.babysitkinder.com'];
const WANT_ACTION = `${SITE}/auth-action`;
const H = { authorization: `Bearer ${process.env.TOKEN}`, 'content-type': 'application/json', 'x-goog-user-project': P };
const CFG = `https://identitytoolkit.googleapis.com/admin/v2/projects/${P}/config`;
const mask = (s) => String(s ?? '').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g, '<email>');
let bad = 0;
const ok = (m) => console.log('✓', m);
const no = (m) => { bad++; console.log('✗', m); };

async function readCfg() {
  const r = await fetch(CFG, { headers: H });
  if (!r.ok) throw new Error(`reading settings failed: ${r.status} ${mask(await r.text()).slice(0, 300)}`);
  return r.json();
}
function show(c) {
  const t = c.notification?.sendEmail?.resetPasswordTemplate ?? {};
  console.log('Email sign-in on:', Boolean(c.signIn?.email?.enabled), '| password required:', Boolean(c.signIn?.email?.passwordRequired));
  console.log('Allowed websites:', (c.authorizedDomains ?? []).join(', '));
  console.log('Email link opens:', c.notification?.sendEmail?.callbackUri || '(Firebase default page)');
  console.log('Reset email: from name =', mask(t.senderDisplayName) || '(default)', '| subject =', mask(t.subject) || '(default)', '| custom body =', Boolean(t.body), '| language =', c.notification?.defaultLocale || '(default)');
  console.log('Email method:', c.notification?.sendEmail?.method || '(default)');
}

const c0 = await readCfg();
console.log('== Settings now =='); show(c0);

if (process.env.FIX === 'true') {
  const domains = [...new Set([...(c0.authorizedDomains ?? []), ...WANT_DOMAINS])];
  const r = await fetch(`${CFG}?updateMask=authorizedDomains,notification.sendEmail.callbackUri`, {
    method: 'PATCH', headers: H,
    body: JSON.stringify({ authorizedDomains: domains, notification: { sendEmail: { callbackUri: WANT_ACTION } } }),
  });
  if (!r.ok) no(`fixing settings failed: ${r.status} ${mask(await r.text()).slice(0, 300)}`);
  else { console.log('== Settings after fixing =='); show(await r.json()); }
}

const c = await readCfg();
for (const d of WANT_DOMAINS) (c.authorizedDomains ?? []).includes(d) ? ok(`${d} is allowed`) : no(`${d} is NOT allowed`);
c.notification?.sendEmail?.callbackUri === WANT_ACTION ? ok('email links open babysitkinder.com/auth-action') : console.log('• email links open the Firebase default page (works, but not branded)');

// ---- Live test with a pretend account ----
admin.initializeApp({ projectId: P });
const email = `robot-reset-${Date.now()}@babysitkinder.com`;
const user = await admin.auth().createUser({ email, password: 'OldPass-123', displayName: 'Reset Robot' });
const b = await chromium.launch();
try {
  // 1) Firebase really accepts a reset request from our website, with our return address.
  const send = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${KEY}`, {
    method: 'POST', headers: { 'content-type': 'application/json', referer: `${SITE}/`, origin: SITE },
    body: JSON.stringify({ requestType: 'PASSWORD_RESET', email, continueUrl: `${SITE}/sign-in` }),
  });
  send.ok ? ok('Firebase accepted a real reset-email request from babysitkinder.com') : no(`Firebase refused the reset request: ${send.status} ${mask(await send.text()).slice(0, 300)}`);
  const sendAdm = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${KEY}`, {
    method: 'POST', headers: { 'content-type': 'application/json', referer: 'https://admin.babysitkinder.com/', origin: 'https://admin.babysitkinder.com' },
    body: JSON.stringify({ requestType: 'PASSWORD_RESET', email, continueUrl: 'https://admin.babysitkinder.com/' }),
  });
  sendAdm.ok ? ok('Firebase accepted a reset request from the admin website') : no(`admin reset request refused: ${sendAdm.status} ${mask(await sendAdm.text()).slice(0, 300)}`);

  // 2) The same kind of link the email holds: open it in a browser and pick a new password.
  const link = await admin.auth().generatePasswordResetLink(email, { url: `${SITE}/sign-in` });
  const u = new URL(link);
  console.log('Link in the email goes to:', u.origin + u.pathname);
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(link, { waitUntil: 'networkidle' });
  await p.waitForTimeout(2500);
  let saved = false;
  if (await p.getByText('Choose a new password').count()) {
    await p.getByLabel('New password').locator('visible=true').first().fill('NewPass-456');
    await p.getByLabel('Type it again').locator('visible=true').first().fill('NewPass-456');
    await p.getByRole('button', { name: 'Save new password' }).first().click();
    await p.getByText('Your new password is saved').first().waitFor({ timeout: 20000 });
    saved = true; ok('our page saved the new password (Firebase confirmed)');
  } else {
    // Firebase's default page: one password box and a Save button.
    await p.locator('input[type=password]').first().fill('NewPass-456');
    await p.getByRole('button', { name: /save/i }).first().click();
    await p.waitForTimeout(4000);
    saved = true; ok('Firebase default page used to save the new password');
  }
  await p.screenshot({ path: '/tmp/shots/after-save.png' });
  if (saved) {
    const sign = async (pw) => (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, {
      method: 'POST', headers: { 'content-type': 'application/json', referer: `${SITE}/` }, body: JSON.stringify({ email, password: pw, returnSecureToken: true }),
    })).ok;
    (await sign('NewPass-456')) ? ok('signing in with the new password works') : no('new password does not work');
    (await sign('OldPass-123')) ? no('old password still works') : ok('old password no longer works');
    // The link can't be used twice.
    await p.goto(`${SITE}/auth-action?mode=resetPassword&oobCode=${u.searchParams.get('oobCode')}`, { waitUntil: 'networkidle' });
    await p.getByText('This link doesn’t work').first().waitFor({ timeout: 20000 }).then(() => ok('used link is refused on our page'), () => no('used link not refused'));
    // Sign in on the real website with the new password.
    await p.goto(`${SITE}/sign-in`, { waitUntil: 'networkidle' });
    await p.getByLabel('Email').locator('visible=true').first().fill(email);
    await p.getByLabel('Password').locator('visible=true').first().fill('NewPass-456');
    await p.getByRole('button', { name: 'Sign in' }).locator('visible=true').first().click();
    await p.waitForURL((x) => !x.pathname.startsWith('/sign-in'), { timeout: 20000 }).then(() => ok('signed in on babysitkinder.com with the new password'), () => no('website sign-in failed'));
    await p.screenshot({ path: '/tmp/shots/signed-in.png' });
  }
  // 3) The forgot-password button on the live site.
  const q = await b.newPage({ viewport: { width: 390, height: 844 } });
  await q.goto(`${SITE}/sign-in`, { waitUntil: 'networkidle' });
  await q.getByLabel('Email').locator('visible=true').first().fill(email);
  await q.getByRole('button', { name: 'Forgot password' }).locator('visible=true').first().click();
  await q.getByText('It can take a few minutes').first().waitFor({ timeout: 20000 }).then(() => ok('live “Forgot password” button: Firebase confirmed, message shown'), async () => no('live button: ' + mask(await q.locator('body').innerText()).slice(0, 300)));
  await q.getByRole('button', { name: /Send the link again in \d+s/ }).first().waitFor({ timeout: 5000 }).then(() => ok('resend wait shown'), () => no('no resend wait'));
  await q.screenshot({ path: '/tmp/shots/forgot.png' });
} finally {
  await b.close();
  await admin.auth().deleteUser(user.uid).then(() => console.log('pretend account deleted'));
}
console.log(bad ? `${bad} problem(s)` : 'ALL GOOD');
process.exit(bad ? 1 : 0);
