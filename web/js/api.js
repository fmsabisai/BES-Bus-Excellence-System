// Talks to the BES server. Where there is no server (GitHub Pages), it runs the same rules in this browser with example data.
let mode = null, core, db, stepDemo, seedDemo, exampleDoc;
const KEY = 'bes-demo-5', rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
const skip = () => Number(localStorage.getItem('bes-skip') || 0);
export const now = () => Date.now() + (mode?.local ? skip() : mode?.shift || 0);

async function post(action, args) {
  let r; try { r = await fetch(new URL('../api/' + action, import.meta.url), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) }); } catch { throw Object.assign(new Error('No connection. Check your internet and try again.'), { status: 0 }); }
  const j = await r.json().catch(() => null); if (!r.ok) throw Object.assign(new Error(j?.error || 'Something went wrong. Please try again.'), { status: r.status }); return j;
}

export async function start() {
  if (mode) return mode;
  let p = null; try { const r = await fetch(new URL('../api/ping', import.meta.url), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); if (r.ok && (r.headers.get('content-type') || '').includes('json')) p = await r.json(); else if (r.status >= 500 && r.status !== 501) throw new Error('down'); } catch (e) { if (e.message === 'down') throw new Error('BES is not available now. Please try again soon.'); }
  if (p) return mode = { local: false, demo: p.demo, tiles: p.tiles, auth: p.auth, strict: p.strictOffice, shift: p.now ? p.now - Date.now() : 0 }; // shift: the server's clock is the right one
  if (!location.hostname.endsWith('.github.io') && !['localhost', '127.0.0.1'].includes(location.hostname)) throw new Error('No connection to BES. Check your internet and try again.');
  mode = { local: true, demo: true };
  const [a, b, c] = await Promise.all([import('../core/bes.js'), import('../core/store.js'), import('../core/demo.js')]);
  const save = () => { const d = db.dump(), m = Object.entries(d.messages || {}); if (m.length > 300) d.messages = Object.fromEntries(m.sort((x, y) => y[1].t - x[1].t).slice(0, 300)); try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage full or blocked: the demo still works in this tab */ } };
  db = b.createStore({ load: () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, save: () => queueMicrotask(save) });
  core = a.createCore({ db, now, randomBytes: rnd, site: new URL('../', import.meta.url).href }); stepDemo = c.step; seedDemo = c.seed; exampleDoc = c.exampleDoc;
  const made = db.get('config', 'main')?.demo; if (!made || now() - made > 20 * 3600e3 || now() < made) await reset();
  stepDemo(core, db, now()); addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) db.reload(); });
  setInterval(() => stepDemo(core, db, now()), 5000); return mode;
}
export async function reset() { localStorage.removeItem(KEY); localStorage.removeItem('bes-skip'); db.reload(); await seedDemo(db, { now, randomBytes: rnd }); }
export function skipTime(min) { for (let i = 0; i < min; i += 2) { localStorage.setItem('bes-skip', skip() + 2 * 60e3); stepDemo(core, db, now()); } }
export const tiles = () => mode?.tiles || { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', credit: '&copy; OpenStreetMap contributors' };
export const demo = () => mode?.demo, local = () => mode?.local, mail = () => mode?.local ? {} : mode?.auth || null, strict = () => !!mode?.strict; // mail: settings for sign-in with email or Google

// Uploaded example documents stay in this browser (IndexedDB).
const files = (how, f) => new Promise((ok, bad) => { const q = indexedDB.open('bes-files', 1); q.onupgradeneeded = () => q.result.createObjectStore('f'); q.onerror = () => bad(new Error('This browser does not keep files.')); q.onsuccess = () => { const r = f(q.result.transaction('f', how).objectStore('f')); r.onsuccess = () => ok(r.result); r.onerror = () => bad(new Error('The file could not be saved.')); }; });
const kindOf = (b64) => b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('iVBORw0KGgo') ? 'image/png' : b64.startsWith('JVBERi0') ? 'application/pdf' : null;
export async function call(action, args = {}) {
  await start(); if (!mode.local) return post(action, args);
  const id = sessionStorage.getItem('bes-user'), u = id && db.get('users', id), c = id && !u && db.get('customers', id), actor = u ? { id: u.id, role: u.role, name: u.name, ownerId: u.ownerId } : c ? { id: c.id, role: 'customer', name: c.name || c.email } : { role: 'public' };
  const find = (t) => { try { return ['booking', core.bookingByToken(t)]; } catch { return ['parcel', core.parcelByToken(t)]; } }, paid = (g) => { const [k, b] = find(g.token); core.takePayment({ code: b.code, amount: b.total, method: b.method, extId: 'demo:' + b.id }); return core.call(k, g); };
  const enter = (x, role = x.role) => { sessionStorage.setItem('bes-user', x.id); return { name: x.name || x.email, role }; };
  const extra = { docPut: async () => { const type = kindOf(args.data || ''); if (!type) throw new Error('Use a JPG, PNG or PDF file.'); const name = 'f' + Date.now() + Math.random(); await files('readwrite', (s) => s.put(args.data, name)); return core.saveDoc(args, { name, type, size: args.data.length * .75 }, actor); }, docFile: async () => { const d = db.tx(() => core.docFor(args.id, actor)), data = await files('readonly', (s) => s.get(d.file || '-')).catch(() => null); return data ? { type: d.type, data } : exampleDoc(d); }, me: () => u ? { name: u.name, role: u.role, login: u.login || '' } : c ? { name: actor.name, role: 'customer', login: '', full: c.name, phone: c.phone } : null, login: async () => enter(await core.login(args)), loginEmail: () => args.as === 'staff' ? enter(core.loginEmail(args.email)) : enter(core.customer({ uid: 'demo:' + args.email, email: args.email }), 'customer'), linkEmail: () => core.linkEmail(u.id, args.email) && { email: args.email }, logout: () => { sessionStorage.removeItem('bes-user'); return { ok: true }; }, payStart: () => ({ demo: true }), demoPay: () => paid(args), payCheck: () => core.call(find(args.token)[0], args), changePin: () => { throw new Error('The PIN cannot be changed in the example.'); } };
  return structuredClone(await (extra[action] ? extra[action]() : core.call(action, args, actor)));
}
