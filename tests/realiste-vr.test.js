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

test('casque, une seule passe : la place à l\'écran de chaque œil est celle des deux passes, même loin de l\'origine', async () => {
  const THREE = await import('three');
  const { eyeMatrix } = await imp('multiview.js');
  const head = new THREE.PerspectiveCamera(100, 1, 0.12, 30000); head.position.set(48210.4, 1328.7, -73112.9); head.rotation.set(0.1, 2.2, 0.05); head.updateMatrixWorld();
  for (const [x, p] of [[-0.032, LEFT], [0.032, RIGHT]]) {
    const cam = new THREE.PerspectiveCamera(); cam.projectionMatrix.fromArray(p); head.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(x, 0, 0)).decompose(cam.position, cam.quaternion, new THREE.Vector3()); cam.updateMatrixWorld();
    const M = eyeMatrix(head, cam);
    for (const [a, b, c] of [[0.2, -0.3, -0.8], [5, 1, -20], [-300, 40, -900]]) {
      const w = new THREE.Vector3(a, b, c).applyMatrix4(head.matrixWorld), two = w.clone().project(cam), one = new THREE.Vector4(a, b, c, 1).applyMatrix4(M);
      assert.ok(Math.abs(one.x / one.w - two.x) < 1e-6 && Math.abs(one.y / one.w - two.y) < 1e-6 && Math.abs(one.z / one.w - two.z) < 1e-6, `${a},${b},${c}`);
    }
    // le ciel est une direction : le même endroit pour un œil déplacé
    const far = new THREE.Vector4(0.3, 0.4, -0.86, 0).applyMatrix4(M), one = new THREE.Vector4(0.3, 0.4, -0.86, 0).applyMatrix4(cam.projectionMatrix);
    assert.ok(Math.abs(far.x / far.w - one.x / one.w) < 1e-6 && Math.abs(far.y / far.w - one.y / one.w) < 1e-6);
  }
});

test('casque, une seule passe : le texte des shaders est retouché sans rien perdre, et le ciel reste à l\'infini', async () => {
  const { eyeSource } = await imp('multiview.js');
  const v = eyeSource('#version 300 es\n#extension GL_ANGLE_multi_draw : require\nprecision highp float;\nuniform mat4 modelViewMatrix;\nuniform mat4 projectionMatrix;\nuniform mat4 viewMatrix;\nvoid main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(1.0); }', true);
  assert.ok(v.startsWith('#version 300 es\n#extension GL_OVR_multiview2 : require\n#extension GL_ANGLE_multi_draw'));
  assert.ok(v.indexOf('layout(num_views = 2) in;') > v.lastIndexOf('#extension') && v.indexOf('layout(num_views = 2) in;') < v.indexOf('precision highp'));
  assert.doesNotMatch(v, /uniform mat4 projectionMatrix/); assert.match(v, /uniform mat4 viewMatrix;/); assert.match(v, /#define projectionMatrix mvEye\[gl_ViewID_OVR\]/); assert.match(v, /gl_Position = projectionMatrix \* modelViewMatrix/);
  assert.equal(eyeSource('#version 300 es\nvoid main() {}', false), '#version 300 es\n#define MULTIVIEW\nvoid main() {}');
  assert.equal(eyeSource('void main() {}', true), 'void main() {}');
  const fs = require('fs'), src = (f) => fs.readFileSync(path.join(MONDE, f), 'utf8');
  for (const f of ['sky-dome.js', 'anime-sky.js']) { assert.match(src(f), /mat4\(mat3\(viewMatrix\)\) \* vec4\(position, 0\.0\)/, f); assert.doesNotMatch(src(f), /mat3\(viewMatrix\)\) \* vec4\(position, 1\.0\)/, f); }
  assert.match(src('sky-stars.js'), /vec4\(mat3\(viewMatrix\) \* d, 0\.0\)/);
});

test('casque, une seule passe : seulement avec antialiasage, sauf demande ; un shader que cette passe abîme fait revenir aux deux passes', async () => {
  const THREE = await import('three');
  const { Multiview } = await imp('multiview.js');
  const make = (ext, force) => {
    const gl = { VERTEX_SHADER: 1, SHADER_TYPE: 2, LINK_STATUS: 3, shaderSource() {}, getExtension: (n) => ext[n] || null, getProgramParameter: (p) => p.ok, getProgramInfoLog: () => 'faute', getAttachedShaders: () => [], deleteFramebuffer() {}, deleteTexture() {} };
    const E = { gl, Q: { msaa: 4 }, renderer: { getRenderTarget: () => null, info: { programs: [] } }, rtScene: { dispose() { E.freed = true; } } };
    return [Multiview.make(E, force), E];
  };
  const ovr = { OVR_multiview2: {} }, quest = { ...ovr, OCULUS_multiview: { framebufferTextureMultisampleMultiviewOVR() {} } };
  assert.equal(make({})[0], null); assert.equal(make({}, true)[0], null); assert.equal(make(ovr)[0], null); assert.equal(make(ovr, true)[0].level, 'brut');
  const [M, E] = make(quest), P = E.renderer.info.programs, prog = (cs, ok, ready = true) => ({ cacheKey: 'x,' + cs, program: { ok }, isReady: () => ready }), two = M.rt.texture.colorSpace, one = THREE.LinearSRGBColorSpace;
  const poll = () => { M.state = 'build'; M.wait = 0; return M.ready(); };
  assert.equal(M.level, 'net'); assert.equal(THREE.ColorManagement.getTransfer(two), THREE.ColorManagement.getTransfer(one));
  assert.equal(poll(), false, 'rien de compilé');
  P.push(prog(two, true, false)); assert.equal(poll(), false, 'compilation en cours'); assert.ok(!E.freed);
  P.length = 0; P.push(prog(one, false), prog(two, false)); assert.equal(poll(), true, 'fautif à une vue aussi : jamais dessiné'); assert.ok(E.freed);
  P.length = 0; P.push(prog(one, true), prog(two, false));
  const warn = console.warn; console.warn = () => {}; try { assert.equal(poll(), false); } finally { console.warn = warn; }
  assert.equal(M.state, 'lost'); M.start(10, 10); assert.equal(M.state, 'lost', 'on n\'insiste pas'); assert.equal(M.ready(), false);
});

test('casque : la mesure du temps de la carte graphique se tait quand elle est interdite', async () => {
  const { DynamicResolution } = await imp('post/dynres.js');
  let q = 0; const D = new DynamicResolution({ getExtension: () => ({}), createQuery: () => ({}), beginQuery: () => q++, endQuery() {} });
  D.begin(); assert.equal(q, 1); D.end(); D.wait.length = 0;
  D.blind = true; D.begin(); assert.equal(q, 1); D.update(0.0139); assert.ok(Math.abs(D.ms - 13.9) < 1e-9);
});

/** Un passage en VR sans navigateur : le strict nécessaire de WebXR et du moteur. o.compat : ce que fait makeXRCompatible. */
async function headset(o, run) {
  const { VRView } = await imp('vr.js'), keep = ['navigator', 'XRWebGLLayer'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const s = Object.assign(new EventTarget(), { ended: 0, q: [], inputSources: [], updateRenderState() {}, requestReferenceSpace: async () => new EventTarget(), requestAnimationFrame(f) { this.q.push(f); }, async end() { this.ended++; this.dispatchEvent(new Event('end')); } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { xr: { isSessionSupported: async () => true, requestSession: async () => s } } });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { configurable: true, writable: true, value: class { constructor() { Object.assign(this, { framebuffer: {}, framebufferWidth: 20, framebufferHeight: 10 }); } getViewport() { return { x: 0, y: 0, width: 10, height: 10 }; } } });
  try {
    const said = [], app = { ready: true, sound: { hush() {} }, toast: (t) => said.push(t), step() {}, driver: null };
    app.engine = { Q: { lite: 1, vrPx: 1e6 }, setStereo() {}, renderer: { setRenderTargetFramebuffer() {} }, gl: { lost: false, isContextLost() { return this.lost; }, makeXRCompatible: async () => o.compat && o.compat(app) } };
    const V = app.vr = new VRView(app); V._panels = () => {}; V.toast = () => {};
    await new Promise((r) => setTimeout(r, 0));
    await run({ V, s, app, said, frame: (t) => s.q.shift()(t, { getViewerPose: () => ({ views: [{}] }) }) });
  } finally { for (const [k, d] of keep) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
}

test('casque : si l\'appareil reprend la carte graphique au passage en VR, on ressort au lieu de rester dans le noir', async () => {
  for (const compat of [(a) => { a.ready = false; }, (a) => { a.engine.gl.lost = true; }]) await headset({ compat }, async ({ V, s }) => {
    assert.equal(await V.enter({ quiet: true }), false); assert.equal(V.on, false); assert.equal(s.ended, 1); assert.equal(V.entering, false);
  });
});

test('casque : une erreur qui revient à chaque image fait sortir du casque, avec sa raison ; une erreur isolée, non', async () => {
  await headset({}, async ({ V, s, app, said, frame }) => {
    assert.equal(await V.enter(), true); assert.equal(V.on, true);
    const error = console.error; console.error = () => {};
    try {
      let bad = true; app.step = () => { if (bad) throw new Error('panne'); };
      for (let i = 0; i < 5; i++) frame(100 + i * 14);
      bad = false; frame(200); assert.equal(V.on, true, 'la course reprend');
      bad = true; for (let i = 0; i < 100 && s.q.length && V.on; i++) frame(300 + i * 14);
      assert.equal(V.on, false); assert.equal(s.ended, 1); assert.match(said.join(), /panne/);
    } finally { console.error = error; }
  });
});

test('casque : la passe unique, jamais essayée sur un vrai casque, ne sert que sur demande (mv=1)', async () => {
  const { LiteEngine } = await imp('lite.js'), had = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const asked = (search) => { Object.defineProperty(globalThis, 'location', { configurable: true, value: { search } }); let n = 0; LiteEngine.prototype._startMultiview.call({ gl: { getExtension() { n++; return null; } } }); return n > 0; };
  try { assert.equal(asked('?pyr&vr=1'), false); assert.equal(asked('?mv=0'), false); assert.equal(asked('?mv=1'), true); } finally { if (had) Object.defineProperty(globalThis, 'location', had); else delete globalThis.location; }
});

test('casque : après une carte graphique reprise au passage en VR, la vue se recharge une seule fois, prête pour le casque', async () => {
  const { againUrl } = await imp('vr.js');
  const u = new URL(againUrl('https://x.fr/monde/index.html?pyr')); assert.equal(u.searchParams.get('vr'), '1'); assert.equal(u.searchParams.get('casque'), '1'); assert.ok(u.searchParams.has('pyr'));
  assert.equal(againUrl(u.href), null);
});

test('casque : pas de mesure de temps de la carte graphique au casque, ni de relecture de celles en cours (blocage connu du navigateur du Quest)', async () => {
  const { LiteEngine } = await imp('lite.js'), { DynamicResolution } = await imp('post/dynres.js');
  let asked = 0; const D = new DynamicResolution({ getExtension: () => ({}), createQuery: () => ({}), beginQuery() {}, endQuery() {}, getQueryParameter: () => { asked++; return false; } });
  D.begin();
  const E = Object.assign(Object.create(LiteEngine.prototype), { stereo: null, dynres: D, Q: { fps: 45, msaa: 2 }, finalMat: { uniforms: { uFast: {}, uVig: {} } }, _applyScale() {}, _startMultiview() {}, resize() {}, rtScene: { samples: 2, dispose() { this.freed = true; } }, renderer: { setRenderTarget() {} } });
  E.setStereo({ w: 10, h: 10, px: 100, rate: 72, view: {} });
  assert.equal(D.blind, true); assert.equal(D.cur, null); D.update(0.014); assert.equal(asked, 0); assert.equal(E.rtScene.samples, 2);
  E.setStereo(null); assert.equal(D.blind, false);
  E.setStereo({ w: 10, h: 10, px: 100, rate: 72, view: {}, safe: true }); assert.equal(E.rtScene.samples, 0); assert.ok(E.rtScene.freed);
  E.setStereo(null); assert.equal(E.rtScene.samples, 2, 'l\'antialiasage revient à l\'écran');
});

test('casque : le journal dit jusqu\'où le passage en VR est allé ; après un essai qui n\'a rien montré, le suivant est en mode prudent', async () => {
  const { needSafe, journalText } = await imp('vr-journal.js');
  assert.equal(needSafe(null), false);
  assert.equal(needSafe({ steps: [['demande', 0]], drawn: 0 }), false, 'refusé par le joueur : rien n\'a été dessiné');
  assert.equal(needSafe({ steps: [['première image', 0]], frames: 3, drawn: 1 }), true);
  assert.equal(needSafe({ frames: 400, drawn: 300, ok: true }), false);
  assert.equal(needSafe({ frames: 400, drawn: 300, ok: true, safe: true }), true, 'le mode prudent qui marche est gardé');
  assert.match(journalText({ steps: [['demande', 0], ['session', 1200]], frames: 3, drawn: 1, err: 'panne' }), /session.*1,2 s[\s\S]*panne/);
  await headset({}, async ({ V, s, frame }) => { await V.enter(); frame(100); assert.equal(V.log.data.frames, 1); assert.ok(s.q.length); V.exit(); assert.ok(V.log.data.steps.some(([n]) => n === 'fin')); });
});

test('casque : le tampon est demandé avec alpha ; refusé, le suivant est essayé ; tous refusés, on ressort avec la raison', async () => {
  const { LAYERS } = await imp('vr.js');
  for (const o of LAYERS) assert.notEqual(o.alpha, false);
  for (const good of [0, 1, 9]) await headset({}, async ({ V, s, app, said, frame }) => {
    let made = -1, bound = null; const L = globalThis.XRWebGLLayer;
    globalThis.XRWebGLLayer = class extends L { constructor(a, b, o) { super(); this.framebuffer = { n: ++made }; assert.equal(o, LAYERS[made]); } };
    app.engine.renderer.resetState = () => {};
    Object.assign(app.engine.gl, { FRAMEBUFFER_COMPLETE: 1, getError: () => 0, bindFramebuffer(t, f) { bound = f; }, checkFramebufferStatus: () => (bound.n === good ? 1 : 2), disable() {}, colorMask() {}, clearColor() {}, clear() {}, readPixels: (a, b, c, d, e, f, px) => { px[2] = bound.n === good ? 133 : 0; } });
    await V.enter(); for (let i = 0; i < 6 && s.q.length && V.on; i++) frame(100 + i * 14);
    if (good < LAYERS.length) { assert.equal(V.on, true); assert.equal(V.layerN, good); assert.equal(V.sure, true); } else { assert.equal(V.on, false); assert.match(said.join(), /refuse l'image/); }
  });
});

test('casque : une cadence un peu sous celle du casque garde toute la netteté ; seule une vraie lenteur la baisse, et jamais beaucoup', async () => {
  const { LiteEngine } = await imp('lite.js'), { DynamicResolution } = await imp('post/dynres.js');
  const D = Object.assign(Object.create(DynamicResolution.prototype), { end() {}, gov: {} });
  const E = Object.assign(Object.create(LiteEngine.prototype), { stereo: null, dynres: D, Q: { fps: 45, msaa: 2 }, finalMat: { uniforms: { uFast: {}, uVig: {} } }, _applyScale() {}, _startMultiview() {}, rtScene: { samples: 2, dispose() {} } });
  // images par seconde que le casque tient, selon la résolution → résolution au bout de deux minutes
  const ride = (fps) => { E.stereo = null; E.setStereo({ w: 10, h: 10, px: 100, rate: 72, view: {} }); let s = 1, low = 1; for (let t = 0; t < 120;) { const ms = 1000 / fps(s), n = D.gov.update(ms, ms / 1000, true); t += ms / 1000; if (n) { s = n; low = Math.min(low, s); } } return low; };
  for (const fps of [72, 65, 55, 48]) assert.equal(ride(() => fps), 1, `${fps} images par seconde`);      // relevé sur un Quest 3 : 55 à 65
  assert.ok(ride((s) => 36 / s) < 1, 'trop lent : la résolution aide');
  assert.ok(ride(() => 20) >= 0.77, 'jamais floue');
});

test('casque : l\'aide des commandes tient en quatre lignes, et la commande du moment s\'écrit sur le compteur', async () => {
  const { VRView } = await imp('vr.js');
  const wrote = [], ctx = { clearRect() {}, beginPath() {}, roundRect() {}, fill() {}, fillText: (t) => wrote.push(t), measureText: (t) => ({ width: t.length * 10 }) };
  const V = Object.create(VRView.prototype); V.app = { driver: { vrPad() {} } };
  V.panel = { ctx, canvas: { width: 1024, height: 320 }, map: {}, mesh: {} }; V.dash = { ctx, canvas: { width: 768, height: 384 }, map: {} };
  V.toast('Dans la course', V.manual());
  assert.equal(wrote.length, 5); for (const k of [/Stick gauche : tourner/, /Gâchette droite : puissance/, /B maintenu : dans la roue/, /A à répétition : sprint/]) assert.ok(wrote.some((t) => k.test(t)));
  const D = { v: 10, P: 200, w: 1, grade: 0, left: 5000, time: '0:10', rank: 1, total: 2 };
  wrote.length = 0; V._draw(Object.assign({ note: 'Consigne 250 W' }, D)); assert.ok(wrote.includes('Consigne 250 W'));
});
