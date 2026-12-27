// Example people, buses and trips, made by running the real rules through a few pretend hours.
import { createCore } from './bes.js';
import { routeOf, pointAt } from './route.js';
import { PAPERS, needed } from './registry.js';

const MIN = 60e3, HOUR = 60 * MIN;
export const DEMO_USERS = { owner: '+264815550101', driver: '+264815550111', admin: '+264815550100', agent: '+264815550120' };
export const DEMO_CUSTOMER = { uid: 'demo:selma@example.com', email: 'selma@example.com', name: 'Selma Shikongo' };
export const DEMO_PIN = '123456';
const BRANDS = ['Okalongo Liner', 'Oshana Express', 'Kavango Star', 'Omuthiya Shuttle', 'Namib Coast Line', 'Welwitschia Travel', 'Southern Cross', 'Zambezi Liner', 'Etosha Connect'];
const NAMES = `Selma Shikongo,Petrus Amukoto,Maria Haufiku,Johannes Iipinge,Frieda Nghipandulwa,Simon Hamutenya,Ndapewa Shilongo,Gerson Kahorere,Anna Muyongo,Lukas Nangombe,Helena Katjivena,Elias Sitali,Rauna Kapenda,David Swartbooi,Martha Goagoses,Tomas Iyambo,Saima Nuuyoma,Willem Beukes,Kaino Mbambo,Festus Uushona,Lahja Ekandjo,Josef Tjiueza,Emilia Hausiku,Paulus Namwandi,Loide Kambonde,Andreas Garises,Toini Shaanika,Moses Lifasi,Hilma Angula,Erastus Mwanyekele`.split(',');

// A picture that stands in for a real document.
export function exampleDoc(d) {
  const p = PAPERS[d.of][d.kind], line = (y, t, s = 26) => `<text x="60" y="${y}" font-size="${s}" font-family="Arial" fill="#0f1f3a">${String(t).replace(/[^\w ,.()-]/g, ' ')}</text>`, date = (t) => new Date(t).toISOString().slice(0, 10);
  const bus = '<g transform="translate(420 330) scale(7)"><path d="M-24 -20q0-8 8-8h32q8 0 8 8V18h-48z" fill="#0b46b8"/><path d="M-19 -19q0-4 4-4h30q4 0 4 4V0h-38z" fill="#fff"/><path d="M-24 10h48v8h-48z" fill="#a81b10"/><circle cx="-14" cy="19" r="6" fill="#0f1f3a"/><circle cx="14" cy="19" r="6" fill="#0f1f3a"/></g>';
  return { type: 'image/svg+xml', data: btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 560"><rect width="840" height="560" fill="#f4f8fd" stroke="#6d6f71" stroke-width="6"/><rect width="840" height="90" fill="#5fa4f2"/>${line(58, p.label.toUpperCase(), 32)}${d.kind === 'photo' ? bus : [d.number && 'Number: ' + d.number, d.detail, d.issued && 'Issued: ' + date(d.issued), d.until && !d.issued && 'Valid until: ' + date(d.until)].filter(Boolean).map((t, i) => line(180 + i * 60, t)).join('')}<text x="420" y="500" font-size="44" font-family="Arial" font-weight="bold" fill="#0b46b8" text-anchor="middle">EXAMPLE, NOT A REAL DOCUMENT</text></svg>`) };
}

export async function seed(db, { now, randomBytes, hash = async (s) => s }) {
  let t = now(); const real = t, core = createCore({ db, now: () => t, randomBytes, hash });
  db.put('config', { id: 'main', parcelsOn: true, bank: { name: 'BES Trust Account (example)', bank: 'Example Bank', account: '000 123 456', branch: '000-111' }, helpPhone: '+264 61 555 0199', checks: Object.fromEntries(['bon', 'trust', 'lawyer', 'fares', 'phones', 'cran', 'ra', 'cover'].map((k) => [k, { t: real, by: 'Example', note: 'Example only' }])) });
  const pin = await hash(DEMO_PIN), user = (id, role, name, phone, x = {}) => { const u = { id, role, name, phone, pin, t: real - 90 * 24 * HOUR, ...x }; db.put('users', u); return u; };
  const admin = user('uadmin', 'admin', 'Ndeshi Hango', DEMO_USERS.admin, { login: 'office@example.com' });
  const own = [user('uown1', 'owner', 'Matheus Nekongo', DEMO_USERS.owner, { login: 'owner@example.com', bank: 'Example Bank, account 000 111 222' }), user('uown2', 'owner', 'Christa Garoeb', '+264815550102', { bank: 'Example Bank, account 000 333 444' }), user('uown3', 'owner', 'Boniface Simasiku', '+264815550103', { bank: 'Example Bank, account 000 555 666' })];
  user('uagent', 'agent', 'Open Market desk', DEMO_USERS.agent);
  let pn = 0; const papers = (of, row, status, x = {}) => { for (const k of needed(of, row)) { const p = PAPERS[of][k], d = { id: 'doc' + ++pn, t: real - 40 * 24 * HOUR, of, ref: row.id, ownerId: of === 'owner' ? row.id : row.ownerId, kind: k, status, by: 'Example', number: p.number ? `EX-${2000 + pn * 7}` : '', detail: p.detail ? 'Windhoek to the northern regions and back' : '', type: 'image/svg+xml', size: 1000 }; if (p.date === 'issued') { d.issued = real - 30 * 24 * HOUR; if (p.renew) d.until = d.issued + p.renew; } else if (p.date === 'until') d.until = real + (x[k] || 150 + pn % 9 * 20) * 24 * HOUR; db.put('docs', d); } };
  for (const o of own) { Object.assign(o, { kind: 'person', town: 'Windhoek', address: '1 Example Street', source: 'online', approvedAt: o.t }); db.put('users', o); papers('owner', o, 'ok'); }
  const bus = (id, o, reg, name, colour, seats, driver, k, approved = true) => { db.put('buses', { id, brand: BRANDS[k - 1], bags: k === 1 ? 'One bag up to 20 kg is free. Extra bags from N$30, paid to the driver.' : '', ownerId: own[o].id, reg, name, colour, seats, gvm: seats > 40 ? 19000 : seats > 16 ? 5500 : 3200, driver, driverId: id === 'v1' ? 'udrv' : 'dr' + k, driverPhone: id === 'v1' ? DEMO_USERS.driver : `+2648155502${String(k).padStart(2, '0')}`, approved, source: approved ? 'online' : 'paper', formNo: approved ? '' : 'B-0012', t: real - 60 * 24 * HOUR });
    const b = db.get('buses', id), d = { id: b.driverId, ownerId: b.ownerId, t: b.t, name: driver, phone: b.driverPhone, dob: real - (29 + k * 2) * 365.25 * 24 * HOUR, code: seats > 40 ? 'C' : 'C1', approved, source: b.source, formNo: approved ? '' : 'D-0031' }; if (!approved) { b.driverId = ''; b.driver = ''; b.driverPhone = ''; db.put('buses', b); } db.put('drivers', d); papers('bus', b, approved ? 'ok' : 'waiting', id === 'v3' ? { disc: 12, roadworthy: 12 } : {}); papers('driver', d, approved ? 'ok' : 'waiting');
    if (approved) db.put('devices', { id: 'trk' + id, type: 'tracker', name: `Tracker ${reg}`, busId: id, key: '-', t: real - 50 * 24 * HOUR, seen: real }); };
  bus('v1', 0, 'N 1201 SH', 'Toyota Coaster', 'White', 22, 'Abed Shivute', 1); bus('v2', 0, 'N 3340 SH', 'Toyota Coaster', 'Silver', 22, 'Tangeni Aushona', 2); bus('v3', 0, 'N 8825 W', 'Toyota Quantum', 'White', 14, 'Ismael Nakale', 3); bus('v4', 0, 'N 5107 SH', 'Mercedes Sprinter', 'Blue', 18, 'Vilho Ashipala', 4, false);
  bus('v5', 1, 'N 1702 WB', 'Toyota Quantum', 'White', 14, 'Ruben Gurirab', 5); bus('v6', 1, 'N 2218 W', 'Iveco Daily', 'White', 22, 'Eliaser Dausab', 6); bus('v7', 1, 'N 9034 W', 'Toyota Quantum', 'Red', 14, 'Hendrik Witbooi', 7);
  bus('v8', 2, 'N 6610 KA', 'Scania coach', 'Yellow', 44, 'Kachana Mutelo', 8); bus('v9', 2, 'N 4471 R', 'Toyota Coaster', 'White', 22, 'Sikongo Kudumo', 9);
  papers('owner', user('uapp', 'applicant', 'Sakaria Haimbodi', '+264815550130', { kind: 'person', town: 'Outapi', address: '2 Example Street', fleet: 2, source: 'online', bank: 'Example Bank, account 000 777 888', sentAt: real - 5 * HOUR }), 'waiting');
  db.put('users', { ...user('udrv', 'driver', 'Abed Shivute', DEMO_USERS.driver), ownerId: 'uown1' });
  for (const [id, name, town] of [['ksk1', 'Kiosk, Windhoek mall', 'windhoek'], ['ksk2', 'Kiosk, Oshakati mall', 'oshakati'], ['ksk3', 'Kiosk, Rundu market', 'rundu']]) db.put('devices', { id, type: 'kiosk', name, town, key: '-', t: real - 40 * 24 * HOUR, seen: real - (id === 'ksk3' ? 3 * HOUR : MIN), paper: id !== 'ksk2', info: 'Door closed, 41 C' });

  let n = 0; const sys = (o) => own[o], person = () => { const k = n++; return { name: NAMES[k % NAMES.length], phone: `+26481555${String(1000 + k)}` }; };
  const trip = async (o, busId, from, to, fare, at, leaveIn, place) => { t = real - at * HOUR; return (await core.call('openTrip', { busId, from, to, fare: fare * 100, leaveBy: Math.round((real + leaveIn * HOUR) / (15 * MIN)) * 15 * MIN, place, parcelRoom: o === 1 ? 4 : 8 }, sys(o))).id; };
  const sell = async (id, count, to, { from, pay = true, seats } = {}) => { const tr = db.get('trips', id); for (let k = 0; k < count; k++) { const p = person(); t += 40e3; const b = await core.call('book', { tripId: id, from: from || tr.stops[0], to: to || tr.stops.at(-1), names: [p.name], seats: seats && [seats[k]], phone: p.phone, family: n % 3 ? `+26481555${String(3000 + n)}` : '', method: 'transfer', channel: n % 4 ? 'web' : 'kiosk' }); if (pay) core.takePayment({ code: b.code, amount: b.total, method: n % 3 ? 'transfer' : 'dpo', extId: 'demo' + n }); } };
  const parcel = async (o, tripId, to, g, take) => { const tr = db.get('trips', tripId), p = person(), q = person(); t += 40e3; const x = await core.call('parcelLog', { tripId, from: tr.stops[0], to, size: 's', value: 30000, idNo: 'EX-100200', name: p.name, phone: p.phone, toName: q.name, toPhone: q.phone, method: 'owner', agree: 'yes', ...g }); if (x.method !== 'owner') core.takePayment({ code: x.code, amount: x.total, method: x.method, extId: 'demo' + x.id }); if (take) await core.call('parcelTake', { id: x.id, seen: true }, sys(o)); return x; };
  const go = async (o, id, ago, place) => { t = real - (ago + .7) * HOUR; await core.call('callBoarding', { tripId: id, place, boardFrom: t + 5 * MIN, leaveAt: real - ago * HOUR }, sys(o)); t = real - ago * HOUR; await core.call('depart', { tripId: id, missing: 'onboard' }, sys(o)); for (let m = ago * 60; m > 0; m -= 2) { t = real - m * MIN; step(core, db, t); } t = real; };

  let id = await trip(0, 'v1', 'windhoek', 'oshakati', 400, 9, -4, 'Katutura open market, gate 2'); await sell(id, 14); await sell(id, 3, 'tsumeb'); await sell(id, 2, 'otjiwarongo'); await sell(id, 3, 'ondangwa'); await parcel(0, id, 'oshakati', { what: 'School books' }, true); await parcel(0, id, 'tsumeb', { what: 'Shoes', method: 'transfer' }, true); await go(0, id, 3.4, 'Katutura open market, gate 2');
  const due = db.list('payouts', (p) => p.ownerId === 'uown1')[0]; t = real - 3 * HOUR; await core.call('payoutPaid', { id: due.id, amount: due.amount, ref: 'EFT 20418' }, admin);
  id = await trip(2, 'v8', 'windhoek', 'katima', 680, 12, -6, 'Katutura open market, gate 4'); await sell(id, 24); await sell(id, 9, 'rundu'); await sell(id, 6, 'grootfontein'); await sell(id, 5, 'divundu'); await go(2, id, 5.6, 'Katutura open market, gate 4');
  id = await trip(1, 'v5', 'walvisbay', 'windhoek', 280, 5, -1, 'Kuisebmund market'); await sell(id, 11); await sell(id, 3, 'karibib'); await go(1, id, 1.7, 'Kuisebmund market');
  id = await trip(0, 'v2', 'windhoek', 'oshakati', 400, 3, 4, 'Katutura open market, gate 2'); await sell(id, 13); await sell(id, 3, 'otjiwarongo'); await sell(id, 2, 'tsumeb'); t = real - 6 * MIN; await sell(id, 1, null, { pay: false });
  id = await trip(0, 'v3', 'windhoek', 'rundu', 400, 4, 1.5, 'Katutura open market, gate 1'); await sell(id, 12); await sell(id, 2, 'otjiwarongo'); await parcel(0, id, 'rundu', { what: 'Phone charger and clothes' }); await parcel(0, id, 'rundu', { what: 'Kitchen pots', size: 'm', method: 'transfer' }); t = real - 20 * MIN; await core.call('callBoarding', { tripId: id, place: 'Katutura open market, gate 1', boardFrom: real - 5 * MIN, leaveAt: real + 40 * MIN }, sys(0));
  t = real - 3 * MIN; for (const b of db.list('bookings', (x) => x.tripId === id).slice(0, 5)) await core.call('checkIn', { tripId: id, code: b.code }, sys(0));
  id = await trip(2, 'v9', 'oshakati', 'windhoek', 400, 5, 5, 'Oshakati open market'); await sell(id, 12); await sell(id, 3, 'tsumeb');
  const one = db.list('bookings', (x) => x.tripId === id)[2]; t = real - 30 * MIN; await core.call('cancel', { token: one.token, how: 'wallet', detail: 'Example wallet, 081 555 1115' });
  // a passenger with an account and points
  const me = core.customer(DEMO_CUSTOMER); db.put('customers', { ...me, phone: '+264815551000' }); [[40, 28], [68, 61], [40, 96], [28, 130], [464, 150]].forEach(([k, d], i) => db.put('points', { id: 'qdemo' + i, t: real - d * 24 * HOUR, customerId: me.id, n: k, why: i === 4 ? 'Earned on earlier trips' : 'Earned', ref: '' }));
  t = real - 25 * MIN; const mine = await core.call('book', { tripId: id, from: 'oshakati', to: 'windhoek', names: [me.name], phone: '+264815551000', method: 'transfer' }, { id: me.id, role: 'customer', name: me.name }); core.takePayment({ code: mine.code, amount: mine.total, method: 'transfer', extId: 'demo-selma' });
  id = await trip(1, 'v6', 'windhoek', 'walvisbay', 280, 3, 3, 'Katutura open market, gate 3'); await sell(id, 9); await sell(id, 3, 'swakopmund');
  id = await trip(1, 'v7', 'windhoek', 'keetmanshoop', 300, 2, 6, 'Rhino Park'); await sell(id, 4); await sell(id, 2, 'mariental');
  db.put('config', { ...(db.get('config', 'main') || {}), id: 'main', demo: real });
}

// Move every example bus along its road, as its tracker would report it.
export function step(core, db, t) {
  for (const tr of db.list('trips', (x) => x.status === 'departed')) {
    if (tr.last?.by === 'phone' && t - tr.last.t < 2 * MIN) continue; // a real phone is moving this bus
    const r = routeOf(tr.stops); let at = tr.last?.t ?? tr.departedAt, km = tr.km || 0; const pts = [], reached = { ...tr.reached }; const gap = Math.max(4900, Math.min(2 * MIN, (t - at) / 6));
    while (at + gap <= t && pts.length < 200) {
      at += gap; const stop = Object.entries(reached).find(([i, s]) => +i && at - s < 7 * MIN && Math.abs(r.stopKm[i] - km) < 2), kmh = stop ? 0 : 91 + 8 * Math.sin(km / 7);
      km = Math.min(r.km, km + kmh * gap / HOUR); r.stopKm.forEach((k, i) => { if (i && !reached[i] && km >= k - 1.5) reached[i] = at; });
      const [lng, lat] = pointAt(r, km); pts.push({ t: at, lat, lng, kmh: Math.round(kmh) });
    }
    if (pts.length) db.tx(() => core.actions.points[1]({ points: pts, battery: 97, signal: 71 }, { role: 'device', id: 'trk' + tr.busId, name: 'Tracker' }));
  }
  core.tick(); // the example pretends that ordinary messages have left. Safety messages wait, to show how the office sends them
  const m = db.list('messages', (x) => x.status === 'queued' && x.kind !== 'safety' && t - x.t > 2 * MIN); if (m.length) db.tx(() => m.forEach((x) => db.put('messages', { ...x, status: 'opened', by: 'Example' })));
}
