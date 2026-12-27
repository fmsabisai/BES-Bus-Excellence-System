// Gives every link and button on a page its look: an icon that fits, and a class for the animation in app.css.
// Pages only write plain links. put() in ui.js calls dress() after it draws, so new links get this by themselves.
import { ICONS } from './icons.js';

export const svg = (n) => `<svg class="ic li i-${n}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

const DO = { // by what the button does
  signout: 'log-out', pinForm: 'key-round', mailForm: 'mail', mailOpen: 'mail', removeAsk: 'trash-2', remove: 'trash-2', familyForm: 'user-plus', renew: 'refresh-cw', cancel: 'circle-x', cancelAsk: 'circle-x', reportForm: 'flag', claim: 'sparkles',
  apply: 'bus', gps: 'locate-fixed', people: 'users', parcels: 'package', more: 'pencil', signinPage: 'log-in', print: 'printer', share: 'share-2', send: 'send', scan: 'scan-line', camera: 'camera', sos: 'siren', showLive: 'map-pin', pickLive: 'map-pin',
  gift: 'gift', giftAsk: 'gift', busForm: 'bus', driverForm: 'user-plus', userForm: 'user-plus', ownerForm: 'file-text', applySend: 'send', openForm: 'plus', deviceForm: 'plus', docForm: 'upload', docView: 'eye', callForm: 'bell', payDpo: 'credit-card', refundForm: 'hand-coins', depart: 'bus', clearAsk: 'circle-check', imSafe: 'circle-check', msgOpen: 'message-circle',
};
const PAY = { dpo: 'credit-card', transfer: 'landmark', agent: 'store', owner: 'banknote' }, RISK = ['cancel', 'cancelAsk', 'removeAsk'];
const HREF = [ // by where the link goes; the first match counts
  [/^tel:/, 'phone'], [/wa\.me\//, 'message-circle'], [/maps\.google/, 'map-pin'], [/\.apk$|\/releases\/download\//, 'download'], [/github\.com/, 'code'], [/media\.html/, 'images'], [/track\.html/, 'map-pin'], [/refund/, 'hand-coins'], [/#privacy/, 'shield-check'], [/#owner-agreement|#driver-consent|-terms|-guide/, 'file-text'],
  [/forms\.html/, 'files'], [/account\.html/, 'user'], [/owner\.html/, 'bus'], [/app\.html/, 'smartphone'], [/ticket|#\/find$/, 'ticket'], [/parcel\.html/, 'package'], [/index\.html|^#\/$|find-seat/, 'bus'],
];
const pick = (el) => { const d = el.dataset; if (d.do === 'method') return PAY[d.m]; if (d.do === 'tab') return d.k === 'sms' ? 'message-circle' : d.k === 'launch' ? 'list-checks' : null; if (d.do) return DO[d.do]; if (d.send) return 'send'; if (el.tagName !== 'A') return null; if (el.hasAttribute('download')) return 'download'; const h = el.getAttribute('href') || ''; return HREF.find(([r]) => r.test(h))?.[1] || 'arrow-right'; };
// Is the link part of a sentence? Then it must stay in the line of text.
const inText = (el) => [...el.parentNode.childNodes].some((n) => n.nodeType === 3 && n.data.trim());

export function dress(root) {
  if (!root || document.body.dataset.page === 'kiosk') return;
  for (const el of root.querySelectorAll('.btn,.link,a:not([class])')) {
    if (el.dataset.li || el.querySelector('svg,img') || el.closest('.sheet,.lm,.tabbar,header')) continue; el.dataset.li = 1;
    const n = pick(el), a = el.classList.length === 0;
    if (a) el.classList.add(el.closest('h1,h2,h3') ? 'title' : /^tel:/.test(el.getAttribute('href')) || inText(el) ? 'il' : 'link');
    if (RISK.includes(el.dataset.do) && el.classList.contains('link')) el.classList.add('risk');
    if (el.classList.contains('title')) el.insertAdjacentHTML('beforeend', svg('arrow-right'));
    else if (n && (!el.classList.contains('il') || n === 'phone' || n === 'map-pin')) el.insertAdjacentHTML('afterbegin', svg(n));
  }
}
