// The careful path from a sensor signal to a family. Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createCore } from '../web/core/bes.js';
import { createStore } from '../web/core/store.js';
import { routeOf, pointAt } from '../web/core/route.js';

const MIN = 60e3, HOUR = 60 * MIN, OWNER = { id: 'o1', role: 'owner', name: 'Owner' }, DRIVER = { id: 'dr1', role: 'driver', name: 'Johannes', ownerId: 'o1' }, OTHER = { id: 'dr2', role: 'driver', name: 'Other', ownerId: 'o1' }, ADMIN = { id: 'a1', role: 'admin', name: 'Office' }, DEV = { role: 'device', id: 'd1', name: 'Tracker' };
const FAMILY = '+264815999999', OFFICE = '+264815550100', BOSS = '+264811111111';
async function world({ seats = 2, go = true, senders = ['sms'] } = {}) {
  const w = { t: Date.UTC(2027, 0, 10, 6) }; w.db = createStore(); w.core = createCore({ db: w.db, now: () => w.t, randomBytes, site: 'https://x/', senders });
  w.db.put('users', { id: 'o1', role: 'owner', name: 'Owner', phone: BOSS }); for (const [i, p] of [['1', '811111113'], ['2', '811111114']]) { w.db.put('drivers', { id: 'dr' + i, ownerId: 'o1', name: 'D' + i, phone: '+264' + p, code: 'C', dob: 0, approved: true }); w.db.put('buses', { id: 'b' + i, ownerId: 'o1', reg: `N ${i} W`, name: 'Quantum', colour: 'White', seats, driver: 'D' + i, driverId: 'dr' + i, driverPhone: '+264' + p, approved: true }); }
  w.db.put('devices', { id: 'd1', type: 'tracker', name: 'T', busId: 'b1' }); w.call = (a, g, who) => w.core.call(a, g, who);
  w.open = async (busId) => (await w.call('openTrip', { busId, from: 'windhoek', to: 'oshakati', fare: 40000, leaveBy: w.t + 6 * HOUR, place: 'Open market' }, OWNER)).id; w.trip = await w.open('b1');
  let n = 0; w.book = async (x = {}) => w.call('book', { tripId: w.trip, from: 'windhoek', to: 'oshakati', names: ['Selma S'], phone: '08150000' + (10 + n++), family: FAMILY, method: 'transfer', ...x }); w.pay = (b) => w.core.takePayment({ code: b.code, amount: b.total, method: 'transfer', extId: 'x' + n++ }); w.sold = async (x) => { const b = await w.book(x); w.pay(b); return b; };
  w.load = () => w.call('callBoarding', { tripId: w.trip, place: 'Gate 2', boardFrom: w.t, leaveAt: w.t + 30 * MIN }, DRIVER);
  w.point = (km, kmh) => { const [lng, lat] = pointAt(routeOf(w.db.get('trips', w.trip).stops), km); return { t: w.t, lat, lng, kmh }; }; w.pos = (km, kmh = 90, device) => w.call('position', { tripId: w.trip, points: [w.point(km, kmh)], device }, DRIVER);
  w.all = () => w.db.list('messages'); w.to = (p) => w.all().filter((m) => m.phone === p).map((m) => m.body); w.wait = (min) => { for (let i = 0; i < min * 6; i++) { w.t += 10e3; w.core.tick(); } };
  w.felt = (x = {}) => w.call('phoneEvent', { tripId: w.trip, kind: 'impact', g: 6, dv: 25, ask: true, ref: 'r1', ...x }, DRIVER); w.n = () => w.db.list('incidents').sort((a, b) => b.t - a.t)[0]; w.news = () => { const l = w.to(FAMILY).slice(w.mark); return l; };
  if (go) { w.a = await w.sold(); w.b = await w.sold({ names: ['Paulus P'], family: '0815999998' }); await w.load(); await w.call('depart', { tripId: w.trip, missing: 'onboard' }, DRIVER); w.t += HOUR; await w.pos(100); w.mark = w.to(FAMILY).length; w.boss = w.to(BOSS).length; }
  return w;
}
const bad = (p, re) => assert.rejects(p, (e) => (assert.match(e.message, re), true)), seen = (w, b = w.a) => w.call('follow', { share: b.share });

test('a jolt the driver answers with OK reaches nobody', async () => {
  const w = await world(); const r = await w.felt(); assert.equal(r.status, 'asking'); assert.equal(w.to(OFFICE).length, 0); assert.equal((await w.call('home', {}, OWNER)).incidents.length, 0); assert.equal((await w.pos(101)).ask.id, r.id);
  await w.call('alarmReply', { id: r.id, reply: 'ok' }, DRIVER); w.wait(60); assert.equal(w.to(OFFICE).length, 0); assert.equal(w.to(BOSS).length, w.boss); assert.deepEqual(w.news(), []); assert.equal((await seen(w)).alarm, null);
});
test('no answer: the office and owner first, the family gets only calm words, and good news when it was false', async () => {
  const w = await world(); await w.felt(); w.wait(2); assert.equal(w.n().status, 'suspected'); assert.match(w.to(OFFICE)[0], /Call the driver now.*Families have not been told/); assert.equal(w.to(BOSS).length, w.boss + 1); assert.deepEqual(w.news(), []); assert.equal((await seen(w)).alarm, null);
  w.wait(12); assert.deepEqual(w.news(), []); assert.equal(w.to(OFFICE).filter((x) => /nobody has taken/.test(x)).length, 3); w.wait(4); assert.equal(w.news().length, 1); assert.match(w.news()[0], /Selma's bus has stopped .*not reached the driver yet.*often false.*write again by/); assert.doesNotMatch(w.news()[0], /accident|crash|hurt|9682|10111/i);
  const v = (await seen(w)).alarm; assert.equal(v.stage, 'checking'); assert.equal(v.lat, undefined); w.wait(31); assert.match(w.news()[1], /still checking/); await w.call('clearAlarm', { id: w.n().id }, ADMIN); assert.match(w.news()[2], /good news.*no accident/); assert.equal((await seen(w)).alarm.stage, 'clear'); w.wait(120); assert.equal(w.news().length, 3);
});
test('a bus that drives on is not an accident', async () => {
  const w = await world(); await w.felt(); for (let i = 1; i < 6; i++) { w.t += 10e3; await w.pos(100 + i / 4); } assert.equal(w.n().status, 'cleared'); assert.equal(w.to(OFFICE).length, 0);
  await w.felt({ ref: 'r2' }); w.wait(2); for (let i = 1; i < 6; i++) { w.t += 15e3; await w.pos(103 + i / 4); } assert.equal(w.n().moving, true); w.wait(60); assert.deepEqual(w.news(), []);
});
test('very strong, felt by two devices, or help asked: people are told at once; the driver alone cannot undo two devices', async () => {
  let w = await world(); assert.equal((await w.felt({ dv: 45 })).status, 'suspected');
  w = await world(); await w.felt(); await w.call('event', { kind: 'impact', g: 9, dv: 30 }, DEV); assert.equal(w.db.list('incidents').length, 1); assert.equal(w.n().status, 'suspected'); await w.call('event', { kind: 'ok' }, DEV); assert.equal(w.n().status, 'suspected');
  w = await world(); const r = await w.felt(); await w.call('alarmReply', { id: r.id, reply: 'help' }, DRIVER); assert.match(w.to(OFFICE)[0], /asks for help/); assert.equal((await w.felt()).id, r.id); assert.equal(w.db.list('incidents').length, 1);
  w = await world(); await w.call('sos', { tripId: w.trip }, DRIVER); assert.equal(w.n().status, 'suspected'); assert.equal((await w.call('event', { kind: 'ok' }, DEV)).ok, true);
});
test('nobody hurt: one message that starts with "is safe", only after a person says who confirmed it', async () => {
  const w = await world(); await w.felt(); w.wait(2); const id = w.n().id; await bad(w.call('alarmMinor', { id, reason: 'tyre', source: '' }, ADMIN), /who told you/); await bad(w.call('alarmMinor', { id, reason: 'tyre', source: 'x' }, DRIVER), /not allowed/); await w.call('alarmMinor', { id, reason: 'tyre', source: 'Driver, by phone' }, ADMIN);
  assert.equal(w.news().length, 1); assert.match(w.news()[0], /^BES: Selma is safe\. The bus has a flat tyre/); assert.equal((await seen(w)).alarm.stage, 'minor'); w.wait(60); assert.equal(w.news().length, 1); await w.call('alarmClose', { id }, ADMIN); assert.equal((await seen(w)).alarm, null);
});
test('a real accident: no SMS with bad news, the office phones, and "I am safe" goes out at once', async () => {
  const w = await world(); await w.felt({ dv: 50 }); const id = w.n().id; await bad(w.call('imSafe', { token: w.b.token }).then(() => w.call('imSafe', { token: 'nothing' })), /not found/); const p2 = () => w.to('+264815999998').at(-1); assert.doesNotMatch(p2(), /safe/); // kept, because this family does not know of anything yet
  await w.call('alarmConfirm', { id, source: 'Police Otjiwarongo' }, ADMIN); w.wait(60); assert.deepEqual(w.news(), []); assert.ok(w.all().some((m) => /I am safe/.test(m.body) && m.phone === '+264815000010')); const v = (await seen(w)).alarm; assert.equal(v.stage, 'accident'); assert.equal(v.safe, false);
  const [x, y] = (await w.call('office', {}, ADMIN)).incidents[0].riders; assert.equal(y.state, 'safe'); await bad(w.call('alarmClose', { id }, ADMIN), /1 family has not/); await w.call('alarmPerson', { id, bookingId: x.id, state: 'care' }, ADMIN); assert.deepEqual(w.news(), []); assert.equal((await seen(w)).alarm.safe, false); // hurt is never written
  await w.call('alarmPerson', { id, bookingId: x.id, call: 'noanswer' }, ADMIN); await w.call('alarmPerson', { id, bookingId: x.id, call: 'noanswer' }, ADMIN); assert.equal(w.news().length, 1); assert.match(w.news()[0], /Please call/); assert.doesNotMatch(w.news()[0], /accident|hurt/);
  await w.call('imSafe', { token: w.a.token }); assert.equal(w.news().length, 1); // the office knows that this person needs care, so the button does not overrule it
  await w.call('alarmPerson', { id, bookingId: x.id, call: 'reached' }, ADMIN); await w.call('alarmClose', { id }, ADMIN); await bad(w.call('imSafe', { token: w.a.token }), /no safety check/);
  const z = await world(); await z.felt({ dv: 50 }); await z.call('alarmConfirm', { id: z.n().id, source: 'Driver' }, ADMIN); await z.call('imSafe', { token: z.a.token }); await z.call('imSafe', { token: z.a.token }); assert.equal(z.news().length, 1); assert.match(z.news()[0], /^BES: Selma is safe\./);
  await bad(z.call('clearAlarm', { id: z.n().id }, DRIVER), /Only the office/); const h = await z.call('home', {}, OWNER); assert.equal(h.incidents[0].riders, undefined); assert.equal(h.incidents[0].people, undefined);
});
test('the office can wait twice, but not leave families in silence', async () => {
  const w = await world(); await w.felt({ dv: 50 }); const id = w.n().id; for (let i = 0; i < 3; i++) await w.call('alarmWait', { id }, ADMIN); await bad(w.call('alarmWait', { id }, ADMIN), /cannot wait longer/); w.wait(44); assert.deepEqual(w.news(), []); w.wait(2); assert.equal(w.news().length, 1);
});
test('scanning tickets: every kind of ticket gets its own answer', async () => {
  const w = await world({ seats: 4, go: false }), scan = (code, who = DRIVER, at) => w.call('scan', { tripId: w.trip, code, at }, who), a = await w.sold(), b = await w.sold(), held = await w.book(), url = (x) => 'https://bes-namibia.web.app/#/ticket/' + x.token;
  const t1 = w.trip; w.trip = await w.open('b2'); const far = await w.sold(); w.trip = t1; assert.equal((await scan(url(a))).result, 'early'); await bad(scan(url(a), OTHER), /not found/); assert.equal((await scan(url(held))).result, 'unpaid'); w.t += 3 * HOUR; w.core.tick(); assert.equal((await scan(url(held))).result, 'ended');
  await w.call('closeSales', { tripId: w.trip }, DRIVER); const late = await w.sold({ from: 'tsumeb' }); await w.load(); const r = await scan(url(a)); assert.equal(r.result, 'ok'); assert.equal(r.seats[0].name, 'Selma S'); assert.equal((await scan(a.code)).result, 'already'); assert.equal((await scan('BES-' + b.code.toLowerCase())).result, 'ok'); assert.equal((await scan(url(late))).result, 'later');
  const o = await scan(url(far)); assert.equal(o.result, 'other'); assert.equal(JSON.stringify(o).includes('Selma'), false); assert.equal((await scan('hello')).result, 'unknown'); assert.equal((await scan('')).result, 'unknown'); const home = await w.call('home', {}, DRIVER); assert.ok(home.trips.find((t) => t.id === w.trip).people.some((p) => p.tail === a.token.slice(-8)));
});
test('one phone travels with the bus, and events of driving are kept', async () => {
  const w = await world(), one = { id: 'p1', model: 'Samsung A15', os: 'Android 15', app: '1.0', gyro: true, accel: 8, battery: 80, charging: true }, two = { ...one, id: 'p2' };
  await w.call('phoneOn', { tripId: w.trip, device: one }, DRIVER); w.t += MIN; await w.pos(102, 90, one); assert.equal(w.db.get('trips', w.trip).phone.battery, 80); assert.equal((await w.pos(103, 90, two)).other, true); await w.call('phoneOn', { tripId: w.trip, device: two }, DRIVER); assert.equal((await w.pos(104, 90, one)).other, true); assert.ok(w.db.list('log', (l) => /Another phone/.test(l.what)).length);
  await w.felt({ kind: 'turn', g: .52 }); assert.equal(w.db.get('trips', w.trip).events.at(-1).kind, 'turn'); await bad(w.call('phoneEvent', { tripId: w.trip, kind: 'impact' }, OTHER), /not found/); await bad(w.call('phoneEvent', { tripId: w.trip, kind: 'impact' }), /sign in/);
});
