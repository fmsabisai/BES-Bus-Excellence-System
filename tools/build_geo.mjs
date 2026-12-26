// Builds web/core/geo.js: towns, real road shapes and the outline of Namibia.
// Run once when a town or road is added:  node tools/build_geo.mjs
// Roads: OpenStreetMap contributors (ODbL) through the public OSRM server. Outline: Natural Earth (public domain).
import { writeFileSync } from 'node:fs';

const T = { // id: [name, lng, lat]
  windhoek: ['Windhoek', 17.0658, -22.5597], okahandja: ['Okahandja', 16.9172, -21.9836], otjiwarongo: ['Otjiwarongo', 16.6477, -20.4637],
  otavi: ['Otavi', 17.342, -19.6427], tsumeb: ['Tsumeb', 17.7147, -19.2466], omuthiya: ['Omuthiya', 16.5814, -18.3647],
  ondangwa: ['Ondangwa', 15.9767, -17.9117], ongwediva: ['Ongwediva', 15.7657, -17.7834], oshakati: ['Oshakati', 15.6883, -17.7883],
  outapi: ['Outapi', 14.9833, -17.5], ruacana: ['Ruacana', 14.3569, -17.4177], oshikango: ['Oshikango', 15.8864, -17.3983],
  eenhana: ['Eenhana', 16.3333, -17.4667], grootfontein: ['Grootfontein', 18.1056, -19.5667], rundu: ['Rundu', 19.7667, -17.9333],
  divundu: ['Divundu', 21.55, -18.1], kongola: ['Kongola', 23.4, -17.8167], katima: ['Katima Mulilo', 24.2667, -17.5],
  karibib: ['Karibib', 15.85, -21.9333], usakos: ['Usakos', 15.6, -22.0], swakopmund: ['Swakopmund', 14.5333, -22.6783],
  walvisbay: ['Walvis Bay', 14.5053, -22.9575], rehoboth: ['Rehoboth', 17.0833, -23.3167], mariental: ['Mariental', 17.9667, -24.6333],
  keetmanshoop: ['Keetmanshoop', 18.1333, -26.5833], luderitz: ['Lüderitz', 15.1594, -26.6481], karasburg: ['Karasburg', 18.75, -28.0167],
  gobabis: ['Gobabis', 18.9667, -22.45], outjo: ['Outjo', 16.1547, -20.1131], opuwo: ['Opuwo', 13.84, -18.0607],
};
const ROADS = `windhoek-okahandja okahandja-otjiwarongo otjiwarongo-otavi otavi-tsumeb tsumeb-omuthiya omuthiya-ondangwa ondangwa-ongwediva
ongwediva-oshakati oshakati-outapi outapi-ruacana ruacana-opuwo ondangwa-oshikango ondangwa-eenhana otavi-grootfontein grootfontein-rundu rundu-divundu
divundu-kongola kongola-katima okahandja-karibib karibib-usakos usakos-swakopmund swakopmund-walvisbay windhoek-rehoboth rehoboth-mariental
mariental-keetmanshoop keetmanshoop-luderitz keetmanshoop-karasburg windhoek-gobabis otjiwarongo-outjo outjo-opuwo`.split(/\s+/);

const simplify = (p, tol) => { // Douglas-Peucker
  if (p.length < 3) return p;
  const [a, b] = [p[0], p.at(-1)]; let best = 0, at = 0;
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-9;
  for (let i = 1; i < p.length - 1; i++) { const d = Math.abs(dy * (p[i][0] - a[0]) - dx * (p[i][1] - a[1])) / L; if (d > best) { best = d; at = i; } }
  return best < tol ? [a, b] : [...simplify(p.slice(0, at + 1), tol).slice(0, -1), ...simplify(p.slice(at), tol)];
};
const r4 = (p) => p.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]); // about 10 m, so the road fits a street map
const r3 = (p) => p.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]);

const roads = {};
for (const k of ROADS) {
  const [a, b] = k.split('-').map((i) => T[i]);
  const u = `https://router.project-osrm.org/route/v1/driving/${a[1]},${a[2]};${b[1]},${b[2]}?overview=full&geometries=geojson`;
  let j; for (let n = 0; n < 4 && !j?.routes; n++) { await new Promise((r) => setTimeout(r, 1100)); try { j = await (await fetch(u, { headers: { 'User-Agent': 'BES-geo-build/1.0' } })).json(); } catch { /* try again */ } }
  if (!j?.routes) throw new Error('No road for ' + k);
  const R = j.routes[0]; roads[k] = { km: Math.round(R.distance / 1000), line: r4(simplify(R.geometry.coordinates, 0.0006)) };
  console.log(k, roads[k].km, 'km', roads[k].line.length, 'points');
}
const w = await (await fetch('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson')).json();
const g = w.features.find((f) => f.properties.ADM0_A3 === 'NAM').geometry;
const outline = r3((g.type === 'Polygon' ? g.coordinates : g.coordinates.sort((x, y) => y[0].length - x[0].length)[0])[0]);

writeFileSync(new URL('../web/core/geo.js', import.meta.url), `// Made by tools/build_geo.mjs. Roads (c) OpenStreetMap contributors, ODbL. Outline: Natural Earth.
export const TOWNS=${JSON.stringify(Object.fromEntries(Object.entries(T).map(([k, v]) => [k, { name: v[0], lng: v[1], lat: v[2] }])))};
export const ROADS=${JSON.stringify(roads)};
export const OUTLINE=${JSON.stringify(outline)};
`);
