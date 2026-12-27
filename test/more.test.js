// Points, parcels, luggage, the 3% fee and the launch list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createCore } from '../web/core/bes.js';
import { createStore } from '../web/core/store.js';
import { routeOf, pointAt } from '../web/core/route.js';

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR, OWNER = { id: 'o1', role: 'owner', name: 'Owner' }, ADMIN = { id: 'a1', role: 'admin', name: 'Office' }, DEV = { role: 'device', id: 'd1', name: 'T' }, TO = { how: 'bank', detail: 'Bank, A, 1' };
async function world({ seats = 2, room = 4, config = {} } = {}) {
  const w = { t: Date.UTC(2027, 0, 10, 6) }; w.db = createStore(); w.core = createCore({ db: w.db, now: () => w.t, randomBytes, site: 'https://x/' }); w.call = (a, g, who) => w.core.call(a, g, who);
  w.db.put('users', { id: 'o1', role: 'owner', name: 'Owner', phone: '+264811111111', pin: '1' }); w.db.put('buses', { id: 'b1', ownerId: 'o1', reg: 'N 1 W', name: 'Quantum', colour: 'White', seats, driver: 'Dan Driver', driverId: 'dr1', driverPhone: '+264811111113', approved: true }); w.db.put('drivers', { id: 'dr1', ownerId: 'o1', name: 'Dan Driver', phone: '+264811111113', code: 'C', dob: 0, approved: true }); w.db.put('devices', { id: 'd1', type: 'tracker', name: 'T', busId: 'b1' });
  w.db.put('config', { id: 'main', parcelsOn: true, ...config }); w.trip = (await w.call('openTrip', { busId: 'b1', from: 'windhoek', to: 'oshakati', fare: 40000, leaveBy: w.t + 6 * HOUR, place: 'Market', parcelRoom: room }, OWNER)).id;
  w.ann = w.core.customer({ uid: 'u1', email: 'ann@example.com', name: 'Ann' }); w.ANN = { id: w.ann.id, role: 'customer', name: 'Ann' };
  let n = 0, e = 0; w.book = (x = {}, who) => w.call('book', { tripId: w.trip, from: 'windhoek', to: 'oshakati', names: ['Ann A'], phone: '08150000' + String(10 + n++), method: 'transfer', ...x }, who); w.pay = (b, amount = b.total, method = 'transfer') => w.core.takePayment({ code: b.code, amount, method, extId: 'x' + e++ });
  w.log = (x = {}, who) => w.call('parcelLog', { tripId: w.trip, from: 'windhoek', to: 'oshakati', size: 's', what: 'Shoes', value: 50000, name: 'Sam Sender', phone: '0815551111', idNo: '85010112345', toName: 'Rita R', toPhone: '0815552222', method: 'transfer', agree: true, ...x }, who);
  w.load = async () => { await w.call('callBoarding', { tripId: w.trip, place: 'Gate 2', boardFrom: w.t, leaveAt: w.t + 30 * MIN }, OWNER); }; w.go = async () => { w.t += 30 * MIN; await w.call('depart', { tripId: w.trip, missing: 'onboard' }, OWNER); };
  w.drive = async (km) => { const r = routeOf(w.db.get('trips', w.trip).stops); for (let k = w.db.get('trips', w.trip).km; k < km;) { k = Math.min(km, k + 5); w.t += 5 / 90 * HOUR; const [lng, lat] = pointAt(r, k); await w.call('points', { points: [{ t: w.t, lat, lng, kmh: 90 }] }, DEV); w.core.tick(); } }; w.end = () => routeOf(w.db.get('trips', w.trip).stops).km;
  w.points = async () => (await w.call('account', {}, w.ANN)).points; w.texts = (k) => w.db.list('messages', (m) => m.kind === k).map((m) => m.body); w.money = async () => (await w.call('home', {}, OWNER)).trips[0].money; return w;
}
const bad = (p, re) => assert.rejects(p, (e) => (assert.match(e.message, re), true));

test('BES keeps 3% of the fare by default, and card costs only when the office says so', async () => {
  const w = await world(); w.pay(await w.book()); w.pay(await w.book(), 40000, 'dpo'); assert.equal((await w.money()).fee, 2400); assert.equal((await w.money()).net, 77600);
  const x = await world({ config: { cardCost: 3.5 } }); x.pay(await x.book()); x.pay(await x.book(), 40000, 'dpo'); assert.equal((await x.money()).fee, 2400 + 1400);
});
test('points are earned after the trip, only for money paid through BES', async () => {
  const w = await world(); const b = await w.book({}, w.ANN), c = await w.book(); w.pay(b); w.pay(c); assert.equal(await w.points(), 0); await w.load(); await w.go(); assert.equal(await w.points(), 0); await w.drive(w.end()); assert.equal(await w.points(), 40); w.core.tick(); assert.equal(await w.points(), 40);
  const a = await w.call('account', {}, w.ANN); assert.equal(a.trips.length, 1); assert.equal(a.trips[0].earned, 40);
  await w.call('report', { token: b.token, reason: 'Broke down', ...TO }); const r = w.db.list('refunds')[0]; await w.call('refundDecide', { id: r.id, amount: 20000, note: 'Half' }, ADMIN); assert.equal(await w.points(), 20, 'money returned takes its points back');
  await bad(w.call('account', {}), /sign in/i); await bad(w.call('account', {}, OWNER), /not allowed/);
});
test('a points discount is paid by BES, the owner still gets the full fare', async () => {
  const w = await world(); await bad(w.book({ reward: 'r1' }, w.ANN), /not have enough points/); await w.call('pointsFix', { email: 'ann@example.com', n: 200, note: 'Welcome' }, ADMIN); const b = await w.book({ reward: 'r1' }, w.ANN); assert.equal(b.total, 38000); assert.equal(await w.points(), 0); w.pay(b); w.pay(await w.book());
  assert.deepEqual(await w.money(), { gross: 80000, cash: 0, fee: 2400, parcels: 0, net: 77600 }); assert.equal((await w.call('office', {}, ADMIN)).cash.rewards, 2000);
  await w.call('cancel', { token: b.token, ...TO }); assert.equal(await w.points(), 200, 'points come back when cancelled early'); assert.equal((await w.money()).gross, 40000);
});
test('a free seat needs no payment; an unpaid booking gives the points back', async () => {
  const w = await world(); await w.call('pointsFix', { email: 'ANN@example.com', n: 4000, note: 'Test' }, ADMIN); const f = await w.book({ reward: 'r3' }, w.ANN); assert.equal(f.status, 'paid'); assert.equal(f.total, 0); assert.equal(await w.points(), 0); assert.equal((await w.money()).gross, 40000); await w.call('cancelTrip', { tripId: w.trip, reason: 'Engine' }, OWNER); assert.equal(await w.points(), 4000); assert.equal(w.db.list('refunds').length, 0);
  const x = await world(); await x.call('pointsFix', { email: 'ann@example.com', n: 200, note: 'T' }, ADMIN); const b = await x.book({ reward: 'r1' }, x.ANN); x.t += 3 * HOUR; x.core.tick(); assert.equal(await x.points(), 200); x.pay(b); assert.equal(await x.points(), 0, 'a late payment uses the points again'); assert.equal((await x.call('booking', { token: b.token })).status, 'paid');
});
test('points end after a year, gifts are collected with a code, an account can be deleted', async () => {
  const w = await world({ config: { points: { per: 1000, months: 12, rewards: [{ id: 'cap', title: 'BES cap', points: 100, off: 0 }] } } }); await w.call('pointsFix', { email: 'ann@example.com', n: 300, note: 'T' }, ADMIN); const g = (await w.call('gift', { id: 'cap' }, w.ANN)).gifts[0]; assert.equal(await w.points(), 200); await w.call('giftGiven', { code: g.code }, ADMIN); await bad(w.call('giftGiven', { code: g.code }, ADMIN), /already given/);
  w.t += 380 * DAY; w.core.tick(); assert.equal(await w.points(), 0);
  const x = await world(); const b = await x.book({}, x.ANN); x.pay(b); await bad(x.call('accountDelete', {}, x.ANN), /not finished/); await x.call('cancel', { token: b.token, ...TO }); await x.call('accountDelete', {}, x.ANN); assert.equal(x.db.list('customers').length, 0); assert.equal(x.db.get('bookings', x.db.list('bookings')[0].id).customerId, undefined);
});
test('a ticket can be added to an account by whoever has its private link, once', async () => {
  const w = await world(); const b = await w.book(); await w.call('claim', { token: b.token }, w.ANN); assert.equal((await w.call('account', {}, w.ANN)).trips.length, 1); const bob = w.core.customer({ uid: 'u2', email: 'bob@example.com' }); await bad(w.call('claim', { token: b.token }, { id: bob.id, role: 'customer' }), /another account/); await bad(w.call('claim', { token: 'zz' }, w.ANN), /not found/i);
});
test('parcel from the loading place to the code of the receiver', async () => {
  const w = await world(); w.pay(await w.book()); w.pay(await w.book()); const [bus] = await w.call('parcelBuses', { from: 'windhoek', to: 'oshakati' }); assert.equal(bus.room, 4); const p = await w.log({}, w.ANN); assert.equal(p.total, 6000); assert.equal(p.driver.phone, '+264811111113');
  await bad(w.call('parcelTake', { id: p.id, seen: true }, OWNER), /not paid yet/); w.pay(p); await w.load(); assert.ok(w.texts('parcel').some((t) => /bring parcel .* to Gate 2/.test(t))); await bad(w.call('parcelTake', { id: p.id }, OWNER), /Look inside/); await w.call('parcelTake', { id: p.id, seen: true }, OWNER); await w.go();
  const r = await w.call('parcel', { token: p.share }); assert.equal(r.who, 'receiver'); assert.equal(r.pin, p.pin); assert.ok(!('phone' in r) && !r.what && r.name === 'Sam', 'the receiver does not see private details');
  await w.drive(w.end()); assert.equal((await w.call('parcel', { token: p.token })).status, 'arrived'); assert.equal(w.texts('parcel').filter((t) => /should reach/.test(t)).length, 1); assert.equal((await w.call('parcelGive', { id: p.id, pin: '00000x' }, OWNER)).wrong, 4); assert.equal((await w.call('parcelGive', { id: p.id, pin: p.pin }, OWNER)).status, 'collected'); assert.equal(await w.points(), 6);
  const m = await w.money(); assert.equal(m.parcels, 6000); assert.equal(m.fee, 2400 + 600); assert.equal(m.net, 80000 + 6000 - 3000); w.t += 91 * DAY; w.core.tick(); assert.equal(w.db.get('parcels', p.id).idNo, '', 'the ID number is removed after 90 days');
});
test('cash parcels: the driver keeps the cash and only the BES part is taken from the payout', async () => {
  const w = await world(); w.pay(await w.book()); w.pay(await w.book()); const p = await w.log({ method: 'owner' }); await w.call('parcelTake', { id: p.id, seen: true }, OWNER); const m = await w.money(); assert.equal(m.cash, 6000); assert.equal(m.net, 80000 - 2400 - 600);
  for (let i = 0; i < 5; i++) await w.call('parcelGive', { id: p.id, pin: '1' }, OWNER); await bad(w.call('parcelGive', { id: p.id, pin: p.pin }, OWNER), /Too many wrong/); await w.call('parcelClose', { id: p.id, how: 'collected', note: 'ID seen by office' }, ADMIN);
});
test('parcels: room, limits, holds, missed and refused', async () => {
  const w = await world({ room: 3 }); await w.log({ size: 'm' }); await bad(w.log(), /no room left/); w.t += 121 * MIN; w.core.tick(); await bad(w.log({ value: 300000 }), /worth up to/); await bad(w.log({ agree: false }), /confirm what is in/); const a = await w.log({ phone: '0815551112' }), b = await w.log({ phone: '0815551113' }), c = await w.log({ phone: '0815551114', method: 'owner' });
  w.pay(a); w.pay(b); await w.call('parcelRefuse', { id: a.id, reason: 'Not packed well' }, OWNER); const v = await w.call('parcelRefund', { token: a.token, ...TO }); assert.equal(v.refunds[0].status, 'asked'); assert.equal(v.refunds[0].amount, 6000);
  w.pay(await w.book()); w.pay(await w.book()); await w.load(); await w.go(); assert.equal((await w.call('parcel', { token: b.token })).status, 'missed'); assert.equal((await w.call('parcel', { token: c.token })).status, 'missed'); assert.equal(w.db.list('refunds').length, 2); assert.equal((await w.money()).parcels, 0); await bad(w.log(), /already left/);
  const o = { id: 'o9', role: 'owner', name: 'X' }; await bad(w.call('parcelTake', { id: b.id, seen: true }, o), /not found/i); const x = await world({ config: { parcelsOn: false } }); await bad(x.log(), /does not take parcels yet/); await bad(x.call('parcelBuses', { from: 'windhoek', to: 'oshakati' }), /does not take parcels yet/);
});
test('parcels are paid with their code on a bank statement and at a cash desk', async () => {
  const w = await world(); const p = await w.log(), q = await w.log({ method: 'agent', phone: '0815551119' }); const r = await w.call('statement', { text: `2027-01-10 EFT ${p.code} 60.00` }, ADMIN); assert.equal(r[0].status, 'matched'); const AG = { id: 'g1', role: 'agent', name: 'Desk' }; w.db.put('users', { ...AG, phone: '+264810000000' }); assert.equal((await w.call('deskFind', { code: q.code }, AG)).status, 'held'); await w.call('deskPay', { code: q.code }, AG); assert.equal((await w.call('deskFind', { code: q.code }, AG)).status, 'paid'); await bad(w.call('deskPay', { code: q.code }, AG), /cannot be paid/);
});
test('real bookings and parcels stay closed until the office has confirmed the launch list', async () => {
  const w = await world({ config: { open: false, parcelsOn: false } }); await bad(w.book(), /not open for bookings/); await bad(w.call('launchSwitch', { what: 'open', on: true }, ADMIN), /^First: /); await bad(w.call('launchSwitch', { what: 'open', on: true }, OWNER), /not allowed/); await bad(w.call('launchCheck', { id: 'bon', ok: true, note: '' }, ADMIN), /reference/);
  await w.call('setConfig', { bank: { name: 'BES', bank: 'B', account: '123', branch: '1' }, helpPhone: '061 1', officePhone: '0811234567' }, ADMIN); let l; for (const x of (await w.call('office', {}, ADMIN)).launch.list) if (x.id && x.for === 'open') l = await w.call('launchCheck', { id: x.id, ok: true, note: 'Letter 1' }, ADMIN); assert.ok(l.list.filter((x) => x.for === 'open').every((x) => x.ok)); await w.call('launchSwitch', { what: 'open', on: true }, ADMIN); await w.book(); await bad(w.call('launchSwitch', { what: 'parcelsOn', on: true }, ADMIN), /postal licence/); await w.call('launchCheck', { id: 'bon', ok: false }, ADMIN); await bad(w.book(), /not open/);
});
test('luggage: tickets and boarding messages say that extra bags are paid to the driver', async () => {
  const w = await world(); w.pay(await w.book()); w.pay(await w.book()); await w.load(); assert.ok(w.texts('ticket').every((t) => /Extra luggage is paid to the driver/.test(t))); assert.ok(w.texts('boarding').every((t) => /Extra luggage/.test(t))); assert.match((await w.call('meta')).bags, /not to BES/);
});
test('office staff sign in with a proven email, not a PIN', async () => {
  const db = createStore(), core = createCore({ db, randomBytes, strictOffice: true }); assert.equal(core.firstAdmin('Boss', 'Boss@Example.com'), true); assert.equal(core.firstAdmin('Other', 'x@example.com'), false); assert.equal(core.loginEmail('boss@example.com').role, 'admin'); assert.equal(core.config().open, false);
  await bad(core.call('addUser', { role: 'admin', name: 'B', phone: '0811234567', pin: '123456' }, ADMIN), /correct email/); await core.call('addUser', { role: 'admin', name: 'B', phone: '0811234567', email: 'b@example.com' }, ADMIN); await bad(core.login({ phone: '0811234567', pin: '' }), /with their email/); await bad(core.call('addUser', { role: 'agent', name: 'C', phone: '0811234568', pin: '123456', email: 'b@example.com' }, ADMIN), /already has an account/);
  assert.throws(() => core.loginEmail('nobody@example.com'), /No BES staff/); db.put('users', { id: 'o1', role: 'owner', name: 'O', phone: '+264811111111', email: 'typed@example.com' }); assert.throws(() => core.loginEmail('typed@example.com'), /No BES staff/, 'a typed email is not proof'); core.linkEmail('o1', 'typed@example.com'); assert.equal(core.loginEmail('typed@example.com').id, 'o1'); assert.throws(() => core.linkEmail('o1', 'boss@example.com'), /another account/);
});
