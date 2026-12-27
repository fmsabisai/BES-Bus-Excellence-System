// Shared page parts: safe HTML, header, dialogs, map, seat plan, times.
import { TOWNS, ROADS, OUTLINE, routeOf, pointAt } from '../core/route.js';
import { N$ } from '../core/bes.js';
import * as api from './api.js';
import { html, part, raw } from './html.js';
import { dress, svg } from './links.js';
import { icon } from './art.js';
import { emailBlock } from './signin.js';
// The logo. on = the background it stands on: light, dark or black (one colour, for receipts)
export const logo = (on) => html`<img class="logo on-${on}" src="./brand/short-${on === 'black' ? 'black' : `for-${on}-backgrounds`}.svg" width="95" height="41" alt="BES">`;
export const bigLogo = html`<img class="biglogo" src="./brand/logo-for-dark-backgrounds.svg" width="890" height="408" alt="BES, Bus Excellence System">`;
export { N$, TOWNS, routeOf, html };

const li = (n) => raw(svg(n)); // an icon from Lucide
export const $ = (q, el = document) => el.querySelector(q);
export const put = (el, h) => { el = typeof el === 'string' ? $(el) : el; const n = part(h); if (el && el._h !== n) { el.innerHTML = n; el._h = n; dress(el); } };
export const town = (id) => TOWNS[id]?.name || id;

const TZ = { timeZone: 'Africa/Windhoek' }, day = (t) => new Date(t).toLocaleDateString('en-CA', TZ);
export const time = (t) => new Date(t).toLocaleTimeString('en-GB', { ...TZ, hour: '2-digit', minute: '2-digit' });
export const date = (t) => new Date(t).toLocaleDateString('en-GB', { ...TZ, day: 'numeric', month: 'short', year: 'numeric' });
export const at = (t) => { const n = api.now(), d = day(t); return d === day(n) ? time(t) : d === day(n + 864e5) ? `tomorrow ${time(t)}` : `${new Date(t).toLocaleDateString('en-GB', { ...TZ, weekday: 'short', day: 'numeric', month: 'short' })}, ${time(t)}`; };
export const span = (ms) => { const m = Math.max(0, Math.round(ms / 60e3)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim(); };
export const toInput = (t) => new Date(t + 72e5).toISOString().slice(0, 16), fromInput = (v) => Date.parse(v + ':00+02:00'); // Namibia time, whatever the device says
export const busLine = (b) => b.brand ? `${b.brand}, ${b.reg}` : b.reg; // the name painted on the bus, then the number plate
export const driverLine = (d) => html`${d.name}, <a href="tel:${d.phone}">${localPhone(d.phone)}</a>`;
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const localPhone = (p) => String(p || '').replace(/^\+264(\d\d)(\d{3})(\d+)$/, '0$1 $2 $3');

export const options = (sel, list = Object.entries(TOWNS).map(([k, t]) => [k, t.name]).sort((a, b) => a[1].localeCompare(b[1])), first) => html`${first && html`<option value="">${first}</option>`}${list.map(([v, l]) => html`<option value="${v}" ${v === sel && html`selected`}>${l}</option>`)}`;
export const STATUS = { open: 'Filling up', full: 'Full, not yet called', boarding: 'Loading now', departed: 'On the road', arrived: 'Arrived', cancelled: 'Cancelled' };

// ---------- page frame ----------
export function frame(nav, active) {
  put('header', html`<div class="wrap"><a class="site" href="./index.html">${logo('light')}${logo('dark')}<i>Bus Excellence System</i></a><nav>${nav.map(([h, l]) => html`<a href="${h}" ${l === active && html`aria-current="page"`}>${l}</a>`)}</nav></div>`);
  const pub = nav === PUBLIC_NAV; document.body.classList.toggle('public', pub); let bar = $('.tabbar'); if (pub && !bar) { bar = document.createElement('nav'); bar.className = 'tabbar'; bar.setAttribute('aria-label', 'Menu'); document.body.append(bar); } // phones: the menu is at the bottom, near the thumb
  if (pub) put(bar, html`${[['home', 'Book', 0], ['parcel', 'Parcels', 1], ['ticket', 'My ticket', 2], ['user', 'Account', 3], ['help', 'Help', 4]].map(([i, l, n]) => html`<a href="${nav[n][0]}" ${nav[n][1] === active && html`aria-current="page"`}>${icon(i)}${l}</a>`)}`);
  const go = (h, i, t, say) => html`<a class="tile" href="${h}"><span class="ti">${li(i)}</span><span><b>${t}</b><small>${say}</small></span>${li('arrow-right')}</a>`;
  put('footer', html`<div class="wrap"><div class="ft"><div>${bigLogo}<div class="sosrow"><a class="call" href="tel:9682">${li('phone')}<span><small>MVA Fund</small><b>9682</b></span></a><a class="call" href="tel:10111">${li('siren')}<span><small>Police</small><b>10111</b></span></a></div></div>
    <nav class="tiles" aria-label="More pages">${go('./owner.html', 'bus', 'Bus owners', 'Owners and drivers sign in here')}${go('./app.html', 'smartphone', 'Driver app', 'For Android phones')}${go('./forms.html', 'files', 'Documents', 'Guides, consents and forms')}${go('./forms.html#refund-rules', 'hand-coins', 'Refund rules', 'When you get money back')}${go('./forms.html#privacy', 'shield-check', 'Privacy notice', 'What we do with your details')}${go('./index.html#/help', 'circle-help', 'How it works', 'Questions and answers')}</nav></div>
    <p class="fine">Road shapes: &copy; OpenStreetMap contributors. Outline: Natural Earth. Icons: Lucide.</p></div>`);
}
export function demoBar(onChange) {
  if (!api.demo()) return; const el = document.createElement('div'); el.className = 'demo'; $('header').after(el);
  const draw = () => put(el, html`<div class="wrap"><span><b>Example mode.</b> People, buses and money here are made up.</span>${api.local() && html`<span class="clock">It is ${time(api.now())}</span><button data-demo="skip">Skip 10 minutes</button><button data-demo="reset">Start again</button>`}</div>`);
  draw(); setInterval(draw, 5000);
  el.addEventListener('click', async (e) => { const k = e.target.dataset.demo; if (k === 'skip') api.skipTime(10); if (k === 'reset') { await api.reset(); location.reload(); return; } if (k) { draw(); onChange?.(); } });
}
export const PUBLIC_NAV = [['./index.html#/', 'Book a seat'], ['./parcel.html', 'Send a parcel'], ['./index.html#/find', 'My ticket'], ['./account.html', 'My account'], ['./index.html#/help', 'How it works'], ['./owner.html', 'Bus owners'], ['./forms.html', 'Documents']];

let toastT; export function toast(m, bad) { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); } t.textContent = m; t.className = bad ? 'bad show' : 'show'; ($('dialog[open]') || document.body).append(t); clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 5000); }

// Buttons use data-do="name", forms use data-form="name". While one runs, it cannot be pressed twice.
export function actions(H) {
  H.signout = async () => { await api.call('logout'); location.reload(); };
  const run = async (el, f, btn) => { if (el.dataset.busy) return; el.dataset.busy = 1; if (btn) btn.disabled = true; const er = el.matches('form') && $('.err', el); if (er) er.textContent = ''; try { await f(); } catch (e) { if (e.status === undefined && !(e instanceof Error && e.message)) throw e; if (er) { er.textContent = e.message; er.scrollIntoView({ block: 'nearest' }); } else toast(e.message, true); if (!('status' in e)) console.warn(e); } finally { delete el.dataset.busy; if (btn) btn.disabled = false; } };
  document.addEventListener('click', (e) => { const el = e.target.closest('[data-do]'); if (el && H[el.dataset.do]) { e.preventDefault(); run(el, () => H[el.dataset.do](el.dataset, el), el.tagName === 'BUTTON' && el); } });
  document.addEventListener('submit', (e) => { const f = e.target; if (!f.dataset.form) return; e.preventDefault(); const d = {}; for (const [k, v] of new FormData(f)) d[k] = k in d ? [].concat(d[k], v) : v; if (e.submitter?.name) d[e.submitter.name] = e.submitter.value; run(f, () => H[f.dataset.form](d, f), e.submitter); });
}
export function dialog(title, body, wide) {
  let d = $('dialog'); if (!d) { d = document.createElement('dialog'); document.body.append(d); d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }); }
  d.className = wide ? 'wide' : ''; d._h = null; put(d, html`<div class="in"><div class="dh"><h2>${title}</h2><button class="x" data-close aria-label="Close">Close</button></div>${body}</div>`); if (!d.open) d.showModal(); d.scrollTop = 0; return d;
}
export const closeDialog = () => $('dialog')?.close();
export const field = (label, name, attrs = html``, hint) => html`<label class="f"><span>${label}</span><input name="${name}" id="f-${name}" ${attrs}>${hint && html`<small>${hint}</small>`}</label>`;
export const select = (label, name, opts, hint) => html`<label class="f"><span>${label}</span><select name="${name}" id="f-${name}">${opts}</select>${hint && html`<small>${hint}</small>`}</label>`;
export function poll(f, ms = 6000) { let busy = false; const go = async () => { if (busy || document.hidden) return; busy = true; try { await f(); } catch (e) { if (e.status !== 0 && e.status !== undefined) console.warn(e.message); } busy = false; }; setInterval(go, ms); document.addEventListener('visibilitychange', go); return go; }

// ---------- map: drawn from stored road shapes, so it needs no map service and very little data ----------
const X = (lng) => (lng - 11.6) * 92.7, Y = (lat) => (-16.8 - lat) * 100, xy = ([a, b]) => `${X(a).toFixed(1)} ${Y(b).toFixed(1)}`, pathD = (l) => 'M' + l.map(xy).join('L');
const LAND = pathD(OUTLINE) + 'Z', thin = (l) => { const o = [l[0]]; for (const p of l.slice(1, -1)) if (Math.hypot(p[0] - o.at(-1)[0], p[1] - o.at(-1)[1]) > .03) o.push(p); return [...o, l.at(-1)]; }, ALLROADS = Object.values(ROADS).map((r) => pathD(thin(r.line))).join('');
const SIDE = { ongwediva: [-1, 1], oshakati: [-1, -1], ondangwa: [1, 1], walvisbay: [-1, 1], swakopmund: [-1, -1], tsumeb: [1, -1], windhoek: [1, 0], otjiwarongo: [-1, 0], usakos: [-1, 1], karibib: [1, 1], outapi: [-1, 0], outjo: [-1, 0], opuwo: [-1, 1], grootfontein: [1, 1], eenhana: [1, 0], oshikango: [1, -1], ruacana: [-1, -1], divundu: [0, 1.4], kongola: [0, -1.4], katima: [-1, 1.8], rundu: [0, -1.4], omuthiya: [1, 0], luderitz: [1, -1.2], otavi: [-1, 1], okahandja: [1, 0] };
export const busIcon = (k, hot) => html`<g transform="scale(${k})"><ellipse cx="3" cy="25" rx="24" ry="6" fill="#000" opacity=".18"/><path d="M-24 -20q0-8 8-8h32q8 0 8 8V18h-48z" fill="${hot ? '#c3142d' : '#0b46b8'}"/><path d="M-19 -19q0-4 4-4h30q4 0 4 4V0h-38z" fill="#fff"/><path d="M-19 0h38v-5h-38z" fill="#5fa4f2"/><path d="M-24 10h48v8h-48z" fill="#082f80"/><circle cx="-14" cy="19" r="6" fill="#0f1f3a"/><circle cx="14" cy="19" r="6" fill="#0f1f3a"/><circle cx="-15" cy="7" r="3" fill="#ffe9b0"/><circle cx="15" cy="7" r="3" fill="#ffe9b0"/></g>`;
export function map({ trips = [], route: stops, names, mark, here, label = 'Map of Namibia with buses' }) {
  let box = [-20, -20, 1300, 1250], k = 1; const big = names || ['windhoek', 'oshakati', 'rundu', 'katima', 'walvisbay', 'keetmanshoop', 'otjiwarongo', 'tsumeb', 'gobabis', 'mariental', 'luderitz'];
  const r = stops && routeOf(stops);
  if (r) { const xs = r.line.map((p) => X(p[0])), ys = r.line.map((p) => Y(p[1])), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, side = Math.max(w, h, 160) * 1.45; box = [x0 + w / 2 - side / 2, y0 + h / 2 - side / 2, side, side]; k = side / 1250; }
  const dot = (id) => { const t = TOWNS[id], [sx, sy] = SIDE[id] || [1, 0]; return html`<circle cx="${X(t.lng)}" cy="${Y(t.lat)}" r="${(id === 'windhoek' ? 9 : 7) * k}" fill="#fff" stroke="#0f1f3a" stroke-width="${3.5 * k}"/><text x="${X(t.lng) + sx * 16 * k}" y="${Y(t.lat) + 9 * k + sy * 24 * k}" text-anchor="${sx > 0 ? 'start' : sx < 0 ? 'end' : 'middle'}">${t.name}</text>`; };
  return html`<svg class="map" style="--k:${k}" viewBox="${box.join(' ')}" role="img" aria-label="${label}"><g transform="translate(${12 * k} ${16 * k})"><path d="${LAND}" class="shade"/></g><path d="${LAND}" class="land"/><path d="${ALLROADS}" class="roads" stroke-width="${4 * k}"/>${r && html`<path d="${pathD(thin(r.line))}" class="way" stroke-width="${10 * k}"/>`}${(r ? stops : big).map(dot)}${mark && html`<circle cx="${X(TOWNS[mark].lng)}" cy="${Y(TOWNS[mark].lat)}" r="${15 * k}" fill="none" stroke="#1f6fe5" stroke-width="${5 * k}"/>`}${trips.filter((t) => t.status === 'departed').map((t) => { const p = t.last ? [t.last.lng, t.last.lat] : pointAt(routeOf(t.stops), t.km); return html`<g transform="translate(${X(p[0]).toFixed(1)} ${(Y(p[1]) - 14 * k).toFixed(1)})" ${!r && html`data-do="openBus" data-id="${t.id}" style="cursor:pointer"`}>${busIcon(k * 1.05, here === 'alarm')}<title>${busLine(t.bus)}, ${town(t.stops[0])} to ${town(t.stops.at(-1))}</title></g>`; })}</svg>`;
}

// ---------- where is the bus, in words ----------
export function whereabouts(t) {
  const r = routeOf(t.stops), i = r.stopKm.findIndex((s) => s > (t.km || 0) + .5); if (t.status === 'arrived' || i < 0) return `Arrived in ${town(t.stops.at(-1))}`; if (t.status !== 'departed') return t.place;
  const behind = t.km - r.stopKm[i - 1], ahead = r.stopKm[i] - t.km; if (behind < 3) return `At ${town(t.stops[i - 1])}`; return behind < ahead ? `${Math.round(behind)} km past ${town(t.stops[i - 1])}` : `${Math.round(ahead)} km before ${town(t.stops[i])}`;
}
export function strip(t, from = t.from, to = t.to) { // the road as a line, with the time at every town
  const r = routeOf(t.stops), a = t.stops.indexOf(from), b = t.stops.indexOf(to);
  return html`<ol class="strip">${t.stops.map((s, i) => { const done = t.status !== 'open' && (t.reached[i] || t.km >= r.stopKm[i] && t.status === 'departed'), next = i + 1 < t.stops.length && t.status === 'departed' && t.km >= r.stopKm[i] && t.km < r.stopKm[i + 1]; return html`<li class="${done ? 'done' : ''} ${i >= a && i <= b ? 'mine' : ''}"><b>${town(s)}</b><span>${done ? (i ? `was here ${time(t.reached[i] || t.eta[i])}` : `left ${time(t.departedAt)}`) : i ? `about ${at(t.eta[i])}` : t.leaveAt ? `leaves ${at(t.leaveAt)}` : `leaves when full, latest ${at(t.leaveBy)}`}</span>${i === a && i !== 0 && html`<em>get on</em>`}${i === b && html`<em>get off</em>`}${next && html`<i class="now" style="top:${Math.round(18 + 70 * (t.km - r.stopKm[i]) / (r.stopKm[i + 1] - r.stopKm[i]))}%"><span>${whereabouts(t)}</span></i>`}</li>`; })}</ol>`;
}
const persons = (n) => n === 1 ? '1 person' : `${n} people`;
export function peopleLine(t) { // how many people are still needed, still to board, or on the bus
  const n = t.count || t.people; if (!n) return '';
  if (t.status === 'open') return html`${t.sold} of ${t.seats} seats paid. <b>${n.need ? `${persons(n.need)} still needed` : 'Every seat is paid'}</b>${n.held ? `, and ${n.held} of these ${n.held === 1 ? 'has' : 'have'} booked but not paid yet` : ''}.`;
  if (t.status === 'full') return html`<b>${persons(n.wait)}</b> booked. ${t.free ? `${t.free} seats are still free.` : 'The bus is full.'}`;
  if (t.status === 'boarding') return html`${persons(n.on)} checked in. <b>${persons(n.wait)} still to come</b>.`;
  if (t.status === 'departed') return html`<b>${persons(n.on)} on the bus</b>${n.off ? `, ${persons(n.off)} got off` : ''}.${n.wait ? ` ${persons(n.wait)} still to get on.` : ''}`;
  return '';
}
export const fill = (t) => html`<div class="fill" role="img" aria-label="${t.sold} of ${t.seats} seats paid"><i style="width:${Math.round(t.sold / t.seats * 100)}%"></i></div>`;

// ---------- seat plan: driver on the right, as in Namibia ----------
export function seatPlan(total, free, chosen = [], act = 'seat', names = {}) {
  const small = total <= 16, per = small ? 3 : 4, rows = []; let n = 1; const front = total > 40 ? 0 : small && total % 3 === 2 ? 2 : 1;
  const cell = (s) => { const x = chosen.includes(s), f = free.includes(s); return html`<button type="button" class="seat ${x ? 'on' : f ? '' : 'gone'}" data-do="${act}" data-n="${s}" ${!f && !names[s] && html`disabled`} aria-pressed="${x}" aria-label="Seat ${s}${x ? ', chosen' : f ? ', free' : ', taken'}">${s}</button>`; };
  const gap = html`<span class="aisle"></span>`, wheel = html`<span class="wheel" aria-label="Driver">Driver</span>`;
  const f = []; for (let i = 0; i < front; i++) f.push(cell(n++)); rows.push(html`${f}${Array.from({ length: (small ? 2 : 4) - front }, () => gap)}${wheel}`);
  while (n <= total) { const left = total - n + 1, c = []; if (!small && left <= 5) { for (let i = 0; i < left; i++) c.push(cell(n++)); } else if (small) { for (let i = 0; i < per && n <= total; i++) c.push(cell(n++)); } else { for (let i = 0; i < 4 && n <= total; i++) { if (i === 2) c.push(gap); c.push(cell(n++)); } } rows.push(html`${c}`); }
  return html`<div class="busplan ${small ? 'small' : ''}">${rows.map((x) => html`<div class="row">${x}</div>`)}</div>`;
}
export function qr(text, label = 'QR code') { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return html`<svg class="qr" viewBox="-3 -3 ${n + 6} ${n + 6}" role="img" aria-label="${label}" shape-rendering="crispEdges"><path fill="#fff" d="M-3 -3h${n + 6}v${n + 6}h-${n + 6}z"/><path d="${d}"/></svg>`; }
export async function share(url, text) { if (navigator.share) { try { await navigator.share({ url, text }); return; } catch (e) { if (e.name === 'AbortError') return; } } await navigator.clipboard.writeText(`${text} ${url}`).then(() => toast('Link copied.'), () => dialog('Copy this link', html`<p><input readonly value="${url}" aria-label="Link"></p>`)); }

export function signIn(who, H, done) { // shared by owners, drivers, office and agents
  const ex = { owner: [['owner', 'Bus owner', '0815550101'], ['driver', 'Driver', '0815550111']], office: [['admin', 'Office', '0815550100'], ['agent', 'Cash agent', '0815550120']] }[who];
  H.signin = async (d) => { await api.call('login', d); await done(); };
  H.example = async (d) => { await api.call('login', { phone: d.phone, pin: '123456' }); await done(); };
  const pin = html`<form data-form="signin" class="panel">${who === 'office' && api.strict() && html`<h2 style="margin-bottom:12px">Cash desks</h2>`}${field('Cellphone number', 'phone', html`type="tel" autocomplete="username" inputmode="tel" required`)}${field('6-digit PIN', 'pin', html`type="password" autocomplete="current-password" inputmode="numeric" maxlength="6" required`)}<p class="err" role="alert"></p><button class="btn">Sign in</button></form>`;
  const mail = api.mail() && html`<div class="panel"><h2>${who === 'owner' ? 'Sign in with email' : 'Office staff'}</h2>${who === 'owner' && html`<p>For owners and drivers who have added an email to their account.</p>`}${emailBlock(H, 'staff', done, who === 'owner' ? 'owner@example.com' : 'office@example.com')}</div>`;
  return html`<section class="band sun"><div class="wrap narrow"><h1>${who === 'owner' ? 'Bus owners and drivers' : 'BES office'}</h1><p class="pal">${who === 'owner' ? 'Fill your bus, call boarding, follow it on the road and see your money.' : 'Payments, payouts, safety alarms and devices.'}</p>
  ${who === 'office' ? [mail, pin] : [pin, mail]}
  ${api.demo() && html`<div class="panel"><b>Look around with an example account</b><div class="btns">${ex.map(([, l, p]) => html`<button class="btn alt" data-do="example" data-phone="${p}">${l}</button>`)}</div></div>`}${who === 'owner' && html`<div class="panel"><h2>New to BES?</h2><p>Apply online, or print a form and bring it to our office.</p><div class="btns"><button class="btn red" data-do="apply">Register as a bus owner</button><a class="btn alt" href="./forms.html">Paper forms</a></div></div>`}</div></section>`;
}
