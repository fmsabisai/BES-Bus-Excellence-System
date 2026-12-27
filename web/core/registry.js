// Registration: bus owners apply, then add buses and drivers. The office checks every document before anything goes on the road.
// Law used here (checked December 2026, see docs/registration.md):
//   Regs 2001 = Road Traffic and Transport Regulations, 2001 (GN 53/2001, as amended). Act 74 of 1977 = Road Transportation Act.
const DAY = 864e5, YEAR = 365 * DAY;
export const MIN_AGE = 25; // Regs 2001, regulation 129(1)(b), for a professional authorisation to carry passengers

// date: 'until' = an expiry date is needed, 'until?' = only if the paper has one, 'issued' = date of issue (max = how old it may be, renew = when BES wants a new one)
export const PAPERS = {
  owner: {
    form: { label: 'Signed application form', hint: 'A scan or photo of the paper form, with the signatures.', need: 'paper' },
    id: { label: 'ID or passport', hint: 'A certified copy. For a company: every member or director.', need: true, number: 'ID or passport number' },
    company: { label: 'Company registration', hint: 'From BIPA, with the names of the members or directors.', need: 'company', number: 'Registration number' },
    conduct: { label: 'Police certificate of conduct', hint: 'Not older than 6 months.', need: true, date: 'issued', max: 183, renew: 2 * YEAR, law: 'Also asked for by the Roads Authority for a road carrier permit.' },
    bank: { label: 'Bank confirmation letter', hint: 'Not older than 3 months. BES pays only into this account.', need: true, date: 'issued', max: 92 },
    tax: { label: 'NamRA tax good standing', hint: 'Shows that your tax is in order.', date: 'until?' },
    social: { label: 'Social Security good standing', hint: 'For owners who employ drivers.', date: 'until?' },
  },
  bus: {
    form: { label: 'Signed application form', hint: 'A scan or photo of the paper form, with the signatures.', need: 'paper' },
    permit: { label: 'Road carrier permit', hint: 'The public permit for this bus. Some permits have no end date.', need: true, number: 'Permit number', detail: 'Routes written on the permit', date: 'until?', law: 'Act 74 of 1977: nobody may carry passengers for payment without a permit.' },
    operator: { label: 'Operator card, category P', hint: 'The passenger operator card from NaTIS.', need: true, number: 'Card number', date: 'until?', law: 'Regs 2001, regulations 284 to 286.' },
    roadworthy: { label: 'Roadworthy certificate', hint: 'It ends together with the licence disc.', need: true, number: 'Certificate number', date: 'until', law: 'Regs 2001, regulations 153 and 160.' },
    disc: { label: 'Vehicle licence disc', hint: 'Valid for 12 months.', need: true, number: 'Disc number', date: 'until', law: 'Regs 2001, regulation 33.' },
    registration: { label: 'Vehicle registration certificate', hint: 'Shows the owner, number plate and weight (GVM).', need: true, number: 'Vehicle register number' },
    photo: { label: 'Photo of the bus', hint: 'From the front, with the name and number plate clear.', need: true },
    insurance: { label: 'Passenger liability insurance', hint: 'Cover for passengers.', number: 'Policy number', date: 'until?' },
  },
  driver: {
    form: { label: 'Signed application form', hint: 'A scan or photo of the paper form, with the signatures.', need: 'paper' },
    licence: { label: 'Driving licence', hint: 'Both sides of the card.', need: true, number: 'Licence number', date: 'until', law: 'Regs 2001, regulation 103: the code must fit the weight of the bus.' },
    prof: { label: 'Professional authorisation, category P', hint: 'The endorsement that allows carrying passengers for payment.', need: true, date: 'until', law: 'Regs 2001, regulation 127.' },
    id: { label: 'ID or passport', hint: 'A certified copy.', need: true, number: 'ID or passport number' },
    medical: { label: 'Medical certificate', hint: 'From a doctor, not older than 12 months.', need: true, date: 'issued', max: 366, renew: YEAR, law: 'Regs 2001, regulations 128 and 129: the driver must be medically fit.' },
    conduct: { label: 'Police certificate of conduct', hint: 'Not older than 6 months. Shows drunk or reckless driving and violence.', need: true, date: 'issued', max: 183, renew: 2 * YEAR, law: 'Regs 2001, regulations 128(2)(f) and 129(1)(e).' },
  },
};
export const CODES = { B: 1, BE: 1, C1: 2, C1E: 2, C: 3, CE: 3 };
export const codeFor = (gvm) => gvm > 16000 ? 'C' : gvm > 3500 ? 'C1' : 'B'; // Regs 2001, regulation 103
export const needed = (of, row) => Object.entries(PAPERS[of]).filter(([, p]) => p.need === true || (p.need === 'company' && row.kind === 'company') || (p.need === 'paper' && row.source === 'paper')).map(([k]) => k);

export function createRegistry({ db, now, id, randomBytes, no, text, cleanPhone, sms, log, hash, need, active, busName }) {
  const TABLE = { owner: 'users', bus: 'buses', driver: 'drivers' }, ownerId = (of, r) => of === 'owner' ? r.id : r.ownerId, title = (of, r) => of === 'bus' ? busName(r) : r.company || r.name;
  const docsOf = (of, ref) => db.list('docs', (d) => d.of === of && d.ref === ref).sort((a, b) => a.t - b.t);
  const day = (t) => new Date(t + 72e5).toISOString().slice(0, 10);
  const row = (of, ref) => { if (!Object.hasOwn(TABLE, of)) no('Choose what this document is for.'); const r = need(TABLE[of], ref, 'Record'); return of === 'owner' && !['owner', 'applicant'].includes(r.role) ? no('Record not found.', 404) : r; };
  const mine = (of, ref, a) => { const r = row(of, ref); return a.role === 'admin' || (['owner', 'applicant'].includes(a.role) && ownerId(of, r) === a.id) ? r : no('Record not found.', 404); };
  const open = (d) => { const { file, ...x } = d; return x; };
  const papers = (of, ref) => docsOf(of, ref).map(open);
  const missing = (of, r) => { const have = new Set(docsOf(of, r.id).filter((d) => d.status !== 'rejected').map((d) => d.kind)); return needed(of, r).filter((k) => !have.has(k)); };
  const unchecked = (of, r) => { const ok = new Set(docsOf(of, r.id).filter((d) => d.status === 'ok' && !(d.until < now())).map((d) => d.kind)); return needed(of, r).filter((k) => !ok.has(k)); };
  const names = (of, l) => l.map((k) => PAPERS[of][k].label.toLowerCase()).join(', ');
  const ended = (of, ref, t) => docsOf(of, ref).find((d) => d.status === 'ok' && PAPERS[of][d.kind]?.need && d.until && d.until < t); // an accepted paper that runs out before t

  // why this bus may not take a trip that lasts until t, or ''
  function problem(bus, t = now()) {
    const o = db.get('users', bus.ownerId); if (o.stopped) return 'The office has stopped this owner. Please call BES.'; if (!bus.approved) return 'The office must approve this bus first.';
    let d = ended('bus', bus.id, t); if (d) return `${PAPERS.bus[d.kind].label} ends on ${day(d.until)}, before the end of this trip. Upload the new one.`;
    const dr = bus.driverId && db.get('drivers', bus.driverId); if (!dr) return 'Choose a driver for this bus first.'; if (!dr.approved) return `The office must approve the driver ${dr.name} first.`;
    d = ended('driver', dr.id, t); if (d) return `${PAPERS.driver[d.kind].label} of ${dr.name} ends on ${day(d.until)}, before the end of this trip. Upload the new one or choose another driver.`;
    return CODES[dr.code] < CODES[codeFor(bus.gvm || 0)] ? `${dr.name} has licence code ${dr.code}, but this bus needs code ${codeFor(bus.gvm)}.` : '';
  }
  const busy = (driverId, busId) => db.list('buses', (b) => b.driverId === driverId && b.id !== busId).some((b) => db.list('trips', (t) => t.busId === b.id && active.includes(t.status)).length);
  function putDriver(b, dr) { b.driverId = dr.id; b.driver = dr.name; b.driverPhone = dr.phone; db.put('buses', b); }
  const state = (of, r) => r.stopped ? 'stopped' : (of === 'owner' ? r.role === 'owner' : r.approved) ? 'approved' : r.declined ? 'declined' : missing(of, r).length ? 'missing' : of === 'owner' && !r.sentAt ? 'ready' : 'waiting';
  const view = (of, r) => { const { pin, ...x } = r; return { ...x, state: state(of, r), docs: papers(of, r.id), missing: missing(of, r), need: needed(of, r) }; };

  // A form that comes in on paper gets a number, which the office writes on the paper.
  const formNo = (of) => { const all = db.list(TABLE[of], (r) => r.formNo).map((r) => +r.formNo.slice(2)); return `${of[0].toUpperCase()}-${String(Math.max(0, ...all) + 1).padStart(4, '0')}`; };
  const via = (of, a) => a?.role === 'admin' ? { source: 'paper', formNo: formNo(of), capturedBy: a.name } : { source: 'online' };
  const newPin = () => String(100000 + [...randomBytes(4)].reduce((s, b) => s * 256 + b, 0) % 900000);
  async function enrol(g, a) { // the same record, whether it was typed by the owner or captured from paper by the office
    const desk = a?.role === 'admin', phone = cleanPhone(g.phone), pin = desk ? newPin() : String(g.pin || ''); if (!/^\d{6}$/.test(pin)) no('Choose a PIN of 6 digits.'); if (!desk && pin !== String(g.pin2 ?? pin)) no('The two PINs are not the same.'); if (g.agree !== 'yes' && g.agree !== true) no(desk ? 'The paper form must be signed.' : 'Please confirm that your information is true.');
    const h = await hash(pin); return db.tx(() => { if (db.list('users', (u) => u.phone === phone).length) no(desk ? 'This number already has an account.' : 'This number already has an account. Sign in, or call BES for help.');
      const company = g.kind === 'company', u = { id: id('u'), t: now(), role: 'applicant', kind: company ? 'company' : 'person', name: text(g.name, 'the full name', 60), company: company ? text(g.company, 'the company name', 80) : '', phone, email: text(g.email, 'the email', 80, false), town: text(g.town, 'the town', 40), address: text(g.address, 'the street address', 120), fleet: Math.max(1, Math.min(200, Math.round(Number(g.fleet) || 1))), bank: text(g.bank, 'the bank account', 120), pin: h, ...via('owner', a), ...(desk ? { sentAt: now() } : {}) };
      db.put('users', u); if (!desk) return { ok: true }; log(a, 'Captured owner form', { ref: `${title('owner', u)}, ${u.formNo}` }); sms(phone, `BES: the office has captured your application, form ${u.formNo}. Sign in with this number to follow it. First PIN: ${pin}. Change it after you sign in.`, 'apply'); return view('owner', u); }); }
  const OWN = ['owner', 'admin'], OFFICE = ['admin'];
  const actions = {
    apply: [null, (g) => enrol(g, null)],
    captureOwner: [['admin'], enrol],
    application: [['applicant'], (_, a) => view('owner', need('users', a.id, 'Application'))],
    applySend: [['applicant'], (_, a) => { const u = need('users', a.id, 'Application'), m = missing('owner', u); if (u.declined) no('This application was not approved. Please call BES.'); if (m.length) no(`Still needed: ${names('owner', m)}.`); u.sentAt = now(); u.note = ''; db.put('users', u); sms(u.phone, 'BES: we received your application. We check your documents and answer by SMS.', 'apply'); return view('owner', u); }],

    saveBus: [OWN, (g, a) => {
      const old = g.id ? need('buses', g.id, 'Bus') : null; if (old && a.role !== 'admin' && old.ownerId !== a.id) no('Bus not found.', 404); const o = old?.ownerId || (a.role === 'admin' ? need('users', g.ownerId, 'Owner').id : a.id); if (db.get('users', o).role !== 'owner') no('Approve the owner first.');
      const reg = text(g.reg, 'the number plate', 14).toUpperCase(), seats = Number(g.seats), gvm = Number(g.gvm); if (!(Number.isInteger(seats) && seats >= 4 && seats <= 80)) no('Passenger seats must be between 4 and 80.'); if (!(gvm >= 1000 && gvm <= 40000)) no('Enter the gross vehicle mass (GVM) in kg. It is on the registration certificate.');
      if (db.list('buses', (b) => b.reg.replace(/\s/g, '') === reg.replace(/\s/g, '') && b.id !== old?.id).length) no('This number plate is already registered.');
      if (old && old.seats !== seats && db.list('trips', (t) => t.busId === old.id && active.includes(t.status)).length) no('Finish the current trip before changing the number of seats.');
      const b = { ...(old || { id: id('v'), ownerId: o, t: now(), driver: '', driverPhone: '', ...via('bus', a) }), brand: text(g.brand, 'the name on the bus', 30), reg, seats, gvm: Math.round(gvm), name: text(g.name, 'the bus make', 40), colour: text(g.colour, 'the colour', 20), bags: text(g.bags, 'the luggage rule', 160, false) };
      b.approved = !!old?.approved && ['brand', 'reg', 'seats', 'gvm'].every((k) => old[k] === b[k]); db.put('buses', b); if (a.role === 'admin') log(a, old ? 'Changed bus' : 'Captured bus form', { ref: old ? reg : `${reg}, ${b.formNo}` }); return view('bus', b); }],
    saveDriver: [OWN, async (g, a) => {
      const phone = cleanPhone(g.phone), sent = a.role === 'admin' && !g.id, pin = sent ? newPin() : String(g.pin || ''), h = pin ? (/^\d{6}$/.test(pin) ? await hash(pin) : no('The PIN must be 6 digits.')) : '';
      return db.tx(() => { const old = g.id ? need('drivers', g.id, 'Driver') : null; if (old && a.role !== 'admin' && old.ownerId !== a.id) no('Driver not found.', 404); const o = old?.ownerId || (a.role === 'admin' ? need('users', g.ownerId, 'Owner').id : a.id), ow = db.get('users', o); if (ow.role !== 'owner') no('Approve the owner first.');
        const dob = Number(g.dob), age = (now() - dob) / (365.25 * DAY); if (!(age > 0 && age < 100)) no("Enter the driver's date of birth."); if (age < MIN_AGE) no(`A driver who carries passengers for payment must be at least ${MIN_AGE} years old.`); if (!Object.hasOwn(CODES, g.code)) no('Choose the driving licence code.');
        const u = db.list('users', (x) => x.phone === phone)[0]; if (u && u.id !== old?.id && u.id !== o) no('This cellphone number already belongs to another account.'); if (db.list('drivers', (d) => d.phone === phone && d.id !== old?.id).length) no('A driver with this cellphone number is already registered.');
        if (!old && !h && phone !== ow.phone) no('Choose a first 6-digit PIN for the driver.');
        const d = { ...(old || { id: id('d'), ownerId: o, t: now(), ...via('driver', a) }), name: text(g.name, "the driver's full name", 60), phone, dob, code: g.code }; if (h) d.pin = h; d.approved = !!old?.approved && ['name', 'phone', 'dob', 'code'].every((k) => old[k] === d[k]); db.put('drivers', d);
        if (a.role === 'admin') log(a, old ? 'Changed driver' : 'Captured driver form', { ref: old ? d.name : `${d.name}, ${d.formNo}` }); if (sent && phone !== ow.phone) sms(phone, `BES: the office has captured your driver form ${d.formNo} for ${title('owner', ow)}. After we approve it, sign in with this number. First PIN: ${pin}. Change it after you sign in.`, 'apply'); return view('driver', d); }); }],
    assignDriver: [OWN, ({ busId, driverId }, a) => { const b = need('buses', busId, 'Bus'), d = need('drivers', driverId, 'Driver'); if (a.role !== 'admin' && b.ownerId !== a.id || d.ownerId !== b.ownerId) no('Driver not found.', 404); if (!d.approved) no(`The office must approve ${d.name} first.`); if (CODES[d.code] < CODES[codeFor(b.gvm || 0)]) no(`This bus needs licence code ${codeFor(b.gvm)}. ${d.name} has code ${d.code}.`);
      const trip = db.list('trips', (t) => t.busId === b.id && active.includes(t.status))[0]; if (trip && busy(d.id, b.id)) no(`${d.name} already has another trip.`); const e = trip && ended('driver', d.id, now()); if (e) no(`${PAPERS.driver[e.kind].label} of ${d.name} has ended.`); const other = b.driverId !== d.id; putDriver(b, d); log(a, 'Chose driver', { ref: `${d.name}, ${b.reg}` });
      if (other && ['boarding', 'departed'].includes(trip?.status)) for (const x of db.list('bookings', (y) => y.tripId === trip.id && ['paid', 'boarded'].includes(y.status))) sms(x.phone, `BES: your driver on ${busName(b)} is now ${d.name}, ${d.phone}.`, 'swap'); return view('bus', b); }],

    // office
    docCheck: [OFFICE, ({ id: i, ok, note }, a) => { const d = need('docs', i, 'Document'), r = row(d.of, d.ref), P = PAPERS[d.of][d.kind]; if (ok) { if (d.until && d.until < now()) no('This document has already ended.'); d.status = 'ok'; d.note = ''; for (const x of docsOf(d.of, d.ref)) if (x.id !== d.id && x.kind === d.kind) db.del('docs', x.id); } else { d.status = 'rejected'; d.note = text(note, 'what is wrong with it', 160); if (d.of === 'owner' && r.role === 'applicant') { r.sentAt = null; db.put('users', r); } sms(db.get('users', ownerId(d.of, r)).phone, `BES: please send a new ${P.label.toLowerCase()} for ${title(d.of, r)}. ${d.note}`, 'papers'); }
      d.checkedBy = a.name; d.checkedAt = now(); db.put('docs', d); log(a, ok ? 'Accepted document' : 'Refused document', { ref: `${P.label}, ${title(d.of, r)}`, reason: d.note }); return open(d); }],
    decide: [OFFICE, ({ of, id: i, ok, how, note }, a) => { const r = row(of, i), o = of === 'owner' ? r : db.get('users', r.ownerId);
      if (!ok) { note = text(note, 'the reason', 160); if (of === 'owner' ? r.role === 'owner' : r.approved) { r.stopped = now(); r.approved = false; if (of === 'driver') { const u = db.get('users', r.id); if (u) db.put('users', { ...u, stopped: now() }); } } else r.declined = now(); r.note = note; db.put(TABLE[of], r); if (of === 'driver') for (const s of db.list('sessions', (x) => x.userId === r.id)) db.del('sessions', s.id); log(a, `Stopped or declined ${of}`, { ref: title(of, r), reason: note }); sms(o.phone, `BES: ${of === 'owner' ? 'your registration' : title(of, r)} was not approved or was stopped. ${note} Questions: call us.`, 'papers'); return view(of, r); }
      const m = unchecked(of, r); if (m.length) no(`Accept these documents first: ${names(of, m)}.`); if (!['originals', 'natis'].includes(how)) no('Choose how you checked the documents.'); if (of !== 'owner' && (o.role !== 'owner' || o.stopped)) no('Approve the owner first.');
      if (of === 'driver') { if ((now() - r.dob) / (365.25 * DAY) < MIN_AGE) no(`The driver must be at least ${MIN_AGE} years old.`); const u = db.list('users', (x) => x.phone === r.phone)[0]; if (u && u.id !== r.id && u.id !== r.ownerId) no('This cellphone number belongs to another account.'); if (!u || u.id === r.id) { const old = db.get('users', r.id); db.put('users', { id: r.id, t: old?.t || now(), role: 'driver', ownerId: r.ownerId, name: r.name, phone: r.phone, pin: r.pin || old?.pin }); } delete r.pin; for (const b of db.list('buses', (x) => x.driverId === r.id)) putDriver(b, r); }
      if (of === 'owner') r.role = 'owner'; else r.approved = true; delete r.stopped; delete r.declined; r.note = ''; r.approvedAt = now(); r.approvedBy = a.name; r.how = how; db.put(TABLE[of], r); log(a, `Approved ${of}`, { ref: title(of, r), reason: how === 'natis' ? 'checked with the Roads Authority' : 'originals seen' });
      sms(o.phone, of === 'owner' ? 'BES: your registration is approved. Sign in to add your buses and drivers.' : `BES: ${title(of, r)} is approved.${of === 'bus' ? ' Choose a driver, then open a trip.' : ''}`, 'papers'); if (of === 'driver' && r.phone !== o.phone) sms(r.phone, `BES: you are registered as a driver for ${title('owner', o)}. Sign in with your cellphone number and the first PIN you received, then change the PIN.`, 'papers'); return view(of, r); }],
  };

  // Called by the server or the browser example after the file itself was checked and stored.
  function saveDoc(g, file, a) { return db.tx(() => {
    if (!['owner', 'applicant', 'admin'].includes(a.role)) no('Please sign in.', 401); const r = mine(g.of, String(g.ref || a.id), a), P = Object.hasOwn(PAPERS[g.of], g.kind) ? PAPERS[g.of][g.kind] : no('Choose the document.'), t = Number(g.date) || 0;
    if (r.declined) no('This was not approved. Please call BES.'); if (docsOf(g.of, r.id).length > 40) no('Too many documents. Please call BES.');
    const d = { id: id('f'), t: now(), of: g.of, ref: r.id, ownerId: ownerId(g.of, r), kind: g.kind, status: 'waiting', by: a.name, number: P.number ? text(g.number, P.number.toLowerCase(), 60) : '', detail: P.detail ? text(g.detail, P.detail.toLowerCase(), 160) : '', type: file.type, size: file.size, file: file.name };
    if (P.date === 'issued') { if (!t) no('Enter the date of issue.'); if (t > now() + DAY) no('The date of issue is in the future.'); if (now() - t > (P.max + 1) * DAY) no(`This document is too old. It may be at most ${Math.round(P.max / 30.5)} months old.`); d.issued = t; if (P.renew) d.until = t + P.renew; }
    else if (P.date) { if (!t && P.date === 'until') no('Enter the date until it is valid.'); if (t && t < now()) no('This document has already ended.'); if (t) d.until = t; }
    for (const x of docsOf(g.of, r.id)) if (x.kind === g.kind && x.status !== 'ok') db.del('docs', x.id); db.put('docs', d); return open(d); }); }
  function docFor(i, a) { const d = need('docs', i, 'Document'); mine(d.of, d.ref, a); if (a.role === 'admin') log(a, 'Opened document', { ref: `${PAPERS[d.of][d.kind].label}, ${title(d.of, row(d.of, d.ref))}` }); return d; }

  function tick() { // warnings, and clearing of old applications
    for (const d of db.list('docs', (x) => x.status === 'ok' && x.until && PAPERS[x.of][x.kind]?.need)) { const left = d.until - now(), step = left < 0 ? 3 : left < 7 * DAY ? 2 : left < 30 * DAY ? 1 : 0; if (step <= (d.warned || 0)) continue; const r = db.get(TABLE[d.of], d.ref); if (!r) continue; d.warned = step; db.put('docs', d);
      sms(db.get('users', d.ownerId)?.phone, `BES: ${PAPERS[d.of][d.kind].label.toLowerCase()} of ${title(d.of, r)} ${step === 3 ? 'has ended. New trips are stopped until you send the new one.' : `ends on ${day(d.until)}. Please send the new one.`}`, 'papers'); }
    for (const u of db.list('users', (x) => x.role === 'applicant' && (x.declined ? now() - x.declined > 90 * DAY : !x.sentAt && now() - x.t > 60 * DAY))) { for (const d of db.list('docs', (x) => x.ownerId === u.id)) db.del('docs', d.id); db.del('users', u.id); }
  }
  const all = () => ({ owners: db.list('users', (u) => ['owner', 'applicant'].includes(u.role)).map((u) => view('owner', u)), fleet: db.list('buses').map((b) => ({ ...view('bus', b), problem: b.approved ? problem(b) : '' })), drivers: db.list('drivers').map((d) => view('driver', d)) });
  const ofOwner = (o) => ({ profile: view('owner', db.get('users', o)), buses: db.list('buses', (b) => b.ownerId === o).map((b) => ({ ...view('bus', b), problem: b.approved ? problem(b) : '' })), drivers: db.list('drivers', (d) => d.ownerId === o).map((d) => view('driver', d)) });
  return { actions, problem, busy, putDriver, saveDoc, docFor, tick, all, ofOwner };
}
