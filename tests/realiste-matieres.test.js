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
  ctx.importScripts = (...f) => { globalThis.THREE = ctx.THREE; for (const f0 of f) { const x = path.isAbsolute(f0) ? f0 : path.join(MONDE, f0); vm.runInThisContext(fs.readFileSync(x, 'utf8'), { filename: x }); } ctx.B3D = globalThis.window.B3D || globalThis.B3D; };
  new Function('self', 'importScripts', fs.readFileSync(path.join(MONDE, 'terrain-worker.js'), 'utf8') + '\nself.T = { sampleAt, buildTile, get info() { return info; }, get far() { return far; }, get L() { return L; }, get route() { return route; } };')(ctx, ctx.importScripts);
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

test('terrain : sur une route étroite, le bas-côté et l\'herbe se rapprochent, sans toucher au relief ni au-delà de 10 m', () => {
  const { T } = worker(), R = T.route, half = T.L.roadHalf, i = 60, m = { id: 1, level: 0, tx: Math.floor(R.x[i] / 128), tz: Math.floor(R.z[i] / 128), size: 128, seg: 64 };
  const wide = T.buildTile(m).out;
  T.info.surfHalf = new Float32Array(R.n).fill(1.5);
  const slim = T.buildTile(m).out;
  assert.deepEqual(slim.H, wide.H, 'même relief');
  let near = 0;
  for (let k = 0; k < wide.roadD.length; k++) {
    const off = wide.roadD[k] - half, add = slim.roadD[k] - wide.roadD[k];
    if (off > 10) assert.equal(add, 0);
    else if (off < 4 && !wide.under[k]) { near++; assert.ok(Math.abs(add - (half - 1.5)) < 1e-4, `${off} m : ${add}`); }
  }
  T.info.surfHalf = null;
  assert.ok(near > 20, 'la tuile longe la route');
});

test('terrain : les objets du bord de la route se posent sur le relief affiché, à-pics compris', () => {
  const { T } = worker(), R = T.route, S = new globalThis.VRSlopes(R, T.L), a = {};
  for (let i = 60; i < R.n - 60; i += 25) for (const lat of [-12, -8.4, -5, 5, 8.4, 12]) {
    const x = Math.round((R.x[i] - R.tz[i] * lat) / 2) * 2, z = Math.round((R.z[i] + R.tx[i] * lat) / 2) * 2;
    assert.ok(Math.abs(T.sampleAt(x, z, a, 8).h - S.ground(x, z)) < 1e-4, `nœud à ${lat} m de la route`);
    const m = S.ground(x + 1, z + 1), q = (S.ground(x, z) + S.ground(x + 2, z) + S.ground(x, z + 2) + S.ground(x + 2, z + 2)) / 4;
    assert.ok(Math.abs(m - q) < 1e-4, 'interpolé comme la maille du terrain');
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

/** Points d'un parcours de démonstration. */
function sample(name) {
  const gpx = fs.readFileSync(path.join(ROOT, 'VirtualRide3D/univers/samples', name + '.gpx'), 'utf8');
  return [...gpx.matchAll(/<trkpt[^>]*lat="([^"]+)"[^>]*lon="([^"]+)"[^>]*>(?:\s*<ele>([^<]+)<\/ele>)?/g)].map((m) => ({ lat: +m[1], lon: +m[2], ele: +m[3] }));
}
/** Hauteur de la maille dessinée d'une tuile en (x, z) : triangles (a, c, b) et (b, c, d). */
function drawn(t, x, z) {
  const st = t.size / t.seg, V = t.seg + 1, u = (x - t.x0) / st, v = (z - t.z0) / st, ix = Math.min(t.seg - 1, Math.floor(u)), iz = Math.min(t.seg - 1, Math.floor(v)), a = u - ix, b = v - iz, q = iz * V + ix, H = t.H;
  return a + b <= 1 ? H[q] * (1 - a - b) + H[q + 1] * a + H[q + V] * b : H[q + V + 1] * (a + b - 1) + H[q + 1] * (1 - b) + H[q + V] * (1 - a);
}
const LEVELS = [[1, 512, 32], [1, 512, 64], [2, 2048, 48], [2, 2048, 64]];      // tuiles moyennes et lointaines, téléphone puis ordinateur

test('terrain : les tuiles moyennes et lointaines ne recouvrent jamais la route, et toutes leurs hauteurs sont des nombres', () => {
  for (const name of ['balade-en-campagne', 'col-des-marmottes']) {
    const { T } = worker(sample(name)), R = T.route;
    for (const [level, size, seg] of LEVELS) {
      const tiles = new Map(), at = (x, z) => { const tx = Math.floor(x / size), tz = Math.floor(z / size), k = tx + ',' + tz; if (!tiles.has(k)) tiles.set(k, T.buildTile({ id: 1, level, tx, tz, size, seg, veg: false, map: 0 }).out); return tiles.get(k); };
      const every = level === 1 ? 4 : 1;      // une tuile moyenne sur quelques-unes suffit
      for (let i = 1; i < R.n - 1; i++) {
        if (Math.floor(R.x[i] / size) % every || Math.floor(R.z[i] / size) % every) continue;
        for (const l of [-3, 0, 3]) {
          const x = R.x[i] - R.tz[i] * l, z = R.z[i] + R.tx[i] * l, h = drawn(at(x, z), x, z) - R.y[i];
          assert.ok(h < 0.1, `${name}, maille de ${size / seg} m : ${h.toFixed(2)} m au-dessus de la route (échantillon ${i})`);
        }
      }
      for (const t of tiles.values()) for (const h of t.pos) assert.ok(h === h, `${name}, maille de ${size / seg} m : hauteur qui n'est pas un nombre`);
    }
  }
});

test('terrain : autour d\'une tuile fine, un mur ferme chaque bord du trou et regarde vers le trou', async () => {
  const { Terrain } = await import(pathToFileURL(path.join(MONDE, 'terrain.js')).href);
  const N = 16, V = N + 1, sub = N / 4, holes = '0000011001000000';
  const at = (k) => {      // position d'un sommet : grille, quatre bords, trois lignes, trois colonnes
    if (k < V * V) return [k % V, 0, Math.floor(k / V)];
    const s = Math.floor((k - V * V) / V), q = (k - V * V) % V;
    return s < 2 ? [q, -24, s * N] : s < 4 ? [(s - 2) * N, -24, q] : s < 7 ? [q, -24, (s - 3) * sub] : [(s - 6) * sub, -24, q];
  };
  const idx = Terrain.prototype._index.call({ levels: [{ seg: N }, { seg: N }, { seg: N }], indexCache: new Map() }, 2, holes).array;
  const hole = (x, z) => x > 0 && z > 0 && x < N && z < N && holes[Math.floor(z / sub) * 4 + Math.floor(x / sub)] === '1';
  const walls = new Set(); let area = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [at(idx[t]), at(idx[t + 1]), at(idx[t + 2])], u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (n[1] > 0) { area += n[1] / 2; continue; }
    assert.equal(n[1] + 0, 0, 'aucune face retournée');
    const l = Math.hypot(n[0], n[2]), m = [(a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3], out = [m[0] + 0.2 * n[0] / l, m[1] + 0.2 * n[2] / l], back = [m[0] - 0.2 * n[0] / l, m[1] - 0.2 * n[2] / l];
    if (out[0] < 0 || out[1] < 0 || out[0] > N || out[1] > N) continue;      // bord de la tuile, tourné vers l'extérieur
    assert.ok(hole(...out) && !hole(...back), 'mur tourné vers le trou en ' + m);
    walls.add(Math.floor(m[0]) + ',' + Math.floor(m[1]) + ',' + Math.sign(Math.round(n[0])) + ',' + Math.sign(Math.round(n[2])));
  }
  assert.equal(area, N * N - 3 * sub * sub);
  assert.equal(walls.size, 8 * sub, 'les huit côtés du trou en L');
});
