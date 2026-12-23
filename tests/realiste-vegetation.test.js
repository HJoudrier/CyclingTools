/* author : Hugo Joudrier-Faure */
/* Tests de la végétation de Virtual Ride 3D Réaliste (VirtualRide3DRealiste/monde/js/veg-*.js, foliage.js, impostor.js) : répartition
 * déterministe, étages de végétation, couverture alpha des mipmaps, grille octaédrique des imposteurs, budgets des modèles. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));

const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);
const finite = (g) => Object.values(g.attributes).every((a) => a.array.every(Number.isFinite));

test('végétation : tirages déterministes, bornés, différents d\'une graine à l\'autre', async () => {
  const R = await imp('veg-rules.js');
  const a = R.rng(R.cellSeed(12, -7, 42, 3)), b = R.rng(R.cellSeed(12, -7, 42, 3));
  for (let k = 0; k < 20; k++) assert.equal(a(), b());
  assert.notEqual(R.cellSeed(12, -7, 42, 3), R.cellSeed(12, -7, 43, 3));
  let lo = 0, hi = 0;
  for (let k = 0; k < 4000; k++) {
    const x = k * 3.1 - 5000, z = k * 7.7, c = R.colony(x, z, 5);
    assert.ok(c >= 0 && c <= 1 && c === R.colony(x, z, 5));
    if (c < 0.05) lo++; else if (c > 0.6) hi++;
  }
  // des colonies et des vides, pas un semis régulier
  assert.ok(lo > 1200 && hi > 300, lo + ' / ' + hi);
});

test('végétation : essences et bruyère selon l\'altitude et la saison', async () => {
  const R = await imp('veg-rules.js');
  const share = (sp, alt, want) => { let n = 0; for (let k = 0; k < 500; k++) if (R.treeKind(sp, (k + 0.5) / 500, { alt, south: false, north: 0 }) === want) n++; return n / 500; };
  assert.ok(share('spruce', 1900, 'larch') > share('spruce', 900, 'larch') + 0.2);
  assert.ok(share('broadleaf', 1100, 'beech') > share('broadleaf', 200, 'beech') + 0.2);
  let low = 0, mid = 0; const N = 3000;
  for (let k = 0; k < N; k++) { low += R.ling(k * 9.3, k * 4.1, 150, 1); mid += R.ling(k * 9.3, k * 4.1, 1400, 1); }
  assert.equal(low, 0);
  assert.ok(mid / N > 0.05 && mid / N < 0.45, 'part de bruyère ' + mid / N);
  assert.ok(R.bloom(230) && !R.bloom(20) && !R.bloom(150));
});

test('végétation : sous-bois sans valeur invalide, accotement dégagé, herbe fauchée au bord', async () => {
  const R = await imp('veg-rules.js'), out = {};
  for (const cover of ['FOREST', 'MEADOW', 'HEDGE', 'FIELD', 'ALPINE', 'HEATH', 'GARRIGUE', 'WETLAND', 'ROCK', 'SAND', 'BED', 'VILLAGE', 'VINEYARD', 'SNOW']) for (const roadD of [3.2, 6, 40]) {
    R.understory({ cover, alt: 1200, slope: 0.3, roadD, half: 3, north: 0.4, wet: 0.2, green: 1, flowers: 1, dry: 0, bare: 0, ling: 0.5 }, out);
    for (const k of R.PLANT_KEYS) { assert.ok(Number.isFinite(out[k]) && out[k] >= 0, cover + ' ' + k); if (roadD === 3.2) assert.equal(out[k], 0); }
  }
  assert.ok(R.grassHeight('MEADOW', 0.3, 800) < 0.15);
  assert.ok(R.grassHeight('MEADOW', 10, 800) > 0.25);
});

test('végétation : les mipmaps gardent la couverture des feuillages', async () => {
  const { buildMips, ALPHA_CUT } = await imp('veg-atlas.js'), { rng } = await imp('veg-rules.js');
  // des feuilles tirées au hasard (ellipses), au bord lissé comme par le multi-échantillonnage
  const r = rng(7), leaves = Array.from({ length: 34 }, () => [r() * 64, r() * 64, 2.5 + r() * 3, 1.2 + r() * 1.6]);
  const alpha = (x, y) => Math.max(0, ...leaves.map(([u, v, a, b]) => Math.min(1, Math.max(0, (1 - Math.hypot((x - u) / a, (y - v) / b)) * b + 0.5))));
  const s = 64, A = new Uint8Array(s * s * 4), N = new Uint8Array(s * s * 4).fill(128);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const a = alpha(x, y); A.set([60 * a, 120 * a, 30 * a, 255 * a], (y * s + x) * 4); }
  const mk = () => Array.from({ length: 7 }, (_, q) => ({ data: new Uint8Array((s >> q) * (s >> q) * 4) })), a = mk(), n = mk();
  const { cover } = buildMips(A, N, s, a, n, 0);
  for (let q = 1; q < 4; q++) {
    let c = 0; const D = a[q].data; for (let i = 3; i < D.length; i += 4) if (D[i] / 255 >= ALPHA_CUT) c++;
    assert.ok(Math.abs(c / (D.length / 4) - cover) < 0.06, 'niveau ' + q + ' : ' + c / (D.length / 4) + ' au lieu de ' + cover);
  }
});

test('végétation : grille octaédrique des imposteurs (aller et retour)', async () => {
  const { frameBasis, octCoord, FRAMES } = await imp('impostor.js');
  for (let j = 0; j < FRAMES; j++) for (let i = 0; i < FRAMES; i++) {
    const { n } = frameBasis(i, j), c = octCoord(n[0], n[1], n[2], FRAMES), g = Array.isArray(c) ? c : [c.x, c.y];
    assert.ok(n[1] >= -1e-6 && Math.abs(Math.hypot(...n) - 1) < 1e-6);
    assert.ok(Math.abs(g[0] - i) < 1e-3 && Math.abs(g[1] - j) < 1e-3, i + ',' + j + ' → ' + g);
  }
});

test('végétation : rameaux et modèles sans sommet invalide, niveaux de détail dans leur budget', async () => {
  const { sprigGeometry, LAYERS } = await imp('veg-atlas.js'), { buildModels } = await imp('foliage.js'), { rockGeometry } = await imp('veg-rocks.js');
  for (let l = 0; l < LAYERS; l++) for (const bloom of [true, false]) assert.ok(finite(sprigGeometry(l, { bloom })), 'couche ' + l);
  assert.ok(finite(rockGeometry(1, 3)));
  for (const [kind, vs] of Object.entries(buildModels())) for (const m of vs) {
    const t = m.lods.map((g) => { assert.ok(finite(g), kind); return g.index.count / 3; });
    assert.ok(t[0] < 12000 && t[1] < 1600 && t[2] < 420, kind + ' : ' + t);
    assert.ok(t[0] >= t[1] && t[1] >= t[2], kind + ' : ' + t);
  }
});

test('végétation : distance à la route exacte, et place laissée à chaque arbre au bord de la chaussée', async () => {
  const { roadDistance, roadFit } = await imp('vegetation.js'), { buildKind } = await imp('foliage.js'), { rng } = await imp('veg-rules.js');
  // une route sinueuse, un échantillon tous les 5 m environ
  const n = 400, x = new Float32Array(n), z = new Float32Array(n);
  for (let i = 0; i < n; i++) { x[i] = i * 4.2 - 700; z[i] = 60 * Math.sin(i / 17); }
  const veg = { landscape: { route: { n, x, z } } }, r = rng(3);
  const slow = (px, pz) => { let b = 1e9; for (let i = 0; i < n - 1; i++) for (let k = 0; k <= 50; k++) b = Math.min(b, Math.hypot(x[i] + (x[i + 1] - x[i]) * k / 50 - px, z[i] + (z[i + 1] - z[i]) * k / 50 - pz)); return b; };
  for (let k = 0; k < 150; k++) {
    const px = r() * 1600 - 650, pz = r() * 200 - 100, d = slow(px, pz), got = roadDistance(veg, px, pz);
    if (d < 32) assert.ok(Math.abs(got - d) < 0.06, `${got} au lieu de ${d}`); else assert.ok(got > 31.9);
  }
  const half = 3;
  for (const kind of ['oak', 'beech', 'spruce', 'bush', 'willow', 'poplar']) {
    const m = buildKind(kind, 0);
    assert.equal(roadFit(m, 1, half + 1, half), 0, 'aucun tronc au bord de la chaussée');
    assert.equal(roadFit(m, 1.1, 60, half), 1.1, 'loin de la route, rien ne change');
    for (let q = half; q < 25; q += 0.5) {
      const s = roadFit(m, 1, q, half), over = half - (q - m.radius * s);
      if (s) assert.ok(over <= (kind === 'oak' || kind === 'beech' ? 2.5 : 0), `${kind} à ${q} m : déborde de ${over.toFixed(1)} m`);
    }
  }
});

test('végétation : un arbre de tuile moyenne suit le sol affiché, à l\'arrivée puis au départ des tuiles fines', async () => {
  const { Vegetation } = await imp('vegetation.js');
  // deux arbres (le premier sans imposteur) et un rocher ; seul le carré [0, 128[ change de sol
  const F = 13, data = new Float32Array(3 * F), rocks = new Float32Array(9), ranges = [];
  [[10, 99.7, 20, 1], [50, 99.7, 60, 0], [200, 99.9, 20, 0]].forEach(([x, y, z, m], i) => { data[i * F] = x; data[i * F + 1] = y; data[i * F + 2] = z; data[i * F + 5] = m; });
  rocks[0] = 30; rocks[1] = 99.5; rocks[2] = 30;
  const iPos = { array: new Float32Array(8), addUpdateRange: (a, b) => ranges.push([a, b]) }, tile = { data, rocks, imp: { a: { iPos } }, seat: Float32Array.of(-0.3, -0.3, -0.1), seatR: Float32Array.of(-0.5) };
  let h = 103;
  const veg = { list: [{ imp: {} }, {}], world: { terrain: { heightAt: () => h } } };
  Vegetation.prototype._reseat.call(veg, tile, 0, 0, 128);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, a + ' au lieu de ' + b);
  near(data[1], 102.7); near(data[F + 1], 102.7); near(data[2 * F + 1], 99.9); near(rocks[1], 102.5);
  near(iPos.array[1], 102.7); assert.deepEqual(ranges, [[0, 4]]);
  h = 100; Vegetation.prototype._reseat.call(veg, tile, 0, 0, 128);
  near(data[1], 99.7); near(rocks[1], 99.5);
});
