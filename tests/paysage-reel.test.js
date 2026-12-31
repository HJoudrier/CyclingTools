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
for (const f of ['core/library.js', 'core/lib-cache.js', 'jeu/world-tour.js', 'monde/util.js', 'monde/ambiances.js', 'monde/route.js', 'monde/reel.js', 'monde/landscape.js']) require(path.join(ROOT, 'Commun/js', f));
require(path.join(ROOT, 'Commun/donnees/world-tour/index.js'));
const B = globalThis.B3D, WT = PYR.worldTour, Reel = B.Reel;
const imp = (f) => import(pathToFileURL(path.join(ROOT, 'VirtualRide3DRealiste/monde/js', f)).href);

let memo = null;
async function world() {
  if (memo) return memo;
  globalThis.THREE = await import('three');
  require(path.join(ROOT, 'Commun/donnees/world-tour/pr-2026.js'));
  const pr = PYR.library.routeProfile(WT.build(PYR.wtData['pr-2026'], WT.lookup('pr-2026'), 20).data);
  const route = new B.Route({ name: 'Paris – Roubaix', points: Array.from(pr.lat, (lat, i) => ({ lat, lon: pr.lng[i], ele: pr.ele[i] })) });
  const real = JSON.parse(fs.readFileSync(path.join(DIR, 'pr-2026.json'), 'utf8'));
  return (memo = { route, L: new B.Landscape(route, 1234, { real, amb: 'printemps' }), plain: new B.Landscape(route, 1234, { amb: 'printemps' }) });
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

test('sans relevé, rien ne change : le paysage tiré de la graine', async () => {
  const { plain, L } = await world();
  assert.equal(plain.real, null); assert.ok(L.real); assert.ok(plain.villages.every((v) => !v.real));
  for (const k of ['villages', 'lakes', 'rivers']) assert.notDeepEqual(plain[k].map((q) => q.name || q.x), L[k].map((q) => q.name || q.x), k);
});
