// Makes all PDFs (web/guides, web/consents, web/forms) from the page forms.html. Needs puppeteer-core, Chrome and a running BES (npm run demo).
// node tools/forms.cjs http://localhost:8080
const pp = require('puppeteer-core'), { join, dirname } = require('node:path'), { mkdirSync } = require('node:fs');
const base = (process.argv[2] || 'http://localhost:8080').replace(/\/$/, ''), web = join(dirname(__dirname), 'web');
(async () => {
  const b = await pp.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true }), p = await b.newPage();
  await p.goto(`${base}/forms.html`); await p.waitForSelector('[data-doc]'); const all = await p.$$eval('[data-doc]', (l) => l.map((e) => [e.dataset.doc, e.dataset.file]));
  for (const [k, f] of all) {
    await p.goto('about:blank'); await p.goto(`${base}/forms.html#${k}`); await p.waitForSelector('.sheet'); await p.evaluate((t) => { document.title = t; }, f.split('/').pop().replace('.pdf', '').replaceAll('-', ' '));
    mkdirSync(dirname(join(web, f)), { recursive: true }); await p.pdf({ path: join(web, f), preferCSSPageSize: true, printBackground: true }); console.log(f);
  }
  await b.close();
})();
