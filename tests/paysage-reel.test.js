/* author : Hugo Joudrier-Faure */
/* Paysage réel d'un parcours (Commun/js/monde/reel.js, landscape.js) et ses villes (VirtualRide3DRealiste/monde/js/village-real.js), sur les vingt
 * derniers kilomètres de Paris – Roubaix : données lisibles et à leur place, chaussée dégagée, bâtiments constructibles, autres parcours inchangés. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const { PYR } = require('./helpers.js');
const ROOT = path.join(__dirname, '..'), DIR = path.join(ROOT, 'Commun/donnees/paysages');
for (const f of ['core/library.js', 'core/lib-cache.js', 'jeu/world-tour.js', 'monde/util.js', 'monde/ambiances.js', 'monde/anneau.js', 'monde/route.js', 'monde/reel.js', 'monde/landscape.js']) require(path.join(ROOT, 'Commun/js', f));
require(path.join(ROOT, 'Commun/donnees/world-tour/index.js'));
const B = globalThis.B3D, WT = PYR.worldTour, Reel = B.Reel;
const imp = (f) => import(pathToFileURL(path.join(ROOT, 'VirtualRide3DRealiste/monde/js', f)).href);

let memo = null;
async function world() {
  if (memo) return memo;
  globalThis.THREE = await import('three');
  require(path.join(ROOT, 'Commun/donnees/world-tour/pr-2026.js'));
  const pr = PYR.library.routeProfile(WT.build(PYR.wtData['pr-2026'], WT.lookup('pr-2026'), 20).data);
  const real = JSON.parse(fs.readFileSync(path.join(DIR, 'pr-2026.json'), 'utf8'));
  const points = Array.from(pr.lat, (lat, i) => ({ lat, lon: pr.lng[i], ele: pr.ele[i] })), route = new B.Route({ name: 'Paris – Roubaix', points }, { real }), sans = new B.Route({ name: 'Paris – Roubaix', points });
  return (memo = { route, sans, L: new B.Landscape(route, 1234, { real, amb: 'printemps' }), plain: new B.Landscape(sans, 1234, { amb: 'printemps' }) });
}

test('un fichier par étape annoncée, avec sa source ; l’étape existe', () => {
  assert.deepEqual(fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort(), Reel.DISPO.map((k) => k + '.json').sort());
  for (const k of Reel.DISPO) { const d = JSON.parse(fs.readFileSync(path.join(DIR, k + '.json'), 'utf8')); assert.equal(d.id, k); assert.equal(d.v, 1); assert.match(d.source, /OpenStreetMap/); assert.ok(WT.lookup(k), k); assert.ok(d.bati.nb[0] > 30000); assert.ok(B.ambiances.some((a) => a.id === Reel.SAISON[k.replace(/-.*/, '')])); }
});

test('villages traversés : les vrais, dans l’ordre du parcours', async () => {
  const { L } = await world(), names = L.villages.map((v) => v.name);
  assert.deepEqual([...new Set(names)], ['Camphin-en-Pévèle', 'Gruson', 'Chéreng', 'Willems', 'Hem', 'Roubaix']);
  L.villages.forEach((v, i) => { assert.ok(v.i0 < v.ic && v.ic < v.i1); if (i) assert.ok(v.i0 > L.villages[i - 1].i1); });
});

test('la chaussée reste libre, et le relief relevé rejoint la route', async () => {
  const { L, route } = await world(), R = L.real; let gap = 0, n = 0;
  assert.ok(R.batis.length > 5000);
  for (let i = route.iStart; i <= route.iEnd; i++) {
    for (const k of [-2.8, -1.5, 0, 1.5, 2.8]) assert.equal(R.batiAt(route.x[i] - route.tz[i] * k, route.z[i] + route.tx[i] * k), null, `échantillon ${i}`);
    const a = R.alt(route.x[i], route.z[i]); if (a === a) { gap += Math.abs(a - route.y[i]); n++; }
  }
  assert.ok(n > 3000 && gap / n < 1, `écart moyen ${gap / n} m`);
  for (const b of R.batis) if (b.ri >= 0) assert.ok(b.rd > L.roadHalf + 0.4 && b.side, `bâtiment à ${b.rd} m de l’axe`);
});

test('au carrefour de l’Arbre : des champs ; à Roubaix : des rues et des maisons', async () => {
  const { L, route } = await world(), C = B.Landscape.COVER, col = new globalThis.THREE.Color(), o = {};
  const share = (at, want) => { let k = 0, n = 0; for (let d = -300; d <= 300; d += 20) for (let e = -200; e <= 200; e += 20) { const i = route.iStart + Math.round((at + d) / route.spacing), x = route.x[i] - route.tz[i] * e, z = route.z[i] + route.tx[i] * e; if (Math.abs(e) < 12) continue; L.sample(x, z, o); L.cover(x, z, o, 0.02, col); n++; if (want.includes(o.cover)) k++; } return k / n; };
  assert.ok(share(4600, [C.FIELD, C.MEADOW]) > 0.8, 'plaine'); assert.ok(share(17900, [C.FIELD]) < 0.1, 'ville');
});

test('chaque sorte de bâtiment se construit aux trois niveaux de détail, comme les rues', async () => {
  const { L, route } = await world(), { Geo } = await imp('build-kit.js'), { Site } = await imp('village-plan.js'), V = await imp('village-real.js');
  const sample = (s, q = {}) => { const f = Math.max(0, Math.min(route.n - 1.001, s / route.spacing)), i = Math.floor(f), t = f - i; for (const k of ['x', 'y', 'z', 'tx', 'tz']) q[k] = route[k][i] * (1 - t) + route[k][i + 1] * t; q.rx = -q.tz; q.rz = q.tx; return q; };
  const S = new Site({ L, route, path: { sample } }), K = Reel.KIND, g = new Geo(1 << 14), seen = {};
  const ok = (part, what) => { for (const lod of [0, 1, 2]) { g.nv = g.ni = 0; g.lod = lod; part(g); for (let i = 0; i < g.nv * 3; i++) if (!Number.isFinite(g.pos[i])) assert.fail(what); for (let i = 0; i < g.ni; i++) if (g.idx[i] >= g.nv) assert.fail(what); assert.equal(g.stack.length, 0, what + ' : repères rendus'); } };
  for (const b of L.real.batis) { const k = b.kind + (b.pts ? 'p' : ''); if ((seen[k] = (seen[k] || 0) + 1) > 12) continue; ok(V.realPart(b, S, K, null), 'bâtiment ' + k); assert.ok(g.ni > 0, k); }
  assert.ok(Object.keys(seen).length >= 7, Object.keys(seen).join());
  for (const q of L.real.segments().slice(0, 200)) ok(V.streetPart(q, S), 'rue');
  for (const v of L.villages) {
    const P = V.planStreet(S, v, L.real), Q = V.planStreet(S, v, L.real);
    assert.equal(JSON.stringify([P.lamps, P.crowd, P.pave]), JSON.stringify([Q.lamps, Q.crowd, Q.pave]));
    for (const p of [...P.lamps, ...P.crowd]) { assert.ok(!S.onRoad(p.x, p.z, 0)); assert.equal(L.real.batiAt(p.x, p.z), null); }
  }
});

test('vélodrome : la piste relevée fait environ 500 m, on y entre par le bord haut de la ligne opposée, puis un tour et demi à gauche', async () => {
  const { route } = await world(), P = route.piste, O = P.ring, sp = route.spacing, e = (i) => { const q = O.find(route.x[i], route.z[i], 60, {}); return q && q.e; };
  assert.ok(O.L > 480 && O.L < 510, `corde ${O.L} m`);
  const deg = Array.from(O.pente, (v) => Math.atan(v) * 180 / Math.PI); assert.ok(Math.min(...deg) >= 9.9 && Math.max(...deg) > 28 && Math.max(...deg) <= 31.1);
  // l'accès : de l'extérieur, par-dessus le bord haut, vers la corde ; en face de la ligne d'arrivée
  assert.ok(e(P.i0 - 3) > O.W + O.T, 'vient de dehors'); assert.ok(e(P.i0) > O.W, 'passe le bord haut');
  let i = P.i0; for (; e(i) > 2.05; i++) assert.ok(e(i + 1) <= e(i) + 0.01, 'descend sans remonter'); assert.ok((i - P.i0) * sp < 25);
  const a = O.at(O.entree, 0, {}), b = O.at(O.fin, 0, {}); assert.ok(a.tx * b.tx + a.tz * b.tz < -0.95, 'ligne opposée à l’arrivée');
  const top = Math.max(route.y[P.i0], route.y[P.i0 - 1]); assert.ok(top - route.y[i] > 0.7, 'on descend dans la piste');
  const laps = (route.iEnd - i) * sp / O.L; assert.ok(laps > 1.4 && laps < 1.75, `${laps} tour`);
  let turn = 0; for (let k = i + 1; k <= route.iEnd; k++) { assert.ok(Math.abs(e(k) - O.AXE) < 0.05); turn += Math.asin(route.tz[k - 1] * route.tx[k] - route.tx[k - 1] * route.tz[k]); } assert.ok(turn > 2.7 * Math.PI, 'à gauche');
  for (let k = P.ia; k < route.n; k++) { assert.ok(Math.abs(route.y[k] - route.y[k - 1]) < 0.6, `marche à ${k}`); assert.ok(Math.hypot(route.x[k] - route.x[k - 1], route.z[k] - route.z[k - 1]) < sp * 1.05); }
});

test('vélodrome : ni terrain qui perce, ni maison, ni rue, ni arbre sur la piste ; pelouse au centre', async () => {
  const { L, route } = await world(), O = route.piste.ring, o = {}, col = new globalThis.THREE.Color(), C = B.Landscape.COVER, p = {};
  for (let u = 0; u < O.L; u += 3) for (let e = -O.PLAT + 0.1; e < O.W + O.T - 0.6; e += 0.7) { O.at(u, e, p); L.sample(p.x, p.z, o); assert.ok(o.h < p.y - 0.04, `sol à ${(o.h - p.y).toFixed(2)} m de la piste, u ${u} e ${e}`); assert.equal(L.real.batiAt(p.x, p.z), null); }
  const S = L.real.seg; for (let k = 0; k < S.length; k += 6) for (const t of [0, 0.5, 1]) assert.ok(!O.covers(S[k] + S[k + 2] * t, S[k + 1] + S[k + 3] * t, 0));
  L.sample((O.box.x0 + O.box.x1) / 2, (O.box.z0 + O.box.z1) / 2, o); L.cover((O.box.x0 + O.box.x1) / 2, (O.box.z0 + O.box.z1) / 2, o, 0, col); assert.equal(o.cover, C.LAWN);
});

test('le secteur Crupelandt finit avant le vélodrome', async () => {
  const { route } = await world(), P = route.piste, d = WT.build(PYR.wtData['pr-2026'], WT.lookup('pr-2026'), 20).data, end = d.surfaces.at(-1).endKm;
  const left = 20000 - end * 1000; assert.ok(left > (route.iEnd - P.i0) * route.spacing + 200 && left < 1300, `${left} m`);
});

test('sans relevé, rien ne change : le paysage tiré de la graine', async () => {
  const { plain, L } = await world();
  const { sans } = await world(); assert.equal(sans.piste, null); assert.equal(plain.real, null); assert.ok(L.real); assert.ok(plain.villages.every((v) => !v.real));
  for (const k of ['villages', 'lakes', 'rivers']) assert.notDeepEqual(plain[k].map((q) => q.name || q.x), L[k].map((q) => q.name || q.x), k);
});
