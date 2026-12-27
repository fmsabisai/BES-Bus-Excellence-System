// Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createCore } from '../web/core/bes.js';
import { createStore } from '../web/core/store.js';
import { seed, step } from '../web/core/demo.js';
import { pathBetween, routeOf, pointAt, place, guideFare } from '../web/core/route.js';
import { createDpo } from '../server/dpo.js';

const MIN = 60e3, HOUR = 60 * MIN, OWNER = { id: 'o1', role: 'owner', name: 'Owner' }, ADMIN = { id: 'a1', role: 'admin', name: 'Office' }, AGENT = { id: 'g1', role: 'agent', name: 'Desk' }, DEV = { role: 'device', id: 'd1', name: 'Tracker' };
async function world({ seats = 4, fare = 40000, config } = {}) {
  const w = { t: Date.UTC(2027, 0, 10, 6) }; w.db = createStore(); w.core = createCore({ db: w.db, now: () => w.t, randomBytes, site: 'https://x/' });
  w.db.put('users', { id: 'o1', role: 'owner', name: 'Owner', phone: '+264811111111', pin: '1' }); w.db.put('users', { id: 'g1', role: 'agent', name: 'Desk', phone: '+264811111112', pin: '1' });
  w.db.put('buses', { id: 'b1', ownerId: 'o1', reg: 'N 1 W', name: 'Quantum', colour: 'White', seats, driver: 'D', driverId: 'dr1', driverPhone: '+264811111113', approved: true }); w.db.put('drivers', { id: 'dr1', ownerId: 'o1', name: 'D', phone: '+264811111113', code: 'C', dob: 0, approved: true }); w.db.put('devices', { id: 'd1', type: 'tracker', name: 'T', busId: 'b1' });
  w.db.put('config', { id: 'main', ...(config || { commission: 5, payoutAt: 'full', holdback: 0, cancelFee: 0 }) }); // {} = the real starting rules
  w.call = (a, g, who) => w.core.call(a, g, who); w.trip = (await w.call('openTrip', { busId: 'b1', from: 'windhoek', to: 'oshakati', fare, leaveBy: w.t + 6 * HOUR, place: 'Open market' }, OWNER)).id;
  let n = 0; w.book = (x = {}) => w.call('book', { tripId: w.trip, from: 'windhoek', to: 'oshakati', names: ['Anna A'], phone: '08150000' + String(10 + n++), family: '0815999999', method: 'transfer', ...x });
  let e = 0; w.pay = (b, amount = b.total, method = 'transfer') => w.core.takePayment({ code: b.code, amount, method, extId: 'x' + e++ });
  w.sold = async (x) => { const b = await w.book(x); w.pay(b); return b; }; w.go = async () => { await w.call('callBoarding', { tripId: w.trip, place: 'Gate 2', boardFrom: w.t, leaveAt: w.t + 30 * MIN }, OWNER); w.t += 30 * MIN; await w.call('depart', { tripId: w.trip, missing: 'onboard' }, OWNER); };
  w.drive = async (km, kmh = 90) => { const r = routeOf(w.db.get('trips', w.trip).stops), from = w.db.get('trips', w.trip).km; for (let k = from; k < km; k = Math.min(km, k + 5)) { const n2 = Math.min(km, k + 5); w.t += (n2 - k) / kmh * HOUR; const [lng, lat] = pointAt(r, n2); await w.call('points', { points: [{ t: w.t, lat, lng, kmh }] }, DEV); } };
  w.st = () => w.db.get('trips', w.trip); w.texts = (k) => w.db.list('messages', (m) => !k || m.kind === k); return w;
}
const bad = (p, re) => assert.rejects(p, (e) => (assert.match(e.message, re), true));

test('roads: shortest path, distances and position on the road', () => {
  assert.deepEqual(pathBetween('windhoek', 'oshakati'), ['windhoek', 'okahandja', 'otjiwarongo', 'otavi', 'tsumeb', 'omuthiya', 'ondangwa', 'ongwediva', 'oshakati']);
  const r = routeOf(pathBetween('oshakati', 'windhoek')); assert.ok(r.km > 680 && r.km < 740); for (const k of [10, 250, 600]) assert.ok(Math.abs(place(r, pointAt(r, k)).km - k) < 1); assert.ok(guideFare(100) < guideFare(500));
});
test('a bus becomes full only when every seat is paid, and the payout appears', async () => {
  const w = await world(); const all = []; for (let i = 0; i < 4; i++) all.push(await w.book()); for (let i = 0; i < 3; i++) w.pay(all[i]);
  assert.equal(w.st().status, 'open'); assert.equal(w.db.list('payouts').length, 0); w.pay(all[3]); assert.equal(w.st().status, 'full');
  const [p] = w.db.list('payouts'); assert.equal(p.amount, 4 * 40000 * .95); assert.equal(w.texts('full').length, 1);
});
test('the same seat is never sold twice, and an unpaid hold ends', async () => {
  const w = await world(); const a = await w.book({ seats: [2] }); await bad(w.book({ seats: [2] }), /just taken/); w.t += 121 * MIN; w.core.tick(); assert.equal((await w.call('booking', { token: a.token })).status, 'expired'); await w.book({ seats: [2] });
});
test('a seat freed at a town is sold live from that town, only after the bus is full', async () => {
  const w = await world({ seats: 2 }); await w.sold({ to: 'tsumeb', seats: [1] }); await bad(w.book({ from: 'tsumeb' }), /open once the bus is full/); await w.sold({ seats: [2] }); await w.go();
  await bad(w.book({ from: 'otavi' }), /No free seats/); const [f] = await w.call('search', { from: 'tsumeb', to: 'oshakati' }); assert.deepEqual(f.freeList, [1]); assert.ok(f.fare < 40000);
  const b = await w.sold({ from: 'tsumeb' }); assert.equal(b.seats[0].seat, 1); await bad(w.book({ from: 'tsumeb' }), /No free seats/);
  await w.drive(434); assert.equal(w.db.list('bookings', (x) => x.j === 4)[0].status, 'done'); await w.call('checkIn', { tripId: w.trip, code: b.code }, OWNER); await w.drive(723); assert.equal(w.st().status, 'arrived');
  const total = 40000 + w.db.list('bookings', (x) => x.j === 4)[0].paid + b.total; assert.equal(w.db.list('payouts')[0].amount, total - Math.round(total * .05));
});
test('booking closes shortly before the bus arrives and after it has passed', async () => {
  const w = await world({ seats: 2 }); await w.sold({ to: 'otjiwarongo' }); await w.sold(); await w.go(); await w.drive(240); await bad(w.book({ from: 'otjiwarongo' }), /almost at/); await w.drive(260); await bad(w.book({ from: 'otjiwarongo' }), /already passed/); await w.book({ from: 'otavi' });
});
test('arrival times follow the real progress of the bus', async () => {
  const w = await world({ seats: 1 }); await w.sold(); await w.go(); await w.drive(200, 70); const v = await w.call('trip', { id: w.trip }); const h = (v.eta[2] - w.t) / HOUR; assert.ok(h > .6 && h < .85, String(h)); assert.ok(v.eta.every((e, i) => !i || e >= v.eta[i - 1]));
});
test('repeated, short, double and late payments', async () => {
  const w = await world({ seats: 2 }); const a = await w.book(); const p = { code: a.code, amount: a.total, method: 'transfer', extId: 'same' }; w.core.takePayment(p); assert.equal(w.core.takePayment(p).repeat, true); assert.equal(w.db.list('payments').length, 1);
  w.pay(a); assert.equal(w.db.list('refunds')[0].amount, 40000); const b = await w.book(); assert.equal(w.pay(b, 10000).status, 'short'); assert.equal(w.pay(b, 35000).status, 'matched'); assert.equal(w.db.list('refunds').reduce((s, r) => s + r.amount, 0), 45000);
  const x = await world({ seats: 1 }), l = await x.book(); x.t += 3 * HOUR; await x.sold(); assert.equal(x.pay(l).status, 'late'); assert.equal(x.db.list('refunds')[0].amount, 40000);
  const y = await world({ seats: 2 }), m = await y.book(); y.t += 3 * HOUR; y.core.tick(); assert.equal(y.pay(m).status, 'matched');
  const z = await world({ seats: 2 }), s = await z.book(); z.pay(s, 5000); z.t += 3 * HOUR; z.core.tick(); assert.equal(z.db.list('refunds')[0].amount, 5000); assert.equal(z.pay(s, 35000).status, 'short');
});
test('refunds: full before boarding, part after, none after leaving; payout follows', async () => {
  const w = await world({ seats: 2 }); const a = await w.sold(), b = await w.sold(); assert.equal(w.db.list('payouts')[0].amount, 76000); await w.call('cancel', { token: a.token, how: 'bank', detail: 'B 1' }); assert.equal(w.db.list('refunds')[0].amount, 40000); assert.equal(w.db.list('payouts')[0].amount, 38000);
  const p = w.db.list('payouts')[0]; await w.call('payoutPaid', { id: p.id, amount: p.amount, ref: 'E1' }, ADMIN); await w.call('callBoarding', { tripId: w.trip, place: 'G', boardFrom: w.t, leaveAt: w.t + HOUR }, OWNER); const c = await w.sold(); await w.call('cancel', { token: c.token, how: 'bank', detail: 'B 1' }); assert.equal(w.db.list('refunds')[1].amount, 20000);
  assert.equal(w.db.list('payouts', (x) => x.status === 'due')[0].amount, 19000); await w.call('depart', { tripId: w.trip, missing: 'onboard' }, OWNER); await bad(w.call('cancel', { token: b.token }), /no longer be cancelled/);
});
test('a cancelled bus returns all money, and the owner owes a payout already made', async () => {
  const w = await world({ seats: 1 }); await w.sold(); const p = w.db.list('payouts')[0]; await w.call('payoutPaid', { id: p.id, amount: p.amount, ref: 'E1' }, ADMIN); await w.call('cancelTrip', { tripId: w.trip, reason: 'Engine' }, OWNER); assert.equal(w.db.list('refunds')[0].amount, 40000);
  w.trip = (await w.call('openTrip', { busId: 'b1', from: 'windhoek', to: 'oshakati', fare: 40000, leaveBy: w.t + HOUR, place: 'M' }, OWNER)).id; await w.sold(); assert.equal(w.db.list('payouts', (x) => x.status === 'due').length, 0);
});
test('payouts are paid once and only for the amount shown', async () => {
  const w = await world({ seats: 1 }); await w.sold(); const p = w.db.list('payouts')[0]; await bad(w.call('payoutPaid', { id: p.id, amount: 1, ref: 'E' }, ADMIN), /changed/); await w.call('payoutPaid', { id: p.id, amount: p.amount, ref: 'E' }, ADMIN); await bad(w.call('payoutPaid', { id: p.id, amount: p.amount, ref: 'E' }, ADMIN), /already/);
});
test('payout can wait until the bus leaves', async () => { const w = await world({ seats: 1, config: { commission: 5, payoutAt: 'departed', holdback: 0 } }); await w.sold(); assert.equal(w.db.list('payouts').length, 0); await w.go(); assert.equal(w.db.list('payouts').length, 1); });
test('cash seats: the owner keeps the cash and only the fee is taken from the payout', async () => { const w = await world({ seats: 2 }); await w.sold(); await w.call('walkUp', { tripId: w.trip, name: 'Cash C' }, OWNER); assert.equal(w.st().status, 'full'); assert.equal(w.db.list('payouts')[0].amount, 40000 - 4000); });
test('sales cannot be closed while seats are held unpaid', async () => { const w = await world(); await w.sold(); const h = await w.book(); await bad(w.call('closeSales', { tripId: w.trip }, OWNER), /held but not paid/); await w.call('cancel', { token: h.token }); assert.equal((await w.call('closeSales', { tripId: w.trip }, OWNER)).status, 'full'); });
test('boarding: check-in once, wrong tickets refused, missing passengers are asked about', async () => {
  const w = await world({ seats: 2 }); const a = await w.sold(); await w.sold(); await w.call('callBoarding', { tripId: w.trip, place: 'G', boardFrom: w.t, leaveAt: w.t + HOUR }, OWNER); assert.equal(w.texts('boarding').length, 2); await w.call('checkIn', { tripId: w.trip, code: 'https://x/#/ticket/' + a.token }, OWNER); await bad(w.call('checkIn', { tripId: w.trip, code: a.code }, OWNER), /Already/); await bad(w.call('checkIn', { tripId: w.trip, code: 'NOPE' }, OWNER), /not for this bus/);
  const r = await w.call('depart', { tripId: w.trip }, OWNER); assert.equal(r.ask.length, 1); await w.call('depart', { tripId: w.trip, missing: 'left' }, OWNER); assert.equal((await w.call('trip', { id: w.trip, from: 'tsumeb' })).free, 1);
});
test('fares above the ceiling, unapproved buses and expired permits are refused', async () => {
  const w = await world(); w.db.put('buses', { ...w.db.get('buses', 'b1'), id: 'b2', reg: 'N 2 W', driverId: 'dr2' }); w.db.put('drivers', { ...w.db.get('drivers', 'dr1'), id: 'dr2' }); const g = { busId: 'b2', from: 'windhoek', to: 'oshakati', fare: 60000, leaveBy: w.t + HOUR, place: 'M' }; await bad(w.call('openTrip', g, OWNER), /highest allowed fare/); g.fare = 40000; w.db.put('docs', { id: 'x1', of: 'bus', ref: 'b2', ownerId: 'o1', kind: 'permit', status: 'ok', until: w.t + HOUR }); await bad(w.call('openTrip', g, OWNER), /permit ends/); w.db.del('docs', 'x1'); w.db.put('buses', { ...w.db.get('buses', 'b2'), approved: false }); await bad(w.call('openTrip', g, OWNER), /approve/);
});
test('crash alarm: owner and office at once, family after the delay, all clear when cleared', async () => {
  const w = await world({ seats: 1 }); const b = await w.sold(); await w.go(); await w.drive(100); await w.call('event', { kind: 'impact', g: 9, dv: 30 }, DEV); assert.equal(w.texts('alarm').length, 2); assert.equal((await w.call('follow', { share: b.share })).alarm, null);
  w.t += 2 * MIN; w.core.tick(); assert.equal(w.texts('alarm').length, 2); w.t += 2 * MIN; w.core.tick(); assert.equal(w.texts('alarm').length, 3); assert.ok((await w.call('follow', { share: b.share })).alarm); w.core.tick(); assert.equal(w.texts('alarm').length, 3); await w.call('event', { kind: 'ok' }, DEV); assert.match(w.texts('family').at(-1).body, /No accident/);
  const x = await world({ seats: 1 }); await x.sold(); await x.go(); await x.call('event', { kind: 'impact' }, DEV); await x.call('event', { kind: 'ok' }, DEV); x.t += 9 * MIN; x.core.tick(); assert.equal(x.texts('alarm').length, 2);
});
test('family link: shows the bus, hides other people, can be renewed, closes after the trip', async () => {
  const w = await world({ seats: 1 }); const b = await w.sold(); await w.go(); const v = await w.call('follow', { share: b.share }); assert.equal(v.who, 'Anna'); assert.ok(!JSON.stringify(v).includes('+264815')); const n = await w.call('family', { token: b.token, renew: true }); await bad(w.call('follow', { share: b.share }), /does not work/); await w.drive(723); await w.call('follow', { share: n.share }); w.t += 3 * HOUR; await bad(w.call('follow', { share: n.share }), /ended/);
});
test('positions that are old, impossible or off the road do not move the bus', async () => {
  const w = await world({ seats: 1 }); await w.sold(); await w.go(); await w.drive(50); const k = w.st().km; await w.call('points', { points: [{ t: w.t - HOUR, lat: -22, lng: 17 }, { t: w.t + 1, lat: 51, lng: 0 }] }, DEV); assert.equal(w.st().km, k); w.t += MIN; await w.call('points', { points: [{ t: w.t, lat: -24, lng: 20 }] }, DEV); assert.equal(w.st().km, k); assert.equal(w.st().last.off, true); w.t += 40 * MIN; assert.equal((await w.call('home', {}, OWNER)).trips[0].quiet, true);
});
test('who may do what', async () => {
  const w = await world(); await bad(w.call('office'), /sign in/); await bad(w.call('office', {}, OWNER), /not allowed/); await bad(w.call('cancelTrip', { tripId: w.trip, reason: 'x' }, { id: 'o2', role: 'owner' }), /not found/); await bad(w.call('home', {}, AGENT), /not allowed/); await bad(w.call('constructor'), /Unknown/); await bad(w.call('points', {}), /sign in/);
  const d = await w.call('home', {}, { id: 'dr', role: 'driver', ownerId: 'o1' }); assert.equal(d.trips.length, 0); assert.equal(d.payouts.length, 0);
});
test('cash agent: takes cash once and owes it until handed in', async () => { const w = await world(); const b = await w.book({ method: 'agent' }); await w.call('deskPay', { code: b.code }, AGENT); await bad(w.call('deskPay', { code: b.code }, AGENT), /cannot be paid/); assert.equal((await w.call('desk', {}, AGENT)).due, 40000); await bad(w.call('handIn', { agentId: 'g1', amount: 50000 }, ADMIN), /owes/); assert.equal((await w.call('handIn', { agentId: 'g1', amount: 40000 }, ADMIN)).due, 0); });
test('bank statement lines are matched by booking code', async () => {
  const w = await world(); const b = await w.book(), c = await w.book(); const s = `Date,Description,Amount,Balance\n2027-01-10,EFT BES-${b.code} ANNA,400.00,"12 400.00"\n2027-01-10,PAYTODAY ${c.code.toLowerCase()},1 000.00,13 400.00\n2027-01-10,FEE BES-${c.code},-12.50,13 387.50\n2027-01-10,GROCERIES,55.00,10.00`;
  const r = await w.call('statement', { text: s }, ADMIN); assert.deepEqual(r.map((x) => x.status), ['no code', 'matched', 'matched', 'money out', 'no code']); assert.equal(w.db.list('refunds')[0].amount, 60000); assert.equal((await w.call('statement', { text: s }, ADMIN))[1].status, 'already added');
});
test('seat alert is sent when a seat opens', async () => { const w = await world({ seats: 2 }); await w.call('watch', { from: 'tsumeb', to: 'oshakati', phone: '0812223333' }); await w.sold({ to: 'tsumeb' }); assert.equal(w.texts('seat').length, 0); await w.sold(); assert.equal(w.texts('seat').length, 1); });
test('a failed change leaves nothing behind', () => { const db = createStore({ save() { throw new Error('disk'); } }); assert.throws(() => db.put('a', { id: '1' })); assert.equal(db.get('a', '1'), undefined); const d2 = createStore(); assert.throws(() => d2.tx(() => { d2.put('a', { id: '1' }); throw new Error('x'); })); assert.equal(d2.list('a').length, 0); });
test('DPO: request, paid answer and unpaid answer', async () => {
  const sent = []; const answers = ['<API3G><Result>000</Result><TransToken>ABC</TransToken></API3G>', '<API3G><Result>000</Result><TransactionAmount>400.00</TransactionAmount><TransactionCurrency>NAD</TransactionCurrency></API3G>', '<API3G><Result>900</Result></API3G>', '<API3G><Result>801</Result></API3G>'];
  const d = createDpo({ token: 'T&T', service: '45', site: 'https://bes.example/', fetcher: async (u, o) => { sent.push([u, o.body]); return { ok: true, text: async () => answers[sent.length - 1] }; } });
  assert.equal(await d.create({ code: 'K7M2QX', total: 40000, phone: '+264811234567', seats: [1] }, 15), 'ABC'); assert.match(sent[0][1], /<CompanyToken>T&amp;T<.*<PaymentAmount>400\.00<.*<PaymentCurrency>NAD<.*<PTL>15</); assert.deepEqual((({ paid, amount, currency }) => ({ paid, amount, currency }))(await d.verify('ABC')), { paid: true, amount: 40000, currency: 'NAD' }); assert.equal((await d.verify('ABC')).paid, false); await assert.rejects(d.create({ code: 'A', total: 1, phone: '', seats: [] }, 5), /801/); assert.equal(createDpo({}).ready, false);
});
test('example data builds, keeps moving, and the money adds up', async () => {
  let t = Date.UTC(2027, 0, 10, 10); const db = createStore(), o = { now: () => t, randomBytes }; await seed(db, o); const core = createCore({ db, ...o }); assert.equal((await core.call('live')).filter((x) => x.status === 'departed').length, 3); assert.ok((await core.call('search', { from: 'tsumeb', to: 'oshakati' })).some((x) => x.open));
  for (let i = 0; i < 90; i++) { t += 10 * MIN; step(core, db, t); } assert.equal(db.list('trips', (x) => x.status === 'arrived').length, 3); const c = (await core.call('office', {}, ADMIN)).cash; assert.ok(c.balance > 0);
  for (const own of ['uown1', 'uown2', 'uown3']) for (const p of db.list('payouts', (x) => x.ownerId === own && x.status === 'due')) assert.ok(p.amount > 0);
});

const TO = { how: 'bank', detail: 'Example Bank, Anna, 123' };
test('owner is paid 80% when the bus leaves and the rest when it arrives', async () => {
  const w = await world({ seats: 1, config: { commission: 5 } }); await w.sold(); assert.equal(w.st().status, 'full'); assert.equal(w.db.list('payouts').length, 0); await w.go(); const p = w.db.list('payouts')[0]; assert.equal(p.amount, 30400); await w.call('payoutPaid', { id: p.id, amount: p.amount, ref: 'A' }, ADMIN); await w.drive(723); assert.equal(w.db.list('payouts', (x) => x.status === 'due')[0].amount, 7600);
});
test('refund rules: fee when cancelled early, all of it when the bus is late', async () => {
  const w = await world({ seats: 2, config: { commission: 5 } }); const a = await w.sold(), b = await w.sold(); await bad(w.call('cancel', { token: a.token }), /how you want your money/); await bad(w.call('cancel', { token: a.token, how: 'card' }), /did not pay by card/); await bad(w.call('cancel', { token: a.token, how: 'bank' }), /account number/); assert.equal((await w.call('booking', { token: a.token })).status, 'paid');
  await w.call('cancel', { token: a.token, ...TO }); const r = w.db.list('refunds')[0]; assert.equal(r.amount, 36000); assert.equal(r.status, 'asked'); await w.call('depart', { tripId: w.trip, missing: 'onboard' }, OWNER); await w.drive(723); assert.equal(w.db.list('payouts')[0].amount, 38000, 'the cancel fee stays with BES');
  const x = await world({ seats: 2, config: { commission: 5 } }), c = await x.sold(); x.t += 9 * HOUR; await x.call('cancel', { token: c.token, ...TO }); assert.equal(x.db.list('refunds')[0].amount, 40000);
});
test('money is returned only after the passenger asks', async () => {
  const w = await world({ seats: 2, config: { commission: 5 } }); const a = await w.sold(); await w.call('cancelTrip', { tripId: w.trip, reason: 'Engine' }, OWNER); const r = w.db.list('refunds')[0]; assert.equal(r.status, 'open'); assert.equal(r.amount, 40000); await bad(w.call('refundPaid', { id: r.id, ref: 'X' }, ADMIN), /not asked/);
  await w.call('refundAsk', { token: a.token, ...TO }); await bad(w.call('refundAsk', { token: a.token, ...TO }), /no money waiting/); await w.call('refundPaid', { id: r.id, ref: 'X' }, ADMIN); await bad(w.call('refundPaid', { id: r.id, ref: 'X' }, ADMIN), /already closed/);
});
test('problem on the road: reported once, decided by the office, taken from the owner', async () => {
  const w = await world({ seats: 2, config: { commission: 5 } }); const a = await w.sold(), b = await w.sold(); await bad(w.call('report', { token: a.token, reason: 'x', ...TO }), /reported once/); await w.go(); await w.call('report', { token: a.token, reason: 'Broke down at Otavi', ...TO }); await bad(w.call('report', { token: a.token, reason: 'again', ...TO }), /once/); const r = w.db.list('refunds')[0];
  await bad(w.call('refundPaid', { id: r.id, ref: 'X' }, ADMIN), /Decide/); await bad(w.call('refundDecide', { id: r.id, amount: 50000, note: 'n' }, ADMIN), /most you can/); await bad(w.call('refundDecide', { id: r.id, amount: 1, note: 'n' }, OWNER), /not allowed/); const before = w.db.list('payouts')[0].amount; await w.call('refundDecide', { id: r.id, amount: 20000, note: 'Half the trip' }, ADMIN); assert.equal(w.db.list('payouts')[0].amount, before - 15200); await w.call('refundPaid', { id: r.id, ref: 'X' }, ADMIN);
  await w.drive(723); w.t += 49 * HOUR; await bad(w.call('report', { token: b.token, reason: 'late', ...TO }), /48 hours/);
});

test('bus name and driver: everyone sees the bus, only paid passengers and family see the driver', async () => {
  const w = await world({ seats: 2, config: { commission: 5 } }); w.db.put('buses', { ...w.db.get('buses', 'b1'), brand: 'Okalongo Liner', driver: 'Abed Shivute' });
  const pub = await w.call('trip', { id: w.trip }); assert.equal(pub.bus.brand, 'Okalongo Liner'); assert.equal(pub.bus.reg, 'N 1 W'); assert.ok(!JSON.stringify([pub, await w.call('live'), await w.call('search', { from: 'windhoek', to: 'oshakati' })]).includes('Shivute'));
  const h = await w.call('book', { tripId: w.trip, from: 'windhoek', to: 'oshakati', names: ['X'], phone: '0811234999', method: 'transfer' }); assert.equal(h.driver, null, 'not before paying');
  const a = await w.sold(), v = await w.call('booking', { token: a.token }); assert.deepEqual(v.driver, { name: 'Abed Shivute', phone: '+264811111113' }); assert.equal((await w.call('follow', { share: v.share })).driver.name, 'Abed Shivute'); assert.ok(w.db.list('messages').some((m) => m.kind === 'ticket' && m.body.includes('Okalongo Liner (N 1 W)')));
});

test('people counted at every stage', async () => {
  const w = await world({ seats: 4, config: { commission: 5 } }), n = async () => (await w.call('trip', { id: w.trip })).people; assert.deepEqual(await n(), { need: 4, held: 0, on: 0, off: 0, wait: 0 });
  await w.sold(); await w.sold({ to: 'tsumeb' }); await w.call('book', { tripId: w.trip, from: 'windhoek', to: 'oshakati', names: ['X'], phone: '0811234999', method: 'transfer' }); assert.deepEqual(await n(), { need: 2, held: 1, on: 0, off: 0, wait: 2 });
  w.t += 3 * HOUR; w.core.tick(); assert.equal((await n()).held, 0); await w.sold(); await w.sold(); assert.equal((await n()).need, 0); await w.go(); assert.equal((await n()).on, 4); await w.drive(440); const x = await n(); assert.equal(x.on, 3); assert.equal(x.off, 1);
});

test('registration: online and paper go the same way, and nothing drives unchecked', async () => {
  const w = await world(), DAY = 24 * HOUR, file = { name: 'f', type: 'image/png', size: 9 }, form = { kind: 'person', name: 'New Owner', phone: '0815000001', town: 'Outapi', address: 'Street 1', fleet: 1, bank: 'Bank 1', pin: '111111', pin2: '111111', agree: 'yes' };
  const send = (of, ref, kind, who, date = 0) => w.core.saveDoc({ of, ref, kind, number: 'N1', detail: 'Windhoek to Oshakati', date }, file, who), ok = (d) => w.call('docCheck', { id: d.id, ok: true }, ADMIN);
  // online
  await w.call('apply', form); await bad(w.call('apply', form), /already has an account/); const u = w.db.list('users', (x) => x.phone === '+264815000001')[0], APP = { id: u.id, role: 'applicant', name: u.name }; assert.equal(u.role, 'applicant'); assert.equal(u.source, 'online');
  await assert.rejects(w.call('home', {}, APP)); await assert.rejects(w.call('saveBus', {}, APP)); await assert.rejects(w.call('captureOwner', form, APP)); await bad(w.call('applySend', {}, APP), /Still needed/);
  assert.throws(() => send('owner', u.id, 'conduct', APP, w.t - 300 * DAY), /too old/); assert.throws(() => send('owner', u.id, 'conduct', OWNER, w.t), /not found/, 'another owner cannot add documents here');
  const docs = [send('owner', u.id, 'id', APP), send('owner', u.id, 'conduct', APP, w.t - 9 * DAY), send('owner', u.id, 'bank', APP, w.t - 9 * DAY)]; await w.call('applySend', {}, APP); assert.throws(() => w.core.docFor(docs[0].id, OWNER), /not found/, 'another owner cannot open it');
  await bad(w.call('decide', { of: 'owner', id: u.id, ok: true, how: 'originals' }, ADMIN), /Accept these documents first/); await assert.rejects(w.call('decide', { of: 'owner', id: u.id, ok: true, how: 'originals' }, OWNER));
  await w.call('docCheck', { id: docs[0].id, ok: false, note: 'Not clear' }, ADMIN); assert.equal((await w.call('application', {}, APP)).state, 'missing'); await ok(send('owner', u.id, 'id', APP)); await ok(docs[1]); await ok(docs[2]);
  await bad(w.call('decide', { of: 'owner', id: u.id, ok: true }, ADMIN), /how you checked/); await w.call('decide', { of: 'owner', id: u.id, ok: true, how: 'originals' }, ADMIN); const O = { ...APP, role: 'owner' }; assert.equal(w.db.get('users', u.id).role, 'owner');
  // paper: the same tables and rules, with a form number and the signed form
  const p = await w.call('captureOwner', { ...form, phone: '0815000002' }, ADMIN); assert.equal(p.source, 'paper'); assert.equal(p.formNo, 'O-0001'); assert.equal(p.role, 'applicant'); assert.ok(p.missing.includes('form')); assert.ok(!('pin' in p)); assert.ok(w.db.get('users', p.id));
  assert.match(w.texts('apply').at(-1).body, /First PIN: \d{6}/); assert.ok(!/PIN: \d/.test(JSON.stringify((await w.call('office', {}, ADMIN)).messages)), 'the office cannot read the PIN');
  // driver: typed by the owner, and captured by the office for the same owner
  const dg = { name: 'Dan Driver', phone: '0815000003', dob: w.t - 24 * 365 * DAY, code: 'B', pin: '222222' }; await bad(w.call('saveDriver', dg, O), /at least 25/); dg.dob = w.t - 30 * 366 * DAY; const d1 = await w.call('saveDriver', dg, O); await bad(w.call('saveDriver', dg, O), /already/);
  const d2 = await w.call('saveDriver', { ...dg, phone: '0815000004', code: 'C1', ownerId: u.id }, ADMIN); assert.equal(d2.formNo, 'D-0001'); assert.deepEqual(Object.keys(d2).filter((k) => !['formNo', 'capturedBy'].includes(k)).sort(), Object.keys(d1).sort(), 'both ways store the same information'); assert.equal((await w.call('home', {}, O)).drivers.length, 2);
  const papers = async (of, r, who) => { for (const k of r.need) await ok(send(of, r.id, k, who, ['medical', 'conduct'].includes(k) ? w.t - DAY : ['roadworthy', 'disc', 'licence', 'prof'].includes(k) ? w.t + 20 * DAY : 0)); };
  const b = await w.call('saveBus', { brand: 'New Liner', reg: 'N 77 W', seats: 20, gvm: 5000, name: 'Coaster', colour: 'White' }, O), trip = { busId: b.id, from: 'windhoek', to: 'oshakati', fare: 40000, leaveBy: w.t + 6 * HOUR, place: 'Market' }; await bad(w.call('openTrip', trip, O), /approve this bus/); await papers('bus', b, O); await w.call('decide', { of: 'bus', id: b.id, ok: true, how: 'natis' }, ADMIN);
  await bad(w.call('openTrip', trip, O), /Choose a driver/); await bad(w.call('assignDriver', { busId: b.id, driverId: d1.id }, O), /must approve/); await papers('driver', d1, O); await papers('driver', d2, ADMIN); for (const d of [d1, d2]) await w.call('decide', { of: 'driver', id: d.id, ok: true, how: 'originals' }, ADMIN);
  await bad(w.call('assignDriver', { busId: b.id, driverId: d1.id }, O), /needs licence code C1/); await w.call('assignDriver', { busId: b.id, driverId: d2.id }, O); assert.equal(w.db.get('users', d2.id).role, 'driver'); assert.ok(await w.call('openTrip', trip, O));
  // changing the plate sends the bus back to the office
  assert.equal((await w.call('saveBus', { ...b, reg: 'N 78 W' }, O)).approved, false);
  // expiry: warned, then stopped; a stopped driver cannot sign in
  w.core.tick(); assert.ok(w.texts('papers').some((m) => /ends on/.test(m.body))); w.t += 21 * DAY; w.core.tick(); assert.ok(w.texts('papers').some((m) => /has ended/.test(m.body)));
  await w.call('decide', { of: 'driver', id: d1.id, ok: false, note: 'Licence suspended' }, ADMIN); await bad(w.core.login({ phone: '0815000003', pin: '222222' }), /stopped/);
});
