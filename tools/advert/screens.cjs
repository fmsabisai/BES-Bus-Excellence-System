// Takes the phone screens for the adverts and the picture guide from the example system (nothing real).
// node tools/advert/screens.cjs <address of the web folder>
const pp = require('puppeteer-core'), path = require('node:path'), base = process.argv[2].replace(/\/$/, ''), out = path.join(__dirname, 'screens');
(async () => {
  const b = await pp.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true }), p = await b.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tidy = () => p.evaluate(() => { document.querySelector('[data-demo]')?.closest('body>*, header>*, .demo, .demobar')?.remove(); document.querySelectorAll('.toast,#toast').forEach((e) => e.remove()); const w = document.createTreeWalker(document.body, 4); let n; while (n = w.nextNode()) if (/Okalongo Liner/.test(n.data)) n.data = n.data.replace(/Okalongo Liner/g, 'Blue Dune Bus'); });
  const shot = async (n, sel, dy = 70) => { await wait(350); await tidy(); if (sel) await p.evaluate((s, d) => { const e = document.querySelector(s); scrollTo(0, e.getBoundingClientRect().top + scrollY - d); }, sel, dy); else await p.evaluate(() => scrollTo(0, 0)); await wait(250); await p.screenshot({ path: `${out}/${n}.png` }); console.log(n); };
  const press = async (label, scope = 'body') => { const h = await p.waitForFunction((l, s) => [...document.querySelectorAll((document.querySelector('dialog[open]') && s === 'body' ? 'dialog[open] ' : s + ' ') + ':is(button,a)')].find((x) => x.innerText.trim().toLowerCase().startsWith(l.toLowerCase()) && !x.disabled && x.offsetParent), { timeout: 9000 }, label, scope); await h.evaluate((x) => x.scrollIntoView({ block: 'center' })); await h.evaluate((x) => x.click()); await wait(350); };
  const open = async (u) => { await p.goto('about:blank'); await p.goto(base + '/' + u); await p.waitForFunction(() => document.querySelector('main')?.children.length, { timeout: 15000 }); await wait(400); };
  await open('index.html'); await shot('home');
  await open('index.html#/results/windhoek/oshakati'); await shot('results');
  await press('', '.trip .go'); await shot('trip'); await shot('seats', '.seat', 150); await p.evaluate(() => document.querySelector('.seat:not(.gone)').click()); await shot('seat-chosen', '.seat', 150);
  await p.type('#name0', 'Selma Shikongo'); await p.type('#f-phone', '081 555 7788'); await p.type('#f-family', '081 555 7799'); await shot('details', '#name0', 130); await shot('pay', 'input[name=method]', 170);
  await press('Keep my seat'); await shot('held'); await press('Pay N$'); await press('Example: pay now'); await wait(3500); await shot('ticket'); await shot('ticket-code', '.code', 520); // then paint the code of the real site over the ticket code in this picture, because people scan it from the posters
  await open('account.html'); await press('Sign in with Google', 'main'); await wait(600); await shot('account');
  const k = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('bes-demo-5')), t = Object.values(d.trips).find((x) => x.status === 'departed' && x.stops.includes('oshakati')) || Object.values(d.trips).find((x) => x.status === 'departed'); return Object.values(d.bookings).find((x) => x.tripId === t.id && x.status === 'boarded').share; }); await open('track.html#' + k); await wait(2500); await shot('follow');
  await open('owner.html'); await press('Bus owner', 'main'); await wait(500); await shot('owner'); await shot('owner-trip', '.card', 90); await p.evaluate(() => [...document.querySelectorAll('.card')].find((c) => /Windhoek to Rundu/.test(c.innerText)).scrollIntoView()); await tidy(); await p.screenshot({ path: `${out}/owner-loading.png` }); await press('Money', '.tabs'); await shot('owner-money');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
