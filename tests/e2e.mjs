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
const { getFirestore: adminFirestore } = require('firebase-admin/firestore');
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

const tomorrow = new Date(Date.now() + 36 * 3600e3).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

console.log('1. Family signs up and uploads IDs');
const fam = await client('family@test.com');
await setDoc(doc(fam.db, 'users', fam.uid), { role: 'family', name: 'Moshe Klein' });
await setDoc(doc(fam.db, 'families', fam.uid), { husbandName: 'Moshe Klein', wifeName: 'Rivky Klein', familyName: 'Klein', phone: '718-555-0100', email: 'family@test.com', address: '1300 50th St', neighborhood: 'Boro Park', status: 'incomplete', idsUploaded: { husband: false, wife: false }, freeBookingsUsed: 0 });
await denied(updateDoc(doc(fam.db, 'families', fam.uid), { status: 'verified' }), 'family cannot approve itself');
await denied(updateDoc(doc(fam.db, 'families', fam.uid), { freeBookingsUsed: -5 }), 'family cannot change free bookings');
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
await uploadBytes(ref(fam.st, `ids/${fam.uid}/husband.jpg`), jpg, { contentType: 'image/jpeg' });
await uploadBytes(ref(fam.st, `ids/${fam.uid}/wife.jpg`), jpg, { contentType: 'image/jpeg' });
ok(true, 'both IDs uploaded');
await denied(getBytes(ref(fam.st, `ids/${fam.uid}/wife.jpg`)), 'family cannot read back ID photos (admin only)');
await updateDoc(doc(fam.db, 'families', fam.uid), { idsUploaded: { husband: true, wife: true }, status: 'pending' });
ok((await until(async () => (await adb.doc(`families/${fam.uid}`).get()).data().location)) !== null, 'family address placed on the map');
await denied(fam.call('createJob', { date: tomorrow, startTime: '20:00', hours: 3, kids: 2, rateCents: 1500, feeMode: 'on_top' }), 'cannot book before approval', /failed-precondition/);

console.log('2. Admin approves the family');
const adm = await client('admin@test.com');
await denied(fam.call('reviewFamily', { familyId: fam.uid, approve: true }), 'non-admin cannot approve');
await adb.doc(`admins/${adm.uid}`).set({ name: 'Shaya' });
const idBytes = await getBytes(ref(adm.st, `ids/${fam.uid}/husband.jpg`));
ok(idBytes.byteLength === 4, 'admin can see ID photos');
await adm.call('reviewFamily', { familyId: fam.uid, approve: true });
ok((await getDoc(doc(fam.db, 'families', fam.uid))).data().status === 'verified', 'family is verified');

console.log('3. Fathers sign up daughters');
const dad = await client('dad@test.com');
await setDoc(doc(dad.db, 'users', dad.uid), { role: 'parent', name: 'Yossi Weiss' });
await setDoc(doc(dad.db, 'parents', dad.uid), { name: 'Yossi Weiss', phone: '718 555 0200', email: 'dad@test.com', address: '1400 52nd St', neighborhood: 'Boro Park' });
const s1 = await addDoc(collection(dad.db, 'sitters'), { parentId: dad.uid, firstName: 'Chaya', age: 16, phone: '(718) 555-0142', channel: 'text', maxWalkMinutes: 15, minRateCents: 1200, days: [0,1,2,3,4,5,6], status: 'pending', parentalConsent: true });
const s2 = await addDoc(collection(dad.db, 'sitters'), { parentId: dad.uid, firstName: 'Esty', age: 14, phone: '718-555-0143', channel: 'call', maxWalkMinutes: 10, minRateCents: 2500, days: [0,1,2,3,4,5,6], status: 'pending', parentalConsent: true });
await denied(addDoc(collection(dad.db, 'sitters'), { parentId: dad.uid, firstName: 'Too Young', age: 13, phone: '7185550144', channel: 'text', maxWalkMinutes: 10, minRateCents: 1000, days: [1], status: 'pending', parentalConsent: true }), 'girls under 14 cannot sign up');
await denied(updateDoc(doc(dad.db, 'sitters', s1.id), { status: 'approved' }), 'father cannot approve his own daughter');
await denied(getDoc(doc(dad.db, 'families', fam.uid)), 'father cannot read family details');
const other = await client('other@test.com');
await denied(getDoc(doc(other.db, 'sitters', s1.id)), 'a stranger cannot see the girl');
ok(await until(async () => (await adb.doc(`sitters/${s1.id}`).get()).data().location), 'daughter gets her father’s location');
ok(await until(async () => (await adb.doc(`sitters/${s1.id}`).get()).data().phone === '+17185550142'), 'phone number cleaned up');
await adm.call('reviewSitter', { sitterId: s1.id, approve: true });
await adm.call('reviewSitter', { sitterId: s2.id, approve: true });

console.log('4. Family books (free booking #1)');
const job = await fam.call('createJob', { date: tomorrow, startTime: '20:00', hours: 3, kids: 2, rateCents: 1500, feeMode: 'on_top', notes: 'Kids go to sleep at 8:30' });
ok(job.jobId, 'job created');
const jd = (await adb.doc(`jobs/${job.jobId}`).get()).data();
ok(jd.isFreeBooking === true && jd.familyTotalCents === 4500 && jd.feeTotalCents === 0, 'first booking is free: family pays $45, no fee');
const offers = await adb.collection('offers').where('jobId', '==', job.jobId).get();
ok(offers.size === 1 && offers.docs[0].data().sitterId === s1.id, 'offer goes only to Chaya ($15 is below Esty’s $25 minimum)');
const offerMsg = await until(() => received.find((m) => m.type === 'job_offer'));
ok(offerMsg && offerMsg.signatureOk, 'phone company got the offer, signed correctly');
ok(offerMsg && /\$15/.test(offerMsg.message) && !/1300 50th/.test(offerMsg.message), 'offer text shows pay but not the address');
console.log('     text:', offerMsg?.message);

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
const dadPriv = (await getDoc(doc(dad.db, 'jobs', job.jobId, 'private', 'details'))).data();
ok(dadPriv.address === '1300 50th St', 'father sees the address');
await denied(getDoc(doc(other.db, 'jobs', job.jobId, 'private', 'details')), 'stranger cannot see the address');
ok(await until(() => received.find((m) => m.type === 'parent_update')), 'father got a text update');

console.log('6. Arrive, finish');
const arr = await gateway({ phone: '+17185550142', text: '2' });
ok(arr.action === 'arrived', 'Chaya texted 2 = arrived');
ok((await adb.doc(`jobs/${job.jobId}`).get()).data().status === 'arrived', 'job shows arrived');
await fam.call('completeJob', { jobId: job.jobId });
ok((await adb.doc(`jobs/${job.jobId}`).get()).data().status === 'completed', 'job completed');

console.log('7. Bookings 2 and 3: free, then the $3/hour fee');
const j2 = await fam.call('createJob', { date: tomorrow, startTime: '21:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'included' });
ok((await adb.doc(`jobs/${j2.jobId}`).get()).data().isFreeBooking === true, 'second booking still free');
await fam.call('cancelJob', { jobId: j2.jobId });
ok((await adb.doc(`families/${fam.uid}`).get()).data().freeBookingsUsed === 1, 'cancelling gives the free booking back');
await fam.call('createJob', { date: tomorrow, startTime: '21:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'included' });
const j3 = await fam.call('createJob', { date: tomorrow, startTime: '22:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'included' });
const j3d = (await adb.doc(`jobs/${j3.jobId}`).get()).data();
ok(!j3d.isFreeBooking && j3d.familyTotalCents === 3000 && j3d.sitterTotalCents === 2400 && j3d.feeTotalCents === 600, 'fee included: family $30, girl $24, app $6');
const j4 = await fam.call('createJob', { date: tomorrow, startTime: '23:00', hours: 2, kids: 1, rateCents: 1500, feeMode: 'on_top' });
const j4d = (await adb.doc(`jobs/${j4.jobId}`).get()).data();
ok(j4d.familyTotalCents === 3600 && j4d.sitterTotalCents === 3000, 'fee on top: family $36, girl $30');

console.log('8. STOP');
await gateway({ phone: '7185550142', text: 'STOP' });
ok((await adb.doc(`sitters/${s1.id}`).get()).data().status === 'paused', 'STOP pauses her messages');

console.log('9. Admin totals');
const totals = await until(async () => { const d = (await adb.doc('stats/all').get()).data(); return d?.posted === 5 && d; });
ok(totals && totals.posted === 5 && totals.taken === 1 && totals.completed === 1 && totals.cancelled === 1, 'counted 5 jobs posted, 1 taken, 1 finished, 1 cancelled');
ok(totals && totals.grossCents === 4500 && (totals.feeCents ?? 0) === 0, 'money in $45, fee $0 (free booking)');
ok(totals && totals.byArea?.['Boro Park']?.posted === 5, 'counted by neighborhood');
await denied(getDoc(doc(fam.db, 'stats', 'all')), 'families cannot see the totals');
ok((await getDoc(doc(adm.db, 'stats', 'all'))).exists(), 'admin can see the totals');

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await Promise.all(adminApp.getApps().map((a) => adminApp.deleteApp(a)));
process.exit(fail ? 1 : 0);
