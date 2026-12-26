// Starts the real server with an empty database and talks to it over HTTP, with a pretend DPO.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'bes-')), PORT = 18473, U = `http://127.0.0.1:${PORT}`, js = 'server/server.js'; let paid = '', amount = '400.00';
const fake = createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; r.end(b.includes('createToken') ? '<API3G><Result>000</Result><TransToken>TOK-1</TransToken></API3G>' : `<API3G><Result>${paid || '900'}</Result><TransactionAmount>${amount}</TransactionAmount><TransactionCurrency>NAD</TransactionCurrency></API3G>`); });
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const env = { ...process.env, PORT: String(PORT), BES_DATA: dir, BES_DEMO: '', PUBLIC_URL: '', DPO_COMPANY_TOKEN: 'T', DPO_SERVICE_TYPE: '1', DPO_URL: `http://127.0.0.1:${fake.address().port}`, SMS_URL: '' }; let proc;
const up = async () => { proc = spawn(process.execPath, [js], { env, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => proc.stdout.on('data', (d) => String(d).includes('running') && r())); }, down = () => new Promise((r) => { proc.on('exit', r); proc.kill(); });
const call = async (a, body = {}, h = {}) => { const r = await fetch(`${U}/api/${a}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) }); return { s: r.status, j: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
const raw = (path) => new Promise((r) => { const s = connect(PORT, '127.0.0.1', () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`)); let d = ''; s.on('data', (x) => { d += x; }); s.on('end', () => r(d)); });

test('server from first start to a paid ticket', async (t) => {
  const made = spawnSync(process.execPath, [js, '--add-admin', 'Office Person', '0811230000'], { env, encoding: 'utf8' }); const pin = /PIN: (\d{6})/.exec(made.stdout)[1]; await up();
  t.after(async () => { if (proc.exitCode === null) await down(); fake.close(); rmSync(dir, { recursive: true, force: true }); });
  assert.equal((await call('office')).s, 401); assert.equal((await call('login', { phone: '0811230000', pin: '000000' })).s, 401);
  const office = { Cookie: (await call('login', { phone: '0811230000', pin })).cookie }; assert.equal((await call('office', {}, office)).s, 200);
  assert.equal((await call('addUser', { role: 'owner', name: 'Owner', phone: '0811230001', pin: '222222' }, office)).s, 200); const own = { Cookie: (await call('login', { phone: '0811230001', pin: '222222' })).cookie }; assert.equal((await call('office', {}, own)).s, 403);
  const far = Date.now() + 1e10, bus = (await call('saveBus', { brand: 'Test Liner', reg: 'N 9 W', seats: 4, name: 'Quantum', driver: 'D', driverPhone: '0811230002', permit: 'P1', permitUntil: far, fitUntil: far }, own)).j; await call('approveBus', { id: bus.id, ok: true }, office);
  const trip = (await call('openTrip', { busId: bus.id, from: 'windhoek', to: 'oshakati', fare: 40000, leaveBy: Date.now() + 36e5, place: 'Market' }, own)).j;
  const dev = (await call('addDevice', { type: 'tracker', name: 'T1', busId: bus.id }, office)).j; assert.equal((await call('points', { points: [] }, { 'X-Device': dev.id, 'X-Key': dev.key })).s, 200); assert.equal((await call('points', { points: [] }, { 'X-Device': dev.id, 'X-Key': 'wrong' })).s, 401);
  const all = JSON.stringify((await call('office', {}, office)).j); assert.ok(!/"pin"|"key"|s\$[0-9a-f]{32}/.test(all), 'no PINs or keys leave the server');

  const b = (await call('book', { tripId: trip.id, from: 'windhoek', to: 'oshakati', names: ['Anna'], phone: '0811230009', method: 'dpo' })).j; assert.match((await call('payStart', { token: b.token })).j.url, /payv2\.php\?ID=TOK-1/); assert.equal((await call('demoPay', { token: b.token })).s, 404, 'example payments are off on the real server');
  await fetch(`${U}/pay/return?TransID=TOK-1&CCDapproval=1`, { redirect: 'manual' }); assert.equal((await call('booking', { token: b.token })).j.status, 'held', 'coming back without paying does not count');
  paid = '000'; amount = '1.00'; await call('payCheck', { token: b.token }); assert.equal((await call('booking', { token: b.token })).j.status, 'held', 'a wrong amount does not count');
  await down(); await up(); assert.equal((await call('booking', { token: b.token })).j.status, 'held', 'the booking is still there after a restart'); assert.equal((await call('office', {}, office)).s, 200);
  const c = (await call('book', { tripId: trip.id, from: 'windhoek', to: 'oshakati', names: ['Ben'], phone: '0811230008', method: 'transfer' })).j; assert.equal((await call('payment', { code: c.code, amount: 40000, extId: 'EFT1' }, office)).j.status, 'matched'); assert.equal((await call('payment', { code: c.code, amount: 40000, extId: 'EFT1' }, office)).s, 400);

  assert.match(await raw('/../server/server.js'), / 404 /); assert.match(await raw('/..%2f..%2fpackage.json'), / 404 /); assert.match(await raw('/%00'), / 404 /); const page = await fetch(U); assert.equal(page.status, 200); assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await fetch(`${U}/api/office`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'text/plain' } })).status, 405); assert.equal((await call('__proto__')).s, 404); assert.equal((await call('search', { from: '__proto__', to: 'x' })).s, 400);
  let last; for (let i = 0; i < 8; i++) last = await call('login', { phone: '0811230001', pin: '000000' }); assert.equal(last.s, 429, 'guessing PINs is stopped');
});
