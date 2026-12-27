// BES server: web pages, API, sign-in, DPO Pay, SMS and backups. Needs Node 24 or newer, no packages.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, readdir, unlink, stat } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createCore, BesError, cleanPhone } from '../web/core/bes.js';
import { createStore } from '../web/core/store.js';
import { seed, step, exampleDoc } from '../web/core/demo.js';
import { createDpo } from './dpo.js';

const E = process.env, ROOT = fileURLToPath(new URL('..', import.meta.url)), WEB = join(ROOT, 'web');
const PORT = Number(E.PORT || 8080), DEMO = E.BES_DEMO === '1', SITE = (E.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/?$/, '/');
const TILES = { url: E.MAP_TILES || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', credit: E.MAP_CREDIT || '&copy; OpenStreetMap contributors' }, TILE_HOST = (/^https:\/\/[^/]+/.exec(TILES.url)?.[0] || '').replace('{s}', '*');
const DATA = E.BES_DATA || join(ROOT, 'data'), HTTPS = SITE.startsWith('https:');
mkdirSync(DATA, { recursive: true });

// ---------- database: every finished change is written in one transaction before the user gets an answer ----------
const sql = new DatabaseSync(DEMO ? ':memory:' : join(DATA, 'bes.db'));
sql.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS rows(tbl TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY(tbl,id)) WITHOUT ROWID;');
const put = sql.prepare('INSERT INTO rows(tbl,id,json) VALUES(?,?,?) ON CONFLICT(tbl,id) DO UPDATE SET json=excluded.json'), del = sql.prepare('DELETE FROM rows WHERE tbl=? AND id=?');
const db = createStore({
  load() { const o = {}; for (const r of sql.prepare('SELECT tbl,id,json FROM rows').iterate()) (o[r.tbl] ??= {})[r.id] = JSON.parse(r.json); return o; },
  save(changes) { sql.exec('BEGIN IMMEDIATE'); try { for (const [t, i, r] of changes) r ? put.run(t, i, JSON.stringify(r)) : del.run(t, i); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } },
});

// ---------- sign-in ----------
const kdf = promisify(scrypt), sha = (s) => createHash('sha256').update(s).digest('hex');
const hash = async (s) => { const salt = randomBytes(16); return `s$${salt.toString('hex')}$${(await kdf(s, salt, 32)).toString('hex')}`; };
const verify = async (s, h) => { const [k, salt, key] = String(h).split('$'), ok = k === 's' && key?.length === 64; const got = await kdf(s, Buffer.from(ok ? salt : '00', 'hex'), 32); return ok && timingSafeEqual(got, Buffer.from(key, 'hex')); };
const core = createCore({ db, randomBytes, hash, verify, site: SITE });
const dpo = createDpo({ token: E.DPO_COMPANY_TOKEN, service: E.DPO_SERVICE_TYPE, url: E.DPO_URL, site: SITE });

const hits = new Map(); // simple limit: n requests per window for each key
function limit(key, n, ms) { const t = Date.now(), h = hits.get(key); if (!h || h.end < t) return void hits.set(key, { c: 1, end: t + ms }); if (++h.c > n) throw new BesError('Too many tries. Please wait a few minutes.', 429); }
setInterval(() => { const t = Date.now(); for (const [k, h] of hits) if (h.end < t) hits.delete(k); }, 60e3).unref();

const knownKeys = new Map();
async function actorOf(req) {
  const dev = req.headers['x-device'], key = req.headers['x-key'];
  if (dev && key) { const d = db.get('devices', String(dev)); const fast = sha(dev + key); if (!d || (knownKeys.get(fast) !== d.key && !(await verify(String(key), d.key)))) throw new BesError('Device not known.', 401); knownKeys.set(fast, d.key); return { role: 'device', id: d.id, name: d.name }; }
  const c = /(?:^|;\s*)bes=([\w-]+)/.exec(req.headers.cookie || ''), s = c && db.get('sessions', sha(c[1])), u = s && s.end > Date.now() && db.get('users', s.userId);
  return u ? { id: u.id, role: u.role, name: u.name, ownerId: u.ownerId, session: s.id, renew: ['owner', 'driver'].includes(u.role) && s.end - Date.now() < 11 * 3600e3 } : { role: 'public' };
}
const cookie = (v, age) => `bes=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${HTTPS ? '; Secure' : ''}`;

// ---------- DPO: money counts only after DPO itself confirms the amount ----------
async function checkDpo(b) {
  if (!b?.dpoToken) return; const r = await dpo.verify(b.dpoToken);
  if (r.paid && r.currency === 'NAD' && r.amount > 0) core.takePayment({ code: b.code, amount: r.amount, method: 'dpo', extId: 'dpo:' + b.dpoToken, note: r.approval });
}
// ---------- documents: kept outside the web folder, given only to their owner and the office ----------
const DOCS = join(DATA, 'docs'), memory = new Map(); mkdirSync(DOCS, { recursive: true, mode: 0o700 });
const fileType = (b) => b.length < 100 ? null : b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'image/jpeg' : b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'image/png' : b.subarray(0, 5).toString() === '%PDF-' ? 'application/pdf' : null; // by content, not by name
async function sweepDocs() { if (DEMO) return; const used = new Set(db.list('docs').map((d) => d.file)); for (const f of await readdir(DOCS)) if (!used.has(f) && Date.now() - (await stat(join(DOCS, f))).mtimeMs > 3600e3) await unlink(join(DOCS, f)); }
const EXTRA = { // requests that need the network, files or the session
  async docPut(g, a) {
    if (!['owner', 'applicant', 'admin'].includes(a.role)) throw new BesError('Please sign in.', 401); const b = Buffer.from(String(g.data || ''), 'base64'), type = fileType(b); if (!type) throw new BesError('Use a JPG, PNG or PDF file.'); if (b.length > 3e6) throw new BesError('This file is too big. The limit is 3 MB.');
    const name = randomBytes(18).toString('hex'); if (DEMO) { memory.set(name, b); if (memory.size > 40) memory.delete(memory.keys().next().value); } else await writeFile(join(DOCS, name), b, { mode: 0o600 });
    try { return core.saveDoc(g, { name, type, size: b.length }, a); } catch (e) { memory.delete(name); if (!DEMO) await unlink(join(DOCS, name)).catch(() => {}); throw e; }
  },
  async docFile({ id }, a) { const d = db.tx(() => core.docFor(id, a)); if (DEMO) return memory.has(d.file) ? { type: d.type, data: memory.get(d.file).toString('base64') } : exampleDoc(d); return { type: d.type, data: (await readFile(join(DOCS, d.file)).catch(() => { throw new BesError('The file is missing.', 404); })).toString('base64') }; },
  async ping() { return { demo: DEMO, dpo: dpo.ready, now: Date.now(), tiles: TILES }; },
  async meta(g, a) { const m = await core.call('meta', g, a); m.methods = { ...m.methods, dpo: m.methods.dpo && (dpo.ready || DEMO) }; return m; },
  async login(g, a, req, res) { limit('in:' + req.ip, 20, 15 * 60e3); limit('ph:' + cleanPhone(g.phone), 6, 15 * 60e3); const u = await core.login(g), t = randomBytes(32).toString('base64url'); db.put('sessions', { id: sha(t), userId: u.id, end: Date.now() + 12 * 3600e3 }); res.setHeader('Set-Cookie', cookie(t, 12 * 3600)); return { name: u.name, role: u.role }; },
  async logout(g, a, req, res) { if (a.session) db.del('sessions', a.session); res.setHeader('Set-Cookie', cookie('', 0)); return { ok: true }; },
  async me(g, a) { return a.role === 'public' ? null : { name: a.name, role: a.role }; },
  async changePin(g, a) { const u = db.get('users', a.id || '') || (() => { throw new BesError('Please sign in.', 401); })(); limit('pin:' + u.id, 5, 15 * 60e3); if (!(await verify(String(g.old), u.pin))) throw new BesError('Your old PIN is not right.'); if (!/^\d{6}$/.test(String(g.pin))) throw new BesError('The new PIN must be 6 digits.'); const h = await hash(String(g.pin)); db.put('users', { ...db.get('users', u.id), pin: h }); db.list('sessions', (s) => s.userId === u.id && s.id !== a.session).forEach((s) => db.del('sessions', s.id)); return { ok: true }; },
  async payStart({ token }) {
    let b = core.bookingByToken(token); if (b.status !== 'held' || !core.isLive(b)) throw new BesError('This booking can no longer be paid. Please book again.');
    if (DEMO) return { demo: true }; if (!dpo.ready) throw new BesError('Card payment is not available now. Choose another way to pay.');
    if (!b.dpoToken) { const t = await dpo.create(b, Math.max(5, Math.ceil((b.holdUntil - Date.now()) / 60e3))); b = db.tx(() => { const x = db.get('bookings', b.id); x.dpoToken = t; db.put('bookings', x); return x; }); }
    return { url: dpo.page(b.dpoToken) };
  },
  async payCheck({ token }) { const b = core.bookingByToken(token); await checkDpo(b); return core.call('booking', { token }); },
  async demoPay({ token }) { if (!DEMO) throw new BesError('Not available.', 404); const b = core.bookingByToken(token); core.takePayment({ code: b.code, amount: b.total, method: b.method, extId: 'demo:' + b.id }); return core.call('booking', { token }); },
};

const READ = new Set(['ping', 'meta', 'live', 'trip', 'follow', 'booking', 'me']);
const LIMITS = { apply: [20, 3600e3], docPut: [80, 600e3], find: [10, 60e3], book: [12, 60e3], watch: [6, 60e3], payStart: [12, 60e3], payCheck: [30, 60e3] };
async function api(action, req, res) {
  if (req.method !== 'POST' || !String(req.headers['content-type']).startsWith('application/json')) throw new BesError('Use POST with JSON.', 405);
  const actor = await actorOf(req); if (READ.has(action)) limit('read:' + req.ip, 20000, 60e3); else limit('all:' + (actor.role === 'public' ? req.ip : actor.id), 600, 60e3); // thousands of phones can share one address on a cellphone network
  if (actor.renew) { const c = /(?:^|;\s*)bes=([\w-]+)/.exec(req.headers.cookie)[1]; db.put('sessions', { ...db.get('sessions', actor.session), end: Date.now() + 12 * 3600e3 }); res.setHeader('Set-Cookie', cookie(c, 12 * 3600)); } // a driver on a long trip stays signed in
  if (Object.hasOwn(LIMITS, action)) limit(action + ':' + (actor.role === 'device' ? actor.id : req.ip), ...LIMITS[action]);
  let body = ''; const most = action === 'docPut' && actor.role !== 'public' ? 4.3e6 : 3e5; for await (const c of req) { body += c; if (body.length > most) throw new BesError('Too much data.', 413); }
  let args; try { args = JSON.parse(body || '{}'); } catch { throw new BesError('Bad JSON.'); } if (!args || typeof args !== 'object') throw new BesError('Bad request.');
  if ((action === 'book' || action === 'method') && args.method === 'dpo' && !dpo.ready && !DEMO) throw new BesError('Card payment is not available now. Choose another way to pay.');
  return Object.hasOwn(EXTRA, action) ? EXTRA[action](args, actor, req, res) : core.call(action, args, actor);
}

// ---------- web pages ----------
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'geolocation=(self), camera=(self)', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: " + TILE_HOST + "; base-uri 'none'; form-action 'self'; frame-ancestors 'none'", ...(HTTPS ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); req.ip = (E.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
  for (const [k, v] of Object.entries(HEAD)) res.setHeader(k, v);
  try {
    if (url.pathname.startsWith('/api/')) { const out = await api(url.pathname.slice(5), req, res); res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(out ?? null)); }
    if (url.pathname === '/pay/return') { // DPO sends the passenger back here; the address itself proves nothing
      limit('ret:' + req.ip, 30, 60e3); const t = url.searchParams.get('TransID') || url.searchParams.get('TransactionToken'), b = t && db.list('bookings', (x) => x.dpoToken === t)[0];
      if (b) await checkDpo(b).catch((e) => console.error('DPO check failed:', e.message)); res.writeHead(303, { Location: b ? `/#/ticket/${b.token}` : '/#/find' }); return res.end();
    }
    if (!['GET', 'HEAD'].includes(req.method)) throw new BesError('Not allowed.', 405);
    let p; try { p = normalize(decodeURIComponent(url.pathname)); } catch { throw new BesError('Not found.', 404); } const f = join(WEB, p.endsWith(sep) || p === '/' ? p + 'index.html' : p); if (!f.startsWith(WEB + sep)) throw new BesError('Not found.', 404);
    const data = await readFile(f).catch(() => { throw new BesError('Page not found.', 404); }); res.writeHead(200, { 'Content-Type': TYPE[extname(f)] || 'application/octet-stream', 'Cache-Control': p.includes('vendor') ? 'public, max-age=604800' : 'no-cache' }); res.end(req.method === 'HEAD' ? undefined : data);
  } catch (e) {
    const known = e instanceof BesError; if (!known) console.error(new Date().toISOString(), req.url.split('?')[0], e);
    if (!res.headersSent) res.writeHead(known ? e.status : 500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ error: known ? e.message : 'Something went wrong. Please try again.' }));
  }
});

// ---------- background work ----------
let smsBusy = false;
async function sendSms() { // SMS_URL gets {"to","text"} as JSON; adapt here to your provider
  if (!E.SMS_URL || smsBusy) return; smsBusy = true;
  try { for (const m of db.list('messages', (x) => x.status === 'queued' && (x.tries || 0) < 5).sort((a, b) => (b.kind === 'alarm') - (a.kind === 'alarm') || a.t - b.t).slice(0, 25)) {
    const r = await fetch(E.SMS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(E.SMS_AUTH ? { Authorization: E.SMS_AUTH } : {}) }, body: JSON.stringify({ to: m.phone, text: m.body }), signal: AbortSignal.timeout(15e3) }).catch(() => null);
    db.put('messages', { ...m, status: r?.ok ? 'sent' : (m.tries || 0) >= 4 ? 'failed' : 'queued', tries: (m.tries || 0) + 1 }); } } finally { smsBusy = false; }
}
async function sweepDpo() { if (!dpo.ready) return; const t = Date.now(); for (const b of db.list('bookings', (x) => x.dpoToken && ['held', 'expired', 'cancelled'].includes(x.status) && !x.paid && t - x.t < 6 * 3600e3)) await checkDpo(b).catch((e) => console.error('DPO check failed:', e.message)); }
async function backup() { if (DEMO) return; const dir = join(DATA, 'backups'); await mkdir(dir, { recursive: true }); const f = join(dir, `bes-${new Date().toISOString().slice(0, 10)}.db`); await unlink(f).catch(() => {}); sql.prepare('VACUUM INTO ?').run(f); for (const old of (await readdir(dir)).filter((x) => x.endsWith('.db')).sort().slice(0, -14)) await unlink(join(dir, old)); }
const every = (ms, f) => setInterval(() => Promise.resolve().then(f).catch((e) => console.error(e)), ms).unref();

const add = process.argv.indexOf('--add-admin');
if (add > 0) {
  const [n, phone] = process.argv.slice(add + 1), pin = String(100000 + randomBytes(4).readUInt32BE() % 900000);
  await core.call('addUser', { role: 'admin', name: n, phone, pin }, { role: 'admin', name: 'Setup' }).then(() => console.log(`Office account ready. Number: ${phone}  PIN: ${pin}\nSign in and change the PIN.`), (e) => { console.error(e.message); process.exitCode = 1; });
} else {
  if (DEMO) await seed(db, { now: Date.now, randomBytes, hash });
  every(5e3, () => DEMO ? step(core, db, Date.now()) : core.tick()); every(4e3, sendSms); every(60e3, sweepDpo); every(24 * 3600e3, backup); every(3600e3, sweepDocs); if (!DEMO) await backup();
  every(3600e3, () => db.list('sessions', (s) => s.end < Date.now()).forEach((s) => db.del('sessions', s.id)));
  server.listen(PORT, () => console.log(`BES ${DEMO ? 'demo ' : ''}is running at ${SITE}${dpo.ready ? '' : '  (DPO not set up)'}${E.SMS_URL ? '' : '  (SMS not set up)'}`));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(); sql.close(); process.exit(0); });
}
