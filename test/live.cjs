// Two phones: a driver whose phone moves along the road, and family watching. Needs puppeteer-core, Chrome and `npm run demo`.
// node test/live.cjs http://localhost:8080 [folder for pictures]
const pp = require('puppeteer-core'); const [base = 'http://localhost:8080', out] = process.argv.slice(2);
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0; const ok = (v, m) => { console.log((v ? 'ok   ' : 'FAIL ') + m); if (!v) bad++; };
(async () => {
  const b = await pp.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const A = await b.createBrowserContext(), B = await b.createBrowserContext(); await A.overridePermissions(new URL(base).origin, ['geolocation']);
  const d = await A.newPage(), f = await B.newPage(), errs = []; for (const p of [d, f]) { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => /Content Security/.test(m.text()) && errs.push(m.text())); await p.setViewport({ width: 360, height: 780, hasTouch: true, isMobile: true }); }
  const call = (p, a, x) => p.evaluate(async (a, x) => (await import(new URL('./js/api.js', location.href.split('#')[0]).href)).call(a, x), a, x), shot = async (p, n, w) => { if (!out) return; if (w) await p.setViewport({ width: w, height: 860, hasTouch: true, isMobile: true }); await wait(1500); await p.screenshot({ path: `${out}/${n}.png` }); };
  const has = (p, t) => p.evaluate((t) => document.querySelector('main').innerText.includes(t), t), sees = async (p, t, m = t, n = 60) => { for (let i = 0; i < n; i++) { if (await has(p, t)) return ok(true, m); await wait(250); } ok(false, m + ' (missing: ' + t + ')'); };
  const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), press = (p, t) => p.evaluate((t) => { const x = [...document.querySelectorAll('button,a.btn')].find((x) => x.innerText.trim() === t); x.click(); }, t);

  await d.goto(base + '/owner.html', { waitUntil: 'networkidle0' }); await call(d, 'login', { phone: '0815550111', pin: '123456' }); await d.reload({ waitUntil: 'networkidle0' }); await sees(d, 'Use this phone', 'driver sees that the tracker is live');
  const trip = (await call(d, 'home')).trips.find((t) => t.status === 'departed'), pos = await d.evaluate(async (t) => { const r = await import(new URL('./core/route.js', location.href).href), x = r.routeOf(t.stops); return [1, 1.15, 1.3, 1.45, 1.6].map((k) => r.pointAt(x, t.km + k)); }, trip);
  await f.goto(base + '/', { waitUntil: 'networkidle0' }); const bk = await call(f, 'book', { tripId: trip.id, from: trip.stops.at(-3), to: trip.stops.at(-1), names: ['Selma Test'], phone: '0815557777', method: 'dpo' }); await call(f, 'demoPay', { token: bk.token });
  await f.goto(base + '/track.html#' + bk.share, { waitUntil: 'networkidle0' }); await sees(f, 'km to go'); await sees(f, 'Live.', 'family sees a live position'); ok(await f.$('.pin.now svg'), 'bus is on the live map'); ok(await wide(f), 'fits a 360 px phone'); await sees(f, 'Okalongo Liner', 'family sees the bus name'); await sees(f, 'Abed Shivute', 'family sees the driver'); await shot(f, 'live-family'); if (out) await f.screenshot({ path: out + '/live-family-full.png', fullPage: true });

  const at = (p) => p.evaluate(() => { const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(document.querySelector('.pin').style.transform); return [+m[1], +m[2]]; }), go = (i, kmh = 90) => d.setGeolocation({ latitude: pos[i][1], longitude: pos[i][0], accuracy: 8 });
  await go(0); await press(d, 'Use this phone'); await sees(d, 'Last sent', "driver's phone sends its position"); await shot(d, 'live-driver'); ok(await wide(d), 'driver page fits');
  const last = async () => (await call(f, 'follow', { share: bk.share })).trip.last; let l = await last(); ok(l.by === 'phone' && Math.abs(l.lat - pos[0][1]) < .001, 'server has the exact phone position');
  await wait(5500); const p0 = await at(f); await go(1); await wait(7000); const p1 = await at(f); await wait(700); const p2 = await at(f); ok(p1[0] !== p0[0] || p1[1] !== p0[1], 'bus moves on the family map'); ok(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) < 60, 'it glides instead of jumping');
  await d.setOfflineMode(true); await go(2); await wait(5500); await go(3); await sees(d, 'No signal. Positions are kept', 'no signal: positions are kept on the phone'); await d.setOfflineMode(false); await wait(9000); l = await last(); ok(Math.abs(l.lat - pos[3][1]) < .001, 'kept positions arrive when signal returns');
  await d.reload({ waitUntil: 'networkidle0' }); await sees(d, 'This phone is tracking the bus', 'tracking goes on after the page is reopened');
  await f.evaluate(() => { document.querySelector('.live [data-l=road]').click(); }); await wait(600); ok(await f.$eval('.live [data-l=road]', (e) => e.getAttribute('aria-pressed') === 'true'), 'whole road can be shown'); await shot(f, 'live-road');
  await press(d, 'Stop'); await sees(d, 'Use this phone', 'driver can stop');
  await call(d, 'login', { phone: '0815550101', pin: '123456' }); await d.reload({ waitUntil: 'networkidle0' }); await press(d, 'Live map'); await wait(1500); ok(await d.$('#live .pin'), 'owner has a live map'); await shot(d, 'live-owner', 1366);
  await call(d, 'login', { phone: '0815550100', pin: '123456' }); await d.goto(base + '/office.html', { waitUntil: 'networkidle0' }); await press(d, 'Live map'); await wait(1500); ok((await d.$$('#live .pin')).length >= 3, 'office sees all buses'); await shot(d, 'live-office', 1366); if (out) await d.screenshot({ path: out + '/live-office-full.png', fullPage: true });
  await f.goto(base + `/#/trip/${trip.id}/${trip.stops.at(-3)}/${trip.stops.at(-1)}`); await f.reload({ waitUntil: 'networkidle0' }); await wait(1200); ok(await f.$('#live .pin'), 'people waiting in towns see the bus on the live map');
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | ')); await b.close(); console.log(bad ? `\n${bad} problems` : '\nNo problems'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

