/* author : Hugo Joudrier-Faure */
/* Tests de Virtual Ride 3D Réaliste, matériaux, terrain et route : le relief des abords reste celui du monde partagé (Bike3D), les
 * cartes de relief des tuiles voisines se raccordent, les décalcomanies de la route sont déterministes et bien rangées. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));

const ROOT = path.join(__dirname, '..');
const MONDE = path.join(ROOT, 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);

/** Le fil du terrain, chargé ici : il reçoit ses messages et ses fonctions sont visibles. */
let ctx = null;
function worker(course) {
  if (ctx && !course) return ctx;
  const first = ctx;
  const msgs = [], base = path.join(ROOT, 'VirtualRide3D/univers/js/');
  ctx = { msgs, postMessage: (m) => msgs.push(m) };
  globalThis.window = globalThis.window || globalThis; globalThis.self = globalThis.self || globalThis;
  ctx.importScripts = (...f) => { globalThis.THREE = ctx.THREE; for (const x of f) vm.runInThisContext(fs.readFileSync(x, 'utf8'), { filename: x }); ctx.B3D = globalThis.window.B3D || globalThis.B3D; };
  new Function('self', 'importScripts', fs.readFileSync(path.join(MONDE, 'terrain-worker.js'), 'utf8') + '\nself.T = { sampleAt, buildTile, get far() { return far; }, get L() { return L; }, get route() { return route; } };')(ctx, ctx.importScripts);
  // une montée en lacets de 6 km
  const points = course || Array.from({ length: 121 }, (_, i) => ({ lat: 45.2 + i * 0.00035, lon: 6.1 + 0.004 * Math.sin(i / 9), ele: 900 + i * 4 }));
  ctx.onmessage({ data: { type: 'init', base, name: 'essai', points, seed: 1234, dry: 0.3, margin: 6000 } });
  assert.equal(msgs[0].type, 'ready', msgs[0].text);
  const c = ctx;
  if (course && first) ctx = first;
  return c;
}

test('terrain : les abords de la route gardent le relief du monde partagé', () => {
  const { T } = worker(), R = T.route, a = {}, b = {};
  for (let i = 60; i < R.n - 60; i += 40) for (const lat of [-45, -20, -6, 0, 6, 20, 45]) {
    const x = R.x[i] - R.tz[i] * lat, z = R.z[i] + R.tx[i] * lat;
    assert.ok(Math.abs(T.sampleAt(x, z, a).h - T.L.sample(x, z, b).h) < 1e-6, `à ${lat} m de la route`);
  }
});

test('terrain : une altitude ne dépend que du point et de la finesse demandée, sans saut', () => {
  const { T } = worker(), R = T.route, i = R.n >> 1, o = {};
  let prev = null;
  for (let d = 0; d < 4000; d += 2) {
    const h = T.sampleAt(R.x[i] + d, R.z[i] + d * 0.3, o).h;
    assert.ok(Number.isFinite(h));
    if (prev !== null) assert.ok(Math.abs(h - prev) < 14, `saut de ${(h - prev).toFixed(1)} m à ${d} m`);
    prev = h;
  }
});

test('terrain : les cartes de relief de deux tuiles voisines se raccordent', () => {
  const { T } = worker(), R = T.route, size = 2048, n = 64, tx = Math.floor((R.x[0] + 3000) / size), tz = Math.floor(R.z[0] / size);
  const mk = (x) => T.buildTile({ id: 1, level: 2, tx: x, tz, size, seg: 64, veg: false, map: n }).out;
  const A = mk(tx), B = mk(tx + 1);
  let worst = 0, sum = 0;
  for (let j = 0; j < n; j++) for (let c = 0; c < 2; c++) { const d = Math.abs(A.macro[(j * n + n - 1) * 4 + c] - B.macro[j * n * 4 + c]); worst = Math.max(worst, d); sum += d; }
  assert.ok(sum / (2 * n) < 3 && worst < 16, `écart moyen ${(sum / (2 * n)).toFixed(1)}, pire ${worst}`);
  assert.equal(A.relief.length, A.stripe.length);
});

test('route : décalcomanies déterministes, sur la chaussée, quatre au plus par tranche', async () => {
  const D = await imp('decals.js'), { T } = worker();
  const world = { seed: 1234, route: T.route, landscape: T.L, points: { sprints: [1500], koms: [{ s0: 600, s1: 5200, cat: 1 }] }, halfAt: () => 3, surfaceAt: () => 'asphalt' };
  const a = D.placeDecals(world), b = D.placeDecals(world);
  assert.deepEqual(a, b);
  assert.ok(a.length > 60, `${a.length} décalcomanies`);
  for (const d of a) assert.ok(Math.abs(d.u) <= 3 && d.hu <= 3.05 && d.s >= 0 && d.s <= T.route.sEnd);
  assert.ok(a.some((d) => d.rect === D.ART.coeur || d.rect === D.ART.allez), 'encouragements dans la montée');
  assert.ok(!D.placeDecals(Object.assign({}, world, { surfaceAt: () => 'cobbles' })).some((d) => d.kind === D.KIND_D.PAINT), 'rien sur les pavés');
  const p = D.packDecals(a, T.route.sEnd), cells = p.cellRow * p.width * 4;
  for (const [i, d] of a.entries()) {
    const c = Math.floor(d.s / D.CELL), ids = [...p.data.slice(cells + c * 4, cells + c * 4 + 4)];
    if (!p.dropped) assert.ok(ids.includes(i), `décalcomanie ${i} dans sa tranche`);
  }
  assert.ok(p.dropped < a.length * 0.02, `${p.dropped} de trop`);
});

test('matières : tailles des textures compatibles avec le repli des coordonnées, albédos en plage physique', async () => {
  const X = await imp('textures.js');
  for (const t of X.GROUND_TILE) assert.ok(Math.abs(480 / t - Math.round(480 / t)) < 1e-9, `sol ${t}`);
  for (const t of X.ROAD_TILE) assert.ok(Math.abs(200 / t - Math.round(200 / t)) < 1e-9, `route ${t}`);
  assert.equal(X.GROUND_TILE.length, X.GROUND_RELIEF.length);
  assert.equal(X.ROAD_TILE.length, X.ROAD_RELIEF.length);
});

test('terrain : hors de la plate-forme, les versants restent entre les cônes de pente et la route garde son altitude', () => {
  const { T } = worker(), R = T.route, L = T.L, a = {}, b = {};
  for (let i = 60; i < R.n - 60; i += 25) for (const lat of [-30, -15, 15, 30]) {
    const x = R.x[i] - R.tz[i] * lat, z = R.z[i] + R.tx[i] * lat;
    assert.equal(T.sampleAt(x, z, a).h, T.sampleAt(x, z, b).h, 'déterministe');
    assert.ok(Math.abs(T.sampleAt(R.x[i], R.z[i], b).h - L.sample(R.x[i], R.z[i], a).h) < 1e-6);
  }
});

test('route : une inscription peinte tient dans une voie, sans toucher la ligne médiane ni la rive', async () => {
  const D = await imp('decals.js'), { T } = worker();
  const list = D.placeDecals({ seed: 1234, route: T.route, landscape: T.L, points: { sprints: [], koms: [{ s0: 600, s1: 5200, cat: 1 }] }, halfAt: () => 3, surfaceAt: () => 'asphalt' }).filter((d) => d.kind === D.KIND_D.PAINT);
  assert.ok(list.length > 5);
  for (const d of list) {
    assert.ok(Math.abs(d.u) - d.hu > 0.1, `${d.u.toFixed(2)} ± ${d.hu.toFixed(2)}`);
    assert.ok(Math.abs(d.u) + d.hu < 3 - 0.4);
  }
});

test('terrain : deux passages de la route côte à côte, 350 m plus haut : une paroi, pas de saut', () => {
  // aller au fond, retour 130 m à côté et 350 m plus haut
  const pts = [], lat = 45.2, k = 1 / 111320, m = (n, e, y) => pts.push({ lat: lat + n * k, lon: 6.1 + e * k / Math.cos(lat * Math.PI / 180), ele: y });
  for (let d = 0; d <= 2000; d += 50) m(d, 0, 700 + d * 0.01);
  for (let a = 0; a <= 40; a++) m(2000 + 900 * Math.sin(a / 40 * Math.PI), 65 + 65 * (1 - Math.cos(a / 40 * Math.PI)) - 65, 720 + a * 8.2);
  for (let d = 2000; d >= 0; d -= 50) m(d, 130, 1050 + (2000 - d) * 0.01);
  const { T } = worker(pts), R = T.route, o = {};
  let jump = 0, shared = 0;
  for (let i = 100; i < 300; i += 10) for (const side of [-1, 1]) for (let d = 8; d < 120; d += 2) {
    const x = R.x[i] - R.tz[i] * d * side, z = R.z[i] + R.tx[i] * d * side, x2 = x - R.tz[i] * 2 * side, z2 = z + R.tx[i] * 2 * side;
    jump = Math.max(jump, Math.abs(T.sampleAt(x2, z2, o).h - T.sampleAt(x, z, o).h));
    shared = Math.max(shared, Math.abs(T.L.sample(x2, z2, o).h - T.L.sample(x, z, o).h));
  }
  assert.ok(jump < 45 && jump < shared, `${jump.toFixed(0)} m en 2 m (relief partagé : ${shared.toFixed(0)} m)`);
});

test('terrain : la chaussée reste dégagée partout dans les parcours de démonstration, croisements compris', () => {
  for (const name of ['col-hors-categorie', 'col-des-marmottes']) {
    const gpx = fs.readFileSync(path.join(ROOT, 'VirtualRide3D/univers/samples', name + '.gpx'), 'utf8');
    const pts = [...gpx.matchAll(/<trkpt[^>]*lat="([^"]+)"[^>]*lon="([^"]+)"[^>]*>(?:\s*<ele>([^<]+)<\/ele>)?/g)].map((m) => ({ lat: +m[1], lon: +m[2], ele: +m[3] }));
    const { T } = worker(pts), R = T.route, o = {}, H = (a, b) => T.sampleAt(a * 2, b * 2, o).h;
    for (let i = 40; i < R.n - 40; i += name === 'col-hors-categorie' && i < 160 ? 1 : 6) for (const l of [-3.2, 0, 3.2]) {
      const x = (R.x[i] - R.tz[i] * l) / 2, z = (R.z[i] + R.tx[i] * l) / 2, a = Math.floor(x), b = Math.floor(z), u = x - a, v = z - b;
      const h = (H(a, b) * (1 - u) + H(a + 1, b) * u) * (1 - v) + (H(a, b + 1) * (1 - u) + H(a + 1, b + 1) * u) * v;
      assert.ok(h - R.y[i] < 0.05, `${name} : ${(h - R.y[i]).toFixed(1)} m au-dessus de la route à ${Math.round(i * R.spacing - R.sStart)} m`);
    }
  }
});
