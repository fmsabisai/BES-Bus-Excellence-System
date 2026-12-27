// Passenger account: points, rewards, trips and parcels. Nobody needs one to book.
import * as api from './api.js';
import { html, put, $, N$, town, date, frame, demoBar, PUBLIC_NAV, actions, field, dialog, closeDialog, toast, localPhone, plural } from './ui.js';
import { icon } from './art.js';
import { emailBlock, openLink, remember, recall } from './signin.js';
const main = $('main'), H = {}; let A = null, meta;
const TRIP = { held: 'Not paid yet', paid: 'Booked', boarded: 'On the bus', done: 'Finished', noshow: 'Missed', expired: 'Not paid in time', cancelled: 'Cancelled' };
export const PARCEL = { logged: 'Not with the driver yet', loaded: 'On the bus', arrived: 'Ready to collect', collected: 'Collected', expired: 'Not paid in time', cancelled: 'Cancelled', refused: 'Not taken by the driver', missed: 'Missed the bus', closed: 'Closed by the office' };
const per = (r) => N$(r.per), rewards = (r, have) => html`<ul class="rewards">${[...r.rewards].sort((a, b) => a.points - b.points).map((x) => { const can = have !== undefined && have >= x.points; return html`<li><div>${icon(x.off ? 'ticket' : 'star')}<span><b>${x.title}</b>${x.points.toLocaleString('en-US').replace(/,/g, ' ')} points</span></div>${have === undefined ? '' : can ? x.off ? html`<a class="btn sm" href="./index.html#/">Use when you book</a>` : html`<button class="btn sm" data-do="giftAsk" data-id="${x.id}">Get it</button>` : html`<span class="muted">${x.points - have} more needed</span>`}</li>`; })}</ul>`;
const rules = (r) => html`<ul class="plain"><li>You get 1 point for every ${per(r)} you pay through BES, after the trip or when your parcel is collected.</li><li>Cash paid to the driver, extra luggage and money we return give no points.</li><li>Points end after ${r.months} months without a trip or parcel.</li><li>Points are a thank-you. They cannot be bought, sold, given away or changed into cash.</li></ul>`;

const signedOut = () => put(main, html`<section class="band sun"><div class="wrap cols"><div><h1>Your account and points</h1><p class="pal" style="margin-top:14px">Earn points on every trip and use them for cheaper or free seats. You also see all your tickets and parcels in one place.</p><p>You can always book without an account.</p></div><div class="panel" style="margin:0"><h2 style="margin-bottom:14px">Sign in or sign up</h2>${emailBlock(H, 'customer', enter) || html`<p>Accounts are not open yet. You can book without one.</p>`}<p class="muted" style="margin-top:14px">We use your email only for your account. See the <a href="./forms.html#privacy">privacy notice</a>.</p></div></div></section>
  <section class="band"><div class="wrap cols"><div><h2>What you can get</h2>${rewards(meta.points)}</div><div><h2>How points work</h2>${rules(meta.points)}</div></div></section>`);

function draw() {
  const next = [...A.rules.rewards].sort((a, b) => a.points - b.points).find((x) => x.points > A.points);
  put(main, html`<section class="band sun"><div class="wrap"><div class="top"><h1>${A.name ? `Hello ${A.name.split(' ')[0]}` : 'Your account'}</h1><button class="link" data-do="signout">Sign out</button></div>
    <div class="points"><b>${A.points.toLocaleString('en-US').replace(/,/g, ' ')}</b> <span>points</span><p>${next ? html`${next.points - A.points} more for: ${next.title}` : 'You can choose any reward.'}</p>${next && html`<div class="fill"><i style="width:${Math.round(A.points / next.points * 100)}%"></i></div>`}</div></div></section>
  <section class="band"><div class="wrap cols"><div><h2>Rewards</h2>${rewards(A.rules, A.points)}${A.gifts.length ? html`<h3 class="sec">Collect at a BES desk</h3>${A.gifts.map((g) => html`<div class="lrow"><span>${g.title}<br><span class="muted">${g.status === 'open' ? 'Show this code at the desk' : 'Collected'}</span></span><b class="code">${g.code}</b></div>`)}` : ''}</div>
    <div><h2>Your trips</h2>${A.trips.length ? A.trips.slice(0, 12).map((t) => html`<div class="lrow"><span><b>${town(t.from)} to ${town(t.to)}</b><br>${date(t.t)}, ${plural(t.seats, 'seat')}. ${TRIP[t.status]}${t.earned ? `, ${plural(t.earned, 'point')}` : ''}</span><a class="btn sm alt" href="./index.html#/ticket/${t.token}">Ticket</a></div>`) : html`<p class="muted" style="margin-top:12px">No trips yet. Tickets you book while signed in come here.</p>`}<div class="btns"><a class="btn" href="./index.html#/">Book a seat</a></div>
      ${(A.parcels.length || meta.parcels) && html`<h2 class="sec">Your parcels</h2>${A.parcels.map((p) => html`<div class="lrow"><span><b>${town(p.from)} to ${town(p.to)}</b><br>For ${p.toName}. ${PARCEL[p.status]}</span><a class="btn sm alt" href="./parcel.html#/p/${p.token}">Open</a></div>`)}<div class="btns"><a class="btn alt" href="./parcel.html">Send a parcel</a></div>`}</div></div></section>
  <section class="band soft"><div class="wrap cols"><div><h2>Points in and out</h2>${A.history.length ? html`<table style="margin-top:12px">${A.history.map((p) => html`<tr><td>${date(p.t)}</td><td>${p.why}${p.ref ? `, ${p.ref}` : ''}</td><td class="n"><b>${p.n > 0 ? '+' : ''}${p.n}</b></td></tr>`)}</table>` : html`<p class="muted" style="margin-top:12px">Your points show here after your first trip.</p>`}<h3 class="sec">How points work</h3>${rules(A.rules)}</div>
    <div><h2>Your details</h2><form data-form="save" class="panel"><p>${A.email}</p>${field('Name', 'name', html`required maxlength="60" autocomplete="name" value="${A.name}"`)}${field('Cellphone number', 'phone', html`type="tel" inputmode="tel" autocomplete="tel" value="${localPhone(A.phone)}"`, 'We fill it in for you when you book.')}<p class="err" role="alert"></p><button class="btn">Save</button></form><button class="link" data-do="removeAsk">Delete my account</button></div></div></section>`);
}
async function enter() {
  const me = await api.call('me'); if (me?.role !== 'customer') { if (me) put(main, html`<section class="band sun"><div class="wrap narrow"><h1>My account</h1><div class="panel"><p>You are signed in as ${me.name} for work. Sign out first to use a passenger account.</p><button class="btn" data-do="signout">Sign out</button></div></div></section>`); else signedOut(); return; }
  const c = recall('bes-claim'); if (c) { remember('bes-claim'); try { await api.call('claim', { token: c }); location.href = './index.html#/ticket/' + c; return; } catch (e) { toast(e.message, true); } }
  A = await api.call('account'); draw(); scrollTo(0, 0);
}
Object.assign(H, {
  save: async (d) => { A = await api.call('accountSave', d); document.activeElement?.blur?.(); draw(); toast('Saved.'); },
  giftAsk: (d) => { const g = A.rules.rewards.find((x) => x.id === d.id); dialog(g.title, html`<p>This uses ${g.points} points. You get a code to show at a BES desk.</p><div class="btns"><button class="btn" data-do="gift" data-id="${g.id}">Get my code</button><button class="btn alt" data-close>Go back</button></div>`); },
  gift: async (d) => { A = await api.call('gift', { id: d.id }); closeDialog(); draw(); toast('Your code is under Rewards.'); },
  removeAsk: () => dialog('Delete your account?', html`<p>Your points, rewards and details are removed at once. This cannot be undone.</p><p>We keep ticket and payment records as long as our accounts and the law need them.</p><div class="btns"><button class="btn" data-do="remove">Delete my account</button><button class="btn alt" data-close>Keep it</button></div>`),
  remove: async () => { await api.call('accountDelete'); await api.call('logout'); closeDialog(); A = null; signedOut(); scrollTo(0, 0); toast('Your account was deleted.'); },
});
if (document.body.dataset.page === 'account') {
  actions(H); frame(PUBLIC_NAV, 'My account');
  try { await api.start(); meta = await api.call('meta'); demoBar(() => {}); const m = /^#\/claim\/([\w]+)$/.exec(location.hash); if (m) { remember('bes-claim', m[1]); history.replaceState(null, '', location.pathname + location.search); } if (await openLink(main, H, enter) !== 'wait') await enter(); }
  catch (e) { put(main, html`<section class="band"><div class="wrap"><h1>BES is not available</h1><p>${e.message}</p></div></section>`); console.error(e); }
}
