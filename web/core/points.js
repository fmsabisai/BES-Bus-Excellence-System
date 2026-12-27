// Passenger accounts and points.
// Points are a thank-you from BES. They cannot be bought, sold, sent to someone else or changed into cash, and only BES accepts them.
// That keeps them outside "electronic money" in the Payment System Management Act 14 of 2023 (section 1). See docs/money.md.
const DAY = 864e5;
export const POINTS = {
  per: 1000,        // one point for every N$10 paid through BES
  months: 12,       // points end after this many months without a trip or parcel
  rewards: [        // off: cents taken from the price, paid by BES. No off: a gift, collected at a BES desk
    { id: 'r1', title: 'N$20 off a seat', points: 200, off: 2000 },
    { id: 'r2', title: 'N$50 off a seat', points: 500, off: 5000 },
    { id: 'r3', title: 'Free seat, worth up to N$400', points: 4000, off: 40000 },
  ],
};

export function createPoints({ db, now, id, pick, no, text, cents, cleanPhone, log, cfg, need, active }) {
  const rows = (c) => db.list('points', (p) => p.customerId === c).sort((a, b) => b.t - a.t);
  const balance = (c) => rows(c).reduce((s, p) => s + p.n, 0);
  const add = (customerId, n, why, ref = '') => { if (n && db.get('customers', customerId)) db.put('points', { id: id('q'), t: now(), customerId, n, why, ref }); };
  function earn(row, amount) { // after a finished trip or a collected parcel, once
    if (!row.customerId || row.earned !== undefined) return; row.earned = Math.max(0, Math.floor(amount / cfg().points.per)); add(row.customerId, row.earned, 'Earned', row.code);
  }
  function unearn(row, amount) { const n = Math.min(row.earned || 0, Math.floor(amount / cfg().points.per)); if (n) { row.earned -= n; add(row.customerId, -n, 'Money returned', row.code); } }
  function use(customerId, rewardId, total, code) { // returns the discount in cents
    const r = cfg().points.rewards.find((x) => x.id === rewardId && x.off) ?? no('This reward is not available any more.'); if (balance(customerId) < r.points) no('You do not have enough points for this reward.');
    add(customerId, -r.points, r.title, code); return { disc: Math.min(r.off, total), reward: { title: r.title, points: r.points } };
  }
  const take = (row) => add(row.customerId, -row.reward.points, row.reward.title, row.code); // the ticket came back to life after a late payment
  function giveBack(row) { if (row.reward && !row.reward.back) { row.reward.back = true; add(row.customerId, row.reward.points, 'Points returned', row.code); } }

  function customer({ uid, email, name }) { // called by the server after Firebase has confirmed who this is
    return db.tx(() => { const old = db.list('customers', (c) => c.uid === uid)[0], c = old ? { ...old, email, seen: now() } : { id: id('c'), t: now(), seen: now(), uid, email, name: String(name || '').trim().slice(0, 60), phone: '' }; db.put('customers', c); return c; });
  }
  const mine = (t, c) => db.list(t, (x) => x.customerId === c).sort((a, b) => b.t - a.t);
  function account(c) {
    const trips = mine('bookings', c.id).map((b) => { const tr = db.get('trips', b.tripId); return { token: b.token, code: b.code, status: b.status === 'held' && b.holdUntil <= now() ? 'expired' : b.status, from: tr.stops[b.i], to: tr.stops[b.j], t: tr.departedAt || tr.leaveAt || tr.leaveBy, seats: b.seats.length, total: b.total, earned: b.earned || 0 }; });
    return { name: c.name, email: c.email, phone: c.phone, points: balance(c.id), rules: cfg().points, history: rows(c.id).slice(0, 40).map(({ t, n, why, ref }) => ({ t, n, why, ref })), trips: trips.slice(0, 60), trips_done: trips.filter((x) => x.status === 'done').length,
      parcels: mine('parcels', c.id).slice(0, 40).map((p) => ({ token: p.token, code: p.code, status: p.status, from: p.from, to: p.to, t: p.t, toName: p.toName })), gifts: mine('gifts', c.id).map(({ code, title, status, t }) => ({ code, title, status, t })) };
  }
  const me = (a) => need('customers', a.id, 'Account'), ME = ['customer'], OFFICE = ['admin'];
  const actions = {
    account: [ME, (_, a) => account(me(a))],
    accountSave: [ME, ({ name, phone }, a) => { const c = me(a); c.name = text(name, 'your name', 60); c.phone = cleanPhone(phone, false); db.put('customers', c); return account(c); }],
    claim: [ME, ({ token }, a) => { // whoever holds the private link may add the ticket or parcel to their account, until it is finished
      const t = db.list('bookings', (b) => b.token === token)[0] ? 'bookings' : 'parcels', x = db.list(t, (y) => y.token === token)[0] ?? no('Not found.', 404); if (x.customerId === a.id) return { ok: true }; if (x.customerId) no('This is already in another account.');
      if (['done', 'collected', 'cancelled', 'expired', 'noshow', 'refused', 'missed', 'closed'].includes(x.status)) no('This has already ended, so it cannot be added.'); x.customerId = a.id; db.put(t, x); return { ok: true }; }],
    gift: [ME, ({ id: i }, a) => { const c = me(a), r = cfg().points.rewards.find((x) => x.id === i && !x.off) ?? no('This reward is not available any more.'); if (balance(c.id) < r.points) no('You do not have enough points for this reward.'); const code = 'G' + pick(6); add(c.id, -r.points, r.title, code); db.put('gifts', { id: id('g'), t: now(), code, customerId: c.id, name: c.name, title: r.title, points: r.points, status: 'open' }); return account(c); }],
    accountDelete: [ME, (_, a) => { const c = me(a); // the tickets stay for the money records, without a link to the person's account
      if (mine('bookings', c.id).some((b) => ['paid', 'boarded'].includes(b.status) && active.includes(db.get('trips', b.tripId).status))) no('You have a trip that is not finished. Delete your account after it.'); if (mine('parcels', c.id).some((p) => ['logged', 'loaded', 'arrived'].includes(p.status))) no('You have a parcel that is not finished. Delete your account after it.');
      for (const t of ['bookings', 'parcels']) for (const x of mine(t, c.id)) { delete x.customerId; db.put(t, x); } for (const t of ['points', 'gifts']) for (const x of mine(t, c.id)) db.del(t, x.id); for (const s of db.list('sessions', (x) => x.userId === c.id)) db.del('sessions', s.id); db.del('customers', c.id); log({ role: 'passenger' }, 'Deleted own account'); return { ok: true }; }],
    giftGiven: [['admin', 'agent'], ({ code }, a) => { const g = db.list('gifts', (x) => x.code === String(code || '').trim().toUpperCase())[0] ?? no('No reward has that code.', 404); if (g.status !== 'open') no('This reward was already given.'); Object.assign(g, { status: 'given', by: a.name, givenAt: now() }); db.put('gifts', g); log(a, 'Gave reward', { ref: `${g.title}, ${g.code}` }); return g; }],
    pointsFix: [OFFICE, ({ email, n, note }, a) => { const e = String(email || '').trim().toLowerCase(), c = db.list('customers', (x) => x.email === e)[0] ?? no('No passenger account has that email.', 404), k = Math.round(Number(n)); if (!k || Math.abs(k) > 5000) no('Enter between 1 and 5 000 points. Use a minus to take points away.'); if (balance(c.id) + k < 0) no(`This person has only ${balance(c.id)} points.`); note = text(note, 'the reason', 80); add(c.id, k, note); log(a, 'Changed points', { ref: `${c.email}, ${k}`, reason: note }); return { points: balance(c.id) }; }],
  };
  function setRules(g) { // from the office
    const months = Math.round(Number(g.months)), per = cents(g.per, 'the amount for one point'); if (!(per >= 100)) no('One point must stand for at least N$1.'); if (!(months >= 1 && months <= 60)) no('Points must last 1 to 60 months.');
    if (!Array.isArray(g.rewards) || g.rewards.length > 12) no('Use at most 12 rewards.');
    return { per, months, rewards: g.rewards.map((r, i) => { const points = Math.round(Number(r.points)); if (!(points >= 1 && points <= 1e6)) no('Enter the points for each reward.'); return { id: String(r.id || 'r' + pick(5)).slice(0, 12), title: text(r.title, 'a name for each reward', 60), points, off: r.off ? cents(r.off, 'the amount') : 0, n: i }; }) };
  }
  function tick() { // points end after a year (or what the office chose) without any use
    const end = now() - cfg().points.months * 30.44 * DAY; for (const c of db.list('customers', (x) => (x.seen || x.t) < now() - DAY)) { const l = rows(c.id); if (l.length && l[0].t < end) { const n = l.reduce((s, p) => s + p.n, 0); if (n > 0) add(c.id, -n, 'Points ended'); } }
  }
  const all = () => ({ customers: db.list('customers').length, waiting: db.list('points').reduce((s, p) => s + p.n, 0), gifts: db.list('gifts').sort((a, b) => b.t - a.t).slice(0, 40) });
  return { actions, balance, earn, unearn, use, take, giveBack, customer, setRules, tick, all };
}
