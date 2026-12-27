/* author : Hugo Joudrier-Faure */
/* Tests de l'image finale et des caméras de Virtual Ride 3D Réaliste : caméra physique (focale, cercle de confusion, sensibilité), gigue
 * de l'accumulation temporelle, étalonnage selon l'heure et le temps, balance des blancs, résolution dynamique, ressorts et secousses. */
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

test('caméra physique : focale, profondeur de champ, EV100', async () => {
  const { PhotoCamera, fovOf, focalOf, ev100 } = await imp('post/photo.js');
  near(focalOf(fovOf(50)), 50, 1e-9);
  const p = new PhotoCamera();
  Object.assign(p, { focal: 100, aperture: 2.8, focus: 30 });
  near(p.coc(30), 0, 1e-12, 'net à la mise au point');
  assert.ok(p.coc(1e9) > 0 && p.coc(5) < 0, 'fond positif, avant-plan négatif');
  const far = p.coc(1e9);
  p.aperture = 5.6; near(p.coc(1e9), far / 2, 1e-9, 'deux diaphragmes ferment le flou de moitié');
  Object.assign(p, { focal: 22, aperture: 5.6, focus: 4.5 });
  assert.ok(p.coc(1e9) * 1080 < 1.2, 'la poursuite reste nette partout');
  // plein soleil : gris moyen de la scène vers 15-16 EV (règle du f/16)
  const ev = ev100(7.5 * 0.18 / Math.PI);
  near(ev, 15.5, 0.6);
  p.aperture = 16; p.shutter = 1 / 100; near(Math.log2(p.iso(15) / 100), Math.log2(256 * 100 / 32768), 1e-9);
});

test('accumulation temporelle : gigue de Halton centrée et bien répartie', async () => {
  const { halton, jitterLength } = await imp('post/temporal.js');
  assert.equal(jitterLength(1), 8);
  assert.ok(jitterLength(1.5) >= 18);
  const n = 16, seen = new Set();
  let mx = 0, my = 0;
  for (let i = 1; i <= n; i++) { const x = halton(i, 2), y = halton(i, 3); assert.ok(x > 0 && x < 1 && y > 0 && y < 1); mx += x; my += y; seen.add(Math.floor(x * 4) + ',' + Math.floor(y * 4)); }
  near(mx / n, 0.5, 0.06); near(my / n, 0.5, 0.06);
  assert.ok(seen.size >= 13, 'presque toutes les cases d\'une grille 4 × 4');
});

test('étalonnage : les ambiances se partagent l\'image sans rupture', async () => {
  const { gradeWeights, GRADES, whiteBalance } = await imp('post/grade.js');
  const base = { sunY: 0.7, am: true, cover: 0.1, rain: 0, snow: 0 };
  const top = (c) => Object.entries(gradeWeights(Object.assign({}, base, c))).sort((a, b) => b[1] - a[1])[0][0];
  assert.equal(top({}), 'midi');
  assert.equal(top({ sunY: 0.06 }), 'matin');
  assert.equal(top({ sunY: 0.06, am: false }), 'soir');
  assert.equal(top({ sunY: -0.4 }), 'nuit');
  assert.equal(top({ cover: 0.97, rain: 0.6 }), 'pluie');
  assert.equal(top({ cover: 0.97, snow: 1 }), 'neige');
  assert.equal(top({ cover: 1, storm: 1, rain: 0.9 }), 'orage');
  assert.ok(GRADES.orage.ev < GRADES.pluie.ev - 0.5, 'l\'orage reste menaçant : l\'exposition automatique ne le rattrape pas');
  let prev = null;
  for (let y = -0.5; y <= 1; y += 0.005) {
    const w = gradeWeights(Object.assign({}, base, { sunY: y, cover: 0.6 }));
    near(Object.keys(GRADES).reduce((s, k) => s + w[k], 0), 1, 1e-9);
    for (const k in GRADES) { assert.ok(w[k] >= -1e-12, k); if (prev) near(w[k], prev[k], 0.06, k); }
    prev = Object.assign({}, w);
  }
  // 6 504 K : neutre ; au-dessus, plus chaud ; la luminance du blanc bouge peu
  const white = (T) => { const e = whiteBalance(T).elements; return [e[0] + e[3] + e[6], e[1] + e[4] + e[7], e[2] + e[5] + e[8]]; };
  white(6504).forEach((x) => near(x, 1, 0.003));
  const [r, , b] = white(8000);
  assert.ok(r > 1.04 && b < 0.92, 'balance à 8 000 K : image réchauffée');
});

test('résolution dynamique : descend vite, se stabilise, ne fait pas le yoyo', async () => {
  const { ScaleGovernor } = await imp('post/dynres.js');
  // carte graphique simulée : une part fixe et une part au nombre de pixels
  const run = (full, vsync, seconds) => {
    const g = new ScaleGovernor(); let s = 1, moves = 0;
    for (let t = 0; t < seconds * 60; t++) { let ms = full * (0.25 + 0.75 * s * s); if (vsync) ms = Math.ceil(ms / 16.667 - 1e-6) * 16.667; const n = g.update(ms, 1 / 60, vsync); if (n) { s = n; moves++; } }
    return { s, moves, ms: full * (0.25 + 0.75 * s * s) };
  };
  assert.deepEqual(run(9, false, 20), { s: 1, moves: 0, ms: 9 });
  const heavy = run(26, false, 60);
  assert.ok(heavy.ms < 16.7 && heavy.moves <= 4, JSON.stringify(heavy));
  const v = run(26, true, 120);
  assert.ok(v.moves < 16, 'sans mesure : quelques essais de remontée, de plus en plus rares (' + v.moves + ')');
});

test('résolution dynamique : couper puis remettre l\'option repart de zéro et descend de nouveau', async () => {
  const { ScaleGovernor, SCALES } = await imp('post/dynres.js');
  const { Engine } = await imp('engine.js');
  const applied = [], E = { autoScale: true, scale: 1, dynres: { gov: new ScaleGovernor(1000 / 30, 0.59) }, _applyScale() { applied.push(this.scale); } };
  // téléphone à 16 images par seconde en pleine résolution, sans mesure de la carte graphique
  const ride = (seconds) => { for (let t = 0; t < seconds;) { const ms = 62 * (0.3 + 0.7 * E.scale * E.scale), n = E.autoScale && E.dynres.gov.update(ms, ms / 1000, true); t += ms / 1000; if (n) E.scale = n; } };
  ride(20);
  const low = E.scale;
  assert.ok(low < 0.8 && low >= 0.59, 'descend sans passer sous le plancher : ' + low);
  Engine.prototype.setAutoScale.call(E, false);
  assert.equal(E.scale, 1); ride(5); assert.equal(E.scale, 1, 'option coupée : pleine résolution');
  Engine.prototype.setAutoScale.call(E, true);
  ride(20);
  assert.equal(E.scale, low, 'option remise : redescend');
  assert.deepEqual(applied, [1, 1]);
  assert.equal(new ScaleGovernor(16).last, SCALES.length - 1);
});

test('résolution dynamique sans mesure : presque aucun changement visible en dix minutes', async () => {
  const { ScaleGovernor } = await imp('post/dynres.js');
  const g = new ScaleGovernor(1000 / 30, 0.59); let s = 1, moves = 0;
  // la cadence de l'écran (60 Hz) arrondit la durée de l'image
  for (let t = 0; t < 600;) { const ms = Math.ceil(62 * (0.3 + 0.7 * s * s) / 16.667 - 1e-6) * 16.667, n = g.update(ms, ms / 1000, true); t += ms / 1000; if (n) { s = n; moves++; } }
  assert.ok(moves <= 12, moves + ' changements');
});

test('résolution dynamique : renonce à baisser quand les pixels ne sont pas en cause', async () => {
  const { ScaleGovernor } = await imp('post/dynres.js');
  const run = (cost) => { const g = new ScaleGovernor(1000 / 30, 0.59); let s = 1, full = 0, moves = 0; for (let t = 0; t < 120;) { const ms = cost(s), n = g.update(ms, ms / 1000, true); t += ms / 1000; if (n) { s = n; moves++; } if (s === 1) full += ms / 1000; } return { s, full, moves }; };
  const stuck = run((s) => 50 + 6 * s * s);
  assert.ok(stuck.full > 110 && stuck.moves <= 3, 'image nette gardée : ' + JSON.stringify(stuck));
  const helps = run((s) => 34 + 30 * s * s);
  assert.equal(helps.s, 0.59, 'baisse gardée quand elle fait gagner du temps');
});

test('textures : une couche perdue par la carte graphique se reconnaît', async () => {
  const { layerLost } = await imp('textures.js');
  assert.equal(layerLost([76, 76, 74, 144], [127, 128, 219, 255]), false, 'enrobé neuf');
  assert.equal(layerLost([67, 59, 42, 105], [127, 128, 228, 251]), false, 'sous-bois, la matière la plus sombre');
  assert.equal(layerLost([0, 0, 0, 144], [127, 128, 219, 255]), true, 'couleur nulle (Adreno 643)');
  assert.equal(layerLost([76, 76, 74, 144], [127, 128, 219, 0]), true, 'occlusion nulle');
  assert.equal(layerLost([0, 0, 0, 0], [0, 0, 0, 0]), true);
});

test('profondeur de champ : le disque prend la forme du diaphragme', async () => {
  const { apertureKernel } = await imp('post/dof.js');
  const k = apertureKernel(3, 1);
  assert.equal(k.length, 42);
  for (const [x, y, r] of k) near(Math.hypot(x, y), r, 1e-9);
  const oct = apertureKernel(3, 0);
  assert.ok(oct.every(([x, y, r]) => Math.hypot(x, y) <= r + 1e-9 && Math.hypot(x, y) >= r * Math.cos(Math.PI / 8) - 1e-9));
  near(k.reduce((s, p) => s + p[0], 0), 0, 1e-9);
});

test('ressort critique : rejoint sa cible sans la dépasser, quel que soit le pas', async () => {
  const { Spring, noise1, Trauma } = await imp('camkit.js');
  const run = (n) => { const s = new Spring(0); let max = 0; for (let i = 0; i < n; i++) max = Math.max(max, s.step(1, 4, 1 / n)); assert.ok(max <= 1); return s.x; };
  near(run(30), run(240), 1e-9, 'même place à 30 et 240 images par seconde');
  let d = 0;
  for (let t = 0; t < 50; t += 0.01) { const a = noise1(t, 3); assert.ok(Math.abs(a) <= 1); d = Math.max(d, Math.abs(noise1(t + 0.01, 3) - a)); }
  assert.ok(d < 0.05, 'bruit lisse');
  const T = new Trauma(); T.add(0.6); T.add(0.9);
  let v = 1; for (let i = 0; i < 60; i++) { const x = T.step(1 / 60); assert.ok(x <= v); v = x; }
  assert.equal(v, 0, 'éteint en moins d\'une seconde');
});

test('caméras : interface, coupes signalées au moteur, coureur dans le champ', async () => {
  const THREE = await import('three');
  const { Director, CAMERAS } = await imp('cameras.js');
  const { PhotoCamera } = await imp('post/photo.js');
  assert.deepEqual(CAMERAS.map((c) => c.id), ['chase', 'tv', 'heli', 'rider', 'roadside', 'drone', 'auto']);
  const engine = { camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.2, 30000), photo: new PhotoCamera(), cut: false };
  const R = 80;   // un grand virage à droite, à plat
  const path = { sample: (s, o) => { const a = s / R; return Object.assign(o || {}, { x: R - R * Math.cos(a), y: 0, z: -R * Math.sin(a), tx: Math.sin(a), tz: -Math.cos(a), rx: Math.cos(a), rz: Math.sin(a), grade: 0, curv: 1 / R, i: 0 }); } };
  const world = { path, terrain: { heightAt: () => 0, levels: [] }, halfAt: () => 3, atmo: { lightDir: new THREE.Vector3(0.5, 0.6, 0.6).normalize() } };
  for (const c of CAMERAS) {
    const D = new Director(engine, world);
    D.set(c.id);
    assert.equal(D.name(), c.name);
    engine.cut = false;
    const f = { s: 40, lat: 0.5, v: 10, lean: 0.1, head: 1.55 };
    let mode, prev = null, cuts = 0, jump = 0;
    for (let i = 0; i < 240; i++) {
      f.s += f.v / 60;
      if (i === 120) D.impulse(0.5);
      mode = D.update(1 / 60, f);
      const cut = engine.cut; engine.cut = false;
      if (cut) cuts++;
      else if (prev) jump = Math.max(jump, prev.distanceTo(engine.camera.position));
      prev = engine.camera.position.clone();
      if (i === 0) assert.ok(cut, c.id + ' : la première image est une coupe');
      if (mode === 'rider') continue;
      engine.camera.updateMatrixWorld();
      const q = path.sample(f.s), p = new THREE.Vector3(q.x + q.rx * f.lat, 1, q.z + q.rz * f.lat).project(engine.camera);
      assert.ok(Math.abs(p.x) < 0.75 && Math.abs(p.y) < 0.75 && p.z < 1, `${mode} : coureur hors champ (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
    }
    assert.ok(c.id === 'roadside' ? cuts <= 4 : cuts === 1, c.id + ' coupes ' + cuts);
    assert.ok(jump < 0.6, c.id + ' : à-coup de ' + jump);
    assert.ok(engine.photo.focal > 10 && engine.photo.focal < 140);
  }
});

test('caméras : en danseuse, la vue cycliste avance avec la tête, sans quitter la route des yeux', async () => {
  const THREE = await import('three'), { Director } = await imp('cameras.js'), { PhotoCamera } = await imp('post/photo.js');
  const path = { sample: (s, o) => Object.assign(o || {}, { x: 0, y: 0, z: -s, tx: 0, tz: -1, rx: 1, rz: 0, grade: 0, curv: 0, i: 0 }) };
  const view = (stand) => {
    const engine = { camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.2, 30000), photo: new PhotoCamera(), cut: false };
    const D = new Director(engine, { path, terrain: { heightAt: () => 0, levels: [] }, halfAt: () => 3, atmo: { lightDir: new THREE.Vector3(0.5, 0.6, 0.6).normalize() } }), f = { s: 40, lat: 0, v: 0, lean: 0, head: 1.55, stand };
    D.set('rider'); for (let i = 0; i < 120; i++) D.update(1 / 60, f);
    return { ahead: -engine.camera.position.z - 40, down: -Math.asin(engine.camera.getWorldDirection(new THREE.Vector3()).y) };
  };
  const seat = view(0), up = view(1);
  assert.ok(up.ahead - seat.ahead > 0.1 && up.ahead - seat.ahead < 0.2, 'avance de ' + (up.ahead - seat.ahead).toFixed(2) + ' m');
  assert.ok(up.down > seat.down && up.down - seat.down < 0.12, 'regard à peine plus bas');
});

test('caméras : sans place dégagée au bord de la route, la moto TV prend le relais, sans coupes en série', async () => {
  const THREE = await import('three');
  const { Director } = await imp('cameras.js');
  const { PhotoCamera } = await imp('post/photo.js');
  const path = { sample: (s, o) => Object.assign(o || {}, { x: 0, y: 0, z: -s, tx: 0, tz: -1, rx: 1, rz: 0, grade: 0, curv: 0, i: 0 }) };
  // un arbre tous les trois mètres, des deux côtés de la route
  const veg = []; for (let z = -400; z < 0; z += 3) for (const x of [-4.5, -7.5, 4.5, 7.5]) veg.push(x, 0, z, 1, 0, 0, 0, 0, 0, 0);
  const slot = { ready: true, data: { veg } };
  const run = (trees) => {
    const engine = { camera: new THREE.PerspectiveCamera(55, 16 / 9, 0.2, 30000), photo: new PhotoCamera(), cut: false };
    const world = { path, terrain: { heightAt: () => 0, levels: trees ? [{ size: 1000, tiles: { get: () => slot } }] : [] }, halfAt: () => (trees ? 0.5 : 3), atmo: { lightDir: new THREE.Vector3(0.5, 0.6, 0.6).normalize() } };
    const D = new Director(engine, world), f = { s: 40, lat: 0, v: 10, lean: 0, head: 1.55 };
    D.set('roadside');
    let mode, cuts = 0;
    for (let i = 0; i < 600; i++) { f.s += f.v / 60; mode = D.update(1 / 60, f); if (engine.cut) cuts++; engine.cut = false; }
    return { mode, cuts };
  };
  assert.equal(run(false).mode, 'roadside');
  const r = run(true);
  assert.equal(r.mode, 'tv');
  assert.equal(r.cuts, 1);
});

test('miroir des lacs : lac calme et proche seulement, sans saut', async () => {
  const { mirrorStrength } = await imp('mirror.js');
  assert.equal(mirrorStrength(1, 0, 50), 1);
  for (const x of [[8, 0, 50], [1, 1, 50], [1, 0, 1000]]) assert.equal(mirrorStrength(...x), 0);
  let last = 1; for (let u = 0; u < 10; u += 0.1) { const k = mirrorStrength(u, 0, 50); assert.ok(k <= last && last - k < 0.1); last = k; }
});

test('miroir des lacs : la caméra symétrique voit le reflet d\'un point là où la caméra voit ce reflet dans l\'eau', async () => {
  const { mirrorCamera } = await imp('mirror.js'), THREE = await import('three');
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 5000); cam.position.set(12, 208, -30); cam.lookAt(60, 201, 40); cam.updateMatrixWorld();
  const y = 200, m = mirrorCamera(cam, y, 0.5, new THREE.PerspectiveCamera());
  assert.ok(Math.abs(m.matrixWorld.determinant() - 1) < 1e-9, 'rotation propre : les faces gardent leur sens');
  for (const P of [[70, 230, 60], [55, 212, 30], [90, 300, 120]]) {
    const a = new THREE.Vector3(...P), e = cam.position, t = (e.y - y) / (e.y - y + a.y - y);
    const w = new THREE.Vector3(e.x + (a.x - e.x) * t, y, e.z + (a.z - e.z) * t);          // point de l'eau où le rayon se réfléchit
    const u = a.clone().project(m), v = w.clone().project(m), c = w.clone().project(cam);
    assert.ok(Math.hypot(u.x - v.x, u.y - v.y) < 1e-9, 'le point et son reflet sont sur le même rayon');
    assert.ok(Math.abs(v.x - c.x) < 1e-9 && Math.abs(v.y + c.y) < 1e-9, 'même champ, image retournée');
  }
});

test('qualité moyenne : relief des pavés seulement, tout près ; ombre de contact courte', async () => {
  const { matDefines } = await imp('mat-ground.js'), fs = require('fs');
  const [m, h] = [matDefines(0), matDefines(1)];
  assert.equal(m.POM_STONES, 1); assert.equal(h.POM_STONES, 0); assert.equal(m.POM_ROCK, '0.0');
  assert.ok(+m.POM_FAR < +h.POM_FAR && +m.POM_FAR <= 6);
  assert.match(fs.readFileSync(path.join(MONDE, 'post', 'screenlight.js'), 'utf8'), /full: 0,[^}]*contact: 6/);
});
