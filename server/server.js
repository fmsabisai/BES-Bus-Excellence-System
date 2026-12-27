// BES on your own computer or VPS: web pages, the API (app.js), a SQLite database and backups. Needs Node 24 or newer.
// For Firebase see functions/index.js.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, readdir, unlink, stat } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BesError } from '../web/core/bes.js';
import { createStore } from '../web/core/store.js';
import { seed, step } from '../web/core/demo.js';
import { createApp, hash } from './app.js';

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

// ---------- documents: kept outside the web folder, given only to their owner and the office ----------
const DOCS = join(DATA, 'docs'), memory = new Map(); mkdirSync(DOCS, { recursive: true, mode: 0o700 });
const docs = DEMO ? { async put(n, b) { memory.set(n, b); if (memory.size > 40) memory.delete(memory.keys().next().value); }, async get(n) { return memory.get(n); }, async del(n) { memory.delete(n); } }
  : { put: (n, b) => writeFile(join(DOCS, n), b, { mode: 0o600 }), get: (n) => readFile(join(DOCS, n)), del: (n) => unlink(join(DOCS, n)) };
async function sweepDocs() { if (DEMO) return; const used = new Set(db.list('docs').map((d) => d.file)); for (const f of await readdir(DOCS)) if (!used.has(f) && Date.now() - (await stat(join(DOCS, f))).mtimeMs > 3600e3) await unlink(join(DOCS, f)); }

// ---------- email and Google sign-in: also works on a VPS. Set BES_AUTH to the Firebase web settings (JSON) and run: npm install firebase-admin ----------
const AUTH = E.BES_AUTH ? JSON.parse(E.BES_AUTH) : null; let identify = null;
if (AUTH && !DEMO) { const [{ initializeApp }, { getAuth }] = await Promise.all([import('firebase-admin/app'), import('firebase-admin/auth')]), auth = getAuth(initializeApp({ projectId: AUTH.projectId })); identify = async (t) => { const p = await auth.verifyIdToken(t); return { uid: p.uid, email: p.email, verified: p.email_verified, name: p.name }; }; }

const app = createApp({ db, docs, site: SITE, demo: DEMO, tiles: TILES, dpoKeys: { token: E.DPO_COMPANY_TOKEN, service: E.DPO_SERVICE_TYPE, url: E.DPO_URL }, sms: { url: E.SMS_URL, auth: E.SMS_AUTH }, whatsapp: { token: E.WA_TOKEN, phone: E.WA_PHONE_ID, secret: E.WA_APP_SECRET, verify: E.WA_VERIFY, lang: E.WA_LANG || undefined, url: E.WA_URL || undefined }, identify, authConfig: AUTH, strictOffice: E.BES_OFFICE_EMAIL_ONLY === '1' }), { core } = app;

// ---------- web pages ----------
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.apk': 'application/vnd.android.package-archive' };
const FB = AUTH ? { script: ' https://apis.google.com', frame: `frame-src https://${AUTH.authDomain}; `, connect: "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; " } : { script: '', frame: '', connect: '' };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'geolocation=(self), camera=(self)', 'Content-Security-Policy': `default-src 'self'; script-src 'self'${FB.script}; ${FB.frame}${FB.connect}style-src 'self' 'unsafe-inline'; img-src 'self' data: ${TILE_HOST}; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`, ...(HTTPS ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); req.ip = (E.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
  for (const [k, v] of Object.entries(HEAD)) res.setHeader(k, v); if (await app.handle(req, res, url.pathname)) return;
  try {
    if (!['GET', 'HEAD'].includes(req.method)) throw new BesError('Not allowed.', 405);
    let p; try { p = normalize(decodeURIComponent(url.pathname)); } catch { throw new BesError('Not found.', 404); } const f = join(WEB, p.endsWith(sep) || p === '/' ? p + 'index.html' : p); if (!f.startsWith(WEB + sep)) throw new BesError('Not found.', 404);
    const data = await readFile(f).catch(() => { throw new BesError('Page not found.', 404); }); res.writeHead(200, { 'Content-Type': TYPE[extname(f)] || 'application/octet-stream', 'Cache-Control': p.includes('vendor') ? 'public, max-age=604800' : 'no-cache' }); res.end(req.method === 'HEAD' ? undefined : data);
  } catch (e) { app.fail(res, e, url.pathname); }
});

async function backup() { if (DEMO) return; const dir = join(DATA, 'backups'); await mkdir(dir, { recursive: true }); const f = join(dir, `bes-${new Date().toISOString().slice(0, 10)}.db`); await unlink(f).catch(() => {}); sql.prepare('VACUUM INTO ?').run(f); for (const old of (await readdir(dir)).filter((x) => x.endsWith('.db')).sort().slice(0, -14)) await unlink(join(dir, old)); }
const every = (ms, f) => setInterval(() => Promise.resolve().then(f).catch((e) => console.error(e)), ms).unref();

const add = process.argv.indexOf('--add-admin'), load = process.argv.indexOf('--import');
if (add > 0) {
  const [n, phone, email] = process.argv.slice(add + 1), pin = String(100000 + randomBytes(4).readUInt32BE() % 900000), first = !db.list('users').length;
  await core.call('addUser', { role: 'admin', name: n, phone, pin, email }, { role: 'admin', name: 'Setup' }).then(() => { if (first && !db.get('config', 'main')) db.put('config', { ...core.config(), id: 'main', open: false, parcelsOn: false }); console.log(`Office account ready. Number: ${phone}  PIN: ${pin}\nSign in and change the PIN.${first ? '\nBookings are closed until you open them under Office > Opening.' : ''}`); }, (e) => { console.error(e.message); process.exitCode = 1; });
} else if (load > 0) { // moves the data from Firebase to this machine: see tools/export.mjs
  const file = process.argv[load + 1], all = JSON.parse(await readFile(file, 'utf8')); if (db.names().length) { console.error('This database is not empty. Nothing was changed.'); process.exitCode = 1; } else { db.tx(() => { for (const [t, rows] of Object.entries(all.tables)) for (const r of rows) db.put(t, r); }); for (const [n, b] of Object.entries(all.files || {})) await writeFile(join(DOCS, n), Buffer.from(b, 'base64'), { mode: 0o600 }); console.log(Object.entries(all.tables).map(([t, r]) => `${t}: ${r.length}`).join('\n')); }
} else {
  if (DEMO) await seed(db, { now: Date.now, randomBytes, hash });
  every(5e3, () => DEMO ? step(core, db, Date.now()) : app.tick()); every(4e3, app.sendMessages); every(60e3, app.sweepDpo); every(24 * 3600e3, backup); every(3600e3, sweepDocs); every(60e3, app.sweep); if (!DEMO) await backup();
  server.listen(PORT, () => console.log(`BES ${DEMO ? 'demo ' : ''}is running at ${SITE}${app.dpo.ready ? '' : '  (DPO not set up)'}${E.WA_TOKEN || E.SMS_URL ? '' : '  (messages are sent by hand from the office page)'}`));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(); sql.close(); process.exit(0); });
}
