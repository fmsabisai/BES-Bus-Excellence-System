// Makes the PDFs in web/forms from the page forms.html. Needs puppeteer-core, Chrome and a running BES (npm run demo).
// node tools/forms.cjs http://localhost:8080
const pp = require('puppeteer-core'), { join, dirname } = require('node:path'), { mkdirSync } = require('node:fs');
const base = (process.argv[2] || 'http://localhost:8080').replace(/\/$/, ''), out = join(dirname(__dirname), 'web', 'forms');
(async () => {
  mkdirSync(out, { recursive: true }); const b = await pp.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true }), p = await b.newPage();
  for (const [k, f] of [['owner', 'BES-bus-owner-form'], ['bus', 'BES-bus-form'], ['driver', 'BES-driver-form']]) {
    await p.goto('about:blank'); await p.goto(`${base}/forms.html#${k}`); await p.waitForSelector('.sheet'); await p.evaluate((t) => { document.title = t; }, f.replaceAll('-', ' '));
    await p.pdf({ path: join(out, f + '.pdf'), preferCSSPageSize: true, printBackground: true }); console.log(f);
  }
  await b.close();
})();
