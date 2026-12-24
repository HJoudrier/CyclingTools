/* author : Hugo Joudrier-Faure */
/* Tests des ombres et de l'éclairage en espace écran de Virtual Ride 3D Réaliste : répartition et stabilité des cascades, bruit bleu,
 * morceaux de shaders remplacés dans three.js. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);

const halfDiag = (fov, aspect) => Math.tan(fov * Math.PI / 360) * Math.hypot(1, aspect);

test('ombres : la première cascade serre le sujet, les suivantes couvrent toute la vue', async () => {
  const { cascadeSpheres } = await imp('shadows.js');
  // poursuite (sujet à 5,5 m), moto TV (14,5 m, longue focale), hélicoptère (147 m), vue cycliste
  for (const [focus, fov, texel] of [[5.5, 58, 0.01], [14.5, 24, 0.01], [147, 22, 0.08], [2, 68, 0.012]]) {
    const k = halfDiag(fov, 16 / 9), S = cascadeSpheres(4, focus, k, 800);
    assert.ok(2 * S[0].r / 2048 < texel, `texel de ${(200 * S[0].r / 2048).toFixed(1)} cm à ${focus} m`);
    assert.ok(Math.abs(Math.max(focus, 5) - S[0].c) + Math.min(3, focus * 0.1) < S[0].r, 'le sujet est dans la première cascade');
    for (let i = 1; i < 4; i++) assert.ok(S[i].r > S[i - 1].r, 'rayons croissants');
    // la dernière sphère contient les quatre coins du fond de la vue et la caméra
    const L = S[3];
    assert.ok(Math.hypot(800 - L.c, 800 * k) <= L.r * 1.0001 && L.c <= L.r * 1.0001);
  }
});

test('ombres : la taille des texels change par paliers', async () => {
  const { cascadeSpheres, stepUp } = await imp('shadows.js');
  const seen = new Set();
  for (let f = 5; f < 7.4; f += 0.05) seen.add(cascadeSpheres(4, f, halfDiag(58, 16 / 9), 800)[1].r);
  assert.ok(seen.size <= 3, `${seen.size} tailles`);
  for (const r of [1, 7.3, 100, 812.4]) assert.ok(stepUp(r) >= r * 0.9999 && stepUp(r) < r * 1.2);
});

test('ombres : les shaders de three.js ont bien reçu les cascades', async () => {
  const THREE = await import(pathToFileURL(path.join(MONDE, '..', 'vendor/three/three.module.min.js')).href);
  const { patchChunks } = await imp('shadows.js');
  patchChunks();
  assert.match(THREE.ShaderChunk.lights_fragment_begin, /gSunShadow/);
  assert.match(THREE.ShaderChunk.shadowmap_pars_fragment, /csmShadow/);
  assert.match(THREE.ShaderLib.depth.fragmentShader, /gl_FragColor = vec4\( fragCoordZ/);
  // chaque #if garde son #endif
  for (const k of ['lights_fragment_begin', 'shadowmap_pars_fragment', 'shadowmap_pars_vertex', 'shadowmap_vertex']) {
    const s = THREE.ShaderChunk[k];
    assert.equal((s.match(/^\s*#if/gm) || []).length, (s.match(/^\s*#endif/gm) || []).length, k);
  }
});

test('bruit bleu : seuils tous différents, voisins éloignés', async () => {
  const { blueNoise } = await imp('post/sl-noise.js');
  const n = 32, r = blueNoise(n, 3);
  assert.equal(new Set(r).size, n * n);
  // écart moyen entre voisins : 1/3 pour un bruit blanc, nettement plus pour un bruit bleu
  let d = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d += Math.abs(r[y * n + x] - r[y * n + (x + 1) % n]) + Math.abs(r[y * n + x] - r[((y + 1) % n) * n + x]);
  assert.ok(d / (2 * n * n) / (n * n) > 0.38, String(d / (2 * n * n) / (n * n)));
});
