/* author : Hugo Joudrier-Faure */
/* Passes de rendu du moteur complet (Virtual Ride 3D Réaliste) : une image ne change pas plus souvent de cible qu'il ne faut, et le halo
 * remonté en une passe garde la largeur de la chaîne de filtres qu'il remplace. Le moteur est monté sans carte graphique : les cibles et
 * les matériaux sont ceux de three.js, seul le dessin est remplacé par un relevé. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));

const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} ≠ ${b} (±${e})`);

/** Les étapes plein écran d'une image, dans l'ordre de engine.js : { passes : changements de cible, lues : une cible lue pendant qu'on y dessine }. */
async function image(level, { sun = false, tele = false } = {}) {
  const THREE = await import(pathToFileURL(path.join(MONDE, '../vendor/three/three.module.min.js')).href);
  const { Engine } = await imp('engine.js');
  const { QUALITY } = await imp('quality.js');
  const gl = new Proxy({}, { get: (o, k) => (typeof k === 'string' && /^[A-Z0-9_]+$/.test(k) ? k : () => null) });
  const E = Object.assign(Object.create(Engine.prototype), { gl, Q: Object.assign({}, Object.values(QUALITY).find((q) => q.level === level && !q.lite)), passMats: new Set(), surface: { list: [], add() {} }, white: new THREE.Color(1, 1, 1), exposureComp: 1, manualExposure: 0, scale: 1 });
  const m = () => ({ value: new THREE.Matrix4() }), t = () => ({ value: null }), n = (v) => ({ value: v });
  E.shared = { uProj: m(), uInvProj: m(), uView: m(), uCamWorld: m(), uViewProj: m(), uViewProjNJ: m(), uPrevViewProj: m(), uCamPos: n(new THREE.Vector3()), uRes: n(new THREE.Vector2(4, 4)), uJitter: n(new THREE.Vector2()),
    uFrame: n(0), uTimeE: n(0), uDt: n(1 / 60), uNear: n(0.2), uFar: n(3e4), tLinZ: t(), tNormal: t(), tVelocity: t(), tAlbedo: t(), tOpaque: t(), tAdapt: t() };
  const out = { passes: 0, lues: [] };
  let last;
  E.draw = (mat, target) => {
    if (target !== last) { out.passes++; last = target; }
    const inside = new Set(target ? target.textures : []);
    for (const [k, u] of Object.entries(mat.uniforms)) if (inside.has(u.value) && new RegExp('\\b' + k + '\\b').test(mat.fragmentShader.replace(new RegExp('uniform[^;]*\\b' + k + '\\b[^;]*;'), ''))) out.lues.push(k);
  };
  E.renderer = { properties: { get: () => ({}) }, state: { bindTexture() {} }, initRenderTarget() {} };
  E.scene = { environment: null, environmentIntensity: 1 };
  E._buildTargets(); E._buildPasses();
  E.outW = E.W = 1920; E.outH = E.H = 1080;
  E.screenLight.setSize(1920, 1080); E.temporal.setSize(1920, 1080, 1920, 1080); E.lens.setSize(1920, 1080);
  E.lens.grade.update = () => {};
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.2, 3e4); camera.updateMatrixWorld();
  E.shared.uViewProjNJ.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  E.atmo = { sunDir: new THREE.Vector3(0, sun ? 0.1 : -1, -1).normalize(), sunColor: new THREE.Color(1, 1, 1), lightIntensity: 1, lightDir: new THREE.Vector3(0, 1, 0) };
  Object.assign(E.photo, tele ? { focal: 85, aperture: 2.8, focus: 12, shutter: 1 / 160 } : { focal: 14, aperture: 16, focus: 4.5, shutter: 1 / 240 });
  E.ctx = { engine: E, renderer: E.renderer, camera, shared: E.shared, W: 1920, H: 1080, outW: 1920, outH: 1080, dt: 1 / 60, frame: 0, cut: false, atmo: E.atmo };
  for (let i = 0; i < 3; i++) {
    out.passes = 0; last = undefined;
    E.ctx.frame = i;
    E.draw(E.linZMat, E.rtLinZ);
    E.screenLight.render(E.ctx);
    E.draw(E.compositeMat, E.rtHDR);
    E.ctx.tColor = E.rtHDR.texture;
    E.ctx.tColor = E.temporal.render(E.ctx);
    E.lens.render(E.ctx);
  }
  return out;
}

test('passes : le post-traitement ne change de cible que quand un calcul attend le précédent', async () => {
  // une dizaine d'autres passes s'y ajoutent : scène, ombres, et les calculs des systèmes (ciel, brume, sondes, eau)
  for (const [level, cas, max] of [[1, {}, 20], [1, { sun: true }, 20], [1, { sun: true, tele: true }, 23], [2, {}, 20], [0, {}, 16], [0, { sun: true }, 16]]) {
    const r = await image(level, cas);
    assert.ok(r.passes <= max, `qualité ${level} ${JSON.stringify(cas)} : ${r.passes} passes pour ${max}`);
    assert.deepEqual(r.lues, [], 'aucune passe ne lit la cible où elle dessine');
  }
});

test('planche : zones côte à côte, sans se toucher', async () => {
  const { ranger, Planche } = await imp('post/planche.js');
  const { zones, w, h } = ranger({ a: [60, 34], b: [128, 72], c: [1, 1] }), l = Object.values(zones);
  for (let i = 1; i < l.length; i++) assert.ok(l[i][0] >= l[i - 1][0] + l[i - 1][2] + 2, 'deux pixels d\'écart');
  assert.deepEqual([w, h], [60 + 2 + 128 + 2 + 1, 72]);
  const vus = [], THREE = await import(pathToFileURL(path.join(MONDE, '../vendor/three/three.module.min.js')).href);
  const p = new Planche({ target: (x, y) => new THREE.WebGLRenderTarget(x, y), draw: (m, t) => vus.push(t.viewport.toArray()) }, ['a', 'b']);
  p.setSize({ a: [60, 34], b: [128, 72] });
  p.draw(null, 'b'); p.draw(null, 'a');
  assert.deepEqual(vus, [[62, 0, 128, 72], [0, 0, 60, 34]]);
});

test('halo : chaque étage garde la largeur de la chaîne de réductions et de remontées qu\'il remplace', async () => {
  const { varianceOf, gaussOf } = await imp('post/bloom.js');
  // chaîne d'origine, sur une ligne : poids des 13 lectures projetés sur un axe, puis tente 1-2-1 lue en bilinéaire à chaque remontée
  const N = 4096, at = (a, x) => { const i = Math.floor(x - 0.5), f = x - 0.5 - i; return (a[i] || 0) * (1 - f) + (a[i + 1] || 0) * f; };
  const chain = (k) => {
    let a = new Float64Array(N); a[N / 2] = 1;
    for (let j = 0; j < k; j++) { const b = new Float64Array(a.length / 2); for (let i = 0; i < b.length; i++) { const c = 2 * i + 1; b[i] = 0.375 * (at(a, c - 1) + at(a, c + 1)) + 0.0625 * (at(a, c - 2) + at(a, c + 2)) + 0.125 * at(a, c); } a = b; }
    for (let j = 0; j < k; j++) { const b = new Float64Array(a.length * 2); for (let i = 0; i < b.length; i++) { const x = (i + 0.5) / 2; b[i] = 0.25 * (at(a, x - 1) + at(a, x + 1)) + 0.5 * at(a, x); } a = b; }
    let s = 0, m = 0, v = 0; a.forEach((w, i) => { s += w; m += w * i; }); m /= s; a.forEach((w, i) => { v += w * (i - m) ** 2; });
    return v / s;
  };
  for (let k = 1; k <= 5; k++) near(varianceOf(k) / chain(k), 1, 0.12, 'étage ' + k);
  for (let k = 1; k <= 5; k++) assert.ok(gaussOf(k, k > 1 ? 1 : 0) > 1, 'le noyau couvre plus d\'un pixel de l\'étage lu');
});
