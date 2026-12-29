/* author : Hugo Joudrier-Faure */
/* Ombre de contact peinte du moteur léger (Virtual Ride 3D Réaliste) : carte du pied des arbres et des murs, coureurs suivis, matières qui la lisent. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));

const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);
const read = (f) => fs.readFileSync(path.join(MONDE, f), 'utf8');

test('carte du pied : sombre contre le mur, nette au-dehors, rien au cœur du bâtiment ni hors de la carte', async () => {
  const { FootMap, CELL } = await imp('contact.js');
  const M = new FootMap(192); M.center(1000.1, -2000.2);
  const at = (x, z) => M.data[Math.floor((z - M.z0) / CELL) * M.n + Math.floor((x - M.x0) / CELL)] / 255;
  const a = 0.6, nx = Math.cos(a), nz = Math.sin(a), p = (u, v) => [1000 + nz * u + nx * v, -2000 - nx * u + nz * v];      // u : le long de la façade, v : vers la rue
  M.box(1000, -2000, nx, nz, 5, 4, 0.8);
  assert.ok(at(...p(0, 4.1)) > 0.45, 'pied de la façade'); assert.ok(at(...p(5.1, 0)) > 0.45, 'pied du pignon');
  assert.ok(at(...p(0, 4.6)) < at(...p(0, 4.1)), 'l’ombre s’éclaircit en s’éloignant');
  assert.equal(at(...p(0, 5.5)), 0); assert.equal(at(...p(0, 0)), 0);
  M.center(1000, -2000); M.disc(1010, -2005, 1.2, 0.75);
  assert.ok(at(1010, -2005) > 0.6); assert.equal(at(1011.6, -2005), 0);
  M.disc(5000, 5000, 2, 1); M.disc(1000 - 96 * CELL, -2000, 2, 1);      // dehors, puis à cheval sur le bord
  const before = Array.from(M.data); M.center(1000 + CELL, -2000); assert.ok(M.data.every((v) => v === 0)); assert.ok(before.some((v) => v > 0));
  assert.ok(Math.abs(M.x0 / CELL - Math.round(M.x0 / CELL)) < 1e-6, 'calée sur ses cases');
});

test('sous les pneus : les coureurs les plus proches gardent leur ombre, les places libres n’en font pas', async () => {
  const { Contact, LEVELS } = await imp('contact.js');
  const C = new Contact({ Q: {} }, LEVELS.light[0]), U = C.u.uRoue.value;
  C.begin(); [9, 3, 7, 1, 5, 2].forEach((d) => C.wheels(d, d * 10, 0, 0, 0.5)); C.end();
  assert.deepEqual(U.map((v) => v.x), [10, 20, 30, 50]);
  C.begin(); C.wheels(4, 44, 0, 0, 0.5); C.end();
  assert.equal(U[0].x, 44); assert.ok(U.slice(1).every((v) => v.x > 1e6)); assert.equal(new Set(U).size, U.length, 'aucun vecteur partagé');
  assert.ok(C.glsl.wheels.includes('uRoue[4]'));
});

test('moteur complet : pas d’ombre peinte (la sienne est calculée) ; moteur léger : aucune passe, une texture d’au plus 100 Ko', async () => {
  const { Contact } = await imp('contact.js'), { QUALITY, settings } = await imp('quality.js');
  for (const q of Object.keys(QUALITY)) for (const anime of [false, true]) {
    const Q = settings(q, anime, false), C = Contact.make({ Q });
    if (!Q.lite) { assert.equal(C, null); continue; }
    if (Q.paint) assert.ok(C.u.uRoue.value.length >= 10, q);
    assert.ok(C.map.data.length <= 102400); assert.ok(C.u.uRoue.value.length <= 12);
  }
  for (const f of ['road.js', 'terrain.js', 'build-material.js', 'velodrome-track.js']) assert.match(read(f), /contact \? /, f);
});
