/* Tests du décor construit de Virtual Ride 3D Réaliste : atelier de géométrie (js/build-kit.js), maisons et église aux trois niveaux de
 * détail, plan des villages (déterminisme, rien sur la chaussée, pas de bâtiments imbriqués), données offertes à l'éclairage, pièces du mobilier. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));

const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);
const CELL = { u0: 0, v0: 0, u1: 1, v1: 1, ratio: 3 };

/* parcours d'essai : une courbe douce de 1,2 km en légère montée, un village au milieu ; un terrain plat autour de la route */
function fakeSite(Site) {
  const N = 600, sp = 2, P = { x: [], y: [], z: [], tx: [], tz: [] };
  let x = 0, z = 0;
  for (let i = 0; i < N; i++) { const a = 0.5 * Math.sin(i * 0.008); P.tx[i] = Math.cos(a); P.tz[i] = Math.sin(a); P.x[i] = x; P.z[i] = z; P.y[i] = 100 + i * 0.03; x += P.tx[i] * sp; z += P.tz[i] * sp; }
  const nearest = (px, pz, maxR, out) => { let b = -1, bd = maxR * maxR; for (let i = 0; i < N; i++) { const d = (P.x[i] - px) ** 2 + (P.z[i] - pz) ** 2; if (d < bd) { bd = d; b = i; } } out.i = b; out.d = Math.sqrt(bd); out.y = b < 0 ? 0 : P.y[b]; return out; };
  const route = { spacing: sp, n: N, nearest }, half = 3, ground = (px, pz) => nearest(px, pz, 400, {}).y - 0.12;
  const at = (s, o) => { const f = Math.max(0, Math.min(N - 1.001, s / sp)), i = Math.floor(f), t = f - i, m = (k) => P[k][i] * (1 - t) + P[k][i + 1] * t; Object.assign(o, { x: m('x'), y: m('y'), z: m('z'), tx: m('tx'), tz: m('tz') }); const l = Math.hypot(o.tx, o.tz); o.tx /= l; o.tz /= l; o.rx = -o.tz; o.rz = o.tx; return o; };
  return new Site({ L: { roadHalf: half, heightAt: ground, sample: (px, pz, o) => Object.assign(o, { under: false, lakeRn: 9, dr: 1e9, rw: 0 }) }, route, path: { sample: at } });
}
const village = (style) => ({ i0: 130, i1: 300, ic: 215, style, seed: 20241, name: 'Saint-Essai' });

function check(g, what) {
  assert.ok(g.ni > 0 && g.ni % 3 === 0, what + ' : des triangles');
  for (let i = 0; i < g.nv * 3; i++) if (!Number.isFinite(g.pos[i])) assert.fail(what + ' : position invalide');
  for (let i = 0; i < g.ni; i++) if (g.idx[i] >= g.nv) assert.fail(what + ' : indice hors des sommets');
  const b = g.build({ x: 1, y: 2, z: 3 }), r = b.boundingSphere.radius;
  assert.ok(Number.isFinite(r) && r > 0, what + ' : rayon englobant ' + r);
  for (const [k, a] of Object.entries(b.attributes)) if (a.array instanceof Float32Array) assert.ok(a.array.every(Number.isFinite), what + ' : ' + k);
}

test('décor : la boîte chanfreinée est fermée et ses faces regardent dehors', async () => {
  const { Geo } = await imp('build-kit.js');
  const g = new Geo(64); g.box(0, 0, 0, 2, 1, 3, 0.1, ''); check(g, 'boîte');
  let vol = 0;
  const P = (i) => [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]];
  for (let k = 0; k < g.ni; k += 3) { const [a, b, c] = [P(g.idx[k]), P(g.idx[k + 1]), P(g.idx[k + 2])]; vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
  assert.ok(vol > 5.7 && vol < 6, 'volume signé d\'une boîte de 6 m³ aux arêtes rabattues : ' + vol);
});

test('décor : plan de village déterministe, hors de la chaussée, sans bâtiments imbriqués', async () => {
  const { Site, planVillage, boxOf, overlap, litWindows, footprint } = await imp('village-plan.js');
  for (const style of ['montagne', 'sud', 'nord']) {
    const site = fakeSite(Site), P = planVillage(site, village(style)), Q = planVillage(fakeSite(Site), village(style));
    assert.equal(JSON.stringify(P.props), JSON.stringify(Q.props)); const flat = (l) => JSON.stringify(l, (k, v) => (k === 'lot' ? undefined : v)); assert.equal(flat(P.lots), flat(Q.lots)); assert.equal(JSON.stringify(P.crowd), JSON.stringify(Q.crowd));
    assert.ok(P.lots.length > 25 && P.mairie && P.church, style + ' : un vrai village');
    const box = (l) => boxOf(l.x - l.nx * l.d / 2, l.z - l.nz * l.d / 2, l.nx, l.nz, l.w / 2, l.d / 2), B = P.lots.map(box), o = {};
    B.forEach((b, i) => {
      for (const [u, v] of [[-1, 1], [0, 1], [1, 1]]) assert.ok(site.route.nearest(b.x + b.ax * u * b.hw + b.nx * v * b.hd, b.z + b.az * u * b.hw + b.nz * v * b.hd, 60, o).d > 4.4, 'façade hors du trottoir');
      for (let j = 0; j < i; j++) assert.ok(!overlap(b, B[j], -0.6), 'bâtiments imbriqués');
      assert.ok(!overlap(b, box(P.church), -0.3), 'l\'église reste libre');
    });
    for (const p of P.lamps) assert.ok(site.route.nearest(p.x, p.z, 60, o).d > 3.5);
    for (const l of P.lots) { for (const w of litWindows(l)) assert.ok(w.w > 0.5 && w.h > 0.5 && Math.abs(Math.hypot(w.nx, w.nz) - 1) < 1e-6 && w.y > l.y && w.y < l.y + l.design.H); const f = footprint(l); assert.ok(f.top > l.y + 3 && f.hw * 2 === l.w); }
    assert.ok(P.lots.flatMap(litWindows).length > 15, 'des fenêtres éclairées la nuit');
  }
});

test('décor : maisons, mairie et église construites aux trois niveaux, de plus en plus légères', async () => {
  const [{ Geo }, { house, chimneyTops }, { church, townHall }, { Site, planVillage }] = await Promise.all(['build-kit.js', 'build-house.js', 'build-church.js', 'village-plan.js'].map(imp));
  for (const style of ['montagne', 'sud', 'nord']) {
    const P = planVillage(fakeSite(Site), village(style)), n = [];
    for (const lod of [0, 1, 2]) {
      const g = new Geo(4096); g.lod = lod;
      for (const l of P.lots.slice(0, 9)) { if (l.number) l.number = CELL; house(g, l); assert.equal(g.stack.length, 0, 'repères rendus'); }
      townHall(g, P.mairie.design, CELL); church(g, P.church, CELL); assert.equal(g.stack.length, 0);
      check(g, style + ' niveau ' + lod); n.push(g.tris);
    }
    assert.ok(n[1] < n[0] * 0.12 && n[2] < n[1] * 0.6, style + ' : ' + n);
    for (const c of P.lots.flatMap(chimneyTops)) assert.ok(Number.isFinite(c.x + c.y + c.z));
  }
});

test('décor : chaque pièce du mobilier existe aux deux niveaux, dans un budget raisonnable', async () => {
  const [{ Geo }, { PIECES }] = await Promise.all(['build-kit.js', 'props-kit.js'].map(imp));
  const A = { memorial: CELL, team: CELL, menu: CELL, finish: CELL, podium: CELL, tarps: [CELL, CELL, CELL] };
  for (const [k, p] of Object.entries(PIECES)) {
    const n = [0, 1].map((lod) => { const g = new Geo(256); g.lod = lod; p.make(g, A); assert.equal(g.stack.length, 0, k); check(g, k); return g.tris; });
    assert.ok(n[0] <= 5000 && n[1] <= n[0], k + ' : ' + n); assert.ok(p.far > p.lod);
  }
});

test('décor : ouvrages le long de la route — géométries finies, rayon englobant compris', async () => {
  const [{ Geo }, L, { Site }] = await Promise.all(['build-kit.js', 'build-lines.js', 'village-plan.js'].map(imp));
  const S = fakeSite(Site), all = {
    rail: (g) => L.rail(g, S, 1, 200, 260), pont: (g) => L.bridge(g, S, 300, 340), trottoir: (g) => L.pavement(g, S, -1, 300, 360, 6),
    muret: (g) => L.dryWall(g, S, 1, 8, 300, 330, 0.9, 5), haie: (g) => L.hedge(g, S, 1, 8, 300, 330, 1.2, 5),
    'clôture': (g) => L.fence(g, S, -1, 9, 300, 340, 'wire', 5), ligne: (g) => L.powerLine(g, [300, 340, 380].map((s) => ({ ...S.at(s, 14), draw: true, link: s < 380 })), 5),
  };
  for (const [k, make] of Object.entries(all)) for (const lod of [0, 1]) { const g = new Geo(256); g.lod = lod; make(g); check(g, k + ' niveau ' + lod); }
});

test('décor : public debout sur un sol praticable, à la hauteur de ce sol', async () => {
  const { Roadside } = await imp('roadside.js');
  const at = (ground) => { const R = Object.create(Roadside.prototype); R.decor = { site: { ground } }; const p = { x: 2, y: 10, z: 0 }; return R._stand(p) ? p.y : null; };
  assert.equal(at(() => 10.4), 10.4); assert.equal(at(() => 11.5), null, 'trop haut sur le talus'); assert.equal(at((x) => 10 + (x - 2)), null, 'talus à 45°');
});

test('décor : aucun rocher à moins de 1,5 m de la chaussée ni sur une paroi, les autres suivent la pente', async () => {
  const { Vegetation } = await imp('vegetation.js'), { SPECIES } = await imp('veg-rules.js');
  const seg = 16, V = seg + 1, n = V * V, half = 3.5, rock = SPECIES.indexOf('rock');
  const run = (slope) => {
    const nx = slope / Math.hypot(1, slope), d = { x0: 0, z0: 0, size: 32, seg, H: new Float32Array(n), cover: new Uint8Array(n), slope: new Float32Array(n).fill(slope), nor: new Float32Array(n * 3), roadD: new Float32Array(n), veg: [] };
    for (let i = 0; i < n; i++) { d.nor[i * 3] = nx; d.roadD[i] = (i % V) * 2; }
    for (let x = 1; x < 31; x += 0.5) d.veg.push(x, 0, 16, 3, 1, rock, 0, 1, 1, 1);
    const tiles = new Map(), route = { n: 21, x: new Float32Array(21), z: Float32Array.from({ length: 21 }, (_, i) => i * 5 - 34) }, W = { landscape: { route, roadHalf: half, bio: { south: false } }, u: {}, world: { seed: 1 }, coverNames: ['X'], models: {}, list: [], impMat: [], tiles, *_fill() {}, *_under() {} };
    for (const _ of Vegetation.prototype._build.call(W, { key: 'k', slot: { ready: true, level: 0, data: d } }));   // construction étalée : on la déroule
    return tiles.has('k') ? tiles.get('k').rocks : [];
  };
  const R = run(0.5); assert.ok(R.length >= 9 * 20);
  for (let o = 0; o < R.length; o += 9) { assert.ok(R[o] - half - R[o + 3] * 1.3 >= 1.49, 'rocher sur l\'accotement'); assert.ok(R[o + 1] < 0 && R[o + 7] > 0.4, 'enfoui et penché'); }
  assert.equal(run(1.3).length, 0, 'rien sur une paroi');
});

test('décor : du public tout le long du parcours, le même pour tous, jamais sur la chaussée, dans le vide ni derrière une glissière', async () => {
  const { Roadside } = await imp('roadside.js'), n = 4000, sp = 2, fill = (f) => Float32Array.from({ length: n }, (_, i) => f(i * sp));
  const run = (seed) => {
    const path = { sample: (s, o = {}) => Object.assign(o, { x: 0, y: 0, z: s, rx: 1, rz: 0, tx: 0, tz: 1 }) };
    const o = Object.create(Roadside.prototype);
    Object.assign(o, {
      crowd: [{ x: 4.2, y: 0, z: 1000, yaw: 0 }], route: { n, spacing: sp, y: fill(() => 0) },
      L: { railL: fill((s) => (s < 3000 ? 1 : 0)), railR: fill(() => 0), bridgeMask: fill((s) => (s > 5000 && s < 5200 ? 1 : 0)), villageW: fill((s) => (s > 2000 && s < 2300 ? 1 : 0)) },
      world: { seed, path, pyrLen: 7800, toS: (s) => s, halfAt: () => 3 },
      decor: { site: { again: () => false, at: (s, lat) => ({ x: lat, y: 0, z: s, nx: lat < 0 ? 1 : -1, nz: 0 }), ground: (x, z) => (z > 6000 && x > 0 ? -5 : 0) } },
    });
    o._fans(); return o;
  };
  const A = run(5), B = run(5), F = A.crowd.slice(1);
  assert.deepEqual(A.crowd, B.crowd); assert.notDeepEqual(A.crowd, run(6).crowd);
  assert.ok(F.length === A.fans && F.length > 700 && F.length < 3000, F.length + ' personnes sur 6,7 km');
  for (const c of F) {
    assert.ok(Math.abs(c.x) > 3.8 && Math.abs(c.x) < 7, 'au bord, pas sur la route');
    assert.ok(!(c.x < 0 && c.z < 2996), 'pas derrière la glissière'); assert.ok(!(c.z > 5004 && c.z < 5196), 'pas sur le pont');
    assert.ok(!(c.x > 0 && c.z > 6001), 'pas dans le vide'); assert.ok(c.z < 2010 || c.z > 2290, 'le village a déjà le sien');
    assert.ok(Math.sin(c.yaw) * c.x < 0, 'tourné vers la route');
  }
  // des deux côtés, et plus nombreux près de la ligne que loin d'elle (en moyenne sur huit courses)
  assert.ok(F.filter((c) => c.x < 0).length > 150 && F.filter((c) => c.x > 0).length > 150);
  let far = 0, near = 0; for (let k = 1; k <= 8; k++) for (const c of run(k).crowd.slice(1)) if (c.x < 0) { if (c.z >= 3100 && c.z < 3900) far++; else if (c.z >= 6000 && c.z < 6800) near++; }
  assert.ok(near > 1.3 * far, near + ' contre ' + far);
});

test('décor : derrière les barrières et au sommet d\'un col, une foule en rangs, où personne ne se marche dessus', async () => {
  const { barrierRows, climbCrowd, apart, APART } = await imp('roadside-crowd.js');
  const make = () => ({ crowd: [], world: { halfAt: () => 3 }, decor: { site: { at: (s, lat) => ({ x: lat, y: 0, z: s, nx: lat < 0 ? 1 : -1, nz: 0 }) } }, _stand: () => true, _open: (s, side) => !(side > 0 && s < 100) });
  const A = make(); for (let k = 0, s = 0; s < 1000; s += 2.32, k++) for (const side of [-1, 1]) barrierRows(A, s, side, 1000 - s, k, 2.32, 7);
  const L = apart(A.crowd), n = (a, b) => L.filter((c) => c.z >= a && c.z < b).length; assert.ok(n(900, 1000) > 400 && n(900, 1000) > 1.15 * n(100, 200) && n(100, 200) > 250, n(900, 1000) + ', ' + n(100, 200));
  assert.ok(L.every((c) => Math.abs(c.x) > 4 && Math.abs(c.x) < 7)); for (let i = 1; i < 600; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z) >= APART);
  const B = make(); climbCrowd(B, { s0: 0, s1: 8000, cat: 0 }, 7); const C = make(); climbCrowd(C, { s0: 0, s1: 8000, cat: 3 }, 7);
  const m = (o, a, b) => o.crowd.filter((c) => c.z >= a && c.z < b).length; assert.equal(m(B, 0, 2990), 0); assert.ok(m(B, 7700, 8000) > 4 * m(B, 3500, 3800) && m(B, 7700, 8000) > 900, m(B, 7700, 8000) + ', ' + m(B, 3500, 3800)); assert.ok(C.crowd.length > 200 && C.crowd.length < B.crowd.length / 4);
});

test('réglage « Public » : personne, clairsemé, moyen ou tout le monde, et toujours les mêmes', async () => {
  const { thin } = await imp('roadside-crowd.js'), L = Array.from({ length: 4000 }, (_, i) => i);
  assert.equal(thin(L, 0, 3).length, 0); assert.equal(thin(L, 1, 3), L); assert.equal(thin(L, 2, 3), L);
  for (const k of [0.25, 0.5]) { const a = thin(L, k, 3); assert.ok(Math.abs(a.length / L.length - k) < 0.04, k + ' : ' + a.length); assert.deepEqual(a, thin(L, k, 3)); }
  const few = thin(L, 0.25, 3), half = new Set(thin(L, 0.5, 3)); assert.ok(few.every((c) => half.has(c)), 'le public clairsemé fait partie du public moyen');
});
