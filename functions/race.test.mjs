// Two BES servers on one Firestore database, many people at the same moment. Runs inside the emulators, see test/firebase.cjs.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createFirestoreStore } from './lib/server/firestore.js';
import { createCore } from './lib/web/core/bes.js';

const fs = getFirestore(initializeApp({ projectId: 'demo-race' })); fs.settings({ ignoreUndefinedProperties: true });
const server = () => { const s = createFirestoreStore(fs); return { ...s, core: createCore({ db: s.db, randomBytes }) }; }, A = server(), B = server(), OWNER = { id: 'o1', role: 'owner', name: 'O' };
await A.run(() => A.db.tx(() => { A.db.put('users', { id: 'o1', role: 'owner', name: 'O', phone: '+264811111111' }); A.db.put('buses', { id: 'b1', ownerId: 'o1', reg: 'N 1 W', name: 'Q', colour: 'W', seats: 14, driver: 'D', driverId: 'd', driverPhone: '1', approved: true }); A.db.put('drivers', { id: 'd', ownerId: 'o1', name: 'D', code: 'C', approved: true }); }));
const trip = (await A.run(() => A.core.call('openTrip', { busId: 'b1', from: 'windhoek', to: 'oshakati', fare: 40000, leaveBy: Date.now() + 9e6, place: 'M' }, OWNER))).id; assert.equal((await fs.doc('buses/b1').get()).data().reg, 'N 1 W');
await assert.rejects(async () => A.db.put('users', { id: 'x' }), /outside run/);
const go = (S, i, seats) => S.run(() => S.core.call('book', { tripId: trip, from: 'windhoek', to: 'oshakati', names: ['P' + i], seats, phone: '08112' + (20000 + i), method: 'transfer' })).then((b) => ({ b }), (e) => ({ e }));
let t = Date.now(); const one = await Promise.all(Array.from({ length: 40 }, (_, i) => go(i % 2 ? A : B, i, [5]))); assert.equal(one.filter((r) => r.b).length, 1); assert.ok(one.filter((r) => r.e).every((r) => r.e.status === 409), one.find((r) => r.e && r.e.status !== 409)?.e.message); console.log(`40 people, 1 seat, 2 servers: 1 booked, 39 told it is taken (${Date.now() - t} ms)`);
t = Date.now(); const all = await Promise.all(Array.from({ length: 40 }, (_, i) => go(i % 2 ? A : B, 100 + i))); assert.equal(all.filter((r) => r.b).length, 13, 'the other 13 seats'); const rows = (await fs.collection('bookings').get()).docs.map((d) => d.data()), seats = rows.flatMap((b) => b.seats.map((s) => s.seat)); assert.equal(rows.length, 14); assert.equal(new Set(seats).size, 14, 'no seat twice'); console.log(`40 people, 13 seats: 13 booked, none twice (${Date.now() - t} ms)`);
await A.run(() => null); await new Promise((r) => setTimeout(r, 3100)); await B.fresh(); assert.equal(B.db.list('bookings').length, 14); const C = server(); await C.fresh(); assert.equal(C.db.list('bookings').length, 14); console.log('Race test: no problems'); process.exit(0);
