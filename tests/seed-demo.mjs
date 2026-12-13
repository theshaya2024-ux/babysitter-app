// Fills the running emulators with sample data for a demo:
//   firebase emulators:start --project demo-babysitter   (in one terminal)
//   node tests/seed-demo.mjs                             (in another)
// Every account uses the password demo123.
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { addDoc, collection, connectFirestoreEmulator, doc, getFirestore, setDoc, updateDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { connectStorageEmulator, getStorage, ref, uploadBytes } from 'firebase/storage';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const adminApp = require('firebase-admin/app');
const { getFirestore: adminFirestore } = require('firebase-admin/firestore');
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
const PROJECT = 'demo-babysitter';
adminApp.initializeApp({ projectId: PROJECT });
const adb = adminFirestore();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn) => { for (let i = 0; i < 80; i++) { const v = await fn(); if (v) return v; await wait(250); } throw new Error('timeout'); };

let n = 0;
async function account(email) {
  const app = initializeApp({ apiKey: 'fake', projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com`, appId: 'x' }, `c${n++}`);
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const st = getStorage(app); connectStorageEmulator(st, '127.0.0.1', 9199);
  const fn = getFunctions(app, 'us-east4'); connectFunctionsEmulator(fn, '127.0.0.1', 5001);
  const { user } = await createUserWithEmailAndPassword(auth, email, 'demo123');
  return { db, st, uid: user.uid, call: (name, data) => httpsCallable(fn, name)(data).then((r) => r.data) };
}
const gateway = (phone, text) => fetch(`http://127.0.0.1:5001/${PROJECT}/us-east4/gatewayInbound`, {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer test-inbound' }, body: JSON.stringify({ phone, text }),
}).then((r) => r.json());

// Sample ID card pictures, clearly marked as samples.
const { chromium } = require('playwright');
const browser = await chromium.launch();
async function idCard(name, color) {
  const p = await browser.newPage({ viewport: { width: 640, height: 400 } });
  await p.setContent(`<body style="margin:0;font-family:sans-serif;background:${color};color:#fff;height:400px;display:flex;flex-direction:column;justify-content:center;padding:0 40px">
    <div style="font-size:22px;opacity:.8">SAMPLE ID · NOT REAL</div><div style="display:flex;gap:30px;align-items:center;margin-top:20px">
    <div style="width:140px;height:170px;background:rgba(255,255,255,.3);border-radius:10px"></div>
    <div><div style="font-size:34px;font-weight:700">${name}</div><div style="font-size:20px;margin-top:10px">DOB 01/01/1990</div><div style="font-size:20px">ID 000-000-000</div></div></div></body>`);
  const buf = await p.screenshot({ type: 'jpeg', quality: 80 }); await p.close(); return buf;
}
async function family(email, f, idsColor) {
  const a = await account(email);
  await setDoc(doc(a.db, 'users', a.uid), { role: 'family', name: f.husbandName });
  await setDoc(doc(a.db, 'families', a.uid), { ...f, email, status: 'incomplete', idsUploaded: { husband: false, wife: false }, freeBookingsUsed: 0 });
  for (const [who, name] of [['husband', f.husbandName], ['wife', f.wifeName]])
    await uploadBytes(ref(a.st, `ids/${a.uid}/${who}.jpg`), await idCard(name, idsColor), { contentType: 'image/jpeg' });
  await updateDoc(doc(a.db, 'families', a.uid), { idsUploaded: { husband: true, wife: true }, status: 'pending' });
  await until(async () => (await adb.doc(`families/${a.uid}`).get()).data()?.location);
  return a;
}
async function father(email, p, girls) {
  const a = await account(email);
  await setDoc(doc(a.db, 'users', a.uid), { role: 'parent', name: p.name });
  await setDoc(doc(a.db, 'parents', a.uid), { ...p, email });
  await until(async () => (await adb.doc(`parents/${a.uid}`).get()).data()?.location);
  const ids = [];
  for (const g of girls) ids.push((await addDoc(collection(a.db, 'sitters'), { parentId: a.uid, status: 'pending', parentalConsent: true, days: [0, 1, 2, 3, 4, 6], ...g })).id);
  for (const id of ids) await until(async () => (await adb.doc(`sitters/${id}`).get()).data()?.location);
  return { ...a, ids };
}

const admin = await account('admin@demo.com');
await adb.doc(`admins/${admin.uid}`).set({ name: 'Shaya' });

const klein = await family('family@demo.com', { husbandName: 'Moshe Klein', wifeName: 'Rivky Klein', familyName: 'Klein', phone: '718-555-0100', address: '1300 50th St, Brooklyn', neighborhood: 'Boro Park' }, '#3b5b8c');
await klein.call('startCardSetup', {});
await admin.call('reviewFamily', { familyId: klein.uid, approve: true });
await family('friedman@demo.com', { husbandName: 'Yanky Friedman', wifeName: 'Leah Friedman', familyName: 'Friedman', phone: '845-555-0177', address: '12 Maple Ave, Monsey', neighborhood: 'Monsey' }, '#5d7b4a');

const weiss = await father('dad@demo.com', { name: 'Yossi Weiss', phone: '718-555-0200', address: '1400 52nd St, Brooklyn', neighborhood: 'Boro Park' }, [
  { firstName: 'Chaya', age: 16, phone: '(718) 555-0142', channel: 'text', maxWalkMinutes: 15, minRateCents: 1200 },
  { firstName: 'Esty', age: 15, phone: '718-555-0143', channel: 'call', maxWalkMinutes: 10, minRateCents: 1200 },
  { firstName: 'Malky', age: 14, phone: '', channel: 'app', maxWalkMinutes: 10, minRateCents: 1500 },
]);
await admin.call('reviewSitter', { sitterId: weiss.ids[0], approve: true });
await admin.call('reviewSitter', { sitterId: weiss.ids[1], approve: true });
await father('dad2@demo.com', { name: 'Shmuel Gold', phone: '732-555-0300', address: '200 Forest Ave, Lakewood', neighborhood: 'Lakewood' }, [
  { firstName: 'Rochel', age: 17, phone: '732-555-0301', channel: 'text', maxWalkMinutes: 20, minRateCents: 1500 },
]);

// Babysitters 18+ who signed themselves up, with a photo ID. Rivky is approved; Leah waits for checking.
async function selfSitter(email, name, age, approve, loc) {
  const a = await account(email);
  await setDoc(doc(a.db, 'users', a.uid), { role: 'sitter', name });
  await setDoc(doc(a.db, 'parents', a.uid), { name, phone: '718-555-0400', email, address: '1340 48th St, Brooklyn', neighborhood: 'Boro Park' });
  await uploadBytes(ref(a.st, `ids/${a.uid}/self.jpg`), await idCard(name, '#4a6b5d'), { contentType: 'image/jpeg' });
  await setDoc(doc(a.db, 'sitters', a.uid), { parentId: a.uid, selfManaged: true, idUploaded: true, firstName: name.split(' ')[0], age, phone: '718-555-0400', channel: 'app',
    maxWalkMinutes: 15, minRateCents: 1500, days: [0, 1, 2, 3, 4, 6], status: 'pending', parentalConsent: true });
  await until(async () => (await adb.doc(`sitters/${a.uid}`).get()).data()?.location);
  if (loc) await adb.doc(`sitters/${a.uid}`).update({ location: loc });
  if (approve) { await admin.call('reviewSitter', { sitterId: a.uid, approve: true }); await a.call('startPayoutSetup', {}); }
  return a;
}
await selfSitter('rivky@demo.com', 'Rivky Stern', 19, true, { lat: 40.6372, lng: -73.9905 });
await selfSitter('leah@demo.com', 'Leah Brach', 20, false);

// A family that just made an account: can look around, must add IDs and a card before booking.
{ const a = await account('new@demo.com');
  await setDoc(doc(a.db, 'users', a.uid), { role: 'family', name: 'Dovid Katz' });
  await setDoc(doc(a.db, 'families', a.uid), { husbandName: 'Dovid Katz', wifeName: 'Sury Katz', familyName: 'Katz', phone: '718-555-0500', email: 'new@demo.com',
    address: '1520 47th St, Brooklyn', neighborhood: 'Boro Park', status: 'incomplete', idsUploaded: { husband: false, wife: false }, freeBookingsUsed: 0 }); }

// Without a Google Maps key everyone sits on the neighborhood center; put the demo houses on their real streets.
await adb.doc(`families/${klein.uid}`).update({ location: { lat: 40.6357, lng: -73.9937 } });
for (const id of weiss.ids) await adb.doc(`sitters/${id}`).update({ location: { lat: 40.6318, lng: -73.9880 } });

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const plus = (d) => new Date(Date.parse(today + 'T12:00:00Z') + d * 864e5).toISOString().slice(0, 10);

// Free booking 1: done last... tomorrow, finished.  Free booking 2: tonight, Chaya is coming.  Booking 3: open, $3/hour fee.
const done = await klein.call('createJob', { date: plus(1), startTime: '19:00', hours: 2, kids: 2, rateCents: 1500, feeMode: 'on_top' });
await gateway('7185550142', '1');
{ const { Timestamp } = require('firebase-admin/firestore'); // pretend it already happened
  await adb.doc(`jobs/${done.jobId}`).update({ startAt: Timestamp.fromMillis(Date.now() - 5 * 3600e3), endAt: Timestamp.fromMillis(Date.now() - 3 * 3600e3) }); }
await gateway('7185550142', '2');
await gateway('7185550142', '3');
await klein.call('confirmDone', { jobId: done.jobId });
await weiss.call('startPayoutSetup', {});
await klein.call('createJob', { date: today, startTime: '20:00', hours: 4, kids: 3, rateCents: 1500, feeMode: 'on_top', notes: 'Wedding in Williamsburg. Kids sleep by 9.' });
await wait(500);
await gateway('7185550142', '1');
await klein.call('createJob', { date: plus(2), startTime: '20:30', hours: 3, kids: 2, rateCents: 1800, feeMode: 'included' });
await wait(3000);

// Sample history for the admin dashboard: 29 earlier days of made-up totals.
{
  const { FieldValue } = require('firebase-admin/firestore');
  const r = (() => { let x = 11; return () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646; })();
  const areas = { 'Boro Park': 1, Williamsburg: 0.8, Flatbush: 0.45, Monsey: 0.5, Lakewood: 0.6, 'Five Towns': 0.25, 'Staten Island': 0.15 };
  const all = {}; const allAreas = {};
  for (let i = 29; i >= 1; i--) {
    const day = new Date(Date.now() - i * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const weekend = [4, 6].includes(new Date(day + 'T12:00:00').getDay()); // Thursday & motzei Shabbos are busy
    const doc = { day, byArea: {} };
    for (const [area, w] of Object.entries(areas)) {
      const posted = Math.round(w * (weekend ? 14 : 6) * (0.6 + r() * 0.8));
      const taken = Math.round(posted * (0.72 + r() * 0.22));
      const completed = Math.max(0, taken - Math.round(r() * 1.4));
      const avg = 6200 + Math.round(r() * 2400);
      const a = { posted, taken, completed, cancelled: Math.round(r() * 1.2), expired: posted - taken,
        grossCents: completed * avg, feeCents: completed * 1050, sitterCents: completed * (avg - 1050) };
      doc.byArea[area] = a;
      for (const [k, v] of Object.entries(a)) { doc[k] = (doc[k] ?? 0) + v; all[k] = (all[k] ?? 0) + v; allAreas[area] ??= {}; allAreas[area][k] = (allAreas[area][k] ?? 0) + v; }
    }
    doc.freeBookings = Math.round(r() * 3); all.freeBookings = (all.freeBookings ?? 0) + doc.freeBookings;
    await adb.doc(`statsDays/${day}`).set(doc);
  }
  const inc = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, FieldValue.increment(v)]));
  await adb.doc('stats/all').set({ ...inc(all), byArea: Object.fromEntries(Object.entries(allAreas).map(([a, v]) => [a, inc(v)])) }, { merge: true });
}
const texts = (await adb.collection('outbox').orderBy('createdAt').get()).docs.map((d) => d.data()).filter((m) => m.to.phone === '+17185550142' || m.to.phone === '+17185550143');
console.log(JSON.stringify({ texts: texts.map((m) => ({ to: m.to, type: m.type, message: m.message })) }));
await browser.close();
process.exit(0);
