// Safety alarms: from a sensor signal to a careful word with the family. See docs/safety.md.
//   asking     the driver's phone asks "Is everyone OK?". Only the office page shows it. No messages yet
//   suspected  nobody answered, or the driver asked for help. The office and the owner get an SMS, and a person checks
//   minor      a person confirmed: the bus stopped, nobody is hurt
//   confirmed  a person confirmed an accident. The office phones each family. BES never sends bad news by SMS
//   cleared    false alarm      closed  the office has finished
// A sensor alone never tells a family that there was an accident.
const MIN = 60e3, OPEN = ['asking', 'suspected', 'minor', 'confirmed'], SEVERE = 40; // km/h lost in an instant: do not wait for the driver's answer
export const REASONS = { breakdown: 'has a breakdown', tyre: 'has a flat tyre', road: 'is waiting because of the road', bump: 'had a small accident' };

export function createSafety({ db, now, id, no, need, text, sms, told, drop, unsent, log, cfg, clock, name, busName, first, bookingsOf, routeOf, trackUrl, ticketUrl }) {
  const open = (n) => OPEN.includes(n.status), tripOf = (n) => n.tripId ? db.get('trips', n.tripId) : null, save = (n) => db.put('incidents', n);
  const aboard = (tr) => tr ? bookingsOf(tr).filter((b) => b.status === 'boarded') : [], who = (b) => first(b.seats[0].name), help = () => cfg().helpPhone;
  function near(tr, km = tr.km || 0) { const k = routeOf(tr.stops).stopKm, i = k.findIndex((x) => Math.abs(x - km) <= 15); if (i >= 0) return `near ${name(tr.stops[i])}`; const j = k.findIndex((x) => x > km); return j > 0 ? `between ${name(tr.stops[j - 1])} and ${name(tr.stops[j])}` : `near ${name(tr.stops.at(-1))}`; }
  const place = (n) => n.near || 'on the road', keyOf = (n, b) => `${n.id}:${b.id}`, heard = (n, b) => told(keyOf(n, b));
  const family = (n, f, { only = () => true, until } = {}) => { for (const b of aboard(tripOf(n))) if (b.family && only(b)) sms(b.family, f(b), 'safety', { key: keyOf(n, b), until }); }; // one key for each passenger: words that were overtaken never leave
  const quiet = (n) => { for (const b of aboard(tripOf(n))) drop(keyOf(n, b)); };
  const WHAT = { impact: 'a strong jolt', rollover: 'that it may be lying over', sos: 'that the driver pressed the emergency button' };

  const staff = () => [...new Set([cfg().officePhone, cfg().backupPhone].filter(Boolean))];
  function promote(n, why) { // the driver did not say that all is well: people start to check
    if (n.status !== 'asking') return n; n.status = 'suspected'; n.alertAt = now(); n.why = why || ''; save(n);
    const bus = db.get('buses', n.busId), tr = tripOf(n), body = `BES SAFETY CHECK: ${busName(bus)} reported ${WHAT[n.kind]} at ${clock(n.at)}${tr ? `, ${place(n)}, trip to ${name(tr.stops.at(-1))}` : ''}.${why ? ` ${why}.` : ''}${n.lat ? ` maps.google.com/?q=${n.lat.toFixed(5)},${n.lng.toFixed(5)}` : ''} Call the driver now: ${bus.driver || ''} ${bus.driverPhone || ''}. Families have not been told.`;
    for (const p of new Set([db.get('users', bus.ownerId)?.phone, cfg().officePhone])) sms(p, body, 'alarm'); return n;
  }
  function raise(bus, e, by, trip) {
    if (e.ref) { const same = db.list('incidents', (n) => n.ref === String(e.ref))[0]; if (same) return same; } // the phone sent it twice because the signal was bad
    const tr = trip || db.list('trips', (t) => t.busId === bus.id && t.status === 'departed')[0], old = db.list('incidents', (n) => n.busId === bus.id && open(n) && now() - n.t < 5 * MIN)[0];
    if (old) { // the same event, seen by a second device or by the driver
      if (!old.sources.includes(by)) old.sources = [...old.sources, by]; if (e.kind === 'sos') old.reply = 'help'; save(old); return old.sources.length > 1 || e.kind === 'sos' ? promote(old, e.kind === 'sos' ? 'The driver asks for help' : 'Two devices felt it') : old;
    }
    const at = Math.min(now(), Math.max(now() - 12 * 60 * MIN, Number(e.at) || now())), num = (v) => Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null, lat = num(e.lat), lng = num(e.lng);
    const n = { id: id('n'), t: now(), at, busId: bus.id, ownerId: bus.ownerId, tripId: tr?.id || null, near: tr ? near(tr) : '', kind: e.kind, g: num(e.g), dv: num(e.dv), lat: lat || tr?.last?.lat || null, lng: lng || tr?.last?.lng || null, status: 'asking', by, sources: [by], people: {}, ...(e.ref ? { ref: String(e.ref).slice(0, 60) } : {}) };
    save(n); return e.ask && !(n.dv >= SEVERE) ? n : promote(n, n.dv >= SEVERE ? 'The jolt was very strong' : '');
  }
  function clear(n, actor, note = '') {
    if (!open(n)) return n; const was = n.familyAt; Object.assign(n, { status: 'cleared', clearedAt: now(), clearedBy: actor.name || actor.role, note }); save(n); log(actor, 'Cleared safety alarm', { ref: n.id });
    quiet(n); if (was) family(n, (b) => `BES: good news. We have checked on ${who(b)}'s bus. There was no accident. Thank you for waiting.`, { only: (b) => heard(n, b) }); return n; // a family that never heard of it stays in peace
  }
  function reply(n, how, actor) { // what the driver pressed: ok, problem, help, or none when the time ran out
    if (!['ok', 'problem', 'help', 'none'].includes(how)) no('Unknown answer.'); if (!open(n)) return n; if (how !== 'none') { n.reply = how; n.replyAt = now(); save(n); }
    if (how === 'ok') return ['asking', 'suspected'].includes(n.status) && n.sources.length < 2 ? clear(n, actor, 'The driver said everyone is OK') : n; // felt by two devices: a person must check
    if (n.status === 'suspected' && how === 'help') { sms(cfg().officePhone, `BES SAFETY: the driver of ${busName(db.get('buses', n.busId))} asks for HELP, ${place(n)}. Call MVA Fund 9682 and police 10111.`, 'alarm'); return n; }
    return promote(n, { problem: 'The driver says: bus problem, nobody hurt', help: 'The driver asks for help', none: 'The driver did not answer' }[how]);
  }
  function moved(tr, kmh, t) { // a bus that drives on has most likely not had an accident
    if (!(kmh > 25)) return; for (const n of db.list('incidents', (x) => x.tripId === tr.id && open(x) && x.kind !== 'sos' && !x.moving && t > x.at + 20e3)) { n.moves = (n.moves || 0) + 1; if (n.moves >= 3) n.moving = true; save(n); if (n.moving && n.status === 'asking') clear(n, { role: 'system' }, 'The bus drove on'); }
  }

  // ---------- the family ----------
  function calm(n) { // nobody could reach the driver for a while. True, quiet, and with a time for the next message
    n.familyAt ??= now(); n.tells = (n.tells || 0) + 1; n.nextAt = now() + 30 * MIN; save(n);
    family(n, (b) => heard(n, b) ? `BES: we are still checking on ${who(b)}'s bus ${place(n)} and have no news yet. We write again by ${clock(n.nextAt)}. You can call us: ${help()}.` : `BES: ${who(b)}'s bus has stopped ${place(n)}. A sensor asked us to check on it, and we have not reached the driver yet. Such signals are often false. We write again by ${clock(n.nextAt)}. Questions: ${help()}. ${trackUrl(b)}`, { only: (b) => person(n, b).state !== 'safe', until: n.nextAt });
  }
  const person = (n, b) => n.people?.[b.id] || {}, setPerson = (n, b, x) => { n.people = { ...n.people, [b.id]: { ...person(n, b), ...x } }; save(n); };
  const latest = (tr) => db.list('incidents', (x) => x.tripId === tr.id && ['suspected', 'minor', 'confirmed'].includes(x.status)).sort((x, y) => y.t - x.t)[0];
  function forFamily(tr, b) { // what the family page may say. Never the place on a map, never other people, never an injury
    const n = db.list('incidents', (x) => x.tripId === tr.id && (x.familyAt || ['minor', 'confirmed'].includes(x.status))).sort((x, y) => y.t - x.t)[0]; if (!n || n.status === 'closed') return null;
    if (n.status === 'cleared') return now() - n.clearedAt < 60 * MIN ? { stage: 'clear', t: n.clearedAt } : null; if (b.status !== 'boarded') return b.status === 'paid' ? { stage: 'delay', near: place(n) } : null;
    const p = person(n, b); return { stage: { suspected: 'checking', minor: 'minor', confirmed: 'accident' }[n.status], near: place(n), at: n.at, nextAt: n.nextAt || null, reason: n.reason ? REASONS[n.reason] : '', safe: p.state === 'safe', said: p.state === 'safe' ? p.said : '' };
  }
  const forPassenger = (tr, b) => { const n = b.status === 'boarded' && latest(tr); return n ? { stage: n.status, done: person(n, b).state === 'safe', told: !!(n.familyAt || n.status === 'confirmed') } : null; };
  const safeText = (b, how) => `BES: ${who(b)}${b.seats.length > 1 ? ' and everyone on the same ticket are' : ' is'} safe. ${how}`;

  const OFFICE = ['admin'], mine = (i, a) => { const n = need('incidents', i, 'Alarm'), bus = db.get('buses', n.busId); if (a.role === 'owner' && n.ownerId !== a.id || a.role === 'driver' && bus.driverId !== a.id) no('Alarm not found.', 404); return n; };
  const actions = {
    clearAlarm: [['owner', 'driver', 'admin'], ({ id: i, note }, a) => { const n = mine(i, a); if (a.role !== 'admin' && n.status === 'confirmed') no('The office has confirmed this. Only the office can change it.'); return clear(n, a, text(note, 'a note', 160, false)); }],
    alarmReply: [['owner', 'driver'], ({ id: i, ref, reply: r }, a) => { i ||= ref && db.list('incidents', (x) => x.ref === String(ref))[0]?.id; const n = reply(mine(i, a), r, a); // ref: the phone answers before it knows the number of the alarm
      return { id: n.id, status: n.status }; }],
    alarmTake: [OFFICE, ({ id: i }, a) => { const n = need('incidents', i, 'Alarm'); if (!open(n)) no('This alarm is closed.'); n.takenBy = a.name; n.takenAt = now(); save(n); log(a, 'Is checking a safety alarm', { ref: n.id }); return n; }],
    alarmWait: [OFFICE, ({ id: i }, a) => { const n = need('incidents', i, 'Alarm'); if (n.status !== 'suspected' || n.familyAt) no('Families have already had a message.'); if ((n.wait || 0) >= 30) no('You cannot wait longer. Silence is also hard for a family.'); n.wait = (n.wait || 0) + 10; save(n); log(a, 'Asked for 10 more minutes', { ref: n.id }); return n; }],
    alarmMinor: [OFFICE, ({ id: i, reason, source }, a) => { // sent only when a person says who confirmed it
      const n = need('incidents', i, 'Alarm'); if (!['asking', 'suspected'].includes(n.status)) no('This alarm was already decided.'); if (!Object.hasOwn(REASONS, reason)) no('Choose what happened.'); source = text(source, 'who told you that nobody is hurt', 120);
      Object.assign(n, { status: 'minor', reason, source, familyAt: n.familyAt || now(), decidedAt: now(), decidedBy: a.name }); save(n); log(a, 'Nobody hurt', { ref: n.id, reason: source });
      family(n, (b) => `BES: ${who(b)} is safe. The bus ${REASONS[reason]} ${place(n)} and will be late. We have checked that nobody is hurt. See the bus: ${trackUrl(b)}`); return n; }],
    alarmConfirm: [OFFICE, ({ id: i, source }, a) => { // no message to families here: the office phones them
      const n = need('incidents', i, 'Alarm'); if (!open(n) || n.status === 'confirmed') no('This alarm was already decided.'); source = text(source, 'who confirmed the accident', 120);
      quiet(n); Object.assign(n, { status: 'confirmed', source, decidedAt: now(), decidedBy: a.name }); save(n); log(a, 'Confirmed accident', { ref: n.id, reason: source });
      for (const b of aboard(tripOf(n))) if (b.phone && b.family) sms(b.phone, `BES: if you are safe, open your ticket and press "I am safe". We then tell your family: ${ticketUrl(b)}`, 'alarm'); return n; }],
    alarmPerson: [OFFICE, ({ id: i, bookingId, state, call }, a) => {
      const n = need('incidents', i, 'Alarm'), b = need('bookings', bookingId, 'Passenger'); if (n.status !== 'confirmed') no('Confirm the accident first.'); if (b.tripId !== n.tripId) no('This passenger was not on this bus.'); const p = person(n, b);
      if (state !== undefined) { if (!['unknown', 'safe', 'care'].includes(state)) no('Choose the state.'); setPerson(n, b, { state, said: a.name, t: now() }); log(a, 'Passenger: ' + state, { ref: b.code }); if (state === 'safe' && p.state !== 'safe' && b.family) sms(b.family, safeText(b, `The bus had an accident ${place(n)}. We have checked, and will help with the rest of the trip. Questions: ${help()}`), 'safety', { key: keyOf(n, b) }); }
      if (call !== undefined) { if (!['reached', 'noanswer'].includes(call)) no('Choose the result of the call.'); setPerson(n, b, { call, callAt: now(), callBy: a.name }); log(a, 'Phoned family: ' + call, { ref: b.code }); if (call === 'noanswer' && b.family && !(now() - (p.askAt || 0) < 10 * MIN)) { setPerson(n, b, { askAt: now() }); sms(b.family, `BES: we tried to phone you about ${who(b)}'s trip. Please call ${help()}. A person is ready to speak to you, and we will try again.`, 'safety', { key: keyOf(n, b) }); } }
      return n; }],
    alarmClose: [OFFICE, ({ id: i }, a) => { const n = need('incidents', i, 'Alarm'); if (!['minor', 'confirmed'].includes(n.status)) no('Decide first what happened.'); const left = n.status === 'confirmed' ? aboard(tripOf(n)).filter((b) => b.family && person(n, b).state !== 'safe' && person(n, b).call !== 'reached').length : 0; if (left) no(`${left} famil${left > 1 ? 'ies have' : 'y has'} not been reached yet.`); n.status = 'closed'; n.closedAt = now(); save(n); log(a, 'Closed safety alarm', { ref: n.id }); return n; }],
  };
  function imSafe(b, tr) { // the best message a family can get comes from the passenger
    const n = b.status === 'boarded' && latest(tr); if (!n) no('There is no safety check on your bus now.'); const p = person(n, b); if (p.state === 'safe') return; if (p.state === 'care') return setPerson(n, b, { pressed: now() }); // the office knows more: a person phones
    setPerson(n, b, { state: 'safe', said: 'passenger', t: now() });
    if (!b.family) return; if (n.status === 'suspected') drop(keyOf(n, b)); // still waiting to hear that we are checking: not needed any more
    if (n.status === 'confirmed' || n.familyAt && heard(n, b)) sms(b.family, safeText(b, `This was pressed on the ticket at ${clock(now())}.`), 'safety', { key: keyOf(n, b) });
  }
  function tick() {
    const c = cfg();
    for (const n of db.list('incidents', (x) => ['asking', 'suspected'].includes(x.status))) {
      if (n.status === 'asking') { if (now() - n.t >= c.askSeconds * 1e3) promote(n, 'The driver did not answer'); continue; }
      if (!n.takenBy && (n.nags || 0) < 3 && now() - n.alertAt >= [2, 5, 10][n.nags || 0] * MIN) { n.nags = (n.nags || 0) + 1; save(n); const bus = db.get('buses', n.busId); for (const p of staff()) sms(p, `BES SAFETY: nobody has taken the alarm of ${busName(bus)} (${clock(n.at)}). Open the office page and call the driver: ${bus.driverPhone || ''}.`, 'alarm'); }
      if (!c.calmMinutes || n.moving) continue; if (!n.familyAt ? now() - n.alertAt >= (c.calmMinutes + (n.wait || 0)) * MIN : now() >= n.nextAt && n.tells < 4) calm(n);
    }
  }
  function view(n, a) { // for the driver, owner and office pages
    const bus = db.get('buses', n.busId), c = cfg(), tr = tripOf(n), v = { ...n, brand: bus.brand || '', reg: bus.reg, driver: bus.driver, driverPhone: bus.driverPhone, phone: tr?.phone || null, familyIn: n.status === 'suspected' && !n.familyAt && !n.moving && c.calmMinutes ? Math.max(0, n.alertAt + (c.calmMinutes + (n.wait || 0)) * MIN - now()) : null, unsent: aboard(tr).filter((b) => unsent(keyOf(n, b)).length).length }; delete v.people;
    if (a?.role === 'admin') v.riders = aboard(tr).map((b) => ({ id: b.id, names: b.seats.map((s) => s.name), seats: b.seats.map((s) => s.seat), phone: b.phone, family: b.family, state: 'unknown', ...person(n, b) })); return v;
  }
  return { actions, raise, reply, moved, tick, view, clear, open, forFamily, forPassenger, imSafe, ask: (tr) => { const n = db.list('incidents', (x) => x.tripId === tr.id && ['asking', 'suspected'].includes(x.status) && !x.reply)[0]; return n ? { id: n.id, ref: n.ref || '', kind: n.kind, t: n.t } : null; } };
}
