// Runs in Belgium: Firebase Hosting and the scheduler cannot reach a function in Johannesburg. The data itself is kept in Johannesburg.
// BES on Firebase: one function for the API, one clock. The rules and the API are the same files as on a VPS (copied to ./lib by tools/pack.mjs).
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { createApp } from './lib/server/app.js';
import { createFirestoreStore } from './lib/server/firestore.js';

const E = process.env, KEYS = defineSecret('BES_KEYS'), REGION = 'europe-west1', LOCAL = E.FUNCTIONS_EMULATOR === 'true';
const AUTH = JSON.parse(E.BES_AUTH || '{}'), SITE = (E.BES_SITE || 'http://localhost:5000').replace(/\/?$/, '/');
initializeApp({ storageBucket: E.BES_BUCKET || `${AUTH.projectId}.firebasestorage.app` });

let app; // made once, at the first request
async function start() {
  const fs = getFirestore(); fs.settings({ ignoreUndefinedProperties: true }); const store = createFirestoreStore(fs), bucket = () => getStorage().bucket(), k = JSON.parse(KEYS.value() || '{}'); // keys: { clock, dpoToken, dpoService, smsUrl, smsAuth, waToken, waPhone, waSecret, waVerify }
  const docs = { put: (n, b, type) => bucket().file('docs/' + n).save(b, { contentType: type, resumable: false }), get: async (n) => (await bucket().file('docs/' + n).download())[0], del: (n) => bucket().file('docs/' + n).delete() };
  const identify = async (t) => { const p = await getAuth().verifyIdToken(t); return { uid: p.uid, email: p.email, verified: p.email_verified, name: p.name }; };
  const a = createApp({ db: store.db, run: store.run, docs, site: SITE, https: !LOCAL, tiles: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', credit: '&copy; OpenStreetMap contributors' }, dpoKeys: { token: k.dpoToken, service: k.dpoService }, sms: { url: k.smsUrl, auth: k.smsAuth }, whatsapp: { token: k.waToken, phone: k.waPhone, secret: k.waSecret, verify: k.waVerify }, identify, authConfig: AUTH, strictOffice: true });
  await store.fresh(); if (E.BES_ADMIN_EMAIL && !store.db.list('users', (u) => u.role === 'admin').length) await store.run(() => a.core.firstAdmin(E.BES_ADMIN_NAME || 'Office', E.BES_ADMIN_EMAIL));
  return { ...a, store, clockKey: k.clock };
}
const ready = () => app ??= start().catch((e) => { app = null; throw e; });

export const api = onRequest({ region: REGION, memory: '512MiB', cpu: 1, concurrency: 80, maxInstances: 1, timeoutSeconds: 60, secrets: [KEYS], invoker: 'public' }, async (req, res) => {
  try {
    const a = await ready(); await a.store.fresh(); req.ip2 = String(req.headers['fastly-client-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'; Object.defineProperty(req, 'ip', { value: req.ip2, configurable: true });
    if (req.path === '/api/clock') { if (!a.clockKey || req.headers['x-clock'] !== a.clockKey) { res.status(404).json({ error: 'Not found.' }); return; } await a.tick(); await a.sendMessages(); await a.sweepDpo(); await a.sweep(); res.json({ ok: true }); return; }
    if (!(await a.handle(req, res, req.path))) res.status(404).json({ error: 'Not found.' });
  } catch (e) { console.error(e); if (!res.headersSent) res.status(503).json({ error: 'BES is not available now. Please try again soon.' }); }
});
// Every minute: end unpaid holds, tell family after an alarm, send waiting messages, look for finished card payments.
export const clock = onSchedule({ schedule: 'every 1 minutes', region: REGION, memory: '256MiB', timeoutSeconds: 55, retryCount: 0, secrets: [KEYS] }, async () => {
  const r = await fetch(SITE + 'api/clock', { method: 'POST', headers: { 'x-clock': JSON.parse(KEYS.value()).clock, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(50e3) }); if (!r.ok) throw new Error('Clock got ' + r.status);
});
