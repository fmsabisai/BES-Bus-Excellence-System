// Small table store. A change either finishes completely or leaves nothing behind.
// save(changes) is called once per finished change with [[table, id, row or null], ...].
export function createStore({ load = () => ({}), save = () => {} } = {}) {
  const T = new Map(); let j = null; // j: changes of the running transaction
  const table = (t) => T.get(t) ?? T.set(t, new Map()).get(t);
  const reload = () => { T.clear(); for (const [t, rows] of Object.entries(load())) T.set(t, new Map(Object.entries(rows))); };
  reload();
  const key = (t, i) => t + '\n' + i, copy = (r) => r && structuredClone(r);
  const db = {
    reload,
    names: () => [...T.keys()],
    get: (t, i) => { const k = key(t, i); return copy(j?.has(k) ? j.get(k)[2] : table(t).get(i)); },
    put: (t, r) => { if (!r?.id) throw new Error('row needs an id'); if (!j) return db.tx(() => db.put(t, r)); j.set(key(t, r.id), [t, r.id, copy(r)]); return r; },
    del: (t, i) => { if (!j) return db.tx(() => db.del(t, i)); j.set(key(t, i), [t, i, null]); },
    list: (t, f) => {
      const out = []; for (const [i, r] of table(t)) if (!j?.has(key(t, i)) && (!f || f(r))) out.push(copy(r));
      if (j) for (const [tt, , r] of j.values()) if (tt === t && r && (!f || f(r))) out.push(copy(r)); return out;
    },
    tx: (f) => {
      if (j) return f(); j = new Map();
      try { const v = f(); const c = [...j.values()]; if (c.length) { save(c); for (const [t, i, r] of c) r ? table(t).set(i, r) : table(t).delete(i); } return v; } finally { j = null; }
    },
    dump: () => Object.fromEntries([...T].map(([t, m]) => [t, Object.fromEntries(m)])),
  };
  return db;
}
