// End-to-end test against the Firebase emulators:  npm run test:e2e
import { createHmac } from 'node:crypto';
import http from 'node:http';
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, collection, query, setDoc, updateDoc, where, addDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { connectStorageEmulator, getStorage, ref, uploadBytes, getBytes } from 'firebase/storage';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const adminApp = require('firebase-admin/app');
const adminFs = require('firebase-admin/firestore');
const { getFirestore: adminFirestore } = adminFs;
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-babysitter';
adminApp.initializeApp({ projectId: PROJECT });
const adb = adminFirestore();

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name); } };
const denied = async (p, name, re = /permission|unauthorized/i) => { try { await p; ok(false, name); } catch (e) { ok(re.test(e.code + e.message), name); } };
const until = async (fn, ms = 20000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await new Promise((r) => setTimeout(r, 300)); } };

// A fake phone/text company that records what we send it and checks the signature.
const received = [];
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const sig = createHmac('sha256', 'test-sign').update(`${req.headers['x-timestamp']}.${body}`).digest('hex');
    received.push({ ...JSON.parse(body), signatureOk: sig === req.headers['x-signature'] });
    res.end('{"ok":true}');
  });
}).listen(8765);

let n = 0;
async function client(email) {
  const app = initializeApp({ apiKey: 'fake', projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com`, appId: 'x' }, `c${n++}`);
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const st = getStorage(app); connectStorageEmulator(st, '127.0.0.1', 9199);
  const fn = getFunctions(app, 'us-east4'); connectFunctionsEmulator(fn, '127.0.0.1', 5001);
  const cred = await createUserWithEmailAndPassword(auth, email, 'secret123');
  return { app, db, st, uid: cred.user.uid, call: (name, data) => httpsCallable(fn, name)(data).then((r) => r.data) };
}
const gateway = (body, key = 'test-inbound') => fetch(`http://127.0.0.1:5001/${PROJECT}/us-east4/gatewayInbound`, {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body),
}).then(async (r) => ({ status: r.status, ...(await r.json()) }));

const alertsFor = async (uid) => (await adb.collection('notifications').where('uid', '==', uid).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const tomorrow = new Date(Date.now() + 36 * 3600e3).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

console.log('1. Family signs up and uploads IDs');
const fam = await client('family@test.com');
await setDoc(doc(fam.db, 'users', fam.uid), { role: 'family', name: 'Moshe Klein' });
await setDoc(doc(fam.db, 'families', fam.uid), { husbandName: 'Moshe Klein', wifeName: 'Rivky Klein', familyName: 'Klein', phone: '718-555-0100', email: 'family@test.com', address: '1300 50th St', neighborhood: 'Boro Park', status: 'incomplete', idsUploaded: { husband: false, wife: false }, freeBookingsUsed: 0 });
await denied(updateDoc(doc(fam.db, 'families', fam.uid), { status: 'verified' }), 'family cannot approve itself');
await denied(updateDoc(doc(fam.db, 'families', fam.uid), { freeBookingsUsed: -5 }), 'family cannot change free bookings');
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
await denied(updateDoc(doc(fam.db, 'families', fam.uid), { card: { paymentMethodId: 'pm_x' } }), 'hacker test: family cannot add hidden fields');
await denied(updateDoc(doc(fam.db, 'users', fam.uid), { role: 'admin' }), 'hacker test: cannot change own role');
await denied(setDoc(doc(fam.db, 'admins', fam.uid), { name: 'me' }), 'hacker test: cannot make yourself admin');
await denied(setDoc(doc(fam.db, 'families', 'someone-else'), { husbandName: 'x', wifeName: 'y', phone: '1', address: 'a', neighborhood: 'Boro Park', status: 'pending', freeBookingsUsed: 0 }), 'hacker test: cannot create another person’s family');
await denied(uploadBytes(ref(fam.st, `ids/someone-else/husband.jpg`), jpg, { contentType: 'image/jpeg' }), 'hacker test: cannot upload into another person’s ID folder');
await denied(uploadBytes(ref(fam.st, `ids/${fam.uid}/script.html`), jpg, { contentType: 'text/html' }), 'hacker test: only photos can be uploaded');
await uploadBytes(ref(fam.st, `ids/${fam.uid}/husband.jpg`), jpg, { contentType: 'image/jpeg' });
await uploadBytes(ref(fam.st, `ids/${fam.uid}/wife.jpg`), jpg, { contentType: 'image/jpeg' });
ok(true, 'both IDs uploaded');
await denied(getBytes(ref(fam.st, `ids/${fam.uid}/wife.jpg`)), 'family cannot read back ID photos (admin only)');
await updateDoc(doc(fam.db, 'families', fam.uid), { idsUploaded: { husband: true, wife: true }, status: 'pending' });
ok((await until(async () => (await adb.doc(`families/${fam.uid}`).get()).data().location)) !== null, 'family address placed on the map');
await denied(fam.call('createJob', { date: tomorrow, startTime: '20:00', hours: 3, kids: 2, rateCents: 1500, feeMode: 'on_top' }), 'cannot book before approval', /failed-precondition/);

console.log('2. Admin approves the family');
const adm = await client('admin@test.com');
await adb.doc(`admins/${adm.uid}`).set({ name: 'Shaya' });
{ const nf = await client('noids@test.com');
  await setDoc(doc(nf.db, 'users', nf.uid), { role: 'family', name: 'No Ids' });
  await setDoc(doc(nf.db, 'families', nf.uid), { husbandName: 'No Ids', wifeName: 'X', phone: '7185550999', address: '1 St', neighborhood: 'Boro Park', status: 'pending', idsUploaded: { husband: true, wife: true }, freeBookingsUsed: 0 });
  await denied(adm.call('reviewFamily', { familyId: nf.uid, approve: true }), 'server refuses to approve a family without both ID photos', /Both ID photos/); }
await adb.doc(`admins/${adm.uid}`).delete();
await denied(fam.call('reviewFamily', { familyId: fam.uid, approve: true }), 'non-admin cannot approve');
await adb.doc(`admins/${adm.uid}`).set({ name: 'Shaya' });
const idBytes = await getBytes(ref(adm.st, `ids/${fam.uid}/husband.jpg`));
ok(idBytes.byteLength === 4, 'admin can see ID photos');
await adm.call('reviewFamily', { familyId: fam.uid, approve: true });
ok((await getDoc(doc(fam.db, 'families', fam.uid))).data().status === 'verified', 'family is verified');
await denied(uploadBytes(ref(fam.st, `ids/${fam.uid}/husband.jpg`), jpg, { contentType: 'image/jpeg' }), 'after approval an ID photo cannot be swapped');

console.log('3. Fathers sign up daughters');
const dad = await client('dad@test.com');
await setDoc(doc(dad.db, 'users', dad.uid), { role: 'parent', name: 'Yossi Weiss' });
await setDoc(doc(dad.db, 'parents', dad.uid), { name: 'Yossi Weiss', phone: '718 555 0200', email: 'dad@test.com', address: '1400 52nd St', neighborhood: 'Boro Park' });
const s1 = await addDoc(collection(dad.db, 'sitters'), { parentId: dad.uid, firstName: 'Chaya', age: 16, phone: '(718) 555-0142', channel: 'text', maxWalkMinutes: 15, minRateCents: 1200, days: [0,1,2,3,4,5,6], status: 'pending', parentalConsent: true });
const s2 = await addDoc(collection(dad.db, 'sitters'), { parentId: dad.uid, firstName: 'Esty', age: 14, phone: '718-555-0143', channel: 'call', maxWalkMinutes: 10, minRateCents: 2500, days: [0,1,2,3,4,5,6], status: 'pending', parentalConsent: true });
await denied(addDoc(collection(dad.db, 'sitters'), { parentId: dad.uid, firstName: 'Too Young', age: 13, phone: '7185550144', channel: 'text', maxWalkMinutes: 10, minRateCents: 1000, days: [1], status: 'pending', parentalConsent: true }), 'girls under 14 cannot sign up');
await denied(updateDoc(doc(dad.db, 'sitters', s1.id), { status: 'approved' }), 'father cannot approve his own daughter');
await updateDoc(doc(dad.db, 'sitters', s1.id), { languages: ['English', 'Yiddish'] }); ok(true, 'father can set her languages (English, Yiddish)');
await denied(updateDoc(doc(dad.db, 'sitters', s1.id), { languages: ['Klingon'] }), 'only English and Yiddish are allowed as languages');
await denied(getDoc(doc(dad.db, 'families', fam.uid)), 'father cannot read family details');
const other = await client('other@test.com');
await denied(getDoc(doc(other.db, 'sitters', s1.id)), 'a stranger cannot see the girl');
ok(await until(async () => (await adb.doc(`sitters/${s1.id}`).get()).data().location), 'daughter gets her father’s location');
ok(await until(async () => (await adb.doc(`sitters/${s1.id}`).get()).data().phone === '+17185550142'), 'phone number cleaned up');
await adm.call('reviewSitter', { sitterId: s1.id, approve: true });
await adm.call('reviewSitter', { sitterId: s2.id, approve: true });

console.log('4. Card on file, then the family books (the $3/hour fee applies from the first booking)');
await denied(fam.call('createJob', { date: tomorrow, startTime: '20:00', hours: 3, kids: 2, rateCents: 1500, feeMode: 'on_top' }), 'cannot book without a card', /Add a card/);
await denied(updateDoc(doc(fam.db, 'families', fam.uid), { card: { paymentMethodId: 'pm_mine', last4: '1111', brand: 'visa' } }), 'family cannot write card details themselves');
ok((await fam.call('startCardSetup', {})).done === true, 'card saved (test mode)');
ok((await adb.doc(`families/${fam.uid}`).get()).data().card?.last4 === '4242', 'family shows Visa 4242');
await denied(fam.call('createJob', { date: tomorrow, startTime: '20:00', hours: 3, kids: 2, ages: { u2: 1 }, rateCents: 1500, feeMode: 'on_top' }), 'ages that don\'t add up are refused', /don't add up/);
await denied(fam.call('createJob', { date: tomorrow, startTime: '20:00', hours: 3, kids: 2, ages: { teen: 2 }, rateCents: 1500, feeMode: 'on_top' }), 'unknown age group refused', /ages again/);
const job = await fam.call('createJob', { date: tomorrow, startTime: '20:00', hours: 3, kids: 2, ages: { u2: 1, a5: 1 }, rateCents: 1500, feeMode: 'on_top', notes: 'Kids go to sleep at 8:30' });
ok(job.jobId, 'job created');
const jd = (await adb.doc(`jobs/${job.jobId}`).get()).data();
ok(jd.isFreeBooking === false && jd.familyTotalCents === 5400 && jd.sitterTotalCents === 4500 && jd.feeTotalCents === 900, 'first booking already has the fee: family pays $54 (girl $45 + $9 fee)');
ok(jd.payment?.status === 'held' && jd.payment.amountCents === 5400 && jd.payment.intentId, '$54 is HELD on the card (not charged)');
const offers = await adb.collection('offers').where('jobId', '==', job.jobId).get();
ok(offers.size === 1 && offers.docs[0].data().sitterId === s1.id, 'offer goes only to Chaya ($15 is below Esty’s $25 minimum)');
const offerMsg = await until(() => received.find((m) => m.type === 'job_offer'));
ok(offerMsg && offerMsg.signatureOk, 'phone company got the offer, signed correctly');
ok(offerMsg && /\$15/.test(offerMsg.message) && !/1300 50th/.test(offerMsg.message), 'offer text shows pay but not the address');
ok(offerMsg && /2 children \(1 under 2, 1 age 5-7\)/.test(offerMsg.message), 'offer text shows the children\'s ages');
ok(offers.docs[0].data().summary?.ages?.u2 === 1, 'offer card has the ages too');
console.log('     text:', offerMsg?.message);
ok((await until(async () => (await alertsFor(dad.uid)).find((a) => /New job for Chaya, \d+ min walk/.test(a.title)))), 'father got a phone alert: new job for Chaya nearby');

console.log('5. Chaya answers by text');
ok((await gateway({ phone: '7185550142', text: '1' }, 'wrong')).status === 401, 'wrong gateway key refused');
const unknown = await gateway({ phone: '7185559999', text: '1' });
ok(/don't know this number/.test(unknown.reply), 'unknown number gets a polite answer');
const acc = await gateway({ phone: '7185550142', text: '1' });
ok(acc.action === 'accept' && /1300 50th/.test(acc.reply), 'accepted, and the reply now gives the address');
console.log('     reply:', acc.reply);
ok((await adb.doc(`jobs/${job.jobId}`).get()).data().status === 'accepted', 'job is accepted');
const famSees = (await getDoc(doc(fam.db, 'jobs', job.jobId))).data();
ok(famSees.sitterName === 'Chaya', 'family sees Chaya is coming');
const famAlerts = await alertsFor(fam.uid);
ok(famAlerts.some((a) => a.title === 'Chaya is coming'), 'family got a phone alert: Chaya is coming');
const fa = famAlerts[0];
ok((await getDoc(doc(fam.db, 'notifications', fa.id))).exists(), 'family can read its alerts');
await denied(getDoc(doc(other.db, 'notifications', fa.id)), 'a stranger cannot read the family’s alerts');
await denied(updateDoc(doc(fam.db, 'notifications', fa.id), { title: 'changed' }), 'alerts cannot be changed');
await updateDoc(doc(fam.db, 'notifications', fa.id), { read: true });
ok(true, 'family can mark an alert as seen');
const dadPriv = (await getDoc(doc(dad.db, 'jobs', job.jobId, 'private', 'details'))).data();
ok(dadPriv.address === '1300 50th St', 'father sees the address');
await denied(getDoc(doc(other.db, 'jobs', job.jobId, 'private', 'details')), 'stranger cannot see the address');
ok(await until(() => received.find((m) => m.type === 'parent_update')), 'father got a text update');

console.log('6. Arrive, both say done, charge, pay the father');
await denied(fam.call('confirmDone', { jobId: job.jobId }), 'cannot finish before the job starts', /hasn't started/);
const arr = await gateway({ phone: '+17185550142', text: '2' });
ok(arr.action === 'arrived' && /Reply 3/.test(arr.reply), 'Chaya texted 2 = arrived (told to reply 3 when done)');
ok((await adb.doc(`jobs/${job.jobId}`).get()).data().status === 'arrived', 'job shows arrived');
const past = (h) => adminFs.Timestamp.fromMillis(Date.now() - h * 3600e3);
await adb.doc(`jobs/${job.jobId}`).update({ startAt: past(3), endAt: past(0) }); // pretend the evening went by
const fin = await gateway({ phone: '+17185550142', text: '3' });
ok(fin.action === 'done', 'Chaya texted 3 = finished');
let j1 = (await adb.doc(`jobs/${job.jobId}`).get()).data();
ok(j1.doneBySitter === true && j1.payment.status === 'held' && j1.status === 'arrived', 'not charged yet: waiting for the family');
ok(await until(() => received.find((m) => m.type === 'family_update' && /says the job is done/.test(m.message))), 'family got a text to confirm');
ok((await alertsFor(fam.uid)).some((a) => a.title === 'Chaya says she finished'), 'family got a phone alert: Chaya says she finished');
await denied(dad.call('confirmDone', { jobId: job.jobId }), 'father doesn’t need to confirm too (Chaya texts herself)', /replies 3/);
await fam.call('confirmDone', { jobId: job.jobId });
j1 = (await adb.doc(`jobs/${job.jobId}`).get()).data();
ok(j1.status === 'completed' && j1.payment.status === 'captured' && j1.payment.chargeId, 'both said done: $54 charged, job completed');
ok(j1.payout?.status === 'waiting_for_bank', 'father has no bank yet: pay waits for him');
ok(await until(() => received.find((m) => m.type === 'parent_update' && /Connect your bank/.test(m.message))), 'father texted to connect his bank');
await denied(updateDoc(doc(dad.db, 'parents', dad.uid), { payouts: { accountId: 'acct_mine', ready: true } }), 'father cannot fake a bank connection');
ok((await dad.call('startPayoutSetup', {})).done === true, 'father connects his bank (test mode)');
j1 = (await adb.doc(`jobs/${job.jobId}`).get()).data();
ok(j1.payout?.status === 'sent' && j1.payout.amountCents === 4500, '$45 sent to the father');
ok(await until(() => received.find((m) => m.type === 'parent_update' && /on its way to your bank/.test(m.message))), 'father told the money is on its way');

console.log('7. More bookings, all with the $3/hour fee');
const j2 = await fam.call('createJob', { date: tomorrow, startTime: '21:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'included' });
ok((await adb.doc(`jobs/${j2.jobId}`).get()).data().isFreeBooking === false, 'second booking also has the fee');
await fam.call('cancelJob', { jobId: j2.jobId });
ok(((await adb.doc(`families/${fam.uid}`).get()).data().freeBookingsUsed ?? 0) === 0, 'no free bookings are counted');
ok((await adb.doc(`jobs/${j2.jobId}`).get()).data().payment.status === 'released', 'cancelling releases the hold');
const j21 = await fam.call('createJob', { date: tomorrow, startTime: '21:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'included' });

await fam.call('startCardSetup', { testCard: 'declined' });
await denied(fam.call('createJob', { date: tomorrow, startTime: '22:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'included' }), 'declined card: booking refused, nothing saved', /didn't go through/);
await fam.call('startCardSetup', {});

const j3 = await fam.call('createJob', { date: tomorrow, startTime: '22:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'included' });
const j3d = (await adb.doc(`jobs/${j3.jobId}`).get()).data();
ok(!j3d.isFreeBooking && j3d.familyTotalCents === 3000 && j3d.sitterTotalCents === 2400 && j3d.feeTotalCents === 600, 'fee included: family $30, girl $24, transaction fee $6');
const j4 = await fam.call('createJob', { date: tomorrow, startTime: '23:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'on_top' });
const j4d = (await adb.doc(`jobs/${j4.jobId}`).get()).data();
ok(j4d.familyTotalCents === 3600 && j4d.sitterTotalCents === 3000, 'fee on top: family $36, girl $30');

console.log('8. Report a problem; automatic charge 12 hours after the end');
await gateway({ phone: '7185550142', text: `1 ${j3d.code}` });
await gateway({ phone: '7185550142', text: `1 ${j4d.code}` });
ok((await adb.doc(`jobs/${j3.jobId}`).get()).data().status === 'accepted' && (await adb.doc(`jobs/${j4.jobId}`).get()).data().status === 'accepted', 'Chaya took jobs 3 and 4');
await fam.call('reportProblem', { jobId: j3.jobId, note: 'She left early' });
await denied(other.call('reportProblem', { jobId: j4.jobId, note: 'x' }), 'stranger cannot report on someone else’s job');
const later = new Date(`${tomorrow}T12:00:00Z`).getTime() + 2 * 864e5; // well after both jobs ended
const tick1 = await (await fetch(`http://127.0.0.1:5001/${PROJECT}/us-east4/devTick?now=${later}`)).json();
ok(tick1.charged === 1, 'the 15-minute check charged 1 job');
ok((await adb.doc(`jobs/${j4.jobId}`).get()).data().payment.status === 'captured', 'job 4 (no problem) charged automatically');
ok((await adb.doc(`jobs/${j3.jobId}`).get()).data().payment.status === 'held', 'job 3 (problem reported) NOT charged');
ok((await adb.doc(`jobs/${j21.jobId}`).get()).data().status === 'expired' && (await adb.doc(`jobs/${j21.jobId}`).get()).data().payment.status === 'released', 'nobody took job 21:00: expired, hold released');
await denied(fam.call('resolveJob', { jobId: j3.jobId, action: 'release' }), 'only admin decides problems');
await adm.call('resolveJob', { jobId: j3.jobId, action: 'release' });
const j3e = (await adb.doc(`jobs/${j3.jobId}`).get()).data();
ok(j3e.status === 'cancelled' && j3e.payment.status === 'released', 'admin gave the money back on job 3');

console.log('9. Booking more than 6 days ahead: hold placed later');
const far = new Date(Date.now() + 9 * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const j5 = await fam.call('createJob', { date: far, startTime: '19:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'on_top' });
ok(j5.payment === 'scheduled', 'nothing held yet');
const j5start = (await adb.doc(`jobs/${j5.jobId}`).get()).data().startAt.toMillis();
await fetch(`http://127.0.0.1:5001/${PROJECT}/us-east4/devTick?now=${j5start - 5 * 864e5}`);
ok((await adb.doc(`jobs/${j5.jobId}`).get()).data().payment.status === 'held', '5 days before: hold placed');

console.log('10. STOP');
await gateway({ phone: '7185550142', text: 'STOP' });
ok((await adb.doc(`sitters/${s1.id}`).get()).data().status === 'paused', 'STOP pauses her messages');

console.log('11. Admin totals');
const totals = await until(async () => { const d = (await adb.doc('stats/all').get()).data(); return d?.posted === 6 && d?.completed === 2 && d?.cancelled === 2 && d; });
ok(totals && totals.posted === 6 && totals.taken === 3 && totals.completed === 2 && totals.cancelled === 2 && totals.expired === 1, 'counted 6 posted, 3 taken, 2 finished, 2 cancelled, 1 nobody free');
ok(totals && totals.grossCents === 9000 && totals.feeCents === 1500, 'money in $90, transaction fees $15');
ok(totals && totals.byArea?.['Boro Park']?.posted === 6, 'counted by neighborhood');
await denied(getDoc(doc(fam.db, 'stats', 'all')), 'families cannot see the totals');
ok((await getDoc(doc(adm.db, 'stats', 'all'))).exists(), 'admin can see the totals');

console.log('12. A babysitter 18+ signs herself up, with a photo ID');
const riv = await client('rivky@test.com');
await setDoc(doc(riv.db, 'users', riv.uid), { role: 'sitter', name: 'Rivky Gold' });
await setDoc(doc(riv.db, 'parents', riv.uid), { name: 'Rivky Gold', phone: '718 555 0300', email: 'rivky@test.com', address: '1350 49th St', neighborhood: 'Boro Park' });
ok(!(await getDoc(doc(riv.db, 'sitters', riv.uid))).exists(), 'before she has a profile, her profile page can load (comes back empty)');
await denied(getDoc(doc(riv.db, 'sitters', 'not-mine-' + Date.now())), 'hacker test: cannot look up other ids that are not hers');
const mine = { parentId: riv.uid, selfManaged: true, firstName: 'Rivky', phone: '718 555 0300', channel: 'app', maxWalkMinutes: 15, minRateCents: 1200, days: [0,1,2,3,4,5,6], status: 'pending', parentalConsent: true, idUploaded: true };
await denied(setDoc(doc(riv.db, 'sitters', riv.uid), { ...mine, age: 17 }), 'under 18 cannot sign herself up');
await denied(addDoc(collection(dad.db, 'sitters'), { ...mine, parentId: dad.uid, age: 19 }), 'a father cannot mark a daughter as signing up herself');
await setDoc(doc(riv.db, 'sitters', riv.uid), { ...mine, age: 19 });
ok(true, '19-year-old signed herself up');
await denied(updateDoc(doc(riv.db, 'sitters', riv.uid), { age: 16 }), 'she cannot change her age to under 18');
await denied(addDoc(collection(riv.db, 'sitters'), { ...mine, age: 20 }), 'hacker test: a babysitter 18+ cannot make a second profile');
await denied(updateDoc(doc(riv.db, 'sitters', riv.uid), { status: 'approved' }), 'hacker test: she cannot approve herself');
await until(async () => (await adb.doc(`sitters/${riv.uid}`).get()).data().location);
await denied(adm.call('reviewSitter', { sitterId: riv.uid, approve: true }), 'admin cannot approve her before she sends a photo ID', /photo ID/);
await uploadBytes(ref(riv.st, `ids/${riv.uid}/self.jpg`), jpg, { contentType: 'image/jpeg' });
await denied(getBytes(ref(riv.st, `ids/${riv.uid}/self.jpg`)), 'only the admin can look at her ID');
await adm.call('reviewSitter', { sitterId: riv.uid, approve: true });
ok((await adb.doc(`sitters/${riv.uid}`).get()).data().status === 'approved', 'admin approved her after seeing the ID');
const j6 = await fam.call('createJob', { date: tomorrow, startTime: '18:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'on_top' });
const rOffer = (await adb.collection('offers').where('jobId', '==', j6.jobId).where('sitterId', '==', riv.uid).get()).docs[0];
ok(rOffer, 'Rivky gets the new job nearby');
ok((await alertsFor(riv.uid)).some((a) => /New job \d+ min from you/.test(a.title)), 'Rivky got a phone alert');
const rAcc = await riv.call('respondToOffer', { offerId: rOffer.id, accept: true });
ok(rAcc.accepted, 'Rivky took it in her app');
ok(!received.some((m) => m.type === 'parent_update' && /Rivky/.test(m.message)), 'no “father” text for a babysitter who signed up herself');
await adb.doc(`jobs/${j6.jobId}`).update({ startAt: past(2), endAt: past(0) });
await riv.call('checkIn', { jobId: j6.jobId });
await riv.call('confirmDone', { jobId: j6.jobId });
ok((await alertsFor(fam.uid)).some((a) => a.title === 'Rivky says she finished'), 'family alerted: Rivky says she finished');
await fam.call('confirmDone', { jobId: j6.jobId });
const j6d = (await adb.doc(`jobs/${j6.jobId}`).get()).data();
ok(j6d.payment.status === 'captured' && j6d.payout.status === 'waiting_for_bank', 'charged; her pay waits for her bank');
await riv.call('startPayoutSetup', {});
ok((await adb.doc(`jobs/${j6.jobId}`).get()).data().payout.status === 'sent', 'connected her own bank: pay sent to her');
ok((await alertsFor(riv.uid)).some((a) => a.title === 'Pay sent' && /your job/.test(a.body)), 'Rivky alerted: pay sent');

console.log('12b. Deleting accounts');
{ const adminAuth = require('firebase-admin/auth').getAuth();
  const gone = await client('gone@test.com');
  await adb.doc(`users/${gone.uid}`).set({ role: 'family', name: 'Gone' });
  await adb.doc(`families/${gone.uid}`).set({ husbandName: 'Gone', status: 'incomplete' });
  await adb.collection('notifications').add({ uid: gone.uid, title: 'x', read: false });
  await adb.collection('jobs').doc('del-test-open').set({ familyId: gone.uid, status: 'open' });
  await denied(gone.call('deleteMyAccount', {}), 'cannot delete an account while a booking is still open', /open|precondition/i);
  await adb.doc('jobs/del-test-open').update({ status: 'cancelled' });
  await denied(gone.call('adminDeleteAccount', { uid: fam.uid }), 'hacker test: only the admin can delete other accounts', /admin|permission/i);
  await gone.call('deleteMyAccount', {});
  ok(!(await adb.doc(`families/${gone.uid}`).get()).exists && !(await adb.doc(`users/${gone.uid}`).get()).exists, 'family deleted her own account: details gone');
  ok((await adb.collection('notifications').where('uid', '==', gone.uid).get()).empty, 'her alerts are gone too');
  ok(await adminAuth.getUser(gone.uid).then(() => false, () => true), 'her sign-in is gone');
  ok((await adb.doc('jobs/del-test-open').get()).exists, 'past bookings are kept as records');
  await adm.call('adminDeleteAccount', { sitterId: s2.id });
  ok(!(await adb.doc(`sitters/${s2.id}`).get()).exists, 'admin removed one girl’s card');
  ok((await adb.doc(`parents/${dad.uid}`).get()).exists, 'her father’s account stays');
  await denied(adm.call('adminDeleteAccount', { uid: adm.uid }), 'an admin account cannot be deleted this way', /admin|precondition/i);
}

console.log('12c. Accounts that were never finished');
{ const half = await client('half@test.com'); // made a sign-in, nothing else
  await denied(half.call('adminUnfinishedAccounts', {}), 'hacker test: only the admin can see unfinished accounts', /admin|permission/i);
  const list = (await adm.call('adminUnfinishedAccounts', {})).accounts;
  const row = list.find((a) => a.uid === half.uid);
  ok(row && /didn’t finish/.test(row.reason), 'admin sees the half-made account');
  ok(!list.some((a) => a.uid === adm.uid), 'admin accounts are not listed');
  ok(!list.some((a) => a.uid === fam.uid), 'finished, approved families are not listed');
  await adm.call('adminDeleteAccount', { uid: half.uid });
  ok(!(await adm.call('adminUnfinishedAccounts', {})).accounts.some((a) => a.uid === half.uid), 'admin deleted it; it is gone from the list');
}

console.log('12d. Test mode (no IDs, no card, no real money)');
{ await denied(setDoc(doc(fam.db, 'config', 'app'), { testMode: true }), 'hacker test: nobody can flip test mode by writing it');
  await denied(fam.call('adminSetTestMode', { on: true }), 'hacker test: only the admin can turn test mode on', /admin|permission/i);
  const tf = await client('tester@test.com');
  await setDoc(doc(tf.db, 'users', tf.uid), { role: 'family', name: 'Test Family' });
  await setDoc(doc(tf.db, 'families', tf.uid), { husbandName: 'Test Fam', wifeName: 'Test Fam', familyName: 'Fam', phone: '718-555-0190', email: 'tester@test.com', address: '1310 50th St', neighborhood: 'Boro Park', status: 'incomplete', idsUploaded: { husband: false, wife: false }, freeBookingsUsed: 0 });
  await until(async () => (await adb.doc(`families/${tf.uid}`).get()).data().location);
  const book = () => tf.call('createJob', { date: tomorrow, startTime: '21:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'on_top' });
  await denied(book(), 'test mode off: a family without IDs or card cannot book', /failed-precondition/);
  await adm.call('adminSetTestMode', { on: true });
  ok((await getDoc(doc(tf.db, 'config', 'app'))).data()?.testMode === true, 'admin turned test mode on; everyone can see it');
  await new Promise((r) => setTimeout(r, 16000)); // the server re-reads the switch every 15 seconds
  const tj = await book();
  const tjd = (await adb.doc(`jobs/${tj.jobId}`).get()).data();
  ok(tjd && tjd.payment.test === true && tjd.payment.status === 'held', 'test mode on: booked with no IDs and no card; marked as a test booking');
  const tOffer = (await adb.collection('offers').where('jobId', '==', tj.jobId).where('sitterId', '==', riv.uid).get()).docs[0];
  ok(tOffer, 'the babysitter nearby got the test job');
  if (tOffer) {
    await riv.call('respondToOffer', { offerId: tOffer.id, accept: true });
    await adb.doc(`jobs/${tj.jobId}`).update({ startAt: past(2), endAt: past(0) });
    await riv.call('checkIn', { jobId: tj.jobId });
    await riv.call('confirmDone', { jobId: tj.jobId });
    await tf.call('confirmDone', { jobId: tj.jobId });
    const done = (await adb.doc(`jobs/${tj.jobId}`).get()).data();
    ok(done.status === 'completed' && done.payment.chargeId === 'test_no_money' && done.payout.status === 'test', 'test job finished: nothing charged, no pay sent');
  }
  const tj2 = await book();
  await tf.call('cancelJob', { jobId: tj2.jobId });
  ok((await adb.doc(`jobs/${tj2.jobId}`).get()).data().payment.status === 'released', 'cancelling a test booking works too');
  await adm.call('adminSetTestMode', { on: false });
  await new Promise((r) => setTimeout(r, 16000));
  await denied(book(), 'test mode off again: IDs and card are required again', /failed-precondition/);
}

console.log('13. Flood protection');
{ let blocked = false;
  for (let i = 0; i < 45 && !blocked; i++) { const r = await gateway({ phone: '7185558888', text: 'hi' }); if (r.status === 429) blocked = true; }
  ok(blocked, 'one phone number sending too many texts is slowed down'); }

console.log('14. Admin: delete someone with an open booking, then start fresh');
{ const jb = await fam.call('createJob', { date: tomorrow, startTime: '19:30', hours: 2, kids: 1, ages: { a8: 1 }, rateCents: 1500, feeMode: 'on_top' });
  await denied(fam.call('deleteMyAccount', {}), 'the family itself still cannot delete with an open booking', /open|precondition/i);
  await adm.call('adminDeleteAccount', { uid: fam.uid });
  const jd = (await adb.doc(`jobs/${jb.jobId}`).get()).data();
  ok(jd.status === 'cancelled' && jd.payment.status === 'released', 'admin delete: open booking cancelled and card hold released');
  let goneUser = false; try { await require('firebase-admin/auth').getAuth().getUser(fam.uid); } catch { goneUser = true; }
  ok(goneUser && !(await adb.doc(`families/${fam.uid}`).get()).exists, 'admin delete: the approved family is deleted');
  await denied(dad.call('adminClearBookings', { confirm: 'CLEAR' }), 'only the admin can clear bookings', /admin|permission/i);
  await denied(adm.call('adminClearBookings', {}), 'clearing needs the confirm word', /confirm/i);
  const r = await adm.call('adminClearBookings', { confirm: 'CLEAR' });
  ok(r.jobs > 0 && (await adb.collection('jobs').count().get()).data().count === 0, `start fresh: ${r.jobs} bookings removed`);
  ok(!(await adb.doc('stats/all').get()).exists && (await adb.collection('offers').count().get()).data().count === 0, 'start fresh: dashboard numbers and offers cleared');
}


console.log('15. Verification: ask for more info, approve, suspend, reinstate (with audit log)');
async function newFamily(email, name, phone, address) {
  const c = await client(email);
  await setDoc(doc(c.db, 'users', c.uid), { role: 'family', name });
  await setDoc(doc(c.db, 'families', c.uid), { husbandName: name, wifeName: 'Wife ' + name, familyName: name.split(' ')[1], phone, email, address, neighborhood: 'Boro Park', status: 'incomplete', idsUploaded: { husband: false, wife: false }, freeBookingsUsed: 0 });
  await uploadBytes(ref(c.st, `ids/${c.uid}/husband.jpg`), jpg, { contentType: 'image/jpeg' });
  await uploadBytes(ref(c.st, `ids/${c.uid}/wife.jpg`), jpg, { contentType: 'image/jpeg' });
  await updateDoc(doc(c.db, 'families', c.uid), { idsUploaded: { husband: true, wife: true }, status: 'pending' });
  await until(async () => (await adb.doc(`families/${c.uid}`).get()).data().location);
  return c;
}
const f2 = await newFamily('f2@test.com', 'Dovid Gold', '718-555-0300', '1320 50th St');
await denied(f2.call('adminSetStatus', { kind: 'family', id: f2.uid, action: 'approve' }), 'a family cannot approve itself through the new admin tool', /admin|permission/i);
await denied(adm.call('adminSetStatus', { kind: 'family', id: f2.uid, action: 'needs_info' }), 'asking for more info needs a note', /missing/i);
await adm.call('adminSetStatus', { kind: 'family', id: f2.uid, action: 'needs_info', note: 'The wife’s ID photo is blurry.' });
ok((await adb.doc(`families/${f2.uid}`).get()).data().status === 'needs_info', 'status is now: needs more information');
ok((await alertsFor(f2.uid)).some((a) => /more information/.test(a.title) && /blurry/.test(a.body)), 'family was told what is missing');
await denied(f2.call('createJob', { date: tomorrow, startTime: '18:00', hours: 3, kids: 1, rateCents: 1500, feeMode: 'on_top' }), 'cannot book while more info is needed', /more information/);
await uploadBytes(ref(f2.st, `ids/${f2.uid}/wife.jpg`), jpg, { contentType: 'image/jpeg' });
await updateDoc(doc(f2.db, 'families', f2.uid), { status: 'pending' });
ok(true, 'family sent a new photo and asked for a check again');
await adm.call('adminSetStatus', { kind: 'family', id: f2.uid, action: 'approve' });
ok((await adb.doc(`families/${f2.uid}`).get()).data().status === 'verified', 'approved');
await f2.call('startCardSetup', {});
await adm.call('adminSetStatus', { kind: 'family', id: f2.uid, action: 'suspend', note: 'Checking a complaint.' });
await denied(f2.call('createJob', { date: tomorrow, startTime: '18:00', hours: 3, kids: 1, rateCents: 1500, feeMode: 'on_top' }), 'a suspended family cannot book', /on hold/);
await denied(adm.call('adminSetStatus', { kind: 'family', id: fam.uid, action: 'reinstate' }), 'only a suspended account can be reinstated', /not found|suspended/i);
await adm.call('adminSetStatus', { kind: 'family', id: f2.uid, action: 'reinstate' });
ok((await adb.doc(`families/${f2.uid}`).get()).data().status === 'verified', 'reinstated');
const logs = (await adb.collection('auditLogs').where('targetId', '==', f2.uid).get()).docs.map((d) => d.data());
ok(logs.length === 4 && logs.every((l) => l.adminUid === adm.uid && l.adminEmail === 'admin@test.com'), `audit log has every decision (${logs.map((l) => l.action).join(', ')})`);
await denied(getDocs(collection(f2.db, 'auditLogs')), 'families cannot read the audit log');

console.log('16. Matching: approved only, time of day, no double-booking, two accept at the same moment');
const mk = async (firstName, extra = {}) => (await addDoc(collection(dad.db, 'sitters'), { parentId: dad.uid, firstName, age: 16, phone: '', channel: 'app', maxWalkMinutes: 20, minRateCents: 1000, days: [0,1,2,3,4,5,6], status: 'pending', parentalConsent: true, ...extra })).id;
const gA = await mk('Gitty'); const gB = await mk('Bracha'); const gM = await mk('Malky', { times: ['morning'] }); const gP = await mk('Pessy');
for (const id of [gA, gB, gM]) await adm.call('adminSetStatus', { kind: 'sitter', id, action: 'approve' });
await until(async () => (await Promise.all([gA, gB, gM, gP].map((id) => adb.doc(`sitters/${id}`).get()))).every((d) => d.data().location));
const race = await f2.call('createJob', { date: tomorrow, startTime: '18:00', hours: 3, kids: 3, ages: { u2: 1, a2: 1, a8: 1 }, rateCents: 1600, feeMode: 'on_top' });
const raceOffers = (await adb.collection('offers').where('jobId', '==', race.jobId).get()).docs;
const who = new Set(raceOffers.map((o) => o.data().sitterId));
ok(who.has(gA) && who.has(gB), 'approved babysitters nearby got the offer');
ok(!who.has(gP), 'a babysitter still waiting for approval got nothing');
ok(!who.has(gM), 'a babysitter who only works mornings did not get an evening job');
{ const startMs = (await adb.doc(`jobs/${race.jobId}`).get()).data().startAt.toMillis();
  ok(raceOffers.every((o) => o.data().expiresAt?.toMillis() === startMs), 'each offer expires when the job starts'); }
ok(raceOffers.every((o) => o.data().summary.kids === 3 && o.data().summary.ages.a8 === 1), 'offers show the number of children and their ages');
const callerFor = (o) => (o.data().parentId === dad.uid ? dad : riv);
const results = await Promise.allSettled(raceOffers.map((o) => callerFor(o).call('respondToOffer', { offerId: o.id, accept: true })));
const winners = results.filter((r) => r.status === 'fulfilled' && r.value.accepted);
ok(winners.length === 1, `${raceOffers.length} babysitters pressed Accept at the same moment: exactly one got the job`);
const raceJob = (await adb.doc(`jobs/${race.jobId}`).get()).data();
ok(raceJob.status === 'accepted' && who.has(raceJob.sitterId), 'the job has one babysitter');
const after = (await adb.collection('offers').where('jobId', '==', race.jobId).get()).docs.map((d) => d.data().status);
ok(after.filter((x) => x === 'accepted').length === 1 && after.filter((x) => x === 'sent').length === 0, 'the offer was removed from everyone else right away');
ok((await alertsFor(f2.uid)).some((a) => / is coming/.test(a.title)), 'family was told who is coming');
const winner = raceJob.sitterId;
const wc = raceJob.parentId === dad.uid ? dad : riv;
const overlap = await f2.call('createJob', { date: tomorrow, startTime: '19:00', hours: 2, kids: 1, rateCents: 1600, feeMode: 'on_top' });
ok(!(await adb.collection('offers').where('jobId', '==', overlap.jobId).get()).docs.some((o) => o.data().sitterId === winner), 'the babysitter who took the 6 pm job is not asked for an overlapping 7 pm job');
const lateJob = await f2.call('createJob', { date: tomorrow, startTime: '22:00', hours: 1, kids: 1, rateCents: 1600, feeMode: 'on_top' });
ok((await adb.collection('offers').where("jobId", "==", lateJob.jobId).get()).docs.some((o) => o.data().sitterId === winner), 'but she is asked for a 10 pm job after it');
const loser = [gA, gB].find((x) => x !== winner);
const loserOffer = (await adb.collection('offers').where('jobId', '==', overlap.jobId).where('sitterId', '==', loser).get()).docs[0];
await adm.call('adminSetStatus', { kind: 'sitter', id: loser, action: 'suspend', note: 'Checking a report.' });
ok((await adb.doc(`offers/${loserOffer.id}`).get()).data().status === 'withdrawn', 'suspending a babysitter takes away her open offers');
const tryIt = await dad.call('respondToOffer', { offerId: loserOffer.id, accept: true });
ok(tryIt.accepted === false && (await adb.doc(`jobs/${overlap.jobId}`).get()).data().status === 'open', 'a suspended babysitter cannot accept a job');
ok((await alertsFor(dad.uid)).some((a) => /on hold/.test(a.title)), 'her parent was told she is on hold');
await adm.call('adminSetStatus', { kind: 'sitter', id: loser, action: 'reinstate' });
for (const o of (await adb.collection('offers').where("jobId", "==", lateJob.jobId).where('status', '==', 'sent').get()).docs) await callerFor(o).call('respondToOffer', { offerId: o.id, accept: false });
ok(await until(async () => (await alertsFor(f2.uid)).some((a) => /No babysitter could take it/.test(a.title))), 'when everyone says no, the family is told');

console.log('17. Reviews after a finished booking');
await denied(f2.call('submitReview', { jobId: race.jobId, stars: 5 }), 'no review before the booking is finished', /finished/);
await adb.doc(`jobs/${race.jobId}`).update({ startAt: past(4), endAt: past(1) });
await wc.call('checkIn', { jobId: race.jobId });
await wc.call('confirmDone', { jobId: race.jobId });
await f2.call('confirmDone', { jobId: race.jobId });
ok((await adb.doc(`jobs/${race.jobId}`).get()).data().status === 'completed', 'booking finished and paid');
await denied(other.call('submitReview', { jobId: race.jobId, stars: 1, text: 'bad' }), 'someone who was not part of the booking cannot review', /permission|only review/i);
await denied(f2.call('submitReview', { jobId: race.jobId, stars: 6 }), 'stars must be 1 to 5', /1 to 5/);
await f2.call('submitReview', { jobId: race.jobId, stars: 5, text: 'Wonderful with the kids!' });
await denied(f2.call('submitReview', { jobId: race.jobId, stars: 1 }), 'the same family cannot review the same booking twice', /already/);
await wc.call('submitReview', { jobId: race.jobId, stars: 2, text: 'Came home very late.' });
ok((await adb.doc(`sitters/${winner}`).get()).data().rating?.avg === 5, 'babysitter’s average rating is 5');
ok((await adb.doc(`families/${f2.uid}`).get()).data().rating?.count === 1, 'family’s rating was counted');
const about = await getDocs(query(collection(f2.db, 'reviews'), where('aboutUid', '==', f2.uid)));
ok(about.size === 1, 'the family can read the review about them');
await denied(getDocs(query(collection(other.db, 'reviews'), where('aboutUid', '==', f2.uid))), 'a stranger cannot read it');
await denied(wc.call('reportReview', { reviewId: `${race.jobId}_sitter`, reason: 'x' }), 'only the person a review is about can report it');
await f2.call('reportReview', { reviewId: `${race.jobId}_sitter`, reason: 'Not true, we came home on time.' });
ok((await adb.doc(`reviews/${race.jobId}_sitter`).get()).data().status === 'reported', 'review reported to the admin');
await denied(f2.call('adminReviewDecision', { reviewId: `${race.jobId}_sitter`, action: 'hide' }), 'only the admin decides on reported reviews', /admin|permission/i);
await adm.call('adminReviewDecision', { reviewId: `${race.jobId}_sitter`, action: 'hide', note: 'Could not confirm.' });
ok((await adb.doc(`families/${f2.uid}`).get()).data().rating?.count === 0, 'hidden review no longer counts');
ok((await adb.collection('auditLogs').where('targetId', '==', `${race.jobId}_sitter`).get()).size === 1, 'the decision is in the audit log');

console.log('18. Help Center');
await denied(f2.call('createTicket', { category: 'bogus', message: 'hello there' }), 'unknown request type refused', /choose/i);
const t1 = await f2.call('createTicket', { category: 'payment', message: 'I was charged twice for one booking.', jobId: race.jobId });
const t2 = await f2.call('createTicket', { category: 'safety', message: 'Something worrying happened.' });
await denied(other.call('createTicket', { category: 'problem', message: 'about someone else', jobId: race.jobId }), 'cannot attach someone else’s booking', /isn't yours|permission/i);
ok((await adb.doc(`tickets/${t2.ticketId}`).get()).data().priority === 'urgent', 'a safety report is marked urgent');
ok((await getDoc(doc(f2.db, 'tickets', t1.ticketId))).data().status === 'open', 'the family sees its request (Open)');
await denied(getDoc(doc(other.db, 'tickets', t1.ticketId)), 'nobody else can read it');
await adm.call('adminTicket', { ticketId: t1.ticketId, status: 'in_progress', reply: 'We are checking with Stripe.' });
ok((await getDoc(doc(f2.db, 'tickets', t1.ticketId))).data().status === 'in_progress', 'status: In progress');
ok((await getDocs(collection(f2.db, 'tickets', t1.ticketId, 'messages'))).size === 2, 'the family sees the answer');
ok((await alertsFor(f2.uid)).some((a) => /new answer/.test(a.title)), 'the family was alerted');
await f2.call('replyTicket', { ticketId: t1.ticketId, text: 'Thank you!' });
await adm.call('adminTicket', { ticketId: t1.ticketId, status: 'resolved' });
ok((await adb.doc(`tickets/${t1.ticketId}`).get()).data().status === 'resolved', 'status: Resolved');
const staff = await client('staff@test.com');
await adb.doc(`admins/${staff.uid}`).set({ name: 'Helper', role: 'staff' });
ok((await getDoc(doc(staff.db, 'tickets', t1.ticketId))).exists(), 'a staff admin can read a payment request');
await denied(getDoc(doc(staff.db, 'tickets', t2.ticketId)), 'a staff admin cannot read a safety report');
await denied(staff.call('adminTicket', { ticketId: t2.ticketId, status: 'resolved' }), 'and cannot change it', /owner|permission/i);
ok((await getDoc(doc(adm.db, 'tickets', t2.ticketId))).exists(), 'the owner admin can read the safety report');

console.log('19. Invite a family (referrals)');
const myRef = await f2.call('getMyReferral', {});
ok(/^[A-Z2-9]{5,12}$/.test(myRef.code), `family got an invite code (${myRef.code})`);
ok((await f2.call('getMyReferral', {})).code === myRef.code, 'the code stays the same');
await denied(f2.call('applyReferral', { code: myRef.code }), 'a family cannot use its own code', /own invite/);
const f3 = await newFamily('f3@test.com', 'Levi Stern', '718-555-0400', '1330 50th St');
await denied(f3.call('applyReferral', { code: 'NOPE1234' }), 'an unknown code is refused', /don't know/);
const f4 = await newFamily('f4@test.com', 'Same House', '(718) 555-0300', '9 Other St');
await denied(f4.call('applyReferral', { code: myRef.code }), 'the same phone number as the inviting family is refused', /same household/);
await denied(dad.call('applyReferral', { code: myRef.code }), 'only families can use an invite code', /families/i);
await f3.call('applyReferral', { code: myRef.code.toLowerCase() });
await denied(f3.call('applyReferral', { code: myRef.code }), 'a family can use an invite only once', /already/);
ok((await f2.call('getMyReferral', {})).joined === 1, 'the inviting family sees 1 family joined');
await denied(f3.call('adminSetReferralConfig', { maxPerFamily: 99 }), 'only the admin can change invite rewards', /admin|permission/i);
await adm.call('adminSetReferralConfig', { referrerFreeBookings: 2, refereeFreeBookings: 1, maxPerFamily: 5 });
ok((await adb.doc('config/referrals').get()).data().referrerFreeBookings === 2, 'admin changed the reward');
await adm.call('adminSetStatus', { kind: 'family', id: f3.uid, action: 'approve' });
await f3.call('startCardSetup', {});
const f3job = await f3.call('createJob', { date: tomorrow, startTime: '12:00', hours: 2, kids: 1, rateCents: 1600, feeMode: 'on_top' });
const f3offer = (await adb.collection('offers').where('jobId', '==', f3job.jobId).where('status', '==', 'sent').get()).docs[0];
await callerFor(f3offer).call('respondToOffer', { offerId: f3offer.id, accept: true });
ok((await adb.doc('referrals/' + f3.uid).get()).data().status === 'joined', 'no reward before the first booking is finished');
await adb.doc(`jobs/${f3job.jobId}`).update({ startAt: past(3), endAt: past(1) });
await callerFor(f3offer).call('confirmDone', { jobId: f3job.jobId });
await f3.call('confirmDone', { jobId: f3job.jobId });
ok(await until(async () => (await adb.doc('referrals/' + f3.uid).get()).data().status === 'rewarded'), 'after the first paid booking the invite is rewarded');
ok((await adb.doc(`families/${f2.uid}`).get()).data().bonusFreeBookings === 2 && (await adb.doc(`families/${f3.uid}`).get()).data().bonusFreeBookings === 1, 'both families got their extra fee-free bookings');
const freeJob = await f2.call('createJob', { date: tomorrow, startTime: '09:00', hours: 2, kids: 1, rateCents: 1600, feeMode: 'on_top' });
const fj = (await adb.doc(`jobs/${freeJob.jobId}`).get()).data();
ok(fj.isFreeBooking === true && fj.feeTotalCents === 0, 'the next booking has no transaction fee');
await denied(updateDoc(doc(f2.db, 'families', f2.uid), { bonusFreeBookings: 50 }), 'hacker test: a family cannot give itself free bookings');

console.log('20. Admin: send a failed text again');
{ const failed = await adb.collection('outbox').add({ id: 'x', type: 'family_update', to: { phone: '+17185550300', channel: 'text' }, message: 'hi', replyOptions: [], createdAt: new Date().toISOString(), status: 'failed', attempts: 5, lastError: '500' });
  await until(async () => (await failed.get()).data().status !== 'failed'); // the sender tries it once by itself
  await failed.update({ status: 'failed', lastError: '500' });
  await denied(f2.call('adminRetryMessage', { id: failed.id }), 'only the admin can resend', /admin|permission/i);
  await adm.call('adminRetryMessage', { id: failed.id });
  ok((await adb.doc(`outbox/${failed.id}`).get()).data().retriedAs, 'failed text was sent again');
  await denied(adm.call('adminRetryMessage', { id: failed.id }), 'and only once', /already/); }

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await Promise.all(adminApp.getApps().map((a) => adminApp.deleteApp(a)));
process.exit(fail ? 1 : 0);
