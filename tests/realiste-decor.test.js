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
      for (const l of P.lots.slice(0, 9)) { house(g, l); assert.equal(g.stack.length, 0, 'repères rendus'); }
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
