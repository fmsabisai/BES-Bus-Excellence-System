// Asks Meta to approve the BES texts, shows their state, or sends one test. See docs/messages.md.
// node --env-file=.env tools/whatsapp.mjs create | list | test +264811234567
import { TEMPLATES } from '../web/core/messages.js';
import { createWhatsApp } from '../server/whatsapp.js';
import { cleanPhone } from '../web/core/bes.js';
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* settings may come from the shell */ }
const E = process.env, [what, to] = process.argv.slice(2), URL0 = E.WA_URL || 'https://graph.facebook.com/v27.0', lang = E.WA_LANG || 'en';
const must = (...k) => { const l = k.filter((x) => !E[x]); if (l.length) { console.error('Missing: ' + l.join(', ')); process.exit(1); } };
const meta = async (path, body) => { const r = await fetch(`${URL0}/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${E.WA_TOKEN}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), j = await r.json(); return r.ok ? j : { error: j.error?.error_user_msg || j.error?.message || r.status }; };
if (what === 'create') { must('WA_TOKEN', 'WA_ACCOUNT_ID'); for (const t of Object.values(TEMPLATES)) { const j = await meta(`${E.WA_ACCOUNT_ID}/message_templates`, { name: t.name, language: lang, category: 'UTILITY', components: [{ type: 'BODY', text: t.text, example: { body_text: [[t.example]] } }, { type: 'FOOTER', text: t.foot }] }); console.log(t.name, j.error || `${j.status}, ${j.category}`); } }
else if (what === 'list') { must('WA_TOKEN', 'WA_ACCOUNT_ID'); const j = await meta(`${E.WA_ACCOUNT_ID}/message_templates?fields=name,status,category,rejected_reason&limit=100`); if (j.error) console.error(j.error); else for (const t of j.data.filter((x) => x.name.startsWith('bes_'))) console.log(t.name, t.status, t.category, t.rejected_reason && t.rejected_reason !== 'NONE' ? t.rejected_reason : ''); }
else if (what === 'test' && to) { must('WA_TOKEN', 'WA_PHONE_ID'); console.log(await createWhatsApp({ token: E.WA_TOKEN, phone: E.WA_PHONE_ID, lang, url: E.WA_URL }).send({ phone: cleanPhone(to), body: 'BES: this is a test. Everything works.', kind: 'ticket' })); }
else console.log('Use: create, list, or test <cellphone number>');
