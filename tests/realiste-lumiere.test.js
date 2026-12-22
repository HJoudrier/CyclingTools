/* author : Hugo Joudrier-Faure */
/* Tests de l'éclairage du monde réaliste : unités et couleurs des lampes, profils IES et masques, répartition par blocs de la vue,
 * champ de hauteur de l'illumination globale (couvert des arbres, toits). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const imp = (f) => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', f)).href);

test('lumière : couleur en kelvins (chaud, neutre, froid), de luminance 1', async () => {
  const { kelvin } = await imp('lights-units.js');
  for (const T of [2000, 3000, 6500, 9000]) {
    const c = kelvin(T);
    assert.ok(Math.abs(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] - 1) < 0.02, String(T));
  }
  const w = kelvin(2200), n = kelvin(6500), f = kelvin(12000);
  assert.ok(w[0] > 1.8 && w[2] < 0.3, 'sodium : orangé');
  assert.ok(Math.max(...n) / Math.min(...n) < 1.12, '6 500 K : blanc');
  assert.ok(f[2] > f[0] * 1.3, '12 000 K : bleuté');
});

test('lumière : lux par unité de scène, du plein jour à la nuit', async () => {
  const { luxPerUnit, daylightLux, LUX_NIGHT } = await imp('lights-units.js');
  assert.ok(daylightLux(60) > 9e4 && daylightLux(0) > 200 && daylightLux(0) < 900 && daylightLux(-6) < 6);
  assert.ok(luxPerUnit(50, 7) > 9000);
  assert.equal(luxPerUnit(-20, 0.03), LUX_NIGHT);
  let prev = Infinity;
  for (const [el, e] of [[40, 6], [10, 1.6], [3, 0.7], [0, 0.35], [-3, 0.12], [-6, 0.03]]) { const k = luxPerUnit(el, e); assert.ok(k <= prev, el + '°'); prev = k; }
});

test('lumière : profils IES et masques bornés, flux conservé', async () => {
  const { iesTable, goboTable, solidAngle, IES_N } = await imp('lights-units.js');
  for (const T of [iesTable(), goboTable()]) for (const v of T) assert.ok(v >= 0 && v <= 1.0001);
  assert.ok(Math.abs(solidAngle(null) - 4 * Math.PI) < 1e-3, 'point nu : 4π sr');
  assert.ok(Math.abs(solidAngle(null, Math.PI / 2) - 2 * Math.PI) < 1e-3);
  assert.ok(solidAngle('projecteur') < 0.5 && solidAngle('route') > 2);
  assert.equal(iesTable().length, IES_N * 4);
});

test('lumière : blocs de la vue — chaque point éclairé trouve sa lampe, les blocs pleins gardent les plus utiles', async () => {
  const { Clusters, TILES_X, TILES_Y, SLICES, sliceOf, sliceZ, Z_FAR } = await imp('lights-cluster.js');
  assert.equal(sliceOf(0.2), 0); assert.equal(sliceOf(Z_FAR * 1.01), SLICES);
  for (let s = 1; s < SLICES; s++) assert.equal(sliceOf(sliceZ(s) * 1.001), s);
  const C = new Clusters(), py = 1 / Math.tan(0.48), px = py * 9 / 16;
  let a = 7; const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  const n = 40, L = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) L.set([(rnd() - 0.5) * 120, (rnd() - 0.5) * 30, -rnd() * 150 + 5, 2 + rnd() * 20, 1], i * 5);
  C.build(L, n, px, py, 16);
  const ids = (x, y, z) => { const c = sliceOf(z) * TILES_X * TILES_Y + Math.floor((y * py / z * 0.5 + 0.5) * TILES_Y) * TILES_X + Math.floor((x * px / z * 0.5 + 0.5) * TILES_X); return Array.from(C.bytes.subarray(c * 16, c * 16 + 16)); };
  let tested = 0;
  for (let k = 0; k < 20000; k++) {
    const i = Math.floor(rnd() * n), u = rnd() * 6.28, w = rnd() * 2 - 1, r = L[i * 5 + 3] * 0.98 * rnd(), q = Math.sqrt(1 - w * w);
    const x = L[i * 5] + r * q * Math.cos(u), y = L[i * 5 + 1] + r * w, z = -(L[i * 5 + 2] + r * q * Math.sin(u));
    if (z < 0.1 || z > 250 || Math.abs(x * px / z) >= 1 || Math.abs(y * py / z) >= 1) continue;
    const l = ids(x, y, z);
    if (l[15] === 0) { assert.ok(l.includes(i + 1), `lumière ${i} absente en ${x},${y},${z}`); tested++; }
  }
  assert.ok(tested > 1000);
  // 30 lampes au même endroit, 4 places : les 4 plus fortes restent
  const D = new Float32Array(30 * 5);
  for (let i = 0; i < 30; i++) D.set([0, 0, -10, 3, 1 + ((i * 11) % 30)], i * 5);
  C.build(D, 30, px, py, 4);
  const got = ids(0.01, 0.01, 10).filter(Boolean).map((i) => D[(i - 1) * 5 + 4]).sort((p, q) => p - q);
  assert.deepEqual(got, [27, 28, 29, 30]);
});

test('champ de hauteur : couvert des arbres, toits et emprises', async () => {
  const { splatCanopy, rasterFootprints, h12js, mod } = await imp('heightfield.js');
  assert.equal(mod(-1, 256), 255);
  const tree = (x, z, sp) => [x, 100, z, 1, 0, sp, 0, 1, 1, 1];
  const veg = [...tree(20, 20, 0), ...tree(60, 60, 10)];
  const c = splatCanopy(veg, 0, 0, 128, 64, 0), at = (x, z) => Math.floor(z / 2) * 64 + Math.floor(x / 2);
  assert.ok(c.dens[at(20, 20)] > 0.7 && Math.abs(c.top[at(20, 20)] - 115) < 0.1);
  assert.equal(c.dens[at(40, 20)], 0);
  assert.equal(c.dens[at(60, 60)], 0, 'un rocher n\'est pas un arbre');
  assert.ok(splatCanopy(veg, 0, 0, 128, 64, 1).dens[at(20, 20)] < 0.25, 'feuillu nu en hiver');
  const map = new Map();
  rasterFootprints([{ x: 0, z: 0, yaw: 0, hw: 6, hd: 4, top: 110 }], map, 2);
  assert.equal(map.size, 24);
  assert.ok([...map.values()].every((y) => y <= 110 && y > 107));
  assert.ok(h12js(3, 4) >= 0 && h12js(3, 4) < 1);
});
