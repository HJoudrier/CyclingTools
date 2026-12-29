/* author : Hugo Joudrier-Faure */
/* Objectif du style animé (Virtual Ride 3D Réaliste, js/post/peint.js) : quand naissent les rayons peints et le flou du fond, et ce qui reste net. */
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

test('rayons : pleins à l’aube, il faut un écran percé en plein jour, aucun la nuit, sous les nuages ou soleil dans le dos', async () => {
  const { raysFor } = await imp('post/peint.js');
  const aube = raysFor({ el: 5 }, 0.9), jour = raysFor({ el: 38 }, 0.8);
  assert.ok(aube.k > 0.8 && aube.open > 0.3); assert.ok(jour.k > 0.3 && jour.k < aube.k); assert.equal(jour.open, 0);
  for (const [s, f] of [[{ el: -8 }, 1], [{ el: 75 }, 0.6], [{ el: 5, over: 1 }, 1], [{ el: 5, storm: 1 }, 1], [{ el: 5 }, 0], [{ el: 5 }, -1]]) assert.equal(raysFor(s, f).k, 0, JSON.stringify([s, f]));
  // rien ne saute d'une image à la suivante
  for (let e = -4; e < 72; e += 0.25) assert.ok(Math.abs(raysFor({ el: e }, 1).k - raysFor({ el: e + 0.25 }, 1).k) < 0.12, `el ${e}`);
});

test('flou du fond : aux plans télé et de bord de route, jamais en poursuite ni en vue cycliste ; il naît de zéro', async () => {
  const { paintedCoc, GAIN } = await imp('post/peint.js'), { PhotoCamera } = await imp('post/photo.js');
  const at = (focal, aperture, focus) => paintedCoc(Object.assign(new PhotoCamera(), { focal, aperture, focus }).cocTerms());
  assert.deepEqual(at(22, 5.6, 6), [0, 0]); assert.deepEqual(at(14, 8, 12), [0, 0]);
  const tv = at(60, 2.8, 8), bord = at(85, 3.2, 14);
  assert.ok(tv[0] > 0.01 && tv[0] < 0.03, `tv ${tv[0]}`); assert.ok(bord[0] > 0.008, `bord ${bord[0]}`);
  assert.ok(Math.abs(tv[0] - tv[1] / 8) < 1e-9, 'net à la mise au point');
  let last = 0; for (let f = 20; f < 90; f += 0.5) { const a = at(f, 2.8, 8)[0]; assert.ok(a >= last && a - last < 0.0012, `focale ${f}`); last = a; }
  assert.ok(GAIN > 1);
});

test('une passe par effet présent, aucune quand rien ne se verrait ; la profondeur n’est résolue que pour eux', async () => {
  const THREE = await import(pathToFileURL(path.join(MONDE, '../vendor/three/three.module.min.js')).href);
  const { PaintedLens } = await imp('post/peint.js'), { PhotoCamera } = await imp('post/photo.js');
  const drawn = [], E = { Q: { paint: 1 }, rtScene: new THREE.WebGLRenderTarget(4, 4), target: (w, h, o) => new THREE.WebGLRenderTarget(w, h, o), pass: (f, uniforms, o) => ({ uniforms, ...o }), draw: (m, t) => drawn.push(t) };
  const P = new PaintedLens(E), cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.25, 3e4), sun = new THREE.Vector3(0.1, 0.12, -1).normalize(), photo = new PhotoCamera();
  P.setSize(1600, 900); cam.updateMatrixWorld();
  const run = (sky) => { drawn.length = 0; P.prepare(cam, sky, sun, photo); P.draw(); return drawn.length; };
  const dawn = { el: 7, glow: [1, 0.8, 0.5] };
  Object.assign(photo, { focal: 22, aperture: 5.6, focus: 6 });
  assert.equal(run({ el: -20, glow: [0, 0, 0] }), 0); assert.equal(E.rtScene.resolveDepthBuffer, false);
  assert.equal(run(null), 0, 'une salle n’a pas de soleil');
  assert.equal(run(dawn), 1); assert.equal(drawn[0], P.rtRays); assert.equal(E.rtScene.resolveDepthBuffer, true);
  const uv = P.rays.uniforms.uSunUv.value; assert.ok(uv.x > 0.5 && uv.x < 1 && uv.y > 0.5 && uv.y < 1, 'le soleil est à l’image');
  Object.assign(photo, { focal: 60, aperture: 2.8, focus: 8 });
  assert.equal(run(dawn), 2); assert.equal(P.u.uFlou.value.w, 1);
  P.off(); drawn.length = 0; P.draw(); assert.equal(drawn.length, 0); assert.equal(E.rtScene.resolveDepthBuffer, false);
  // Mobile, Portable et Moyenne n'en ont pas
  assert.match(fs.readFileSync(path.join(MONDE, 'lite.js'), 'utf8'), /this\.peint = ANIME && this\.Q\.paint \?/);
});
