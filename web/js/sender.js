// Turns the driver's phone into the bus tracker. Positions are kept on the phone when there is no signal and sent later.
import * as api from './api.js';
const KEY = 'bes-gps', MAX = 4000; let S = null, changed = () => {};
const save = () => { try { S ? localStorage.setItem(KEY, JSON.stringify({ id: S.id, q: S.q })) : localStorage.removeItem(KEY); } catch { /* storage blocked: still works while the page is open */ } };
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const onSending = (f) => { changed = f; };
export const sending = (id) => S?.id === id ? S : null;
export const wasSending = () => stored()?.id;

const apart = (a, b) => Math.hypot((b.lng - a.lng) * Math.cos(a.lat * Math.PI / 180), b.lat - a.lat) * 111.2; // km
function got(p) {
  if (!S) return; S.err = ''; if (p.coords.accuracy > 300) { S.weak = true; return changed(); } S.weak = false;
  const t = api.now() - Math.max(0, Date.now() - p.timestamp), last = S.prev, q = { t: Math.round(t), lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) };
  q.kmh = Math.round(p.coords.speed !== null && p.coords.speed >= 0 ? p.coords.speed * 3.6 : last && t > last.t ? Math.min(160, apart(last, q) / ((t - last.t) / 36e5)) : 0);
  if (last && t - last.t < (q.kmh > 5 ? 4500 : 20e3)) return; // every 5 s while moving, every 20 s while standing
  S.prev = q; S.q.push(q); if (S.q.length > MAX) S.q.splice(1, 1); save(); flush();
}
async function flush() {
  if (!S || S.busy || !S.q.length) return; const s = S, part = s.q.slice(0, 200); s.busy = true;
  try { const r = await api.call('position', { tripId: s.id, points: part }); s.q.splice(0, part.length); s.sent = api.now(); s.err = ''; if (S === s) { if (!r.on) stopSending(); else save(); } }
  catch (e) { s.err = e.status === 401 ? 'You are signed out. Sign in again and positions will be sent.' : e.status === 0 || e.status === 429 || e.status >= 500 ? 'No signal. Positions are kept and sent later.' : e.message; if (e.status === 404) stopSending(); }
  s.busy = false; changed(); if (S === s && s.q.length && !s.err) flush();
}
async function awake() { if (S && !S.lock && document.visibilityState === 'visible') { const s = S; s.lock = await navigator.wakeLock?.request('screen').catch(() => null); s.lock?.addEventListener('release', () => { s.lock = null; }); } }
document.addEventListener('visibilitychange', awake);

export function startSending(id) {
  if (!navigator.geolocation) throw new Error('This phone cannot send its position.'); if (S) stopSending(true);
  const old = stored(); S = { id, q: old?.id === id ? old.q || [] : [], sent: 0, err: '' }; save();
  S.w = navigator.geolocation.watchPosition(got, (e) => { if (!S) return; if (e.code === 1) { stopSending(); changed('Allow location for this page in your phone settings, then try again.'); } else { S.err = 'Looking for the GPS signal.'; changed(); } }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30e3 });
  S.timer = setInterval(flush, 5000); awake(); changed();
}
export function stopSending(keep) { if (!S) return; navigator.geolocation.clearWatch(S.w); clearInterval(S.timer); S.lock?.release?.(); S = null; if (!keep) save(); changed(); }
