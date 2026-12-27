// Keeps the BES rows in Firestore. The rows are also in memory, because the rules in web/core look at many of them at once.
// Two servers can run for a short time (for example while a new version starts). To stay correct, every change is saved in one
// Firestore transaction that also checks and raises a counter, sys/rev. If another server was faster, we load again and redo the change.
import { createStore } from '../web/core/store.js';
import { BesError } from '../web/core/bes.js';

export const TABLES = ['bookings', 'buses', 'config', 'customers', 'devices', 'docs', 'drivers', 'gifts', 'handins', 'incidents', 'log', 'messages', 'parcels', 'payments', 'payouts', 'points', 'refunds', 'sessions', 'stops', 'trips', 'users', 'watches'];
const FRESH = 3000; // ms: after this long we look at the counter again
class Stale extends Error {}

export function createFirestoreStore(fs) {
  let data = {}, rev = -1, seen = 0, inside = false, changes = [], busy = false; const queue = [], sys = fs.doc('sys/rev');
  const db = createStore({ load: () => data, save: (c) => { if (!inside) throw new Error('A change outside run() would be lost'); changes.push(...c); } });
  async function load() {
    for (let k = 0; k < 5; k++) { const before = (await sys.get()).data()?.rev ?? 0, all = await Promise.all(TABLES.map((t) => fs.collection(t).get())), after = (await sys.get()).data()?.rev ?? 0; if (before !== after) continue; // someone saved while we were reading
      data = Object.fromEntries(TABLES.map((t, i) => [t, Object.fromEntries(all[i].docs.map((d) => [d.id, d.data()]))])); db.reload(); data = {}; rev = after; seen = Date.now(); return; }
    throw new BesError('BES is busy. Please try again.', 503);
  }
  async function save(list, mark) {
    const last = new Map(); for (const [t, i, r] of list) { if (!TABLES.includes(t)) throw new Error('Unknown table ' + t); last.set(t + '/' + i, r); }
    await fs.runTransaction(async (tx) => { const s = (await tx.get(sys)).data() || { rev: 0 }; if (s.mark === mark) return; // our own save had worked, only its answer was lost
      if (s.rev !== rev) throw new Stale(); for (const [path, r] of last) r ? tx.set(fs.doc(path), JSON.parse(JSON.stringify(r))) : tx.delete(fs.doc(path)); tx.set(sys, { rev: rev + 1, mark, t: Date.now() }); });
    rev++; seen = Date.now();
  }
  async function pump() { // one group of changes at a time; changes that wait are saved together
    if (busy) return; busy = true;
    while (queue.length) {
      const jobs = queue.splice(0, 40); let out;
      try {
        for (let k = 0; ; k++) {
          if (rev < 0 || Date.now() - seen > FRESH && ((await sys.get()).data()?.rev ?? 0) !== rev) await load(); seen = Date.now();
          out = []; changes = []; inside = true; try { for (const j of jobs) out.push(await Promise.resolve().then(j.f).then((v) => [true, v], (e) => [false, e])); } finally { inside = false; }
          if (!changes.length) break; const list = changes; changes = [];
          try { await save(list, `${Date.now()}-${Math.random()}`); break; } catch (e) { rev = -1; if (!(e instanceof Stale) || k > 9) throw e; await new Promise((r) => setTimeout(r, Math.random() * 60 * (k + 1))); } // memory has changes that were not saved: load again
        }
        jobs.forEach((j, i) => out[i][0] ? j.ok(out[i][1]) : j.bad(out[i][1]));
      } catch (e) { rev = -1; if (!(e instanceof BesError)) console.error('Firestore:', e); jobs.forEach((j) => j.bad(e instanceof BesError ? e : new BesError('BES could not save this. Please try again.', 503))); }
    }
    busy = false;
  }
  const run = (f) => new Promise((ok, bad) => { queue.push({ f, ok, bad }); pump(); });
  return { db, run, fresh: () => rev >= 0 && Date.now() - seen < FRESH ? null : run(() => null) };
}
