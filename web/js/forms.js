// Paper application forms. The document lists come from core/registry.js, so paper and online ask for the same things.
// The PDFs in web/forms are made from this page with tools/forms.cjs. Run it again after any change here or in PAPERS.
import { html, put, $, frame, PUBLIC_NAV, actions, toast } from './ui.js';
import { PAPERS, CODES, MIN_AGE } from '../core/registry.js';
const main = $('main'), H = {};
const line = (label, wide, hint) => html`<div class="pl ${wide ? 'wide' : ''}"><span>${label}${hint && html` <i>${hint}</i>`}</span></div>`, tick = (l) => html`<span class="tk"><i></i>${l}</span>`;
const sign = (who) => html`<div class="pg">${line(`Signature of ${who}`)}${line('Date')}</div>`;
const FORMS = {
  owner: { file: 'BES-bus-owner-form.pdf', title: 'Bus owner application', about: 'For a person or company that wants to use BES.',
    body: () => html`<p class="ptk"><b>The owner is</b> ${tick('one person')} ${tick('a company or close corporation')}</p><div class="pg">${line('Full name', 1)}${line('Company name', 1, 'if a company')}${line('Cellphone number', 0, 'you sign in with it')}${line('Email', 0, 'if any')}${line('Street address', 1)}${line('Town')}${line('Number of buses')}</div><h3>Bank account for payments</h3><div class="pg">${line('Bank')}${line('Branch')}${line('Account name')}${line('Account number')}</div>`,
    say: () => html`<p>My information is true. BES may check it with the Roads Authority, the police and my bank, and keeps my documents for this purpose.</p>${sign('the owner')}` },
  bus: { file: 'BES-bus-form.pdf', title: 'Bus registration', about: 'One form for each bus. The owner must be registered first.',
    body: () => html`<div class="pg">${line('Name of the bus owner')}${line("Owner's cellphone number")}${line('Name on the bus', 0, 'as painted on it')}${line('Number plate')}${line('Make', 0, 'for example Toyota Quantum')}${line('Colour')}${line('Passenger seats', 0, 'without the driver')}${line('Gross vehicle mass (GVM), kg')}</div>`,
    say: () => html`<p>My information is true. BES may check it with the Roads Authority. I will tell BES at once if a permit or certificate ends or is stopped.</p>${sign('the bus owner')}` },
  driver: { file: 'BES-driver-form.pdf', title: 'Driver registration', about: `One form for each driver, signed by the driver and the bus owner. The driver must be ${MIN_AGE} or older.`,
    body: () => html`<div class="pg">${line('Name of the bus owner')}${line("Owner's cellphone number")}${line('Full name of the driver', 1, 'as on the licence')}${line("Driver's cellphone number", 0, 'to sign in')}${line('Date of birth')}</div><p class="ptk"><b>Licence code</b> ${Object.keys(CODES).map(tick)}</p>`,
    say: () => html`<p>My information is true. BES may check it with the Roads Authority and the police. While I drive for BES, my name and cellphone number are shown to passengers with a ticket and their family, and the position of the bus is recorded.</p>${sign('the driver')}${sign('the bus owner')}` },
};
const sheet = (of) => { const f = FORMS[of]; return html`<section class="sheet ${of === 'owner' ? '' : 'roomy'}"><div class="ph"><div><b>BES</b><i>Bus Excellence System</i></div><div class="po">Form number (office)</div></div><h1>${f.title}</h1><p class="pi">${f.about} Write in capital letters.</p>${f.body()}
  <h3>Documents to bring, with the originals</h3><table><thead><tr><th></th><th>Document</th><th>Number</th><th>Date</th></tr></thead><tbody>${Object.entries(PAPERS[of]).filter(([k]) => k !== 'form').map(([, p]) => html`<tr><td class="bx"><i></i></td><td><b>${p.label}</b>${p.need === 'company' ? ' (companies)' : p.need ? '' : ' (if you have it)'}<br>${p.need ? p.hint : ''}${p.detail && html`<br>${p.detail}: ____________________________`}</td><td class="${p.number ? '' : 'no'}"></td><td class="${p.date ? '' : 'no'}">${p.date === 'issued' ? 'Issued' : p.date ? 'Valid until' : ''}</td></tr>`)}</tbody></table>
  <h3>Declaration</h3>${f.say()}<div class="of"><b>Office use</b> ${tick('originals seen')} ${tick('checked with NaTIS')} <span class="ln">Captured by</span><span class="ln">Date</span></div></section>`; };

function draw() {
  const of = location.hash.slice(1), one = Object.hasOwn(FORMS, of); document.body.classList.toggle('paper', one);
  if (one) return put(main, html`<div class="noprint band" style="padding-bottom:0"><a class="btn alt" href="#">Back</a> <button class="btn" data-do="print">Print</button></div>${sheet(of)}`);
  const url = (f) => new URL(`./forms/${f.file}`, location.href.split('#')[0]).href, wa = (f) => `https://wa.me/?text=${encodeURIComponent(`BES form: ${f.title}. Print it, fill it in and bring it to the BES office with the documents. ${url(f)}`)}`;
  put(main, html`<section class="band"><div class="wrap" style="max-width:860px"><h1>Paper application forms</h1><p class="pal">Print a form, fill it in with a pen, sign it and bring it to the BES office with your documents. We type it into the same system as online applications.</p>
  ${Object.entries(FORMS).map(([k, f]) => html`<div class="formrow"><h2>${f.title}</h2><p>${f.about}</p><div class="btns"><a class="btn" href="./forms/${f.file}" download>Download PDF</a><a class="btn alt" target="_blank" rel="noopener" href="${wa(f)}">Send link on WhatsApp</a>${navigator.canShare && html`<button class="btn alt" data-do="send" data-k="${k}">Send the PDF file</button>`}<a class="btn alt" href="#${k}">See and print</a></div></div>`)}
  <div class="note"><b>Keep your documents private.</b> Send only the empty form on WhatsApp. Bring the filled form, your ID and your bank details to the office yourself.</div><p>Would you rather do it online? <a href="./owner.html#apply">Register as a bus owner</a>. After approval you add your buses and drivers yourself.</p></div></section>`);
}
H.print = () => window.print();
const ready = {}; if (navigator.canShare) for (const [k, f] of Object.entries(FORMS)) fetch(`./forms/${f.file}`).then((r) => r.ok && r.blob()).then((b) => { if (b) ready[k] = new File([b], f.file, { type: 'application/pdf' }); }).catch(() => {}); // loaded first: phones allow sharing only directly after a tap
H.send = async (d) => { const f = ready[d.k]; if (!f || !navigator.canShare({ files: [f] })) return toast('This browser cannot send files. Download the PDF or send the link.', true); await navigator.share({ files: [f], title: FORMS[d.k].title }).catch((e) => { if (e.name !== 'AbortError') throw e; }); };
actions(H); frame(PUBLIC_NAV, ''); addEventListener('hashchange', () => { draw(); scrollTo(0, 0); }); draw();
