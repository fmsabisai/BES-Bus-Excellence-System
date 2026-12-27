// The live map: a street map that can be moved and zoomed, with buses that glide from one reported position to the next.
// The road and the bus are drawn from our own data, so tracking still works when the street picture does not load.
import * as api from './api.js';
import { html, put, town, map as drawing, busIcon, whereabouts, busLine } from './ui.js';
import { TOWNS, routeOf, pointAt, place, kmApart } from '../core/route.js';

let lib; const url = (f) => new URL('../vendor/leaflet/' + f, import.meta.url).href;
const load = () => lib ??= new Promise((ok, bad) => {
  const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = url('leaflet.css'); const s = document.createElement('script'); s.src = url('leaflet.js');
  let n = 2; c.onload = s.onload = () => { if (!--n) ok(window.L); }; c.onerror = s.onerror = () => { lib = null; bad(new Error('map')); }; document.head.append(c, s);
});
const LIVE = 60e3; // a position this new counts as live
export const fresh = (t) => !!t.last && api.now() - t.last.t < LIVE;
const still = matchMedia('(prefers-reduced-motion: reduce)');

export function liveMap({ onPick } = {}) {
  const box = document.createElement('div'); box.className = 'live';
  box.innerHTML = '<div class="lm"></div><div class="lb"><button type="button" data-l="bus" aria-pressed="false">Follow the bus</button><button type="button" data-l="road" aria-pressed="false">Whole road</button></div>';
  const [pane, bar] = box.children, buses = new Map(); let L, M, road, done, stops, roadKey = '', focus = null, mode = 'bus', opt = {}, seen = false, drawnAt = 0, raf = 0;
  const ll = ([x, y]) => [y, x], bus = () => buses.get(focus);

  function where(t) { // the exact place to draw: on the road when the bus is on it, or its own position when it is not
    const r = routeOf(t.stops); if (!t.last) return { km: t.km || 0, p: pointAt(r, t.km || 0) };
    const p = [t.last.lng, t.last.lat], n = place(r, p); return n.off < .25 ? { km: n.km, p: pointAt(r, n.km) } : { km: null, p };
  }
  function setMode(m) { mode = m; for (const b of bar.children) b.setAttribute('aria-pressed', b.dataset.l === m); }
  function look(m) {
    setMode(m); if (!M) return; const b = bus();
    if (m === 'bus' && b) M.setView(ll(b.p), Math.max(M.getZoom() || 0, 13)); else if (road) M.fitBounds(road.getBounds(), { padding: [34, 34] }); else if (buses.size) M.fitBounds([...buses.values()].map((x) => ll(x.p)), { padding: [60, 60], maxZoom: 12 }); else M.fitBounds([[-28.6, 12], [-17.2, 24.8]]);
  }
  bar.addEventListener('click', (e) => { const m = e.target.dataset.l; if (m) look(m); });

  function frame(now) {
    raf = 0; let moving = false;
    for (const b of buses.values()) {
      if (!b.to) continue; const f = Math.min(1, (now - b.t0) / b.ms);
      b.p = b.a.km !== null && b.to.km !== null ? pointAt(routeOf(b.trip.stops), b.a.km + (b.to.km - b.a.km) * f) : [b.a.p[0] + (b.to.p[0] - b.a.p[0]) * f, b.a.p[1] + (b.to.p[1] - b.a.p[1]) * f];
      b.km = b.a.km !== null && b.to.km !== null ? b.a.km + (b.to.km - b.a.km) * f : b.to.km; b.mark.setLatLng(ll(b.p)); if (f < 1) moving = true; else { b.km = b.to.km; b.to = null; }
    }
    const b = bus(); if (b && mode === 'bus') { const at = M.latLngToContainerPoint(ll(b.p)), s = M.getSize(); if (Math.abs(at.x - s.x / 2) > s.x * .25 || Math.abs(at.y - s.y / 2) > s.y * .25) M.panTo(ll(b.p)); }
    if (b && done && (now - drawnAt > 700 || !moving)) { drawnAt = now; passed(b); }
    if (moving && box.isConnected) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
  function passed(b) { const r = routeOf(b.trip.stops), km = b.km ?? b.trip.km ?? 0; let i = 0; while (i < r.at.length && r.at[i] < km) i++; done.setLatLngs(b.trip.status === 'departed' ? [...r.line.slice(0, i), pointAt(r, km)].map(ll) : []); }

  function drawRoad(t) {
    const key = t ? t.id + t.stops.join() + opt.mark : ''; if (key === roadKey) return; roadKey = key; [road, done, stops].forEach((x) => x?.remove()); road = done = stops = null; if (!t) return;
    const r = routeOf(t.stops); road = L.polyline(r.line.map(ll), { color: '#0f1f3a', weight: 6, opacity: .75, interactive: false }).addTo(M); done = L.polyline([], { color: '#1f6fe5', weight: 6, interactive: false }).addTo(M);
    stops = L.layerGroup(t.stops.map((s, i) => L.circleMarker([TOWNS[s].lat, TOWNS[s].lng], { radius: s === opt.mark ? 9 : 6, color: s === opt.mark ? '#1f6fe5' : '#0f1f3a', weight: 3, fillColor: '#fff', fillOpacity: 1 }).bindTooltip(town(s), { permanent: !i || i === t.stops.length - 1 || s === opt.mark, direction: s === opt.mark ? 'right' : 'left', offset: [s === opt.mark ? 10 : -10, 0] }))).addTo(M);
  }

  async function start() {
    L = await load(); if (M) return;
    M = L.map(pane, { scrollWheelZoom: false, attributionControl: true, maxZoom: 18 }); M.attributionControl.setPrefix(false); M.fitBounds([[-28.6, 12], [-17.2, 24.8]]);
    const t = api.tiles(); if (!navigator.connection?.saveData) L.tileLayer(t.url, { attribution: t.credit, maxZoom: 18, referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(M); else M.attributionControl.addAttribution(t.credit);
    M.on('dragstart', () => setMode('')); M.on('click', () => M.scrollWheelZoom.enable()); new ResizeObserver(() => M.invalidateSize()).observe(pane);
  }

  return {
    box,
    attach(slot) { if (slot && box.parentElement !== slot) { slot.replaceChildren(box); M?.invalidateSize(); if (buses.size) wake(); } return this; },
    follow(id) { focus = id; seen = false; },
    async set(trips, o = {}) { // trips on the road; o.focus = the bus to follow, o.mark = the passenger's town, o.alarm
      opt = o; if (o.focus) focus = o.focus;
      try { await start(); } catch { put(pane, drawing({ trips, route: trips.find((t) => t.id === focus)?.stops, mark: o.mark })); bar.hidden = true; return; }
      const on = trips.filter((t) => t.status === 'departed'); for (const [id, b] of buses) if (!on.some((t) => t.id === id)) { b.mark.remove(); buses.delete(id); }
      if (focus && !trips.some((t) => t.id === focus)) { focus = null; seen = false; }
      for (const t of on) {
        const w = where(t), old = buses.get(t.id), icon = `${fresh(t) ? 'now' : 'old'}${o.alarm ? ' hot' : ''}`;
        if (!old) { const b = { trip: t, ...w, last: t.last?.t, icon }; b.mark = L.marker(ll(w.p), { icon: pin(icon), title: `${busLine(t.bus)}, ${town(t.stops[0])} to ${town(t.stops.at(-1))}`, alt: `${busLine(t.bus)}, ${whereabouts(t)}`, zIndexOffset: 500 }).addTo(M).on('click', () => { focus = t.id; seen = false; onPick?.(t.id); }); buses.set(t.id, b); continue; }
        old.trip = t; if (old.icon !== icon) { old.icon = icon; old.mark.setIcon(pin(icon)); }
        if (t.last?.t !== old.last) { const far = kmApart(old.p, w.p) > 5; old.a = { km: old.km ?? null, p: old.p }; old.to = w; old.t0 = performance.now(); old.ms = still.matches || document.hidden ? 1 : far ? 1500 : Math.max(1500, Math.min(16e3, t.last.t - (old.last || 0))); old.last = t.last?.t; wake(); }
      }
      const f = trips.find((t) => t.id === focus); bar.hidden = !f; bar.children[0].hidden = f?.status !== 'departed'; drawRoad(f); const b = bus(); if (b && done && !b.to) passed(b);
      if (!seen && box.isConnected) { seen = true; M.invalidateSize(); look(b ? 'bus' : 'road'); }
    },
  };
  function pin(c) { return L.divIcon({ className: 'pin ' + c, html: String(html`<i></i><svg viewBox="-28 -31 56 63" width="44" height="50">${busIcon(1, c.includes('hot'))}</svg>`), iconSize: [44, 50], iconAnchor: [22, 38] }); }
}
