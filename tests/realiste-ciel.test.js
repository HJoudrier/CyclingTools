/* author : Hugo Joudrier-Faure */
/* Tests du ciel de Virtual Ride 3D Réaliste : temps sidéral et rotation des étoiles, couleur du soleil selon sa hauteur, temps qu'il fait,
 * température par beau temps, nombre de textures du brouillard. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);
const D = Math.PI / 180;
const mul = (m, v) => [0, 1, 2].map((i) => m[3 * i] * v[0] + m[3 * i + 1] * v[1] + m[3 * i + 2] * v[2]);

test('ciel : la rotation des étoiles place la Polaire au nord, à la hauteur de la latitude, et suit la direction des astres', async () => {
  const A = await imp('astro.js');
  const lat = 45.1, M = A.skyMatrix(lat, 1.234);
  const pole = mul(M, [0, 0, 1]);
  assert.ok(Math.abs(pole[1] - Math.sin(lat * D)) < 1e-9 && pole[2] < 0 && Math.abs(pole[0]) < 1e-9);
  // un astre d'ascension droite ra et de déclinaison dec : même direction que dirFromHour
  const ra = 2.1, dec = -0.3, v = mul(M, [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]);
  const d = A.dirFromHour(lat, dec, 1.234 - ra);
  for (const [a, b] of [[v[0], d.x], [v[1], d.y], [v[2], d.z]]) assert.ok(Math.abs(a - b) < 1e-6);
});

test('ciel : Orion est haut au sud les soirs de janvier, sous l\'horizon les soirs de juillet', async () => {
  const A = await imp('astro.js');
  const up = (doy, hour) => { const P = A.skyPositions(45.1, 6, doy, hour); const ra = 5.6 * 15 * D, dec = -1.2 * D; return mul(A.skyMatrix(45.1, P.lst), [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]); };
  const jan = up(15, 22.3), jul = up(196, 22.3);
  assert.ok(jan[1] > 0.6 && jan[2] > 0, 'haut au sud');
  assert.ok(jul[1] < 0, 'couché');
});

test('ciel : le soleil rougit en descendant, garde sa lumière plus longtemps vu d\'en haut, et s\'éteint sous l\'horizon', async () => {
  const { sunTransmittance: T, WEATHER } = await imp('atmosphere.js');
  const noon = T(60 * D), low = T(3 * D);
  assert.ok(noon[2] / noon[0] > 0.65 && low[2] / low[0] < 0.25, `${noon} ${low}`);
  assert.deepEqual(T(-3 * D), [0, 0, 0]);
  assert.ok(T(-1.2 * D, 1, 3)[0] > 0 && T(-1.2 * D, 1, 0.01)[0] === 0);
  // tous les temps décrivent les mêmes grandeurs (elles sont interpolées une à une)
  const keys = Object.keys(WEATHER.soleil).join();
  for (const [k, w] of Object.entries(WEATHER)) assert.equal(Object.keys(w).join(), keys, k);
});

test('ciel : température plausible par beau temps', async () => {
  const { fairTemperature: F } = await imp('weather.js');
  const jul = F(196, 45, 300, 0.9), jan = F(15, 45, 300, 0.35), top = F(196, 45, 2300, 0.9);
  assert.ok(jul > 24 && jul < 38, String(jul));
  assert.ok(jan < 12 && jan > -8, String(jan));
  assert.ok(Math.abs(jul - top - 13) < 0.1);
  assert.ok(F(15, -35, 0, 0.9) > F(196, -35, 0, 0.5), 'saisons inversées au sud');
});
