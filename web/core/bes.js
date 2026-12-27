// BES rules: seats, holds, payments, payouts, tracking and safety.
// The server and the browser demo both run this file. It does no network or file work itself.
// Money is whole cents. Times are milliseconds. db = {get, put, del, list, tx}.
import { TOWNS, pathBetween, routeOf, place, planMinutes, guideFare, SPEED, STOP_MIN } from './route.js';

import { createRegistry } from './registry.js';
import { createPoints, POINTS } from './points.js';
import { createParcels } from './parcels.js';
import { createSafety } from './safety.js';
import { lifeOf, waiting, secret as hasPin, byNeed } from './messages.js';

export class BesError extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
const no = (m, s) => { throw new BesError(m, s); };
const MIN = 60e3, HOUR = 60 * MIN;
const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const ACTIVE = ['open', 'full', 'boarding', 'departed'];
const HAS_SEAT = ['held', 'paid', 'boarded'];
export const N$ = (c) => 'N$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }).replace(/,/g, ' ');

export const DEFAULTS = {
  open: true,               // false: people can look, but not book. A new real server starts with false (see docs/before-launch.md)
  commission: 3,            // percent of each fare kept by BES
  cardCost: 0,              // percent the card company takes, passed on to the owner for seats paid by card. 0: BES pays it
  parcelsOn: false,         // needs a postal licence first, see docs/parcels.md
  parcelFee: 10,            // percent of each parcel price kept by BES
  parcelPrice: { s: 6000, m: 12000 }, parcelMax: 200000, // price of a small and a medium parcel, and the highest value of the contents
  points: POINTS, checks: {}, // checks: what the office has confirmed before opening
  bags: 'Your fare includes your seat. Extra or heavy luggage is paid to the driver at the loading place, not to BES. Ask the driver for the price before you load.',
  payoutAt: 'departed',     // 'departed' (bus has left) or 'full' (bus full and all paid: BES then carries the risk)
  holdback: 20,             // percent of the owner's money kept until the bus arrives
  holdMinutes: { dpo: 15, transfer: 120, agent: 60 },
  methods: { dpo: true, transfer: true, agent: true },
  cancelFee: 10,            // percent kept by BES when a passenger cancels before boarding is called
  refundAfterCall: 50,      // percent returned after boarding is called, before departure
  lateHours: 2,             // bus this late: passengers may cancel and get everything back
  problemHours: 48,         // time to report a trip that went wrong
  refundDays: 5,            // working days the office needs to pay a refund
  bookingCutoff: 10,        // minutes before the bus reaches a town when booking there stops
  askSeconds: 75,           // time the driver has to answer "Is everyone OK?" before the office and owner get an SMS
  calmMinutes: 15,          // nobody could reach the driver for this long: family gets a calm message that we are checking. 0: never by itself
  backupPhone: '',          // second number for alarms that nobody takes
  quietMinutes: 30,         // no signal for this long is shown as a warning
  maxSeats: 6, maxHolds: 3,
  speedLimit: 100,          // buses, and minibuses for 12 or more people: regulation 324(1)(b), Road Traffic and Transport Regulations 2001
  bank: { name: 'BES Trust Account (example)', bank: 'Your bank', account: '000 000 000', branch: '000-000' },
  helpPhone: '+264 61 555 0100', officePhone: '+264815550100',
  tariffs: {},              // 'windhoek|oshakati': cents. Overrides the guide fare as the highest allowed fare.
};

export function cleanPhone(p, need = true) {
  let s = String(p ?? '').replace(/[\s()-]/g, ''); if (!s) return need ? no('Enter a cellphone number.') : '';
  if (s.startsWith('00')) s = '+' + s.slice(2); if (/^0\d{8,9}$/.test(s)) s = '+264' + s.slice(1); if (/^264\d{8,9}$/.test(s)) s = '+' + s;
  return /^\+\d{9,15}$/.test(s) ? s : no('That cellphone number does not look right. Example: 081 234 5678.');
}
const text = (v, label, max = 80, need = true) => { const s = String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max); return s || !need ? s : no(`Enter ${label}.`); };
const cents = (v, label = 'an amount') => { const n = Math.round(Number(v)); return Number.isSafeInteger(n) && n >= 0 && n < 1e9 ? n : no(`Enter ${label}.`); };
const when = (v, label) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : no(`Enter ${label}.`); };
const clock = (t) => new Date(t + 2 * HOUR).toISOString().slice(11, 16); // Namibia is UTC+2 all year
const name = (id) => TOWNS[id]?.name ?? id;
const first = (n) => String(n).split(' ')[0];
const busName = (b) => b.brand ? `${b.brand} (${b.reg})` : b.reg; // Okalongo Liner (N 1201 SH)

export function createCore({ db, now = Date.now, randomBytes, hash = async (s) => s, verify = async (s, h) => s === h, site = '', strictOffice = false, senders = [] }) { // senders: 'whatsapp', 'sms'. None: the office sends by hand
  const pick = (n) => { let s = ''; while (s.length < n) for (const b of randomBytes(n)) if (b < 248 && s.length < n) s += ABC[b % 31]; return s; };
  const id = (p) => p + pick(9), secret = () => pick(26);
  const cfg = () => ({ ...DEFAULTS, ...(db.get('config', 'main') || {}) });
  const need = (t, i, what) => db.get(t, String(i ?? '')) ?? no(`${what} not found.`, 404);
  const log = (actor, what, data = {}) => db.put('log', { id: id('l'), t: now(), by: actor?.name || actor?.role || 'system', what, ...data });
  const unsent = (key) => db.list('messages', (m) => m.key === key && waiting(m)), unsay = (key) => unsent(key).forEach((m) => db.put('messages', { ...m, status: 'replaced' }));
  function sms(phone, body, kind, { key, until } = {}) { // key: a newer message with the same key takes the place of one that has not left yet
    if (!phone) return; if (key) unsay(key); const stop = db.get('stops', phone);
    db.put('messages', { id: id('m'), t: now(), until: until || now() + lifeOf(kind), phone, body, kind, status: stop ? 'failed' : 'queued', ...(stop ? { why: 'This person wrote STOP. Phone them if it matters' } : {}), ...(key ? { key } : {}) });
  }
  const told = (key) => db.list('messages', (m) => m.key === key && (senders.length ? true : ['sent', 'opened'].includes(m.status))).length > 0; // did this person hear anything from us?

  // ---------- trips and seats ----------
  let P, K, S; // points, parcels and safety
  const route = (tr) => routeOf(tr.stops);
  const bookingsOf = (tr) => db.list('bookings', (b) => b.tripId === tr.id);
  const live = (b) => HAS_SEAT.includes(b.status) && !(b.status === 'held' && b.holdUntil <= now());
  function takenSeats(tr, i, j, list = bookingsOf(tr), skip) {
    const s = new Set(); for (const b of list) if (b.id !== skip && live(b) && b.i < j && b.j > i) b.seats.forEach((x) => s.add(x.seat)); return s;
  }
  const freeSeats = (tr, i, j, list, skip) => { const t = takenSeats(tr, i, j, list, skip); return Array.from({ length: tr.seats }, (_, k) => k + 1).filter((n) => !t.has(n)); };

  function eta(tr, i) { // arrival time at stop i
    if (tr.reached?.[i]) return tr.reached[i];
    const r = route(tr);
    if (tr.status !== 'departed') return Math.max(tr.leaveAt || tr.leaveBy, now()) + planMinutes(r, i) * MIN;
    const t0 = tr.last?.t ?? tr.departedAt, km = tr.km || 0, hours = (t0 - tr.departedAt) / HOUR;
    const passed = r.stopKm.filter((k, n) => n && n < r.stopKm.length - 1 && k <= km).length;
    const moving = hours - passed * STOP_MIN / 60, v = moving > .5 ? Math.max(60, Math.min(110, km / moving)) : SPEED;
    const between = r.stopKm.filter((k, n) => n && n < i && k > km).length;
    return Math.max(t0 + (Math.max(0, r.stopKm[i] - km) / v * 60 + between * STOP_MIN) * MIN, i ? now() : 0);
  }
  function canBoardAt(tr, i, c = cfg()) { // why not, or ''
    if (!ACTIVE.includes(tr.status)) return 'This bus is no longer taking bookings.';
    if (i === 0) return tr.status === 'departed' ? 'This bus has already left.' : '';
    if (tr.status === 'open') return `Seats from ${name(tr.stops[i])} open once the bus is full and ready to leave.`;
    if (tr.reached?.[i] || (tr.km || 0) >= route(tr).stopKm[i]) return `The bus has already passed ${name(tr.stops[i])}.`;
    return eta(tr, i) - now() < c.bookingCutoff * MIN ? `The bus is almost at ${name(tr.stops[i])}, so booking there has closed.` : '';
  }
  const ceiling = (stops, i, j, c = cfg()) => { const r = routeOf(stops); return c.tariffs[`${stops[i]}|${stops[j]}`] ?? c.tariffs[`${stops[j]}|${stops[i]}`] ?? guideFare(r.stopKm[j] - r.stopKm[i]); };
  function fare(tr, i, j) {
    const n = tr.stops.length - 1; if (i === 0 && j === n) return tr.fare;
    const cap = ceiling(tr.stops, i, j); return Math.min(tr.fare, cap, Math.max(500, Math.round(cap * tr.fare / ceiling(tr.stops, 0, n) / 500) * 500));
  }
  const legOf = (tr, from, to) => { const i = tr.stops.indexOf(from), j = tr.stops.indexOf(to); return i >= 0 && j > i ? [i, j] : null; };

  function tripView(tr, i = 0, j = tr.stops.length - 1, list) {
    list ??= bookingsOf(tr); const bus = db.get('buses', tr.busId), free = freeSeats(tr, i, j, list), why = canBoardAt(tr, i);
    const paid0 = new Set(); for (const b of list) if (['paid', 'boarded', 'done'].includes(b.status) && b.i === 0) b.seats.forEach((s) => paid0.add(s.seat));
    const n = { need: tr.seats - paid0.size, held: 0, on: 0, off: 0, wait: 0 }; // people, never names: still needed, kept but not paid, on the bus, got off, still to get on
    for (const b of list) { const k = b.seats.length; if (b.status === 'held' && live(b) && b.i === 0) n.held += k; else if (b.status === 'boarded') n.on += k; else if (b.status === 'done') n.off += k; else if (b.status === 'paid' && !(b.i && tr.reached?.[b.i])) n.wait += k; }
    return {
      id: tr.id, people: n, status: tr.status, stops: tr.stops, from: tr.stops[i], to: tr.stops[j], seats: tr.seats, sold: paid0.size, free: free.length, freeList: free, open: !why && free.length > 0, why: why || (free.length ? '' : 'No free seats on this part of the trip.'),
      fare: fare(tr, i, j), leaveBy: tr.leaveBy, leaveAt: tr.leaveAt || null, boardFrom: tr.boardFrom || null, place: i === 0 ? tr.place : (tr.places?.[tr.stops[i]] || `${name(tr.stops[i])} bus stop`),
      departedAt: tr.departedAt || null, arrivedAt: tr.arrivedAt || null, km: tr.km || 0, last: tr.last || null, eta: tr.stops.map((_, k) => eta(tr, k)), reached: tr.reached || {},
      bus: { brand: bus.brand || '', reg: bus.reg, name: bus.name, colour: bus.colour, bags: bus.bags || '' }, cancelled: tr.cancelReason || '',
    };
  }

  // ---------- money ----------
  const kept = (b) => (b.paid || 0) - (b.refund || 0);
  function owed(tr, list = bookingsOf(tr)) {
    let gross = 0, cash = 0, card = 0; for (const b of list) if (b.paidAt) { const m = kept(b) - (b.cancelFee || 0) + (b.discOwner || 0); b.method === 'owner' ? cash += m : gross += m; if (b.method === 'dpo') card += m; } // the cancel fee belongs to BES; a points discount is paid by BES, so the owner gets the full fare
    const k = K.owed(tr), fee = Math.round((gross + cash) * tr.commission / 100) + Math.round(card * (tr.cardCost || 0) / 100) + k.fee; gross += k.gross; cash += k.cash; return { gross, cash, fee, parcels: k.gross + k.cash, net: gross - fee };
  }
  function settle(ownerId) { // keep one unpaid payout per owner equal to what BES owes
    let bal = 0; const trips = [];
    for (const tr of db.list('trips', (t) => t.ownerId === ownerId && t.released)) { const net = owed(tr).net; bal += tr.status === 'departed' && net > 0 ? Math.round(net * (100 - cfg().holdback) / 100) : net; trips.push(tr.id); }
    let due = null; const done = new Set();
    for (const p of db.list('payouts', (x) => x.ownerId === ownerId)) p.status === 'paid' ? (bal -= p.amount, p.trips.forEach((t) => done.add(t))) : due = p;
    if (bal > 0) db.put('payouts', { ...(due || { id: id('p'), ownerId, status: 'due', t: now() }), amount: bal, trips: trips.filter((t) => !done.has(t)) });
    else if (due) db.del('payouts', due.id);
    return bal;
  }
  function release(tr) { if (!tr.released) { tr.released = now(); db.put('trips', tr); } settle(tr.ownerId); }
  // Refunds: open (money is waiting, not asked for) > asked > paid. Problem reports: asked > paid or declined.
  function askRefund(b, amount, reason, more = {}) { if (amount > 0) db.put('refunds', { id: id('r'), t: now(), bookingId: b.id, code: b.code, name: b.seats[0]?.name || '', phone: b.phone, amount, reason, kind: 'owed', status: 'open', ...more }); }
  const refundsOf = (b) => db.list('refunds', (x) => x.bookingId === b.id).sort((x, y) => x.t - y.t);
  function payTo(b, how, detail) { // where the passenger wants the money
    if (how === 'card') return db.list('payments', (p) => p.bookingId === b.id && p.method === 'dpo').length ? { how, detail: 'The card used to pay' } : no('You did not pay by card. Choose bank or wallet.');
    if (how !== 'bank' && how !== 'wallet') no('Choose how you want your money back.'); return { how, detail: text(detail, how === 'bank' ? 'the bank, account name and account number' : 'the wallet name and cellphone number', 160) };
  }
  const asked = (b, amount) => sms(b.phone, `BES: we received your request for ${N$(amount)} back on ${b.code}. We pay within ${cfg().refundDays} working days. If you did not ask for this, call ${cfg().helpPhone} now.`, 'refund');

  function shorts(b, status) { let s = 0; for (const p of db.list('payments', (x) => x.bookingId === b.id && x.status === 'short')) { s += p.amount; if (status) db.put('payments', { ...p, status }); } return s; }
  function drop(b, status) { b.status = status; db.put('bookings', b); P.giveBack(b); db.put('bookings', b); askRefund(b, shorts(b, 'returned'), 'Part payment, seat not kept'); } // an unpaid hold ends

  function checkFull(tr) { // the bus becomes full when every seat from the first town is paid
    if (tr.status !== 'open') return; const list = bookingsOf(tr);
    if (freeSeats(tr, 0, 1, list).length || list.some((b) => b.status === 'held' && live(b))) return; makeFull(tr);
  }
  function makeFull(tr) {
    tr.status = 'full'; tr.fullAt = now(); db.put('trips', tr); if (cfg().payoutAt === 'full') release(tr);
    const bus = db.get('buses', tr.busId), o = db.get('users', tr.ownerId);
    sms(o.phone, `BES: ${busName(bus)} to ${name(tr.stops.at(-1))} is full and paid. Drive to ${tr.place} and call boarding.`, 'full'); tellWatchers(tr);
  }
  function tellWatchers(tr) {
    for (const w of db.list('watches', (x) => !x.done)) { const l = legOf(tr, w.from, w.to); if (!l || canBoardAt(tr, l[0]) || freeSeats(tr, ...l).length < 1) continue;
      sms(w.phone, `BES: a seat from ${name(w.from)} to ${name(w.to)} is open. ${N$(fare(tr, ...l))}. Book: ${site}`, 'seat'); db.put('watches', { ...w, done: now() }); }
  }
  const ticketUrl = (b) => `${site}#/ticket/${b.token}`, trackUrl = (b) => `${site}track.html#${b.share}`;
  function markPaid(b, tr, amount, method) {
    b.status = 'paid'; b.paid = b.total; b.paidAt = now(); b.method = method; if (b.disc) { b.discOwner = b.disc; if (b.reward?.back) { delete b.reward.back; P.take(b); } } delete b.holdUntil; db.put('bookings', b);
    if (amount > b.total) { askRefund(b, amount - b.total, 'Paid too much'); sms(b.phone, `BES: you paid ${N$(amount - b.total)} too much for ${b.code}. Ask for it back on your ticket page.`, 'refund'); }
    sms(b.phone, `BES: paid. Ticket ${b.code}, seat ${b.seats.map((s) => s.seat).join(', ')}, ${name(tr.stops[b.i])} to ${name(tr.stops[b.j])}, ${busName(db.get('buses', tr.busId))}. ${ticketUrl(b)} Extra luggage is paid to the driver.`, 'ticket');
    if (b.family) sms(b.family, `BES: ${first(b.seats[0].name)} booked a bus to ${name(tr.stops[b.j])}. Follow the trip: ${trackUrl(b)}`, 'family');
    checkFull(tr); if (tr.released) settle(tr.ownerId);
  }
  // Every payment enters here. extId makes a repeated message harmless.
  function takePayment({ code, amount, method, extId, note = '' }) {
    const old = db.list('payments', (p) => p.extId === extId)[0]; if (old) return { ...old, repeat: true };
    const p = { id: id('y'), t: now(), extId, code, amount, method, note, status: 'unmatched' };
    const b = db.list('bookings', (x) => x.code === code)[0], k = !b && K.byCode(code); if (k) K.pay(k, p);
    if (b) {
      const tr = db.get('trips', b.tripId); p.bookingId = b.id;
      if (['paid', 'boarded', 'done', 'noshow'].includes(b.status)) { p.status = 'extra'; askRefund(b, amount, 'Paid twice'); }
      else if (b.status === 'cancelled' && b.paid) { p.status = 'extra'; askRefund(b, amount, 'Paid after cancelling'); }
      else {
        const part = shorts(b);
        if (part + amount < b.total) { p.status = 'short'; sms(b.phone, `BES: we received ${N$(amount)} for ${b.code}. ${N$(b.total - part - amount)} is still needed.`, 'short'); }
        else if (live(b)) { p.status = 'matched'; shorts(b, 'matched'); markPaid(b, tr, part + amount, method); }
        else { // paid after the hold ended: give a seat back if there is one, or return the money
          const free = canBoardAt(tr, b.i) ? [] : freeSeats(tr, b.i, b.j, undefined, b.id), want = b.seats.map((s) => s.seat);
          if (free.length >= want.length) { const same = want.every((s) => free.includes(s)); if (!same) b.seats = b.seats.map((s, k) => ({ ...s, seat: free[k] })); p.status = 'matched'; shorts(b, 'matched'); markPaid(b, tr, part + amount, method); }
          else { p.status = 'late'; shorts(b, 'returned'); b.status = 'expired'; db.put('bookings', b); askRefund(b, part + amount, 'Paid after the seat was gone'); sms(b.phone, `BES: your payment for ${b.code} came after the seat was gone. Ask for your ${N$(part + amount)} back here: ${ticketUrl(b)}`, 'late'); }
        }
      }
    }
    db.put('payments', p); return p;
  }

  // ---------- tracking and safety ----------
  const riders = (tr) => bookingsOf(tr).filter((b) => ['paid', 'boarded'].includes(b.status));
  function reach(tr, i, t = now()) {
    tr.reached ??= {}; if (tr.reached[i]) return; tr.reached[i] = t;
    for (const b of bookingsOf(tr)) if (b.j === i && ['paid', 'boarded'].includes(b.status)) {
      if (b.status === 'boarded' && b.family) sms(b.family, `BES: the bus carrying ${first(b.seats[0].name)} reached ${name(tr.stops[i])} at ${clock(t)}.`, 'family');
      b.status = b.status === 'boarded' ? 'done' : 'noshow'; b.endedAt = t; if (b.status === 'done' && b.method !== 'owner') P.earn(b, kept(b)); db.put('bookings', b);
    }
    K.reached(tr, i);
    if (i === tr.stops.length - 1) { tr.status = 'arrived'; tr.arrivedAt = t; tr.km = route(tr).km; db.put('trips', tr); release(tr); } else db.put('trips', tr);
  }
  function track(tr, pts, by) {
    if (tr.status !== 'departed') return; const r = route(tr);
    for (const p of pts) {
      const t = Math.min(Number(p.t) || now(), now()), lat = Number(p.lat), lng = Number(p.lng), kmh = Math.max(0, Math.min(250, Number(p.kmh) || 0));
      if (!(lat > -30 && lat < -16 && lng > 11 && lng < 26) || t <= (tr.last?.t ?? tr.departedAt - 1)) continue; // outside Namibia, or older than what we have
      const at = place(r, [lng, lat]); tr.last = { t, lat, lng, kmh, off: at.off > 5, by }; S.moved(tr, kmh, t); if (at.off <= 5) tr.km = Math.round(at.km * 10) / 10;
      if (kmh > cfg().speedLimit) { if (!tr.fast) { tr.fast = true; tr.events = [...(tr.events || []), { t, kind: 'speed', kmh, lat, lng }].slice(-60); } } else if (kmh < cfg().speedLimit - 5) tr.fast = false;
      if (at.off <= 5) for (let i = 1; i < tr.stops.length && tr.status === 'departed'; i++) if (tr.km >= r.stopKm[i] - 1.5) reach(tr, i, t);
      if (tr.status !== 'departed') break;
    }
    db.put('trips', tr);
  }

  // ---------- views ----------
  function bookingView(b) {
    const tr = db.get('trips', b.tripId), c = cfg(), status = b.status === 'held' && !live(b) ? 'expired' : b.status;
    return { code: b.code, token: b.token, share: b.share, status, seats: b.seats, phone: b.phone, family: b.family, total: b.total, disc: b.disc || 0, reward: b.reward?.title || '', earned: b.earned || 0, mine: b.customerId || '', willEarn: Math.floor(b.total / c.points.per), paid: b.paid || 0, refund: b.refund || 0, method: b.method, holdUntil: b.holdUntil || null, i: b.i, j: b.j,
      refundNow: status === 'paid' ? refundFor(b, tr, c) : 0, refunds: refundsOf(b).map(({ amount, reason, kind, status: s, to, note, ref }) => ({ amount, reason, kind, status: s, to, note, ref })), canReport: canReport(b, tr, c), card: db.list('payments', (p) => p.bookingId === b.id && p.method === 'dpo').length > 0, refundDays: c.refundDays, trip: tripView(tr, b.i, b.j), driver: ['paid', 'boarded', 'done', 'noshow'].includes(status) ? driverOf(tr) : null, safety: S.forPassenger(tr, b), bank: c.bank, help: c.helpPhone };
  }
  const driverOf = (tr) => { const b = db.get('buses', tr.busId); return { name: b.driver, phone: b.driverPhone }; }; // only for people with a paid ticket, and their family
  const isLate = (tr, c) => ['open', 'full', 'boarding'].includes(tr.status) && now() > (tr.leaveAt || tr.leaveBy) + c.lateHours * HOUR;
  const beforeCall = (tr) => ['open', 'full'].includes(tr.status);
  const canReport = (b, tr, c = cfg()) => b.method !== 'owner' && b.paid > (b.refund || 0) && ['boarded', 'done', 'noshow'].includes(b.status) && now() - (b.endedAt || now()) < c.problemHours * HOUR && !refundsOf(b).some((x) => x.kind === 'problem');
  const refundFor = (b, tr, c = cfg()) => b.method === 'owner' ? 0 : isLate(tr, c) ? b.paid : beforeCall(tr) ? Math.round(b.paid * (100 - c.cancelFee) / 100) : tr.status === 'departed' && (b.i === 0 || tr.reached?.[b.i]) || tr.status === 'arrived' ? 0 : ['boarding', 'departed'].includes(tr.status) ? Math.round(b.paid * c.refundAfterCall / 100) : b.paid;
  const byToken = (t) => db.list('bookings', (b) => b.token === t)[0] ?? no('Ticket not found.', 404);
  const nextStop = (tr) => { const i = tr.stops.findIndex((_, k) => k && !tr.reached?.[k]); return tr.status === 'departed' && i > 0 ? { stop: tr.stops[i], left: Math.max(0, Math.round(route(tr).stopKm[i] - (tr.km || 0))), eta: eta(tr, i) } : null; };
  const board = (tr, b, t) => { b.status = 'boarded'; b.boardedAt = t; db.put('bookings', b); if (b.i && b.family) sms(b.family, `BES: ${first(b.seats[0].name)} is on the bus at ${name(tr.stops[b.i])}. Follow: ${trackUrl(b)}`, 'family'); };
  const ownerOf = (a) => a.role === 'driver' ? a.ownerId : a.id;
  const myTrip = (a, i) => { const t = need('trips', i, 'Trip'); return a.role === 'admin' || (t.ownerId === ownerOf(a) && (a.role !== 'driver' || db.get('buses', t.busId).driverId === a.id)) ? t : no('Trip not found.', 404); };
  const quiet = (tr) => tr.status === 'departed' && now() - (tr.last?.t ?? tr.departedAt) > cfg().quietMinutes * MIN;
  function ownTrip(tr) {
    const list = bookingsOf(tr), v = tripView(tr, 0, undefined, list);
    return { ...v, count: v.people, busId: tr.busId, parcels: K.forTrip(tr), next: nextStop(tr), parcelRoom: tr.parcelRoom || 0, parcelLeft: K.room(tr), driver: driverOf(tr), money: owed(tr, list), released: tr.released || null, events: tr.events || [], phone: tr.phone || null, quiet: quiet(tr), held: list.filter((b) => b.status === 'held' && live(b)).reduce((s, b) => s + b.seats.length, 0),
      people: list.filter((b) => live(b) || ['done', 'noshow'].includes(b.status)).flatMap((b) => b.seats.map((s) => ({ seat: s.seat, name: s.name, from: tr.stops[b.i], to: tr.stops[b.j], status: b.status, code: b.code, tail: b.token.slice(-8), phone: b.phone, cash: b.method === 'owner' }))).sort((x, y) => x.seat - y.seat) };
  }

  const cleanEmail = (e, must) => { const s = String(e || '').trim().toLowerCase(); return !s && !must ? '' : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length < 120 ? s : no('Enter a correct email address.'); };
  const byLogin = (e) => db.list('users', (u) => u.login === e)[0]; // login: an email that was proven, not only typed
  const newCode = () => { let c; do c = pick(6); while (db.list('bookings', (b) => b.code === c).length || K.byCode(c)); return c; };
  function newBooking({ tr, i, j, people, seats, phone, family, method, channel }) {
    const free = freeSeats(tr, i, j); let want = (seats || []).map(Number); if (new Set(want).size !== want.length) no('Choose each seat once.');
    if (want.length && want.length !== people.length) no('Choose one seat for each passenger.');
    if (want.some((s) => !free.includes(s))) no('Someone has just taken one of those seats. Please choose again.', 409);
    if (free.length < people.length) no(free.length ? `Only ${free.length} seat${free.length > 1 ? 's are' : ' is'} left on this part of the trip.` : 'No free seats on this part of the trip.', 409);
    if (!want.length) want = free.slice(0, people.length);
    const code = newCode();
    const f = fare(tr, i, j);
    return { id: id('b'), code, token: secret(), share: secret(), tripId: tr.id, i, j, seats: people.map((n, k) => ({ seat: want[k], name: n })), phone, family, fare: f, total: f * people.length, method, channel, t: now() };
  }

  // ---------- actions: [roles, function(args, actor)] ----------
  const any = null, OWN = ['owner'], BUS = ['owner', 'driver', 'admin'], OFFICE = ['admin'], DESK = ['admin', 'agent'];
  const R = createRegistry({ db, now, id, randomBytes, no, text, cleanPhone, sms, log, hash, need, active: ACTIVE, busName });
  P = createPoints({ db, now, id, pick, no, text, cents, cleanPhone, log, cfg, need, active: ACTIVE });
  K = createParcels({ db, now, id, pick, newCode, secret, no, text, cents, cleanPhone, sms, log, cfg, need, N$, clock, name, busName, eta, legOf, canBoardAt, askRefund, payTo, refundsOf, asked, settle, earn: P.earn, myTrip, driverOf, site, active: ACTIVE });
  S = createSafety({ db, now, id, no, need, text, sms, told, drop: unsay, unsent, log, cfg, clock, name, busName, first, bookingsOf, routeOf, trackUrl, ticketUrl });
  const A = {
    ...S.actions,
    ...R.actions, ...P.actions, ...K.actions,
    meta: [any, () => { const c = cfg(); return { open: c.open !== false, bags: c.bags, parcels: !!c.parcelsOn, points: c.points, methods: c.methods, help: c.helpPhone, bank: c.bank, holdMinutes: c.holdMinutes, maxSeats: c.maxSeats, refundAfterCall: c.refundAfterCall, cancelFee: c.cancelFee, lateHours: c.lateHours, problemHours: c.problemHours, refundDays: c.refundDays, now: now() }; }],
    search: [any, ({ from, to }) => {
      if (!TOWNS[from] || !TOWNS[to]) no('Choose both towns.'); if (from === to) no('Choose two different towns.');
      const out = []; for (const tr of db.list('trips', (t) => ACTIVE.includes(t.status))) { const l = legOf(tr, from, to); if (l) { const v = tripView(tr, ...l); if (v.open || l[0] === 0 && tr.status !== 'departed') out.push(v); } }
      const day = (v) => Math.floor((v.eta[v.stops.indexOf(from)] + 2 * HOUR) / (24 * HOUR)); // same day: the bus closest to full comes first, so buses fill one after another
      return out.sort((a, b) => b.open - a.open || day(a) - day(b) || a.free - b.free || a.leaveBy - b.leaveBy);
    }],
    live: [any, () => db.list('trips', (t) => ACTIVE.includes(t.status) || (t.status === 'arrived' && now() - t.arrivedAt < HOUR)).map((t) => { const v = tripView(t); delete v.freeList; return v; })],
    trip: [any, ({ id: i, from, to }) => { const tr = need('trips', i, 'Bus'); const l = legOf(tr, from ?? tr.stops[0], to ?? tr.stops.at(-1)) || no('This bus does not go that way.'); return tripView(tr, ...l); }],
    book: [any, ({ tripId, from, to, seats, names, phone, family, method, channel, reward }, a) => {
      if (cfg().open === false) no('BES is not open for bookings yet.');
      const c = cfg(), tr = need('trips', tripId, 'Bus'), l = legOf(tr, from, to) || no('This bus does not go that way.'), why = canBoardAt(tr, l[0]); if (why) no(why);
      const people = (Array.isArray(names) ? names : [names]).map((n) => text(n, 'the name of each passenger', 60)); if (!people.length || people.length > c.maxSeats) no(`Book 1 to ${c.maxSeats} seats at a time.`);
      if (!c.methods[method]) no('Choose how you will pay.'); phone = cleanPhone(phone); family = cleanPhone(family, false);
      if (db.list('bookings', (b) => b.phone === phone && b.status === 'held' && live(b)).length >= c.maxHolds) no('This number already has unpaid bookings. Pay or cancel one first.', 429);
      const b = newBooking({ tr, i: l[0], j: l[1], people, seats, phone, family, method, channel: a.role === 'device' ? a.name : channel === 'kiosk' ? 'kiosk' : 'web' });
      if (a.role === 'customer') { b.customerId = a.id; if (reward) { Object.assign(b, P.use(a.id, reward, b.total, b.code)); b.total -= b.disc; } }
      const last = l[0] ? eta(tr, l[0]) - 5 * MIN : tr.leaveAt || Infinity; b.status = 'held'; b.holdUntil = Math.max(now() + 5 * MIN, Math.min(now() + c.holdMinutes[method] * MIN, last));
      if (!b.total) { db.put('bookings', b); markPaid(b, tr, 0, 'points'); return bookingView(b); } // a free seat
      db.put('bookings', b); sms(phone, `BES: seat ${b.seats.map((s) => s.seat).join(', ')} held until ${clock(b.holdUntil)}. Pay ${N$(b.total)}, reference ${b.code}. ${ticketUrl(b)}`, 'held'); return bookingView(b);
    }],
    booking: [any, ({ token }) => bookingView(byToken(token))],
    find: [any, ({ code, phone }) => { const p = cleanPhone(phone), k = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^BES(?=.{6}$)/, ''); return bookingView(db.list('bookings', (b) => b.code === k && b.phone === p)[0] ?? no('No booking matches that code and number.', 404)); }],
    method: [any, ({ token, method }) => { const b = byToken(token), c = cfg(); if (b.status !== 'held' || !live(b)) no('This booking can no longer be changed.'); if (!c.methods[method]) no('Choose how you will pay.');
      const tr = db.get('trips', b.tripId), last = b.i ? eta(tr, b.i) - 5 * MIN : tr.leaveAt || Infinity; b.method = method; b.holdUntil = Math.max(now() + MIN, Math.min(b.t + c.holdMinutes[method] * MIN, last)); db.put('bookings', b); return bookingView(b); }],
    cancel: [any, ({ token, how, detail }) => {
      const b = byToken(token), tr = db.get('trips', b.tripId);
      if (b.status === 'held') { drop(b, 'cancelled'); checkFull(tr); }
      else if (b.status === 'paid') { const r = refundFor(b, tr); if (b.method === 'owner') no('You paid the driver in cash. Please ask the driver.'); if (tr.status === 'departed' && !r) no('The bus has left, so this ticket can no longer be cancelled.'); const to = r ? payTo(b, how, detail) : null; b.status = 'cancelled'; b.refund = r; const whole = beforeCall(tr) || isLate(tr, cfg()); if (whole) { b.discOwner = 0; P.giveBack(b); } else if (b.disc) b.discOwner = Math.round(b.disc * (1 - cfg().refundAfterCall / 100)); if (beforeCall(tr)) b.cancelFee = b.paid - r; db.put('bookings', b); if (r) { askRefund(b, r, isLate(tr, cfg()) ? 'Bus was late' : 'Passenger cancelled', { kind: 'cancel', status: 'asked', askedAt: now(), to }); asked(b, r); } if (tr.released) settle(tr.ownerId); log({ role: 'passenger' }, 'Cancelled ticket', { ref: b.code }); }
      else no('This ticket can no longer be cancelled.'); tellWatchers(tr); return bookingView(b);
    }],
    refundAsk: [any, ({ token, how, detail }) => { const b = byToken(token), l = refundsOf(b).filter((x) => x.status === 'open'); if (!l.length) no('There is no money waiting for you on this booking.'); const to = payTo(b, how, detail); for (const x of l) db.put('refunds', { ...x, status: 'asked', askedAt: now(), to }); asked(b, l.reduce((s, x) => s + x.amount, 0)); return bookingView(b); }],
    report: [any, ({ token, reason, how, detail }) => { const b = byToken(token), tr = db.get('trips', b.tripId); if (!canReport(b, tr)) no(`A problem can be reported once, up to ${cfg().problemHours} hours after the trip.`); reason = text(reason, 'what went wrong', 300); askRefund(b, b.paid - (b.refund || 0), reason, { kind: 'problem', status: 'asked', askedAt: now(), to: payTo(b, how, detail) }); sms(b.phone, `BES: we received your report on ${b.code}. The office will check it and answer by SMS.`, 'refund'); return bookingView(b); }],
    family: [any, ({ token, phone, renew }) => { const b = byToken(token); if (renew) b.share = secret(); if (phone !== undefined) { b.family = cleanPhone(phone, false); if (b.family && ['paid', 'boarded'].includes(b.status)) sms(b.family, `BES: follow ${first(b.seats[0].name)}'s bus: ${trackUrl(b)}`, 'family'); } db.put('bookings', b); return bookingView(b); }],
    imSafe: [any, ({ token }) => { const b = byToken(token); S.imSafe(b, db.get('trips', b.tripId)); return bookingView(b); }],
    watch: [any, ({ from, to, phone }) => { if (!pathBetween(from, to)) no('Choose two different towns.'); phone = cleanPhone(phone); if (!db.list('watches', (w) => !w.done && w.phone === phone && w.from === from && w.to === to).length) { if (db.list('watches', (w) => !w.done && w.phone === phone).length > 4) no('This number already has five alerts.', 429); db.put('watches', { id: id('w'), from, to, phone, t: now() }); } return { ok: true }; }],
    follow: [any, ({ share }) => { // what family sees: the bus, never other passengers
      const b = db.list('bookings', (x) => x.share === share)[0] ?? no('This link does not work any more. Ask the passenger for a new one.', 404), tr = db.get('trips', b.tripId);
      if (['held', 'cancelled', 'expired'].includes(b.status)) no('This trip is not booked any more.', 404); if (b.endedAt && now() - b.endedAt > 2 * HOUR) no('This trip has ended, so the link has closed.', 410);
      const v = tripView(tr, b.i, b.j); delete v.freeList;
      return { who: first(b.seats[0].name), status: b.status, trip: v, driver: driverOf(tr), quiet: quiet(tr), help: cfg().helpPhone, alarm: S.forFamily(tr, b) };
    }],

    // owners and drivers
    home: [['owner', 'driver'], (_, a) => { const o = ownerOf(a), money = a.role === 'owner';
      const own = money ? R.ofOwner(o) : { profile: null, drivers: [] }, buses = own.buses || db.list('buses', (b) => b.ownerId === o && b.driverId === a.id), mine = new Set(buses.map((b) => b.id));
      const trips = db.list('trips', (t) => mine.has(t.busId)).sort((x, y) => y.t - x.t).slice(0, 40).map(ownTrip); if (!money) trips.forEach((t) => delete t.money);
      return { me: { name: a.name, role: a.role }, help: cfg().helpPhone, office: cfg().officePhone, speedLimit: cfg().speedLimit, profile: own.profile, drivers: own.drivers, buses, trips, incidents: db.list('incidents', (n) => mine.has(n.busId) && S.open(n) && !(money && n.status === 'asking')).map((n) => S.view(n, a)), payouts: money ? db.list('payouts', (p) => p.ownerId === o).sort((x, y) => y.t - x.t) : [], commission: cfg().commission, cardCost: cfg().cardCost, parcelsOn: !!cfg().parcelsOn, parcelFee: cfg().parcelFee, payoutAt: cfg().payoutAt, holdback: cfg().holdback }; }],
    quote: [OWN, ({ from, to }) => { const s = pathBetween(from, to) || no('Choose two different towns.'), r = routeOf(s); return { stops: s, km: r.km, hours: planMinutes(r, s.length - 1) / 60, ceiling: ceiling(s, 0, s.length - 1) }; }],
    openTrip: [OWN, ({ busId, from, to, fare: f, leaveBy, place: p, parcelRoom: pr = 0 }, a) => {
      const b = need('buses', busId, 'Bus'); if (b.ownerId !== a.id) no('Bus not found.', 404);
      const t = when(leaveBy, 'the latest leaving time'); if (t < now() + 15 * MIN) no('The latest leaving time must be at least 15 minutes from now.');
      if (db.list('trips', (x) => x.busId === b.id && ACTIVE.includes(x.status)).length) no('This bus already has a trip that is not finished.');
      const stops = pathBetween(from, to) || no('Choose two different towns.'), why = R.problem(b, t + planMinutes(routeOf(stops), stops.length - 1) * MIN); if (why) no(why); if (R.busy(b.driverId, b.id)) no(`${b.driver} already has another trip.`);
      const cap = ceiling(stops, 0, stops.length - 1); f = cents(f, 'the fare'); if (f < 1000) no('Enter the fare.'); if (f > cap) no(`The highest allowed fare for this trip is ${N$(cap)}.`);
      const tr = { id: id('t'), t: now(), ownerId: a.id, busId, stops, seats: b.seats, fare: f, leaveBy: t, place: text(p, 'the pick-up point', 80), status: 'open', commission: cfg().commission, cardCost: cfg().cardCost, parcelRoom: Math.max(0, Math.min(60, Math.round(Number(pr)) || 0)) }; db.put('trips', tr); tellWatchers(tr); return ownTrip(tr); }],
    walkUp: [['owner', 'driver'], ({ tripId, to, name: n, phone, seat, from }, a) => { // passenger paid the driver in cash
      const tr = myTrip(a, tripId); if (!ACTIVE.includes(tr.status)) no('This trip has ended.'); const l = legOf(tr, from || tr.stops[0], to || tr.stops.at(-1)) || no('Choose where the passenger gets off.');
      if (l[0] === 0 && tr.status === 'departed') no('Choose the town where the passenger got on.');
      const b = newBooking({ tr, i: l[0], j: l[1], people: [text(n, "the passenger's name", 60)], seats: seat ? [seat] : [], phone: cleanPhone(phone, false), family: '', method: 'owner', channel: 'bus' });
      b.status = tr.status === 'departed' ? 'boarded' : 'paid'; b.paid = b.total; b.paidAt = now(); db.put('bookings', b); checkFull(tr); if (tr.released) settle(tr.ownerId); return ownTrip(db.get('trips', tr.id)); }],
    closeSales: [BUS, ({ tripId }, a) => { const tr = myTrip(a, tripId); if (tr.status !== 'open') no('This bus is already ready.'); const l = bookingsOf(tr), h = l.filter((b) => b.status === 'held' && live(b));
      if (h.length) no(`${h.reduce((s, b) => s + b.seats.length, 0)} seat(s) are held but not paid. The last hold ends at ${clock(Math.max(...h.map((b) => b.holdUntil)))}.`); if (!l.some((b) => b.status === 'paid')) no('No seats are paid yet.'); makeFull(tr); return ownTrip(tr); }],
    callBoarding: [BUS, ({ tripId, place: p, boardFrom, leaveAt }, a) => { const tr = myTrip(a, tripId); if (!['full', 'boarding'].includes(tr.status)) no('Boarding can be called once the bus is full or you have closed sales.');
      const b = when(boardFrom, 'when loading starts'), l = when(leaveAt, 'the leaving time'); if (l <= b) no('The leaving time must be after loading starts.'); if (l < now()) no('The leaving time has passed.');
      Object.assign(tr, { place: text(p, 'the pick-up point', 80), boardFrom: b, leaveAt: l, status: 'boarding' }); db.put('trips', tr); const bus = db.get('buses', tr.busId);
      for (const x of riders(tr)) sms(x.phone, x.i === 0 ? `BES: your bus ${busName(bus)} is ready. Loading ${clock(b)} at ${tr.place}. Leaves ${clock(l)}. Driver ${bus.driver}, ${bus.driverPhone}. Ticket ${x.code}. Extra luggage is paid to the driver.` : `BES: your bus ${busName(bus)} leaves ${name(tr.stops[0])} at ${clock(l)}. Expected in ${name(tr.stops[x.i])} at ${clock(eta(tr, x.i))}.`, 'boarding');
      K.calling(tr, b, l); tellWatchers(tr); return ownTrip(tr); }],
    scan: [BUS, ({ tripId, code, at }, a) => { // the app scans a ticket: is it for this trip, and is it paid? Every answer has its own screen
      const tr = myTrip(a, tripId), k = String(code || '').trim().slice(0, 300), tok = k.split('/').pop(), c = k.toUpperCase().replace(/^BES-/, ''), b = db.list('bookings', (x) => x.token === tok || x.code === c)[0]; if (!b) return { result: 'unknown' };
      const own = b.tripId === tr.id, t = own ? tr : db.get('trips', b.tripId), who = { code: b.code, seats: b.seats, from: t.stops[b.i], to: t.stops[b.j] };
      if (!own) return { result: 'other', bus: busName(db.get('buses', t.busId)), from: who.from, to: who.to, leaveAt: t.leaveAt || t.leaveBy, status: t.status }; // no names from another bus
      if (b.status === 'boarded') return { result: 'already', ...who, boardedAt: b.boardedAt || null }; if (b.status === 'held' && live(b)) return { result: 'unpaid', ...who, total: b.total }; if (b.status !== 'paid') return { result: 'ended', ...who, status: b.status === 'held' ? 'expired' : b.status };
      if (!['full', 'boarding', 'departed'].includes(tr.status)) return { result: 'early', ...who }; if (b.i && tr.status !== 'departed') return { result: 'later', ...who };
      board(tr, b, Math.min(now(), Math.max(tr.boardFrom || 0, Number(at) || now()))); return { result: 'ok', ...who }; }],
    checkIn: [BUS, ({ tripId, code }, a) => { const tr = myTrip(a, tripId), k = String(code || '').trim(); const b = bookingsOf(tr).find((x) => x.token === k.split('/').pop() || x.code === k.toUpperCase().replace(/^BES-/, ''));
      if (!b) no('This ticket is not for this bus.'); if (b.status === 'boarded') no(`Already checked in: ${b.seats[0].name}, seat ${b.seats.map((s) => s.seat).join(', ')}.`); if (b.status === 'held') no(`Not paid yet: ${N$(b.total)}.`); if (b.status !== 'paid') no('This ticket is not valid any more.');
      if (!['full', 'boarding', 'departed'].includes(tr.status)) no('Call boarding first.'); board(tr, b, now()); return { ok: true, seats: b.seats, to: tr.stops[b.j], trip: ownTrip(tr) }; }],
    depart: [BUS, ({ tripId, missing }, a) => { const tr = myTrip(a, tripId); if (!['full', 'boarding'].includes(tr.status)) no('The bus must be full, or sales closed, before it leaves.'); const why = R.problem(db.get('buses', tr.busId)); if (why) no(why);
      const out = bookingsOf(tr).filter((b) => b.i === 0 && b.status === 'paid'); if (out.length && !['left', 'onboard'].includes(missing)) return { ask: out.flatMap((b) => b.seats.map((s) => ({ ...s, phone: b.phone }))) };
      for (const b of out) { b.status = missing === 'left' ? 'noshow' : 'boarded'; if (missing === 'left') b.endedAt = now(); db.put('bookings', b); } for (const b of bookingsOf(tr)) if (b.status === 'held' && b.i === 0) drop(b, 'expired');
      Object.assign(tr, { status: 'departed', departedAt: now(), km: 0, reached: { 0: now() }, last: null }); db.put('trips', tr); K.left(tr, 0); release(tr);
      for (const b of riders(tr)) { if (b.status === 'boarded' && b.family) sms(b.family, `BES: ${first(b.seats[0].name)}'s bus left ${name(tr.stops[0])} at ${clock(now())}. Expected in ${name(tr.stops[b.j])} at ${clock(eta(tr, b.j))}. Follow: ${trackUrl(b)}`, 'family'); if (b.i) sms(b.phone, `BES: your bus has left ${name(tr.stops[0])}. Expected in ${name(tr.stops[b.i])} at ${clock(eta(tr, b.i))}.`, 'onway'); }
      tellWatchers(tr); return { trip: ownTrip(tr) }; }],
    phoneOn: [['owner', 'driver'], ({ tripId, device: g }, a) => { // the BES Driver app says which phone travels with the bus. A random number of the app, never the number of the phone
      const tr = myTrip(a, tripId), i = text(g?.id, 'the phone', 40); if (!ACTIVE.includes(tr.status)) no('This trip has ended.'); const t = (k, n = 40) => text(g[k], k, n, false);
      if (tr.phone && tr.phone.id !== i) log(a, 'Another phone follows the bus', { ref: tr.id, reason: `${tr.phone.model} > ${t('model')}` });
      tr.phone = { id: i, model: t('model'), os: t('os', 20), app: t('app', 20), gyro: !!g.gyro, accel: Number(g.accel) || 0, by: a.name, since: tr.phone?.id === i ? tr.phone.since : now(), seen: now() }; db.put('trips', tr); return { ok: true }; }],
    position: [BUS, ({ tripId, points, device: g }, a) => { // from the driver's phone: the app, or the web page
      const tr = myTrip(a, tripId), other = !!(g?.id && tr.phone && tr.phone.id !== g.id); if (other) return { ok: true, on: tr.status === 'departed', other };
      if (g?.id && tr.phone) tr.phone = { ...tr.phone, seen: now(), battery: Math.max(0, Math.min(100, Number(g.battery) || 0)), charging: !!g.charging }; track(tr, (Array.isArray(points) ? points : []).slice(0, 200), 'phone'); return { ok: true, on: tr.status === 'departed', ask: S.ask(tr), next: nextStop(tr) }; }],
    phoneEvent: [['owner', 'driver'], (e, a) => { // what the sensors of the driver's phone felt
      const tr = myTrip(a, e.tripId); if (['impact', 'rollover', 'sos'].includes(e.kind)) { if (tr.status !== 'departed') no('The bus is not on the road.'); const n = S.raise(db.get('buses', tr.busId), e, e.kind === 'sos' ? a.name : 'Driver phone', tr); return { id: n.id, status: n.status }; }
      if (tr.status === 'departed' && ['brake', 'turn', 'bump'].includes(e.kind)) { tr.events = [...(tr.events || []), { t: Math.min(now(), Number(e.at) || now()), kind: e.kind, g: Math.round(Number(e.g) * 10) / 10 || null, by: 'phone' }].slice(-60); db.put('trips', tr); } return { ok: true }; }],
    atStop: [BUS, ({ tripId, stop }, a) => { const tr = myTrip(a, tripId), i = tr.stops.indexOf(stop); if (tr.status !== 'departed' || i < 1) no('The bus is not on the road.'); for (let k = 1; k <= i; k++) reach(tr, k); const r = route(tr); if (tr.status === 'departed') { tr.km = Math.max(tr.km, r.stopKm[i]); tr.last = { t: now(), lat: TOWNS[stop].lat, lng: TOWNS[stop].lng, kmh: 0 }; db.put('trips', tr); } return ownTrip(tr); }],
    swapBus: [['owner', 'admin'], ({ tripId, busId }, a) => { const tr = myTrip(a, tripId), b = need('buses', busId, 'Bus'); if (b.ownerId !== tr.ownerId || !b.approved) no('Choose another approved bus of yours.'); const why = R.problem(b); if (why) no(why); if (R.busy(b.driverId, tr.busId)) no(`${b.driver} already has another trip.`); if (db.list('trips', (t) => t.busId === b.id && ACTIVE.includes(t.status)).length) no('That bus is busy.'); if (b.seats < tr.seats) no('That bus has fewer seats.'); if (!ACTIVE.includes(tr.status)) no('This trip has ended.');
      tr.busId = b.id; db.put('trips', tr); for (const x of riders(tr)) sms(x.phone, `BES: your bus has changed to ${busName(b)}, ${b.colour} ${b.name}. Driver ${b.driver}, ${b.driverPhone}. Your seat number stays the same.`, 'swap'); log(a, 'Changed bus', { ref: tr.id }); return ownTrip(tr); }],
    cancelTrip: [['owner', 'admin'], ({ tripId, reason }, a) => { const tr = myTrip(a, tripId); if (!ACTIVE.includes(tr.status)) no('This trip has ended.'); reason = text(reason, 'the reason', 120);
      for (const b of bookingsOf(tr)) if (['held', 'paid', 'boarded'].includes(b.status)) { if (b.status === 'held') { drop(b, 'cancelled'); continue; } b.status = 'cancelled'; { b.refund = b.paid; b.discOwner = 0; P.giveBack(b); if (b.method !== 'owner') askRefund(b, b.paid, 'Bus cancelled', { kind: 'bus' }); sms(b.phone, `BES: your bus to ${name(tr.stops[b.j])} was cancelled. ${reason}. ${b.method === 'owner' ? 'Get your cash back from the driver.' : `Ask for all your money back here: ${ticketUrl(b)}`}`, 'cancelled'); } db.put('bookings', b); }
      K.cancelled(tr, reason); tr.status = 'cancelled'; tr.cancelReason = reason; db.put('trips', tr); if (tr.released) settle(tr.ownerId); log(a, 'Cancelled trip', { ref: tr.id, reason }); return ownTrip(tr); }],
    sos: [['owner', 'driver'], ({ tripId, lat, lng }, a) => { const tr = myTrip(a, tripId); return S.raise(db.get('buses', tr.busId), { kind: 'sos', lat, lng }, a.name, tr); }],

    // BES office and cash agents
    office: [OFFICE, () => { const users = Object.fromEntries(db.list('users').map((u) => [u.id, u])), recent = (t, n) => db.list(t).sort((x, y) => y.t - x.t).slice(0, n);
      const pays = db.list('payments'), got = pays.reduce((s, p) => s + p.amount, 0), back = db.list('refunds', (r) => r.status === 'paid').reduce((s, r) => s + r.amount, 0), out = db.list('payouts', (p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0);
      return { trips: db.list('trips', (t) => ACTIVE.includes(t.status)).map((t) => ({ ...ownTrip(t), owner: users[t.ownerId].name })), incidents: recent('incidents', 20).map((n) => S.view(n, { role: 'admin' })),
        payouts: recent('payouts', 60).map((p) => ({ ...p, owner: users[p.ownerId].name, phone: users[p.ownerId].phone, bank: users[p.ownerId].bank || '', trips: p.trips.map((t) => { const x = db.get('trips', t); return `${busName(db.get('buses', x.busId))} to ${name(x.stops.at(-1))}`; }) })),
        refunds: recent('refunds', 60), payments: recent('payments', 60), held: db.list('bookings', (b) => b.status === 'held' && live(b)).map((b) => ({ code: b.code, name: b.seats[0].name, phone: b.phone, total: b.total, method: b.method, holdUntil: b.holdUntil })),
        buses: db.list('buses').map((b) => ({ ...b, owner: users[b.ownerId].name })), registry: R.all(), users: db.list('users').map(({ pin, ...u }) => u), devices: db.list('devices').map(({ key, ...d }) => d), senders, messages: [...db.list('messages', waiting).sort(byNeed).slice(0, 200), ...db.list('messages', (m) => !waiting(m)).sort((x, y) => y.t - x.t).slice(0, 60)].map(({ key, waId, ...m }) => ({ ...m, hush: hasPin(m), body: m.body.replace(/PIN: \d{6}/, 'PIN: ******') })), log: recent('log', 60), config: cfg(), parcels: K.all(), points: P.all(), launch: launch(),
        cash: { got, back, out, balance: got - back - out, rewards: db.list('bookings', (b) => b.discOwner).reduce((s, b) => s + b.discOwner, 0), agents: db.list('users', (u) => u.role === 'agent').map((u) => ({ id: u.id, name: u.name, due: agentDue(u.id) })) } }; }],
    statement: [OFFICE, ({ text: s }, a) => { // pasted bank statement: date, description with the booking code, amount
      const out = []; for (const raw of String(s || '').slice(0, 2e5).split(/\r?\n/)) { const line = raw.trim(); if (!line) continue; const has = (b) => new RegExp(`(^|[^A-Z0-9])(BES[- ]?)?${b.code}(?![A-Z0-9])`).test(line.toUpperCase()), codes = [...db.list('bookings', has), ...db.list('parcels', has)];
        const m = [...line.matchAll(/(?:^|[\s,;$])(-?\d{1,3}(?:[ ,]\d{3})+\.\d{2}|-?\d+\.\d{2})(?=$|[\s,;])/g)].map((x) => Math.round(parseFloat(x[1].replace(/[ ,]/g, '')) * 100));
        if (codes.length !== 1 || !m.length) { out.push({ line, status: codes.length ? 'no amount' : 'no code' }); continue; } if (m[0] <= 0) { out.push({ line, status: 'money out' }); continue; } const p = takePayment({ code: codes[0].code, amount: m[0], method: 'transfer', extId: 'st:' + line.replace(/\s+/g, ' ').toUpperCase(), note: line.slice(0, 120) }); out.push({ line, status: p.repeat ? 'already added' : p.status, code: p.code, amount: p.amount }); }
      log(a, 'Imported statement', { ref: `${out.length} lines` }); return out; }],
    payment: [OFFICE, ({ code, amount, extId }, a) => { extId = text(extId, 'the bank reference', 60); const k = String(code || '').toUpperCase().replace(/^BES-?/, ''); if (!db.list('bookings', (b) => b.code === k).length && !K.byCode(k)) no('No booking has that code.'); const p = takePayment({ code: k, amount: cents(amount), method: 'transfer', extId: 'man:' + extId }); if (p.repeat) no('A payment with that bank reference was already added.'); log(a, 'Added payment', { ref: k, amount }); return p; }],
    payoutPaid: [OFFICE, ({ id: i, amount, ref }, a) => { const p = need('payouts', i, 'Payout'); if (p.status !== 'due') no('This payout was already paid.'); if (p.amount !== Number(amount)) no('The amount has changed. Check it and try again.', 409); Object.assign(p, { status: 'paid', ref: text(ref, 'the bank reference', 60), paidAt: now(), by: a.name }); db.put('payouts', p); log(a, 'Paid owner', { ref: p.ref, amount: p.amount }); sms(db.get('users', p.ownerId).phone, `BES: ${N$(p.amount)} was paid to your bank account. Reference ${p.ref}.`, 'payout'); return p; }],
    refundPaid: [OFFICE, ({ id: i, ref }, a) => { const r = need('refunds', i, 'Refund'); if (r.status === 'open') no('The passenger has not asked for this money yet.'); if (r.status !== 'asked') no('This refund is already closed.'); if (r.kind === 'problem' && !r.okAt) no('Decide on this report first.'); Object.assign(r, { status: 'paid', ref: text(ref, 'the bank reference', 60), paidAt: now(), by: a.name }); db.put('refunds', r); log(a, 'Paid refund', { ref: r.ref, amount: r.amount }); sms(r.phone, `BES: ${N$(r.amount)} for ${r.code} was returned to you. Reference ${r.ref}.`, 'refund'); return r; }],
    refundDecide: [OFFICE, ({ id: i, amount, note }, a) => { const r = need('refunds', i, 'Refund'); if (r.kind !== 'problem' || r.status !== 'asked' || r.okAt) no('This report is already decided.'); const m = cents(amount), b = db.get('bookings', r.bookingId), tr = db.get('trips', b.tripId), max = b.paid - (b.refund || 0); if (m > max) no(`The most you can return is ${N$(max)}.`); note = text(note, 'the reason for your decision', 160);
      if (m) { b.refund = (b.refund || 0) + m; P.unearn(b, m); db.put('bookings', b); db.put('refunds', { ...r, amount: m, note, okAt: now(), okBy: a.name }); if (tr.released) settle(tr.ownerId); } else db.put('refunds', { ...r, status: 'declined', note, okBy: a.name }); log(a, m ? 'Approved refund' : 'Declined refund', { ref: r.code, amount: m, reason: note }); sms(r.phone, m ? `BES: ${N$(m)} was approved for ${r.code}. ${note}. We pay within ${cfg().refundDays} working days.` : `BES: your refund request for ${r.code} was not approved. ${note}. Questions: ${cfg().helpPhone}`, 'refund'); return { ok: true }; }],
    addUser: [OFFICE, async ({ role, name: n, phone, pin, email }, a) => { if (!['agent', 'admin'].includes(role)) no('Choose the type of account.'); phone = cleanPhone(phone); const login = cleanEmail(email, role === 'admin' && strictOffice), mail = role === 'admin' && strictOffice; if (!mail && !/^\d{6}$/.test(String(pin))) no('The PIN must be 6 digits.'); const h = mail ? '' : await hash(String(pin));
      return db.tx(() => { if (db.list('users', (u) => u.phone === phone).length) no('This number already has an account.'); if (login && byLogin(login)) no('This email already has an account.'); const u = { id: id('u'), t: now(), role, name: text(n, 'the name', 60), phone, pin: h, ...(login ? { login } : {}) }; db.put('users', u); log(a, 'Added ' + role, { ref: u.name }); return { id: u.id }; }); }],
    addDevice: [OFFICE, async ({ type, name: n, busId, town }, a) => { if (!['kiosk', 'tracker'].includes(type)) no('Choose kiosk or tracker.'); const key = secret() + secret(), h = await hash(key); return db.tx(() => { const d = { id: pick(8), type, t: now(), key: h, name: text(n, 'a name for the device', 60) }; if (type === 'tracker') d.busId = need('buses', busId, 'Bus').id; else d.town = TOWNS[town] ? town : no('Choose the town.'); db.put('devices', d); log(a, 'Added ' + type, { ref: d.name }); return { id: d.id, key }; }); }],
    removeDevice: [OFFICE, ({ id: i }, a) => { const d = need('devices', i, 'Device'); db.del('devices', d.id); log(a, 'Removed device', { ref: d.name }); return { ok: true }; }],
    setConfig: [OFFICE, (g, a) => { const c = cfg(), num = (k, lo, hi) => { if (g[k] !== undefined) { const v = Number(g[k]); if (!(v >= lo && v <= hi)) no(`Check the value for ${k}.`); c[k] = v; } }; num('commission', 0, 30); num('cardCost', 0, 10); num('parcelFee', 0, 50); num('parcelMax', 0, 2e6); if (g.parcelPrice) c.parcelPrice = { s: cents(g.parcelPrice.s, 'the price'), m: cents(g.parcelPrice.m, 'the price') }; if (g.bags) c.bags = text(g.bags, 'the luggage text', 300); if (g.points) c.points = P.setRules(g.points); num('holdback', 0, 100); num('cancelFee', 0, 100); num('lateHours', 0, 48); num('problemHours', 1, 720); num('refundDays', 1, 60); num('refundAfterCall', 0, 100); num('bookingCutoff', 0, 120); num('askSeconds', 30, 300); num('calmMinutes', 0, 120); num('quietMinutes', 5, 240); num('speedLimit', 40, 160);
      if (g.payoutAt) c.payoutAt = ['full', 'departed'].includes(g.payoutAt) ? g.payoutAt : c.payoutAt; if (g.methods) c.methods = { dpo: !!g.methods.dpo, transfer: !!g.methods.transfer, agent: !!g.methods.agent }; if (g.bank) c.bank = Object.fromEntries(['name', 'bank', 'account', 'branch'].map((k) => [k, text(g.bank[k], 'the bank details', 60)])); if (g.helpPhone) c.helpPhone = text(g.helpPhone, 'the help number', 30); if (g.officePhone) c.officePhone = cleanPhone(g.officePhone); if (g.backupPhone !== undefined) c.backupPhone = cleanPhone(g.backupPhone, false);
      if (g.tariff) { const { from, to, amount } = g.tariff; if (!pathBetween(from, to)) no('Choose two different towns.'); const x = { ...c.tariffs }; delete x[`${to}|${from}`]; x[`${from}|${to}`] = cents(amount, 'the highest fare'); c.tariffs = x; } db.put('config', { ...c, id: 'main' }); log(a, 'Changed settings'); return c; }],
    msgOpen: [OFFICE, ({ id: i }, a) => { const m = need('messages', i, 'Message'); if (hasPin(m)) no('A first PIN is private. It cannot be sent by hand.'); if (!waiting(m)) no('This message is not waiting any more.'); db.put('messages', { ...m, status: 'opened', by: a.name, sentAt: now() }); return { ok: true }; }],
    msgBack: [OFFICE, ({ id: i }) => { const m = need('messages', i, 'Message'); if (!['opened', 'skipped'].includes(m.status)) no('This message cannot be put back.'); if (m.key && db.list('messages', (x) => x.key === m.key && x.t > m.t).length) no('There is a newer message for this person.'); db.put('messages', { ...m, status: 'queued', until: Math.max(m.until || 0, now() + 10 * MIN) }); return { ok: true }; }],
    msgSkip: [OFFICE, ({ id: i }, a) => { const m = need('messages', i, 'Message'); if (!waiting(m)) no('This message is not waiting any more.'); db.put('messages', { ...m, status: 'skipped', by: a.name }); if (m.kind === 'safety') log(a, 'Did not send a safety message', { ref: m.phone }); return { ok: true }; }],
    launchCheck: [OFFICE, ({ id: key, ok, note }, a) => { if (!Object.hasOwn(CHECKS, key)) no('Unknown check.'); const c = cfg(); c.checks = { ...c.checks }; if (ok) c.checks[key] = { t: now(), by: a.name, note: text(note, 'the reference, date or person', 160) }; else { delete c.checks[key]; if (CHECKS[key].for === 'open') c.open = false; else c.parcelsOn = false; } db.put('config', { ...c, id: 'main' }); log(a, ok ? 'Confirmed for launch' : 'Took back a launch check', { ref: CHECKS[key].label, reason: note }); return launch(); }],
    launchSwitch: [OFFICE, ({ what, on }, a) => { if (!['open', 'parcelsOn'].includes(what)) no('Unknown switch.'); const c = cfg(), l = launch(); if (on) { const left = l.list.filter((x) => x.for === what && !x.ok); if (left.length) no(`First: ${left.map((x) => x.label.toLowerCase()).join('; ')}.`); } c[what] = !!on; db.put('config', { ...c, id: 'main' }); log(a, `${on ? 'Opened' : 'Closed'} ${what === 'open' ? 'bookings' : 'parcels'}`); return launch(); }],
    desk: [DESK, (_, a) => ({ due: agentDue(a.id), sales: db.list('payments', (p) => p.agentId === a.id).sort((x, y) => y.t - x.t).slice(0, 30) })],
    deskFind: [DESK, ({ code }) => { const k = String(code || '').toUpperCase().trim().replace(/^BES-?/, ''), b = db.list('bookings', (x) => x.code === k)[0], q = !b && (K.byCode(k) ?? no('No booking has that code.', 404)); if (q) { const w = K.view(q, 'sender'); return { code: q.code, parcel: true, status: w.paid ? 'paid' : w.status === 'logged' && q.method !== 'owner' ? 'held' : w.status === 'logged' ? 'cash' : w.status, total: q.total, seats: [], what: q.what, holdUntil: q.holdUntil, from: q.from, to: q.to, reg: w.trip.bus.reg, brand: w.trip.bus.brand }; } const v = bookingView(b); return { code: v.code, status: v.status, total: v.total, seats: v.seats, holdUntil: v.holdUntil, from: v.trip.from, to: v.trip.to, reg: v.trip.bus.reg, brand: v.trip.bus.brand }; }],
    deskPay: [DESK, ({ code }, a) => { const b = db.list('bookings', (x) => x.code === code)[0] ?? K.byCode(code) ?? no('No booking has that code.', 404), q = !!b.pin; if (q ? b.status !== 'logged' || b.paid || !K.holds(b) || b.method === 'owner' : b.status !== 'held' || !live(b)) no('This booking cannot be paid. The hold has ended or it is already paid.'); const p = takePayment({ code, amount: b.total, method: 'agent', extId: 'cash:' + b.id }); p.agentId = a.id; db.put('payments', p); log(a, 'Took cash', { ref: code, amount: b.total }); return q ? K.view(K.byCode(code), 'sender') : bookingView(db.get('bookings', b.id)); }],
    handIn: [OFFICE, ({ agentId, amount }, a) => { const u = need('users', agentId, 'Agent'), m = cents(amount), d = agentDue(u.id); if (!m || m > d) no(`${u.name} owes ${N$(d)}.`); db.put('handins', { id: id('h'), t: now(), agentId, amount: m, by: a.name }); log(a, 'Received cash from ' + u.name, { amount: m }); return { due: agentDue(u.id) }; }],

    // devices
    points: [['device'], ({ points, battery, signal }, a) => { const d = db.get('devices', a.id); if (d.type !== 'tracker') no('Not a tracker.', 403); db.put('devices', { ...d, seen: now(), battery, signal }); const tr = db.list('trips', (t) => t.busId === d.busId && t.status === 'departed')[0]; if (tr) track(tr, (Array.isArray(points) ? points : []).slice(0, 200), 'tracker'); return { ok: true, trip: !!tr, now: now() }; }],
    event: [['device'], (e, a) => { const d = db.get('devices', a.id); if (d.type !== 'tracker') no('Not a tracker.', 403); const bus = db.get('buses', d.busId); db.put('devices', { ...d, seen: now() });
      if (['impact', 'rollover', 'sos'].includes(e.kind)) return { id: S.raise(bus, { ...e, ask: false, ref: '' }, d.name).id }; if (e.kind === 'ok') { db.list('incidents', (n) => n.busId === bus.id && ['asking', 'suspected'].includes(n.status)).forEach((n) => S.reply(n, 'ok', { role: 'driver', name: 'Driver button' })); return { ok: true }; }
      const tr = db.list('trips', (t) => t.busId === bus.id && t.status === 'departed')[0]; if (tr && ['brake', 'turn', 'bump'].includes(e.kind)) { tr.events = [...(tr.events || []), { t: now(), kind: e.kind, g: Number(e.g) || null }].slice(-60); db.put('trips', tr); } return { ok: true }; }],
    beat: [['device'], ({ paper, info }, a) => { const d = db.get('devices', a.id); db.put('devices', { ...d, seen: now(), paper: paper !== false, info: text(info, 'info', 60, false) }); return { town: d.town, now: now(), help: cfg().helpPhone }; }],
  };
  function agentDue(i) { return db.list('payments', (p) => p.agentId === i).reduce((s, p) => s + p.amount, 0) - db.list('handins', (h) => h.agentId === i).reduce((s, h) => s + h.amount, 0); }

  // What must be true before real money moves. 'auto' is read from the settings, the others are confirmed by a person in the office.
  const CHECKS = {
    bon: { for: 'open', label: 'Bank of Namibia has answered about holding passenger money', hint: 'Payment System Management Act 14 of 2023. Write the date and reference of the letter.' },
    trust: { for: 'open', label: 'Passenger money has its own bank account', hint: 'Not mixed with the money of BES.' },
    lawyer: { for: 'open', label: 'A lawyer has checked the agreement, refund rules, privacy notice and consents', hint: 'Write the name and date.' },
    fares: { for: 'open', label: 'The highest fares are the approved ones', hint: 'Enter them under Rules. The example fares are guesses.' },
    phones: { for: 'open', label: 'Someone answers the alarm number day and night', hint: 'Write who.' },
    cran: { for: 'parcelsOn', label: 'CRAN has given a postal licence, or wrote that none is needed', hint: 'Communications Act 8 of 2009, section 95. Write the licence number or letter date.' },
    ra: { for: 'parcelsOn', label: 'The Roads Authority says these buses may carry parcels for payment', hint: 'The permit of each bus must allow it.' },
    cover: { for: 'parcelsOn', label: 'It is decided who pays when a parcel is lost', hint: 'Insurance, or the owner agreement.' },
  };
  function launch() {
    const c = cfg(), auto = [['Bank account of BES is filled in', c.bank.account !== DEFAULTS.bank.account], ['Help and alarm numbers are filled in', c.helpPhone !== DEFAULTS.helpPhone && (c.demo || c.officePhone !== DEFAULTS.officePhone)], ['At least one owner, bus and driver is approved', db.list('buses', (b) => b.approved && b.driverId).length > 0]].map(([label, ok]) => ({ for: 'open', label, ok, auto: true }));
    return { open: c.open !== false, parcelsOn: !!c.parcelsOn, list: [...auto, ...Object.entries(CHECKS).map(([key, x]) => ({ id: key, ...x, ok: !!c.checks?.[key], by: c.checks?.[key] || null }))] };
  }
  function tick() {
    db.tx(() => {
      R.tick(); P.tick(); K.tick(); const touched = new Set();
      for (const b of db.list('bookings', (x) => x.status === 'held' && x.holdUntil <= now())) { drop(b, 'expired'); touched.add(b.tripId); }
      for (const t of touched) { const tr = db.get('trips', t); checkFull(tr); tellWatchers(tr); }
      S.tick(); for (const m of db.list('messages', (x) => waiting(x) && now() >= (x.until || x.t + lifeOf('')))) db.put('messages', { ...m, status: 'old' });
      for (const tr of db.list('trips', (t) => t.status === 'open' && t.leaveBy <= now() && !t.nagged)) { tr.nagged = true; db.put('trips', tr); sms(db.get('users', tr.ownerId).phone, `BES: ${busName(db.get('buses', tr.busId))} has reached its latest leaving time. Close sales and call boarding, or cancel the trip.`, 'nag'); }
    });
  }
  return {
    actions: A, saveDoc: R.saveDoc, docFor: R.docFor, takePayment: (p) => db.tx(() => takePayment(p)), tick, bookingByToken: (t) => byToken(t), parcelByToken: (t) => K.byToken(t), parcelLive: (p) => K.holds(p), customer: P.customer, bookingByCode: (c) => db.list('bookings', (b) => b.code === c)[0],
    isLive: live, config: cfg,
    async call(action, args = {}, actor = { role: 'public' }) {
      const a = Object.hasOwn(A, action) ? A[action] : no('Unknown request.', 404); if (a[0] && !a[0].includes(actor.role)) no(actor.role === 'public' ? 'Please sign in.' : 'You are not allowed to do this.', actor.role === 'public' ? 401 : 403);
      if (args === null || typeof args !== 'object') no('Bad request.'); return a[1].constructor.name === 'AsyncFunction' ? a[1](args, actor) : db.tx(() => a[1](args, actor));
    },
    loginEmail(email) { const u = byLogin(String(email).toLowerCase()); if (!u) no('No BES staff or owner account uses this email. Bus owners: sign in with your cellphone number first, then add your email.', 403); if (u.role === 'driver' && u.stopped) no('This driver account was stopped. Please call BES.', 403); return u; },
    linkEmail: (userId, email) => db.tx(() => { const e = cleanEmail(email, true), u = need('users', userId, 'Account'), o = byLogin(e); if (o && o.id !== u.id) no('This email already belongs to another account.'); u.login = e; db.put('users', u); log(u, 'Added email sign-in'); return u; }),
    firstAdmin: (name, email) => db.tx(() => { const e = cleanEmail(email, true); if (db.list('users', (u) => u.role === 'admin').length) return false; db.put('users', { id: id('u'), t: now(), role: 'admin', name, phone: '', pin: '', login: e }); if (!db.get('config', 'main')) db.put('config', { ...cfg(), id: 'main', open: false, parcelsOn: false }); return true; }),
    async login({ phone, pin }) { const p = cleanPhone(phone), u = db.list('users', (x) => x.phone === p)[0]; if (u?.role === 'admin' && strictOffice) no('Office staff sign in with their email.', 403); const ok = await verify(String(pin ?? ''), u?.pin ?? ''); if (!u || !ok) no('The number or PIN is not right.', 401); if (u.role === 'driver' && u.stopped) no('This driver account was stopped. Please call BES.', 403); return u; },
  };
}
