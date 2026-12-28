/* author : Hugo Joudrier-Faure */
/* Tests de la maquette 3D d'un parcours (Commun/js/ui/route-relief.js) et du carrousel de coureurs de l'écran de jeu (Jouer/jouer-fiches.js). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { PYR, makeProfile } = require('./helpers.js');
const file = (f) => path.join(__dirname, '..', f), read = (f) => fs.readFileSync(file(f), 'utf8');
require(file('Commun/js/ui/route-thumb.js'));
require(file('Commun/js/ui/route-relief.js'));
const R = PYR.routeRelief;
const profileOf = (seg) => { const p = makeProfile(seg); return { n: p.n, length: p.length, lat: p.lat, lng: p.lng, ele: p.ele, hasEle: true }; };
const col = profileOf([{ len: 3000, grade: 0.01 }, { len: 9000, grade: 0.08 }, { len: 6000, grade: -0.06 }]);

test('maquette : le cadre contient toute la route avec une marge, en mailles paires', () => {
  const F = R.frame(col), T = R.trace(col, F);
  assert.ok(F.nx % 2 === 0 && F.nz % 2 === 0 && Math.max(F.nx, F.nz) === 384);
  for (let i = 0; i < T.n; i++) assert.ok(Math.abs(T.x[i]) < F.w * 0.42 && Math.abs(T.z[i]) < F.d * 0.42);
  assert.ok(Math.abs(T.length - col.length) < col.length * 0.01);
});

test('maquette : la pente de la route est celle du profil', () => {
  const F = R.frame(col), T = R.trace(col, F), g = (km) => T.grade[Math.round(km * 1000 / T.step)];
  assert.ok(Math.abs(g(1.5) - 0.01) < 0.004); assert.ok(Math.abs(g(8) - 0.08) < 0.004); assert.ok(Math.abs(g(15) + 0.06) < 0.004);
});

test('maquette : le terrain passe à l\'altitude de la route, relief inventé ou relevé, et garde du relief autour', () => {
  const F = R.frame(col), T = R.trace(col, F);
  const flat = new Float32Array((F.nx + 1) * (F.nz + 1)).fill(5000);
  for (const h of [R.invent(F, T), R.soften(flat, F, 3)]) {
    R.settle(h, F, T);
    let worst = 0;
    for (let i = 0; i < T.n; i++) worst = Math.max(worst, Math.abs(R.at(h, F.nx, F.nz, T.x[i] / F.cell + F.nx / 2, T.z[i] / F.cell + F.nz / 2) - T.alt[i]));
    assert.ok(worst < 25, `écart le plus grand : ${worst.toFixed(1)} m`);
    assert.ok(h.every(Number.isFinite));
  }
  const h = R.invent(F, T), hi = h.reduce((a, b) => Math.max(a, b)), top = T.alt.reduce((a, b) => Math.max(a, b));
  assert.ok(hi > top + 20, 'des sommets dépassent la route');
  assert.deepEqual(R.invent(F, T), h, 'le même parcours donne toujours le même terrain');
});

test('maquette : le relief est agrandi quand il est faible, jamais plus de huit fois ; la peinture est opaque', () => {
  const F = R.frame(col);
  assert.equal(R.exaggerate(F, 5), 8); assert.equal(R.exaggerate(F, 1e6), 1);
  const f = { nx: 4, nz: 4, cell: 30 }, px = R.paint(new Float32Array(25).fill(300), f, 2, true, new Uint8ClampedArray(100));
  for (let k = 3; k < 100; k += 4) assert.equal(px[k], 255);
});

test('maquette : au plus neuf tuiles d\'altitude, qui couvrent le cadre', () => {
  for (const seg of [[{ len: 4000, grade: 0.02 }], [{ len: 190000, grade: 0.001 }]]) { const t = R.tiles(R.frame(profileOf(seg))); assert.ok(t.nx <= 3 && t.ny <= 3 && t.z <= 13 && t.nx >= 1); }
});

test('écran de jeu : maquette et carrousel sont chargés et branchés ; quitter le choix rend la carte graphique', () => {
  const boot = read('Commun/js/boot.js'), J = read('Jouer/jouer.js'), Pi = read('Jouer/jouer-piste.js'), F = read('Jouer/jouer-fiches.js'), V = read('Commun/js/ui/route-relief.js');
  const app = boot.slice(boot.indexOf("jouer: { dir: 'Jouer'")).split('\n')[0];
  assert.ok(app.indexOf('route-relief.js') > 0 && app.indexOf('jouer-fiches.js') < app.indexOf("'Jouer/jouer.js'"));
  assert.match(J, /if \(!pr\) \{ if \(M3\.box\) closeRelief\(\); return; \}/); assert.match(J, /showroom\(\); relief\(\);/);
  assert.match(V, /gl\.dispose\(\); gl\.forceContextLoss\(\)/);
  assert.equal((J.match(/kind: 'carrousel'/g) || []).length, 2); assert.equal((Pi.match(/kind: 'carrousel'/g) || []).length, 2);
  assert.match(F, /radarSvg\(s\)/); assert.match(F, /NEAR = 5/, 'les fiches lointaines attendent');
});

test('World Tour : les côtes gardent leur nom jusqu\'à la maquette', () => {
  assert.match(read('Commun/js/jeu/world-tour.js'), /type: 'kom', name: c\[0\]/);
});
