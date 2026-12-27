// Guides, consents and paper application forms, to read, print and send. Guides and consents are in guides.js.
// The document lists on the forms come from core/registry.js, so paper and online ask for the same things.
// The PDFs in web/guides, web/consents and web/forms are made from this page with tools/forms.cjs. Run it again after any change here or in PAPERS.
import { html, put, $, frame, PUBLIC_NAV, actions, toast, logo } from './ui.js';
import { PAPERS, CODES, MIN_AGE } from '../core/registry.js';
import { DOCS, VERSION, line, tick, sign } from './guides.js';
const main = $('main'), H = {};
const FORMS = {
  owner: { group: 'form', file: 'forms/BES-bus-owner-form.pdf', title: 'Bus owner application', about: 'For a person or company that wants to use BES.',
    body: () => html`<p class="ptk"><b>The owner is</b> ${tick('one person')} ${tick('a company or close corporation')}</p><div class="pg">${line('Full name', 1)}${line('Company name', 1, 'if a company')}${line('Cellphone number', 0, 'you sign in with it')}${line('Email', 0, 'if any')}${line('Street address', 1)}${line('Town')}${line('Number of buses')}</div><h3>Bank account for payments</h3><div class="pg">${line('Bank')}${line('Branch')}${line('Account name')}${line('Account number')}</div>`,
    say: () => html`<p>My information is true. BES may check it with the Roads Authority, the police and my bank, and keeps my documents for this purpose.</p>${sign('the owner')}` },
  bus: { group: 'form', file: 'forms/BES-bus-form.pdf', title: 'Bus registration', about: 'One form for each bus. The owner must be registered first.',
    body: () => html`<div class="pg">${line('Name of the bus owner')}${line("Owner's cellphone number")}${line('Name on the bus', 0, 'as painted on it')}${line('Number plate')}${line('Make', 0, 'for example Toyota Quantum')}${line('Colour')}${line('Passenger seats', 0, 'without the driver')}${line('Gross vehicle mass (GVM), kg')}</div>`,
    say: () => html`<p>My information is true. BES may check it with the Roads Authority. I will tell BES at once if a permit or certificate ends or is stopped.</p>${sign('the bus owner')}` },
  driver: { group: 'form', file: 'forms/BES-driver-form.pdf', title: 'Driver registration', about: `One form for each driver, signed by the driver and the bus owner. The driver must be ${MIN_AGE} or older.`,
    body: () => html`<div class="pg">${line('Name of the bus owner')}${line("Owner's cellphone number")}${line('Full name of the driver', 1, 'as on the licence')}${line("Driver's cellphone number", 0, 'to sign in')}${line('Date of birth')}</div><p class="ptk"><b>Licence code</b> ${Object.keys(CODES).map(tick)}</p>`,
    say: () => html`<p>My information is true. BES may check it with the Roads Authority and the police. While I drive for BES, my name and cellphone number are shown to passengers with a ticket and their family, and the position of the bus is recorded.</p>${sign('the driver')}${sign('the bus owner')}` },
};
const sheet = (of) => { const f = FORMS[of]; return html`<section class="sheet ${of === 'owner' ? '' : 'roomy'}"><div class="ph"><div>${logo('light')}<i>Bus Excellence System</i></div><div class="po">Form number (office)</div></div><h1>${f.title}</h1><p class="pi">${f.about} Write in capital letters.</p>${f.body()}
  <h3>Documents to bring, with the originals</h3><table><thead><tr><th></th><th>Document</th><th>Number</th><th>Date</th></tr></thead><tbody>${Object.entries(PAPERS[of]).filter(([k]) => k !== 'form').map(([, p]) => html`<tr><td class="bx"><i></i></td><td><b>${p.label}</b>${p.need === 'company' ? ' (companies)' : p.need ? '' : ' (if you have it)'}<br>${p.need ? p.hint : ''}${p.detail && html`<br>${p.detail}: ____________________________`}</td><td class="${p.number ? '' : 'no'}"></td><td class="${p.date ? '' : 'no'}">${p.date === 'issued' ? 'Issued' : p.date ? 'Valid until' : ''}</td></tr>`)}</tbody></table>
  <h3>Declaration</h3>${f.say()}<div class="of"><b>Office use</b> ${tick('originals seen')} ${tick('checked with NaTIS')} <span class="ln">Captured by</span><span class="ln">Date</span></div></section>`; };

const ALL = { ...DOCS, ...FORMS };
const paged = (d) => html`<section class="sheet doc"><div class="ph"><div>${logo('light')}<i>Bus Excellence System</i></div><span>${d.group === 'consent' ? 'Draft for a lawyer to check' : ''}</span></div><h1>${d.title}</h1><p class="pi">${d.about}</p>${d.body()}</section>`;
const GROUPS = [['guide', 'Guides', 'Short instructions for everyone who uses BES.'], ['rule', 'Rules and privacy', 'What you can expect from us.'], ['consent', 'Consents to sign', 'Read, print, sign and give to the BES office.'], ['form', 'Application forms', 'Print a form, fill it in with a pen, sign it and bring it to the BES office with your documents. We type it into the same system as online applications.']];
// Application forms fill one page to the edge. Guides and consents can be longer, so they get margins and page numbers.
const PAGE = `@page{margin:11mm 15mm 14mm;@bottom-left{content:"BES, ${VERSION}";font:8pt 'Kulim Park',Arial;color:#55627a}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8pt 'Kulim Park',Arial;color:#55627a}}`;
const pageCss = document.head.appendChild(document.createElement('style'));

function draw() {
  const k = location.hash.slice(1), d = Object.hasOwn(ALL, k) && ALL[k], long = d && d.group !== 'form'; document.body.classList.toggle('paper', !!d); pageCss.textContent = long ? PAGE : '';
  if (d) return put(main, html`<div class="noprint band btns" style="padding-bottom:0"><a class="btn alt" href="#">All documents</a><button class="btn" data-do="print">Print</button><a class="btn alt" href="./${d.file}" download>Download PDF</a></div>${long ? paged(d) : sheet(k)}`);
  const url = (f) => new URL(`./${f.file}`, location.href.split('#')[0]).href, what = { guide: '', rule: '', consent: ' Read it, print it, sign it and give it to the BES office.', form: ' Print it, fill it in and bring it to the BES office with the documents.' }, wa = (f) => `https://wa.me/?text=${encodeURIComponent(`BES: ${f.title}.${what[f.group]} ${url(f)}`)}`;
  put(main, html`<section class="band sun"><div class="wrap"><h1>Guides, consents and forms</h1><p class="pal" style="margin-top:12px">Read them here, download them as PDF, print them or send them on WhatsApp.</p></div></section><section class="band"><div class="wrap">${GROUPS.map(([g, t, say]) => html`<section class="docgroup"><h2>${t}</h2><p>${say}</p>${Object.entries(ALL).filter(([, f]) => f.group === g).map(([n, f]) => html`<div class="docrow" data-doc="${n}" data-file="${f.file}"><div><h3><a href="#${n}">${f.title}</a></h3><p>${f.about}</p></div><div class="btns"><a class="btn sm" href="./${f.file}" download>Download PDF</a><a class="btn sm alt" target="_blank" rel="noopener" href="${wa(f)}">WhatsApp link</a>${navigator.canShare && html`<button class="btn sm alt" data-do="send" data-k="${n}">Send file</button>`}</div></div>`)}</section>`)}
  <div class="note"><b>Keep your documents private.</b> Send only empty forms on WhatsApp. Bring signed consents, filled forms, your ID and your bank details to the office yourself.</div><p>Would you rather apply online? <a href="./owner.html#apply">Register as a bus owner</a>. After approval you add your buses and drivers yourself.</p></div></section>`);
}
H.print = () => window.print();
const ready = {}; // a file is fetched only when someone wants to send it, to save data
H.send = async (d) => { const f = ALL[d.k]; if (!ready[d.k]) { const r = await fetch('./' + f.file).catch(() => null); if (!r?.ok) return toast('The PDF could not be loaded. Try again.', true); ready[d.k] = new File([await r.blob()], f.file.split('/').pop(), { type: 'application/pdf' }); }
  const files = [ready[d.k]]; if (!navigator.canShare({ files })) return toast('This browser cannot send files. Download the PDF or send the link.', true);
  await navigator.share({ files, title: f.title }).catch((e) => { if (e.name === 'NotAllowedError') toast('The file is ready. Press the button again.'); else if (e.name !== 'AbortError') throw e; }); }; // on a slow connection the phone wants a second tap
actions(H); frame(PUBLIC_NAV, 'Documents'); addEventListener('hashchange', () => { draw(); scrollTo(0, 0); }); draw();
