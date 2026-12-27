// Messages by hand and by the WhatsApp Business Platform, against a pretend Meta. Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { createCore } from '../web/core/bes.js';
import { createStore } from '../web/core/store.js';
import { createApp } from '../server/app.js';
import { TEMPLATES, templateFor, valueOf, waLink, secret } from '../web/core/messages.js';

const MIN = 60e3, HOUR = 60 * MIN, OWNER = { id: 'o1', role: 'owner', name: 'Owner' }, DRIVER = { id: 'dr1', role: 'driver', name: 'D', ownerId: 'o1' }, ADMIN = { id: 'a1', role: 'admin', name: 'Office' }, FAMILY = '+264815999999';
async function world(senders = []) {
  const w = { t: Date.UTC(2027, 0, 10, 6) }; w.db = createStore(); w.core = createCore({ db: w.db, now: () => w.t, randomBytes, site: 'https://x/', senders }); w.call = (a, g, who = ADMIN) => w.core.call(a, g, who);
  w.db.put('users', { id: 'o1', role: 'owner', name: 'Owner', phone: '+264811111111' }); w.db.put('drivers', { id: 'dr1', ownerId: 'o1', name: 'D', phone: '+264811111113', code: 'C', dob: 0, approved: true }); w.db.put('buses', { id: 'b1', ownerId: 'o1', reg: 'N 1 W', name: 'Quantum', colour: 'White', seats: 1, driver: 'D', driverId: 'dr1', driverPhone: '+264811111113', approved: true });
  const tripId = (await w.call('openTrip', { busId: 'b1', from: 'windhoek', to: 'oshakati', fare: 40000, leaveBy: w.t + 6 * HOUR, place: 'Market' }, OWNER)).id; w.b = await w.call('book', { tripId, from: 'windhoek', to: 'oshakati', names: ['Selma S'], phone: '0815000010', family: FAMILY, method: 'transfer' }, { role: 'public' }); w.core.takePayment({ code: w.b.code, amount: w.b.total, method: 'transfer', extId: 'x' });
  await w.call('callBoarding', { tripId, place: 'Gate 2', boardFrom: w.t, leaveAt: w.t + 30 * MIN }, DRIVER); await w.call('depart', { tripId, missing: 'onboard' }, DRIVER);
  w.wait = (min) => { for (let i = 0; i < min * 2; i++) { w.t += 30e3; w.core.tick(); } }; w.felt = () => w.call('phoneEvent', { tripId, kind: 'impact', g: 6, dv: 50, ask: true, ref: 'r' + w.t }, DRIVER); w.n = () => w.db.list('incidents').sort((a, b) => b.t - a.t)[0]; w.fam = (s) => w.db.list('messages', (m) => m.phone === FAMILY && m.kind === 'safety' && (!s || m.status === s)); w.list = async () => (await w.call('office', {})).messages;
  return w;
}
test('by hand: the office sees what is waiting, opens it, and can put it back', async () => {
  const w = await world(), m = (await w.list())[0]; assert.equal(m.status, 'queued'); await w.call('msgOpen', { id: m.id }); const o = w.db.get('messages', m.id); assert.equal(o.status, 'opened'); assert.equal(o.by, 'Office'); await assert.rejects(w.call('msgOpen', { id: m.id }), /not waiting/);
  await w.call('msgBack', { id: m.id }); assert.equal(w.db.get('messages', m.id).status, 'queued'); await assert.rejects(w.call('msgOpen', { id: m.id }, OWNER), /not allowed/); assert.equal(waLink('+264 81-500 0010', 'BES: seat 4 & more'), 'https://wa.me/264815000010?text=BES%3A%20seat%204%20%26%20more');
});
test('by hand: a first PIN is never shown or sent on WhatsApp', async () => {
  const w = await world(); w.db.put('messages', { id: 'mp', t: w.t, until: w.t + HOUR, phone: '+264810000000', body: 'BES: First PIN: 123456. Change it.', kind: 'apply', status: 'queued' }); await assert.rejects(w.call('msgOpen', { id: 'mp' }), /private/); assert.ok(!JSON.stringify(await w.list()).includes('123456'));
});
test('a message that came too late does not leave any more', async () => {
  const w = await world(); w.wait(73 * 60); assert.equal(w.db.list('messages', (m) => m.status === 'queued').length, 0); assert.ok(w.db.list('messages', (m) => m.status === 'old').length > 3);
});
test('by hand: words that were overtaken never reach a family, and a family that heard nothing stays in peace', async () => {
  let w = await world(); await w.felt(); w.wait(16); assert.equal(w.fam('queued').length, 1); assert.equal((await w.call('office', {})).incidents[0].unsent, 1);
  await w.call('clearAlarm', { id: w.n().id, note: 'Driver' }); assert.equal(w.fam('queued').length, 0, 'nobody opened the calm message, so nobody needs the good news'); assert.equal(w.fam('replaced').length, 1);
  w = await world(); await w.felt(); w.wait(16); await w.call('msgOpen', { id: w.fam('queued')[0].id }); w.wait(31); assert.match(w.fam('queued')[0].body, /still checking/); await w.call('clearAlarm', { id: w.n().id, note: 'Driver' }); assert.equal(w.fam('queued').length, 1); assert.match(w.fam('queued')[0].body, /good news/);
  w = await world(); await w.felt(); w.wait(16); await w.call('alarmMinor', { id: w.n().id, reason: 'tyre', source: 'Driver' }); assert.equal(w.fam('queued').length, 1); assert.match(w.fam('queued')[0].body, /Selma is safe/); await w.call('alarmConfirm', { id: w.n().id, source: 'Police' }); assert.equal(w.fam('queued').length, 0, '"is safe" is taken back when it was worse');
  w = await world(); await w.felt(); w.wait(16); assert.match(w.fam('queued')[0].body, /Such signals are often false/); w.wait(31); assert.equal(w.fam('queued').length, 1, 'one calm message at a time'); assert.doesNotMatch(w.fam('queued')[0].body, /still checking/); await w.call('imSafe', { token: w.b.token }, { role: 'public' }); assert.equal(w.fam('queued').length, 0); w.wait(40); assert.equal(w.fam('queued').length, 0, 'no "we are checking" about a person who said that they are safe');
});
test('every template keeps the rules of Meta', () => {
  for (const t of Object.values(TEMPLATES)) { assert.match(t.name, /^[a-z_]+$/); assert.ok(t.text.length + 800 <= 1024 && t.foot.length <= 60); assert.ok(!/^\{\{|\}\}$/.test(t.text)); assert.equal(t.text.split('{{1}}').length, 2); }
  assert.equal(templateFor({ kind: 'safety' }).name, 'bes_family'); assert.doesNotMatch(TEMPLATES.family.text, /accident|safety|alarm/i); assert.equal(valueOf({ body: 'BES: paid.  Ticket\nK7' }), 'Paid. Ticket K7'); assert.ok(secret({ body: 'First PIN: 123456.' }));
});
test('WhatsApp Business Platform: sends, hears what arrived, falls back, and respects STOP', async (t) => {
  const got = []; let answer = (b) => [200, { messages: [{ id: 'wamid.' + got.length }] }];
  const meta = createServer(async (q, r) => { let s = ''; for await (const c of q) s += c; const b = JSON.parse(s || '{}'); got.push({ url: q.url, auth: q.headers.authorization, b }); const [code, j] = q.url === '/sms' ? [200, {}] : answer(b); r.writeHead(code, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(j)); }); await new Promise((r) => meta.listen(0, '127.0.0.1', r)); t.after(() => meta.close()); const url = `http://127.0.0.1:${meta.address().port}`;
  const make = async (sms) => { const db = createStore(), app = createApp({ db, docs: {}, site: 'http://x/', whatsapp: { token: 'TOK', phone: '555', secret: 'S', verify: 'V', url }, sms: sms ? { url: url + '/sms' } : {} }); const srv = createServer((q, r) => app.handle(q, r, q.url.split('?')[0])); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); t.after(() => srv.close()); return { db, app, at: `http://127.0.0.1:${srv.address().port}/api/whatsapp` }; };
  const put = (db, id, body, kind = 'ticket', x = {}) => db.put('messages', { id, t: Date.now(), until: Date.now() + HOUR, phone: '+264815000010', body, kind, status: 'queued', ...x });
  const { db, app, at } = await make(false), hook = async (o, key = 'S') => { const raw = JSON.stringify({ entry: [{ changes: [{ value: o }] }] }); return (await fetch(at, { method: 'POST', body: raw, headers: { 'X-Hub-Signature-256': 'sha256=' + createHmac('sha256', key).update(raw).digest('hex') } })).status; }, now = () => String(Math.floor(Date.now() / 1e3));
  put(db, 'm1', 'BES: paid. Ticket K7.'); put(db, 'm2', 'BES: Selma is safe.', 'safety'); put(db, 'm3', 'BES: First PIN: 123456.', 'apply'); await app.sendMessages();
  assert.equal(got.length, 2, 'the PIN stays'); assert.equal(got[0].url, '/555/messages'); assert.equal(got[0].auth, 'Bearer TOK'); const f = got.find((x) => x.b.template.name === 'bes_family').b; assert.equal(f.to, '264815000010'); assert.equal(f.template.components[0].parameters[0].text, 'Selma is safe.'); assert.equal(db.get('messages', 'm1').status, 'sent'); assert.equal(db.get('messages', 'm1').via, 'whatsapp'); assert.equal(db.get('messages', 'm3').status, 'queued');
  assert.equal(await (await fetch(at + '?hub.mode=subscribe&hub.challenge=42&hub.verify_token=V')).text(), '42'); assert.equal((await fetch(at + '?hub.mode=subscribe&hub.challenge=42&hub.verify_token=no')).status, 403);
  const id = db.get('messages', 'm1').waId; assert.equal(await hook({ statuses: [{ id, status: 'read', timestamp: now() }] }, 'wrong'), 403); assert.equal(await hook({ statuses: [{ id, status: 'read', timestamp: now() }] }), 200); await hook({ statuses: [{ id, status: 'delivered', timestamp: now() }] }); assert.equal(db.get('messages', 'm1').got, 'read'); assert.equal(await hook({ statuses: [{ id: 'new', status: 'sent', timestamp: now() }] }), 503, 'Meta tries again'); assert.equal(await hook({ statuses: [{ id: 'other', status: 'sent', timestamp: '1000' }] }), 200);
  const g = db.get('messages', 'm2').waId; await hook({ statuses: [{ id: g, status: 'failed', timestamp: now(), errors: [{ title: 'Undeliverable' }] }] }); assert.equal(db.get('messages', 'm2').status, 'failed'); assert.equal(db.get('messages', 'm2').why, 'Undeliverable');
  answer = () => [500, {}]; put(db, 'm4', 'BES: a.'); await app.sendMessages(); assert.equal(db.get('messages', 'm4').status, 'queued'); const n = got.length; await app.sendMessages(); assert.equal(got.length, n, 'it waits before the next try'); answer = () => [400, { error: { code: 132001, message: 'Template does not exist' } }]; db.put('messages', { ...db.get('messages', 'm4'), next: 0 }); await app.sendMessages(); assert.equal(db.get('messages', 'm4').status, 'failed'); assert.match(db.get('messages', 'm4').why, /Template/);
  await hook({ messages: [{ type: 'text', from: '264815000010', text: { body: 'Stop.' } }] }); assert.ok(db.get('stops', '+264815000010')); await hook({ messages: [{ type: 'text', from: '264815000010', text: { body: 'START' } }] }); assert.equal(db.get('stops', '+264815000010'), undefined);
  const two = await make(true); put(two.db, 'q', 'BES: hello.'); await two.app.sendMessages(); assert.equal(two.db.get('messages', 'q').noWa, true); await two.app.sendMessages(); assert.equal(got.at(-1).url, '/sms'); assert.equal(two.db.get('messages', 'q').via, 'sms');
});
