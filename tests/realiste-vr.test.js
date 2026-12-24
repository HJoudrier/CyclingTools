/* author : Hugo Joudrier-Faure */
/* Tests du casque de réalité virtuelle de Virtual Ride 3D Réaliste (js/vr.js) : champ qui contient les deux yeux, taille du rendu, effet tunnel,
 * nacelle solidaire du vélo, qualité choisie, et lumières rangées pour un œil dont la vue n'est pas centrée. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);
const T = (deg) => Math.tan(deg * Math.PI / 180);
// projection d'un œil : demi-angles (degrés) à gauche, à droite, en haut, en bas
const eye = (l, r, t, b) => { const L = T(l), R = T(r), U = T(t), D = T(b); return [2 / (L + R), 0, 0, 0, 0, 2 / (U + D), 0, 0, (R - L) / (L + R), (U - D) / (U + D), -1, -1, 0, 0, -0.24, 0]; };
const LEFT = eye(54, 40, 44, 54), RIGHT = eye(40, 54, 44, 54);

test('casque : la caméra du monde voit ce que voient les deux yeux', async () => {
  const { unionTan } = await imp('vr.js');
  const u = unionTan([LEFT, RIGHT], 1);
  assert.ok(Math.abs(u.x - T(54)) < 1e-9); assert.ok(Math.abs(u.y - T(54)) < 1e-9);
  assert.ok(unionTan([LEFT, RIGHT]).x > u.x, 'une marge pour l\'écart des yeux');
});

test('casque : le rendu d\'un œil garde ses proportions, sous le plafond de points', async () => {
  const { eyeSize } = await imp('vr.js');
  assert.deepEqual(eyeSize(1000, 1100, 2e6), { w: 1000, h: 1100 });
  const z = eyeSize(2064, 2208, 1.6e6);
  assert.ok(z.w * z.h <= 1.605e6 && z.w * z.h > 1.59e6); assert.ok(Math.abs(z.w / z.h - 2064 / 2208) < 0.002);
});

test('casque : l\'effet tunnel dort en ligne droite et reste borné en virage serré', async () => {
  const { tunnel } = await imp('vr.js');
  assert.equal(tunnel(0, 10), 0);
  assert.ok(tunnel(0.5, 10) > 0.4);
  assert.equal(tunnel(9, 60), 0.9);
});

test('casque : la nacelle suit le vélo sans retard, l\'horizon reste droit et la tête du départ est l\'origine', async () => {
  const THREE = await import('three');
  const { VRView } = await imp('vr.js');
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  try {
    // route droite vers +z, qui monte à 10 %
    const world = { path: { sample: (s, o) => Object.assign(o, { x: 0, y: s * 0.1, z: s, tx: 0, tz: 1, rx: -1, rz: 0, grade: 0.1 }) }, terrain: { heightAt: () => null } };
    const app = { engine: { Q: { lite: true, vrPx: 1e6 }, camera: new THREE.PerspectiveCamera(), photo: { focus: 6 } }, world };
    const V = new VRView(app);
    assert.equal(V.supported, false, 'sans WebXR, pas de casque');
    V.dash = V.panel = { mesh: new THREE.Object3D() };
    V.tunnelM = { material: { uniforms: { uK: { value: 0 } } } };
    V.layer = { getViewport: () => ({ x: 0, y: 0, width: 10, height: 10 }) };
    const head = new THREE.Matrix4().makeRotationY(0.7).setPosition(0.4, 0.2, -0.3), q = new THREE.Quaternion().setFromRotationMatrix(head);
    V.pose = { transform: { position: { x: 0.4, y: 0.2, z: -0.3 }, orientation: q }, views: [LEFT, RIGHT].map((p, i) => ({ projectionMatrix: p, transform: { matrix: head.clone().multiply(new THREE.Matrix4().makeTranslation(i ? 0.032 : -0.032, 0, 0)).elements } })) };
    let s = 100, ahead0 = null;
    for (const dt of [0.014, 0.014, 0.05, 0.014, 0.03]) {
      assert.equal(V.place(dt, { s, lat: 0, v: 12, head: 1.55 }), 'headset');
      const cam = app.engine.camera, dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), ahead = cam.position.z - s;
      if (ahead0 === null) ahead0 = ahead;
      assert.ok(Math.abs(ahead - ahead0) < 1e-6, 'même place sur le vélo, quelle que soit la cadence'); assert.ok(ahead > 0 && ahead < 0.4);
      assert.ok(dir.z > 0.9999 && Math.abs(dir.y) < 1e-6, 'regard droit devant, à l\'horizontale');
      assert.ok(Math.abs(cam.position.y - (s * 0.1 + 0.04 + 1.57)) < 0.05);
      assert.ok(Math.abs(V.eyes[0].cam.position.distanceTo(V.eyes[1].cam.position) - 0.064) < 1e-6);
      s += 12 * dt;
    }
    V.next = VRView.prototype.next; V.toast = () => {}; V.next();
    assert.equal(V.place(0.014, { s, lat: 0, v: 12, head: 1.55 }), 'chase');
    assert.ok(app.engine.camera.position.z < s - 4, 'poursuite : derrière le coureur');
  } finally { Object.defineProperty(globalThis, 'navigator', nav); }
});

test('casque : le navigateur d\'un casque reçoit la qualité Mobile ; au casque, jamais le moteur complet', async () => {
  const { autoQuality, headsetQuality, settings, QUALITY } = await imp('quality.js');
  const d = { ua: 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/38.0 Chrome/136.0 VR Safari/537.36', gpu: 'Adreno (TM) 740', cores: 6, coarse: false };
  assert.equal(autoQuality(d), 'mobile');
  for (const anime of [false, true]) for (const q of Object.keys(QUALITY)) {
    const Q = settings(headsetQuality(q, anime), anime);
    assert.ok(Q.lite, q); assert.ok(Q.vrPx >= 1e6, q);
  }
  assert.equal(headsetQuality('ultra', true), 'ultra'); assert.equal(headsetQuality('ultra', false), 'portable'); assert.equal(headsetQuality('mobile', false), 'mobile');
});

test('casque : une lumière vue par un œil décentré est rangée dans la tuile où elle se voit', async () => {
  const { Clusters, TILES_X, TILES_Y, sliceOf } = await imp('lights-cluster.js');
  for (const e of [LEFT, RIGHT]) for (const [x, y, z] of [[0, 0, -12], [3, -2, -9], [-6, 1.5, -20]]) {
    const C = new Clusters();
    C.build(new Float32Array([x, y, z, 1.5, 5]), 1, e[0], e[5], 16, -e[8], -e[9]);
    const u = (e[0] * x + e[8] * z) / -z, v = (e[5] * y + e[9] * z) / -z;
    const tx = Math.floor((u + 1) / 2 * TILES_X), ty = Math.floor((v + 1) / 2 * TILES_Y);
    assert.equal(C.count[(sliceOf(-z) * TILES_Y + ty) * TILES_X + tx], 1, `${x},${y},${z}`);
  }
});
