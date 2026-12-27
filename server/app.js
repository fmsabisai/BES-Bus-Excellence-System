// The BES API: sign-in, limits, documents, DPO Pay, WhatsApp, SMS and background work.
// It does not know where the data is kept. server.js runs it with SQLite on your own machine, functions/index.js with Firestore on Firebase.
//   db   the rows in memory (web/core/store.js)
//   run  runs a change and answers only after it is safely saved
//   docs { put(name, bytes, type), get(name), del(name) } for uploaded documents
//   identify(token) checks a Firebase sign-in and gives { uid, email, name }
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { createCore, BesError, cleanPhone } from '../web/core/bes.js';
import { exampleDoc } from '../web/core/demo.js';
import { createDpo } from './dpo.js';
import { createWhatsApp } from './whatsapp.js';
import { byNeed, secret } from '../web/core/messages.js';

const kdf = promisify(scrypt), sha = (s) => createHash('sha256').update(s).digest('hex'), HOUR = 3600e3;
export const hash = async (s) => { const salt = randomBytes(16); return `s$${salt.toString('hex')}$${(await kdf(s, salt, 32)).toString('hex')}`; };
export const verify = async (s, h) => { const [k, salt, key] = String(h).split('$'), ok = k === 's' && key?.length === 64; const got = await kdf(s, Buffer.from(ok ? salt : '00', 'hex'), 32); return ok && timingSafeEqual(got, Buffer.from(key, 'hex')); };
const fileType = (b) => b.length < 100 ? null : b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'image/jpeg' : b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'image/png' : b.subarray(0, 5).toString() === '%PDF-' ? 'application/pdf' : null; // by content, not by name

export function createApp({ db, run = async (f) => f(), docs, site, demo = false, tiles, dpoKeys = {}, sms = {}, whatsapp = {}, identify = null, authConfig = null, strictOffice = false, https = site.startsWith('https:') }) {
  const wa = createWhatsApp(whatsapp), core = createCore({ db, randomBytes, hash, verify, site, strictOffice, senders: [wa.ready && 'whatsapp', sms.url && 'sms'].filter(Boolean) }), dpo = createDpo({ ...dpoKeys, site });
  const hits = new Map(); // simple limit: n requests per window for each key
  function limit(key, n, ms) { const t = Date.now(), h = hits.get(key); if (!h || h.end < t) return void hits.set(key, { c: 1, end: t + ms }); if (++h.c > n) throw new BesError('Too many tries. Please wait a few minutes.', 429); }

  const knownKeys = new Map(), cookieOf = (req) => /(?:^|;\s*)__session=([\w-]+)/.exec(req.headers.cookie || '')?.[1]; // Firebase Hosting passes on only a cookie with this name
  async function actorOf(req) {
    const dev = req.headers['x-device'], key = req.headers['x-key'];
    if (dev && key) { const d = db.get('devices', String(dev)); const fast = sha(dev + key); if (!d || (knownKeys.get(fast) !== d.key && !(await verify(String(key), d.key)))) throw new BesError('Device not known.', 401); knownKeys.set(fast, d.key); return { role: 'device', id: d.id, name: d.name }; }
    const c = cookieOf(req), s = c && db.get('sessions', sha(c)); if (!s || s.end <= Date.now()) return { role: 'public' };
    if (s.kind === 'customer') { const p = db.get('customers', s.userId); return p ? { id: p.id, role: 'customer', name: p.name || p.email, session: s.id } : { role: 'public' }; }
    const u = db.get('users', s.userId); return u ? { id: u.id, role: u.role, name: u.name, ownerId: u.ownerId, session: s.id, renew: ['owner', 'driver'].includes(u.role) && s.end - Date.now() < 11 * HOUR } : { role: 'public' };
  }
  const cookie = (v, age) => `__session=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${https ? '; Secure' : ''}`;
  async function open(res, u, kind) { const hours = kind === 'customer' ? 30 * 24 : u.role === 'admin' ? 8 : 12, t = randomBytes(32).toString('base64url'); await run(() => db.put('sessions', { id: sha(t), userId: u.id, kind, end: Date.now() + hours * HOUR })); res.setHeader('Set-Cookie', cookie(t, hours * 3600)); return { name: u.name || u.email, role: kind === 'customer' ? 'customer' : u.role }; }
  async function who(token) { if (!identify) throw new BesError('Email sign-in is not set up here.', 404); const p = await identify(String(token || '')).catch(() => null); if (!p?.email || !p.verified) throw new BesError('We could not confirm your email. Please try again.', 401); return { uid: p.uid, email: p.email.toLowerCase(), name: p.name || '' }; }

  // ---------- DPO: money counts only after DPO itself confirms the amount ----------
  async function checkDpo(b) {
    if (!b?.dpoToken) return; const r = await dpo.verify(b.dpoToken);
    if (r.paid && r.currency === 'NAD' && r.amount > 0) await run(() => core.takePayment({ code: b.code, amount: r.amount, method: 'dpo', extId: 'dpo:' + b.dpoToken, note: r.approval }));
  }
  const find = (token) => { try { return ['bookings', core.bookingByToken(token)]; } catch { return ['parcels', core.parcelByToken(token)]; } }; // a ticket or a parcel
  const show = (t, token) => core.call(t === 'bookings' ? 'booking' : 'parcel', { token });

  const EXTRA = { // requests that need the network, files or the session
    async docPut(g, a) {
      if (!['owner', 'applicant', 'admin'].includes(a.role)) throw new BesError('Please sign in.', 401); const b = Buffer.from(String(g.data || ''), 'base64'), type = fileType(b); if (!type) throw new BesError('Use a JPG, PNG or PDF file.'); if (b.length > 3e6) throw new BesError('This file is too big. The limit is 3 MB.');
      const name = randomBytes(18).toString('hex'); await docs.put(name, b, type); try { return await run(() => core.saveDoc(g, { name, type, size: b.length }, a)); } catch (e) { await docs.del(name).catch(() => {}); throw e; }
    },
    async docFile({ id }, a) { const d = await run(() => db.tx(() => core.docFor(id, a))), b = await docs.get(d.file).catch(() => null); if (b) return { type: d.type, data: b.toString('base64') }; if (demo) return exampleDoc(d); throw new BesError('The file is missing.', 404); },
    async ping() { return { demo, dpo: dpo.ready, now: Date.now(), tiles, auth: identify ? authConfig : null, strictOffice }; },
    async meta(g, a) { const m = await core.call('meta', g, a); m.methods = { ...m.methods, dpo: m.methods.dpo && (dpo.ready || demo) }; return m; },
    async login(g, a, req, res) { limit('in:' + req.ip, 20, 15 * 60e3); limit('ph:' + cleanPhone(g.phone), 6, 15 * 60e3); return open(res, await core.login(g), 'user'); },
    async loginEmail({ token, as }, a, req, res) { limit('in:' + req.ip, 30, 15 * 60e3); const p = await who(token); return as === 'staff' ? open(res, core.loginEmail(p.email), 'user') : open(res, await run(() => core.customer(p)), 'customer'); },
    async linkEmail({ token }, a) { if (!['owner', 'applicant', 'driver', 'agent', 'admin'].includes(a.role)) throw new BesError('Please sign in.', 401); const p = await who(token); await run(() => core.linkEmail(a.id, p.email)); return { email: p.email }; },
    async logout(g, a, req, res) { if (a.session) await run(() => db.del('sessions', a.session)); res.setHeader('Set-Cookie', cookie('', 0)); return { ok: true }; },
    async me(g, a) { if (a.role === 'public') return null; const c = a.role === 'customer' && db.get('customers', a.id); return { name: a.name, role: a.role, login: a.role === 'customer' ? '' : db.get('users', a.id)?.login || '', ...(c ? { full: c.name, phone: c.phone } : {}) }; },
    async changePin(g, a) { const u = db.get('users', a.id || '') || (() => { throw new BesError('Please sign in.', 401); })(); limit('pin:' + u.id, 5, 15 * 60e3); if (!(await verify(String(g.old), u.pin))) throw new BesError('Your old PIN is not right.'); if (!/^\d{6}$/.test(String(g.pin))) throw new BesError('The new PIN must be 6 digits.'); const h = await hash(String(g.pin)); await run(() => db.tx(() => { db.put('users', { ...db.get('users', u.id), pin: h }); db.list('sessions', (s) => s.userId === u.id && s.id !== a.session).forEach((s) => db.del('sessions', s.id)); })); return { ok: true }; },
    async payStart({ token }) {
      let [t, b] = find(token); if (t === 'bookings' ? b.status !== 'held' || !core.isLive(b) : b.status !== 'logged' || b.paid || !core.parcelLive(b)) throw new BesError('This can no longer be paid. Please start again.');
      if (demo) return { demo: true }; if (!dpo.ready) throw new BesError('Card payment is not available now. Choose another way to pay.');
      if (!b.dpoToken) { const k = await dpo.create(b, Math.max(5, Math.ceil(((b.holdUntil || 0) - Date.now()) / 60e3))); b = await run(() => db.tx(() => { const x = db.get(t, b.id); x.dpoToken = k; db.put(t, x); return x; })); }
      return { url: dpo.page(b.dpoToken) };
    },
    async payCheck({ token }) { const [t, b] = find(token); await checkDpo(b); return show(t, token); },
    async demoPay({ token }) { if (!demo) throw new BesError('Not available.', 404); const [t, b] = find(token); await run(() => core.takePayment({ code: b.code, amount: b.total, method: b.method, extId: 'demo:' + b.id })); return show(t, token); },
  };

  const READ = new Set(['ping', 'meta', 'live', 'trip', 'follow', 'booking', 'me', 'parcel', 'parcelInfo', 'parcelBuses', 'search', 'quote', 'home', 'account', 'desk', 'deskFind', 'application']); // these never change data
  const LOOK = new Set(['ping', 'meta', 'live', 'trip', 'follow', 'booking', 'me', 'parcel', 'parcelInfo', 'account']);
  const LIMITS = { apply: [20, HOUR], docPut: [80, 600e3], find: [10, 60e3], parcelFind: [10, 60e3], book: [12, 60e3], parcelLog: [12, 60e3], watch: [6, 60e3], payStart: [12, 60e3], payCheck: [30, 60e3], parcelGive: [30, 60e3] };
  async function bodyOf(req, most) { if (req.rawBody) { if (req.rawBody.length > most) throw new BesError('Too much data.', 413); return req.rawBody.toString('utf8'); } const l = []; let n = 0; for await (const c of req) { l.push(c); if ((n += c.length) > most) throw new BesError('Too much data.', 413); } return Buffer.concat(l).toString('utf8'); }
  async function api(action, req, res) {
    if (req.method !== 'POST' || !String(req.headers['content-type']).startsWith('application/json')) throw new BesError('Use POST with JSON.', 405);
    const actor = await actorOf(req); if (LOOK.has(action)) limit('read:' + req.ip, 20000, 60e3); else limit('all:' + (actor.role === 'public' ? req.ip : actor.id), 600, 60e3); // thousands of phones can share one address on a cellphone network
    if (actor.renew) { const c = cookieOf(req); await run(() => db.put('sessions', { ...db.get('sessions', actor.session), end: Date.now() + 12 * HOUR })); res.setHeader('Set-Cookie', cookie(c, 12 * 3600)); } // a driver on a long trip stays signed in
    if (Object.hasOwn(LIMITS, action)) limit(action + ':' + (actor.role === 'device' ? actor.id : req.ip), ...LIMITS[action]);
    const body = await bodyOf(req, action === 'docPut' && actor.role !== 'public' ? 4.3e6 : 3e5);
    let args; try { args = JSON.parse(body || '{}'); } catch { throw new BesError('Bad JSON.'); } if (!args || typeof args !== 'object') throw new BesError('Bad request.');
    if (['book', 'method', 'parcelLog', 'parcelMethod'].includes(action) && args.method === 'dpo' && !dpo.ready && !demo) throw new BesError('Card payment is not available now. Choose another way to pay.');
    if (Object.hasOwn(EXTRA, action)) return EXTRA[action](args, actor, req, res); if (READ.has(action)) return core.call(action, args, actor);
    const out = await run(() => core.call(action, args, actor)); await Promise.race([sendMessages(), new Promise((r) => setTimeout(r, 4000).unref())]).catch((e) => console.error('Messages:', e.message)); return out;
  }
  async function handle(req, res, path) { // true when the request was for the API
    if (path !== '/pay/return' && !path.startsWith('/api/')) return false;
    try {
      if (path === '/pay/return') { // DPO sends the passenger back here; the address itself proves nothing
        limit('ret:' + req.ip, 30, 60e3); const q = new URL(req.url, 'http://x').searchParams, t = q.get('TransID') || q.get('TransactionToken'), b = t && db.list('bookings', (x) => x.dpoToken === t)[0], p = t && !b && db.list('parcels', (x) => x.dpoToken === t)[0];
        if (b || p) await checkDpo(b || p).catch((e) => console.error('DPO check failed:', e.message)); res.writeHead(303, { Location: b ? `/index.html#/ticket/${b.token}` : p ? `/parcel.html#/p/${p.token}` : '/index.html#/find', 'Cache-Control': 'private, no-store' }); res.end(); return true;
      }
      if (path === '/api/whatsapp') { // Meta calls this address: once to check it, then with news about messages
        limit('wa:' + req.ip, 3000, 60e3); if (req.method === 'GET') { const h = wa.hello(new URL(req.url, 'http://x').searchParams); res.writeHead(h === null ? 403 : 200, { 'Content-Type': 'text/plain', 'Cache-Control': 'private, no-store' }); res.end(h ?? ''); return true; }
        const got = wa.read(await bodyOf(req, 3e6), req.headers['x-hub-signature-256']); if (!got) throw new BesError('Not allowed.', 403); await hear(got); res.writeHead(200); res.end(); return true;
      }
      const out = await api(path.slice(5), req, res); res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }); res.end(JSON.stringify(out ?? null));
    } catch (e) { fail(res, e, path); }
    return true;
  }
  function fail(res, e, path) { const known = e instanceof BesError; if (!known) console.error(new Date().toISOString(), path, e); if (!res.headersSent) res.writeHead(known ? e.status : 500, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }); res.end(JSON.stringify({ error: known ? e.message : 'Something went wrong. Please try again.' })); }

  // ---------- background work ----------
  let busy = false; // WhatsApp first, then SMS. What cannot go by itself waits in Office > Messages
  const bySms = (m) => fetch(sms.url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(sms.auth ? { Authorization: sms.auth } : {}) }, body: JSON.stringify({ to: m.phone, text: m.body }), signal: AbortSignal.timeout(15e3) }).then((r) => r.ok ? { ok: true } : { ok: false, later: true, why: `The SMS company answered ${r.status}` }, () => ({ ok: false, later: true, why: 'The SMS company did not answer' })); // sms.url gets {"to","text"} as JSON; adapt here to your provider
  const useWa = (m) => wa.ready && !m.noWa && !secret(m);
  const failed = (m, why) => sms.url ? { status: 'queued', noWa: true, tries: 0, next: 0, why } : { status: 'failed', why }; // WhatsApp could not: try SMS. No SMS: a person must act
  async function sendMessages() {
    if (busy || !wa.ready && !sms.url) return; busy = true;
    try {
      const t = Date.now(), list = db.list('messages', (x) => x.status === 'queued' && (x.next || 0) <= t && (!x.until || x.until > t) && (useWa(x) || sms.url)).sort(byNeed).slice(0, 25); if (!list.length) return;
      const got = await Promise.all(list.map((m) => useWa(m) ? wa.send(m) : bySms(m)));
      await run(() => db.tx(() => list.forEach((old, i) => {
        const r = got[i], m = db.get('messages', old.id), w = useWa(old), tries = (old.tries || 0) + 1; if (!m) return; if (r.ok) return void db.put('messages', { ...m, status: 'sent', via: w ? 'whatsapp' : 'sms', sentAt: Date.now(), tries, why: '', ...(r.id ? { waId: r.id } : {}) });
        if (m.status !== 'queued') return; db.put('messages', { ...m, tries, why: r.why, ...(r.later && tries < 5 ? { next: Date.now() + tries * 20e3 } : w ? failed(m, r.why) : { status: 'failed' }) });
      })));
    } finally { busy = false; }
  }
  async function hear({ news, words }) {
    const RANK = { sent: 0, delivered: 1, read: 2 }, all = news.map((s) => [s, db.list('messages', (m) => m.waId === s.id)[0]]);
    if (all.some(([s, m]) => !m && Date.now() - s.t < 2 * 60e3)) throw new BesError('Not saved yet. Please send again.', 503); // Meta was faster than our own saving; it tries again
    await run(() => db.tx(() => {
      for (const [s, x] of all) { const m = x && db.get('messages', x.id); if (!m || m.status !== 'sent') continue; if (s.status === 'failed') db.put('messages', { ...m, ...failed(m, s.why || 'WhatsApp could not deliver it') }); else if ((RANK[s.status] ?? -1) > (RANK[m.got] ?? -1)) db.put('messages', { ...m, got: s.status }); }
      for (const w of words) if (['stop', 'unsubscribe'].includes(w.text)) db.put('stops', { id: w.phone, t: Date.now() }); else if (w.text === 'start') db.del('stops', w.phone);
    }));
  }
  async function sweepDpo() { // payments where the passenger closed the page before coming back
    if (!dpo.ready) return; const t = Date.now(); for (const n of ['bookings', 'parcels']) for (const b of db.list(n, (x) => x.dpoToken && ['held', 'logged', 'expired', 'cancelled'].includes(x.status) && !x.paid && t - x.t < 6 * HOUR)) await checkDpo(b).catch((e) => console.error('DPO check failed:', e.message)); }
  const sweep = () => { const t = Date.now(); for (const [k, h] of hits) if (h.end < t) hits.delete(k); const old = db.list('sessions', (s) => s.end < t); return old.length ? run(() => db.tx(() => old.forEach((s) => db.del('sessions', s.id)))) : null; };
  return { core, handle, fail, dpo, tick: () => run(() => core.tick()), sendMessages, sweepDpo, sweep };
}
