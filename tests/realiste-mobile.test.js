/* author : Hugo Joudrier-Faure */
/* Tests des qualités « Mobile » et « Portable » de Virtual Ride 3D Réaliste : choix selon l'appareil, réglages par palier, codage de la
 * lumière, exposition calculée, et moteur léger interchangeable avec le moteur complet. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  pixel: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  tab: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  xbox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0',
};
const CASES = [
  ['iPhone', { ua: UA.iphone, touch: 5, gpu: 'Apple GPU' }, 'mobile'],
  ['Pixel', { ua: UA.pixel, touch: 5, gpu: 'ANGLE (ARM, Mali-G710, OpenGL ES 3.2)' }, 'mobile'],
  ['tablette Android', { ua: UA.tab, touch: 10, gpu: 'Adreno (TM) 740' }, 'portable'],
  ['iPad, qui se présente comme un Mac', { ua: UA.mac, touch: 5, gpu: 'Apple GPU' }, 'portable'],
  ['Steam Deck', { ua: UA.linux, touch: 10, gpu: 'ANGLE (AMD, AMD Custom GPU 0405 (radeonsi, vangogh), OpenGL 4.6)' }, 'portable'],
  ['ROG Ally', { ua: UA.win, touch: 10, gpu: 'ANGLE (AMD, AMD Radeon 780M Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' }, 'portable'],
  ['Mac', { ua: UA.mac, touch: 0, gpu: 'Apple M3' }, 'haute'],
  ['PC', { ua: UA.win, touch: 0, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)' }, 'haute'],
  ['PC à écran tactile', { ua: UA.win, touch: 10, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU)' }, 'haute'],
  ['Xbox', { ua: UA.xbox, touch: 0, gpu: '' }, 'haute'],
  ['appareil muet', {}, 'haute'],
];

test('mobile : la qualité de départ suit l\'appareil', async () => {
  const { autoQuality } = await imp('quality.js');
  for (const [name, d, want] of CASES) assert.equal(autoQuality(d), want, name);
});

test('mobile : l\'adresse, puis le choix enregistré, passent avant l\'appareil ; une valeur inconnue est ignorée', async () => {
  const { chooseQuality } = await imp('quality.js');
  const d = CASES[0][1];
  assert.equal(chooseQuality('ultra', 'moyenne', d), 'ultra');
  assert.equal(chooseQuality(null, 'moyenne', d), 'moyenne');
  assert.equal(chooseQuality('fantaisie', 'disparue', d), 'mobile');
  assert.equal(chooseQuality('toString', 'constructor', d), 'mobile');
  assert.equal(chooseQuality(null, null, d), 'mobile');
});

test('mobile : tier() prend les réglages du palier, et ceux de la qualité ailleurs', async () => {
  const { QUALITY } = await imp('engine.js'), { tier } = await imp('quality.js');
  const T = ['m', 'h', 'u'], L = ['tel', 'por'];
  assert.deepEqual(Object.keys(QUALITY), ['mobile', 'portable', 'moyenne', 'haute', 'ultra']);
  assert.deepEqual(Object.values(QUALITY).map((q) => tier(q, T, L)), ['tel', 'por', 'm', 'h', 'u']);
  assert.ok(!QUALITY.moyenne.lite && !QUALITY.haute.lite && !QUALITY.ultra.lite);
});
