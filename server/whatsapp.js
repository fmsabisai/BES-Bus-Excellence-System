// WhatsApp Business Platform (Cloud API of Meta). Needs: token, phone (the phone number id, not the number), secret (app secret), verify (any long text you choose).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { templateFor, valueOf } from '../web/core/messages.js';

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const LATER = new Set([1, 2, 4, 80007, 130429, 131016, 131048, 131056, 131057, 133004]); // too busy or too fast: the same message can go later

export function createWhatsApp({ token, phone, secret, verify, lang = 'en', url = 'https://graph.facebook.com/v27.0' } = {}) {
  return {
    ready: !!(token && phone),
    async send(m) { // { ok, id } or { ok: false, later, why }
      const t = templateFor(m), body = { messaging_product: 'whatsapp', recipient_type: 'individual', to: m.phone.replace(/\D/g, ''), type: 'template', template: { name: t.name, language: { code: lang }, components: [{ type: 'body', parameters: [{ type: 'text', text: valueOf(m) }] }] } };
      try {
        const r = await fetch(`${url}/${phone}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(15e3) }), j = await r.json().catch(() => ({})), id = j.messages?.[0]?.id;
        return r.ok && id ? { ok: true, id } : { ok: false, later: r.status >= 500 || r.status === 429 || LATER.has(j.error?.code), why: String(j.error?.message || `WhatsApp answered ${r.status}`).slice(0, 160) };
      } catch { return { ok: false, later: true, why: 'WhatsApp did not answer' }; }
    },
    hello: (q) => verify && q.get('hub.mode') === 'subscribe' && same(q.get('hub.verify_token'), verify) ? q.get('hub.challenge') || '' : null, // Meta checks once that this address is ours
    read(raw, sign) { // what Meta tells us: delivered, read, failed, and words people write back. null: not from Meta
      if (!secret || !same(sign || '', 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex'))) return null;
      const news = [], words = []; for (const e of JSON.parse(raw).entry || []) for (const { value: v } of e.changes || []) {
        for (const s of v?.statuses || []) news.push({ id: s.id, status: s.status, t: Number(s.timestamp) * 1e3, why: String(s.errors?.[0]?.title || '').slice(0, 160) });
        for (const x of v?.messages || []) if (x.type === 'text') words.push({ phone: '+' + String(x.from).replace(/\D/g, ''), text: String(x.text?.body || '').trim().toLowerCase().replace(/[.!]+$/, '') });
      } return { news, words };
    },
  };
}
