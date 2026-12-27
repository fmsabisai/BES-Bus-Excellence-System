// Safe HTML: every value put into a template is escaped, unless it is itself made with html`...`.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const part = (v) => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(part).join('') : v === null || v === undefined || v === false ? '' : esc(v);
export const html = (s, ...v) => new Raw(s.reduce((o, x, i) => o + x + (i < v.length ? part(v[i]) : ''), '')); // every value is escaped
export const raw = (s) => new Raw(s); // only for our own fixed drawings, never for text from people
