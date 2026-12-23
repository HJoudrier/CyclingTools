/* author : Hugo Joudrier-Faure */
/* Tests de la tenue du temps d'image de Virtual Ride 3D Réaliste : élimination des porteurs d'ombre par cascade, partage du temps de
 * construction, faisceau des feux selon la lumière ambiante. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);

// quatre cascades alignées sur l'axe u : centre, rayon, marge, texel, glissement
const prism = () => { const P = []; for (const [c, r] of [[6, 8], [51, 64], [200, 215], [800, 861]]) P.push(c, 0, r, 0.3, r / 1024, 1 + 0.027 * c); return Float64Array.from(P); };

test('perf : tout point éclairé par une cascade y reçoit l\'ombre des objets situés au-dessus de lui', async () => {
  const { cascadeMask } = await imp('shadows.js');
  const P = prism();
  // pour chaque objet et chaque point de sa section : la cascade que lit le shader (la première qui contient le point) doit porter l'objet
  for (let u = -60; u < 700; u += 1.7) for (const v of [0, 4, 20, 90]) for (const r of [1.2, 6, 15]) {
    const m = cascadeMask(u, v, r, P, 4, true, 0);
    for (let a = -1; a <= 1; a += 0.25) {
      const x = u + a * r;
      for (let i = 0; i < 4; i++) {
        const d = Math.max(Math.abs(x - P[i * 6]), Math.abs(v)) / P[i * 6 + 2];
        if (d >= 0.97) continue;                                       // hors de la cascade : la suivante est lue
        if (r >= 0.7 * P[i * 6 + 4]) assert.ok(m >> i & 1, `objet (${u.toFixed(1)}, ${v}, r ${r}) absent de la cascade ${i}`);
        if (d <= 0.85) break;                                          // pas de fondu : la lecture s'arrête là
      }
    }
  }
});

test('perf : un coureur près du sujet n\'est dessiné que dans la première cascade, et pas du tout là où il est plus petit qu\'un texel', async () => {
  const { cascadeMask } = await imp('shadows.js');
  const P = prism();
  assert.equal(cascadeMask(6, 0, 1.2, P, 4, true, 0), 1);
  assert.equal(cascadeMask(6, 0, 1.2, P, 4, false, 0) & 7, 7);
  P[3 * 6 + 4] = 2;
  assert.equal(cascadeMask(700, 0, 1.2, P, 4, true, 0), 0);
});

test('perf : les constructions se partagent le temps d\'une image, sans qu\'aucune n\'attende indéfiniment', async () => {
  const { Budget } = await imp('perf.js');
  const b = new Budget(2, 3);
  b.begin(false);
  assert.ok(b.ready('a'));
  b.left = -1;                                                         // le premier travail a tout pris
  assert.ok(!b.ready('b'));
  let turns = 0;
  for (let k = 0; k < 10; k++) { b.begin(false); b.left = -1; if (b.ready('b')) break; turns++; }
  assert.ok(turns <= 3, `${turns} images d'attente`);
  b.begin(true); b.left = -1;
  assert.ok(b.ready('c'), 'au chargement, rien n\'est étalé');
});

test('perf : le faisceau des feux ne se voit au sol que si le ciel est sombre', async () => {
  const { beamShare } = await imp('lights-sources.js');
  assert.equal(beamShare(45, 0), 0);
  assert.equal(beamShare(20, 1), 0);
  assert.equal(beamShare(4, 0), 0);
  assert.equal(beamShare(-6, 0), 1);
  assert.ok(beamShare(5, 1) > 0.9 && beamShare(0, 0) > 0.3);
});
