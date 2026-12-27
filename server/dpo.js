// DPO Pay hosted checkout, API v6. Documentation: https://docs.dpopay.com/dpo-pay-by-network/reference/
const x = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const tag = (xml, t) => new RegExp(`<${t}>([^<]*)</${t}>`).exec(xml)?.[1]?.trim() ?? '';
const money = (c) => (c / 100).toFixed(2);

export function createDpo({ token, service, url = 'https://secure.3gdirectpay.com', site, fetcher = fetch }) {
  const ready = !!(token && service);
  async function send(body) {
    const r = await fetcher(`${url}/API/v6/`, { method: 'POST', headers: { 'Content-Type': 'application/xml; charset=utf-8', Accept: 'application/xml' }, body: `<?xml version="1.0" encoding="utf-8"?><API3G><CompanyToken>${x(token)}</CompanyToken>${body}</API3G>`, signal: AbortSignal.timeout(20e3) });
    const t = await r.text(); if (!r.ok || !tag(t, 'Result')) throw new Error('DPO answered ' + r.status); return t;
  }
  return {
    ready,
    page: (t) => `${url}/payv2.php?ID=${encodeURIComponent(t)}`,
    async create(b, minutes, now = Date.now()) {
      const d = new Date(now + 2 * 3600e3).toISOString(), date = `${d.slice(0, 10).replaceAll('-', '/')} ${d.slice(11, 16)}`;
      const r = await send(`<Request>createToken</Request><Transaction><PaymentAmount>${money(b.total)}</PaymentAmount><PaymentCurrency>NAD</PaymentCurrency><CompanyRef>${x(b.code)}</CompanyRef><RedirectURL>${x(site)}pay/return</RedirectURL><BackURL>${x(site)}pay/return</BackURL><CompanyRefUnique>1</CompanyRefUnique><PTL>${minutes}</PTL><PTLtype>minutes</PTLtype><customerPhone>${x(b.phone.replace(/^\+264/, ''))}</customerPhone><customerCountry>NA</customerCountry></Transaction><Services><Service><ServiceType>${x(service)}</ServiceType><ServiceDescription>${x(b.seats ? `Bus ticket ${b.code}, ${b.seats.length} seat(s)` : `Parcel ${b.code}`)}</ServiceDescription><ServiceDate>${date}</ServiceDate></Service></Services>`);
      const t = tag(r, 'TransToken'); if (tag(r, 'Result') !== '000' || !t) throw new Error(`DPO createToken ${tag(r, 'Result')}: ${tag(r, 'ResultExplanation')}`); return t;
    },
    async verify(t) { // Result 000 is the only answer that means paid
      const r = await send(`<Request>verifyToken</Request><TransactionToken>${x(t)}</TransactionToken>`);
      return { paid: tag(r, 'Result') === '000', result: tag(r, 'Result'), amount: Math.round(Number(tag(r, 'TransactionAmount')) * 100) || 0, currency: tag(r, 'TransactionCurrency'), approval: tag(r, 'TransactionApproval') };
    },
  };
}
