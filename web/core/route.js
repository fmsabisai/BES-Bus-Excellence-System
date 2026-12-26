// Roads, distances, arrival times and guide fares.
import { TOWNS, ROADS, OUTLINE } from './geo.js';
export { TOWNS, ROADS, OUTLINE };

Object.setPrototypeOf(TOWNS, null); // so that names like "constructor" are not towns
const near = Object.create(null);
for (const [k, r] of Object.entries(ROADS)) { const [a, b] = k.split('-'); (near[a] ??= {})[b] = r.km; (near[b] ??= {})[a] = r.km; }

export function pathBetween(a, b) { // shortest road, as a list of town ids
  if (!near[a] || !near[b] || a === b) return null;
  const dist = { [a]: 0 }, prev = {}, todo = new Set(Object.keys(near));
  while (todo.size) {
    let u = null; for (const x of todo) if (dist[x] !== undefined && (u === null || dist[x] < dist[u])) u = x;
    if (u === null || u === b) break; todo.delete(u);
    for (const [v, km] of Object.entries(near[u])) if (dist[v] === undefined || dist[u] + km < dist[v]) { dist[v] = dist[u] + km; prev[v] = u; }
  }
  if (dist[b] === undefined) return null;
  const p = [b]; while (p[0] !== a) p.unshift(prev[p[0]]); return p;
}

const rad = Math.PI / 180;
export function kmApart(a, b) { // [lng,lat] points
  const x = (b[0] - a[0]) * rad * Math.cos((a[1] + b[1]) / 2 * rad), y = (b[1] - a[1]) * rad;
  return Math.hypot(x, y) * 6371;
}

const cache = {};
export function routeOf(stops) { // {line, at (km at each point), stopKm, km}
  const key = stops.join('>'); if (cache[key]) return cache[key];
  const line = [], at = [], stopKm = [0]; let base = 0;
  for (let i = 1; i < stops.length; i++) {
    const [a, b] = [stops[i - 1], stops[i]], f = ROADS[`${a}-${b}`], r = f || ROADS[`${b}-${a}`], pts = f ? r.line : [...r.line].reverse();
    const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + kmApart(pts[k - 1], pts[k]));
    const s = r.km / cum.at(-1);
    pts.forEach((p, k) => { if (i > 1 && k === 0) return; line.push(p); at.push(base + cum[k] * s); });
    base += r.km; stopKm.push(base);
  }
  return cache[key] = { line, at, stopKm, km: base };
}

export function pointAt(route, km) { // [lng,lat] at a distance along the road
  const { line, at } = route; if (km <= 0) return line[0]; if (km >= route.km) return line.at(-1);
  let i = 1; while (at[i] < km) i++;
  const f = (km - at[i - 1]) / (at[i] - at[i - 1] || 1);
  return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f];
}

export function place(route, p) { // nearest place on the road: {km, off}
  let best = { off: Infinity, km: 0 }; const c = Math.cos(p[1] * rad);
  for (let i = 1; i < route.line.length; i++) {
    const a = route.line[i - 1], b = route.line[i], dx = (b[0] - a[0]) * c, dy = b[1] - a[1], L = dx * dx + dy * dy || 1e-12;
    const f = Math.max(0, Math.min(1, ((p[0] - a[0]) * c * dx + (p[1] - a[1]) * dy) / L));
    const ex = (p[0] - a[0]) * c - dx * f, ey = p[1] - a[1] - dy * f, off = ex * ex + ey * ey;
    if (off < best.off) best = { off, km: route.at[i - 1] + (route.at[i] - route.at[i - 1]) * f };
  }
  return { km: best.km, off: Math.sqrt(best.off) * rad * 6371 };
}

export const SPEED = 90, STOP_MIN = 8; // planning speed in km/h, and minutes spent at each town on the way
export const planMinutes = (route, i) => route.stopKm[i] / SPEED * 60 + Math.max(0, i - 1) * STOP_MIN;

// Example fare guide in N$, by distance. Replace with the approved tariff in Office > Settings.
const GUIDE = [[0, 20], [30, 35], [75, 90], [176, 195], [250, 240], [433, 290], [712, 405], [1226, 690], [2000, 1050]];
export function guideFare(km) {
  let i = 1; while (i < GUIDE.length - 1 && GUIDE[i][0] < km) i++;
  const [[a, x], [b, y]] = [GUIDE[i - 1], GUIDE[i]];
  return Math.round((x + (y - x) * (km - a) / (b - a)) / 5) * 500; // cents
}
