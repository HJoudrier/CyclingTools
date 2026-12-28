/* author : Hugo Joudrier-Faure */
/* La caméra réglée à la main (monde/js/camera-hand.js), ses gestes, et le bouton de la caméra dans les deux HUD (Commun/js/jeu/cam-menu.js). */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
require('node:module').register('./three-loader.mjs', pathToFileURL(__filename));
const ROOT = path.join(__dirname, '..'), JS = path.join(ROOT, 'VirtualRide3DRealiste/monde/js');
const imp = (f) => import(pathToFileURL(path.join(JS, f)).href), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
require(path.join(ROOT, 'Commun/js/engine/velodrome.js'));
require(path.join(ROOT, 'Commun/js/jeu/cam-menu.js'));

/** Un réalisateur et ce qu'il montre : route droite et plate, ou piste. */
async function rig(track) {
  const T = await import('three'), { PhotoCamera } = await imp('post/photo.js');
  const engine = { camera: new T.PerspectiveCamera(55, 16 / 9, 0.2, 3e4), photo: new PhotoCamera(), cut: false };
  let D, at;
  if (track) {
    const V = globalThis.PYR.velodrome;
    D = new (await imp('velodrome-camera.js')).TrackDirector(engine, { riders: { list: [] } });
    at = (f) => { const h = 0.3, q = V.at(f.s, h, {}); return new T.Vector3(q.x, q.y + 0.9, q.z); };
  } else {
    const p = { sample: (s, o) => Object.assign(o || {}, { x: 0, y: 0, z: -s, tx: 0, tz: -1, rx: 1, rz: 0, grade: 0, curv: 0, i: 0 }) };
    D = new (await imp('cameras.js')).Director(engine, { path: p, terrain: { heightAt: () => 0, levels: [] }, halfAt: () => 3, atmo: { lightDir: new T.Vector3(0.5, 0.6, 0.6).normalize() } });
    at = (f) => new T.Vector3(0, 1, -f.s);
  }
  const f = { s: 100, lat: track ? globalThis.PYR.velodrome.offset(100, 0.3) : 0, v: 0, lean: 0, head: 1.5 }, cam = engine.camera;
  const run = (n = 90, dt = 1 / 60) => { for (let i = 0; i < n; i++) { f.s += f.v * dt; if (track) f.lat = globalThis.PYR.velodrome.offset(f.s, 0.3); D.update(dt, f); } cam.updateMatrixWorld(); const r = at(f), o = cam.position.clone().sub(r); return { d: o.length(), az: Math.atan2(o.x, o.z), y: o.y, ndc: r.project(cam), fov: cam.fov, pos: cam.position.clone() }; };
  return { D, f, run, engine, cam };
}

test('un doigt tourne autour du coureur, deux doigts règlent la distance ; il reste dans l\'image', async () => {
  for (const track of [false, true]) {
    const { D, run } = await rig(track);
    for (const id of track ? ['chase', 'tv', 'cable'] : ['chase', 'tv', 'heli', 'drone']) {
      D.set(id); D.hand.reset(); const a = run(240);
      D.hand.drag(200, 0, 800, 400); const b = run();
      const turn = Math.atan2(Math.sin(b.az - a.az), Math.cos(b.az - a.az));
      assert.ok(turn < -0.5 && turn > -1.4, `${id} : l'image suit le doigt (${turn.toFixed(2)})`);
      assert.ok(Math.abs(b.ndc.x) < 0.6 && Math.abs(b.ndc.y) < 0.6 && b.ndc.z < 1, `${id} : coureur dans l'image`);
      D.hand.drag(0, 100, 800, 400); const up = run(); assert.ok(up.y > b.y, `${id} : glisser vers le bas fait monter`);
      D.hand.pinch(1.6); const near = run(); assert.ok(near.d < up.d * 0.85, `${id} : doigts écartés, plus près (${up.d.toFixed(1)} → ${near.d.toFixed(1)})`);
      for (let i = 0; i < 9; i++) D.hand.pinch(2); assert.ok(run().d > 0.9, `${id} : jamais dans le coureur`);
      assert.ok(D.hand.moved);
      D.hand.reset(); const z = run(); assert.ok(Math.abs(z.d - a.d) < a.d * 0.25 + 0.3 && !D.hand.moved, `${id} : recentré`);
    }
  }
});

test('caméra posée et vue cycliste : l\'objectif tourne et zoome, sans changer de place', async () => {
  for (const [track, id] of [[true, 'stands'], [true, 'infield'], [true, 'rider'], [false, 'rider']]) {
    const { D, run, cam } = await rig(track), T = await import('three');
    D.set(id); const a = run(), d0 = cam.getWorldDirection(new T.Vector3());
    D.hand.drag(120, 0, 800, 400); D.hand.pinch(1.5); const b = run(), d1 = cam.getWorldDirection(new T.Vector3());
    assert.ok(a.pos.distanceTo(b.pos) < 0.05, id + ' : même place');
    assert.ok(d0.x * d1.z - d0.z * d1.x < -0.02, id + ' : glisser à droite montre la gauche');
    assert.ok(b.fov < a.fov * 0.85, id + ' : zoom');
  }
});

test('verrou, réglage gardé par caméra et d\'une course à l\'autre, oublié pour les plans de passage', async () => {
  const { D, run, engine } = await rig(false); let kept = null;
  assert.equal(D.hand.keep({ read: () => null, write: (m) => { kept = JSON.parse(JSON.stringify(m)); } }), '');
  const a = run(); D.hand.drag(100, 30, 800, 400); D.hand.save(D.id); const b = run();
  D.hand.locked = true; D.hand.drag(300, 0, 800, 400); D.hand.pinch(3);
  assert.ok(run().pos.distanceTo(b.pos) < 0.05, 'verrouillé : les gestes sont sans effet');
  D.hand.save(); assert.equal(kept.lock, true); assert.equal(kept.cam, 'chase'); assert.ok(kept.views.chase.yaw < 0);
  D.set('drone'); run(); assert.ok(!D.hand.moved); D.set('chase'); assert.ok(run().pos.distanceTo(b.pos) < 0.3, 'le réglage revient avec sa caméra');
  const two = await rig(false); assert.equal(two.D.hand.keep({ read: () => kept, write() {} }), 'chase'); assert.ok(two.run().pos.distanceTo(b.pos) < 0.3);
  // arrivée : réglable, oublié à la coupe ; choisir une caméra rend la main
  D.hand.locked = false; D.play('face'); run(2); D.hand.drag(50, 0, 800, 400); run(2); assert.ok(D.hand.moved); D.play(null); run(); assert.equal(D.hand.key, 'chase'); assert.equal(D.hand.views.scene, undefined);
  D.play('face'); D.set('drone'); assert.equal(D.mode, 'drone'); D.play('face'); assert.equal(D.mode, 'drone', 'la course ne la reprend pas');
  // sans réglage, le plan d'origine est inchangé
  D.play(null); D.set('chase'); D.hand.reset(); assert.ok(Math.abs(run(400).d - a.d) < 0.3);
  assert.ok(engine.photo.focal > 10);
});

test('piste : la caméra réglée ne traverse ni les planches, ni le public, ni le toit', async () => {
  const { D, f, run } = await rig(true), V = globalThis.PYR.velodrome, { rimAt } = await imp('velodrome-hall.js');
  D.set('chase'); run();
  for (let s = 0; s < 250; s += 10) for (let k = 0; k < 8; k++) for (const [pitch, zoom] of [[-9, 1], [-9, 9], [0.2, 9], [9, 9]]) {
    f.s = s; D.hand.views.chase = { yaw: k * Math.PI / 4, pitch, zoom }; D._cut(); const c = run(1).pos;
    let best = 1e9, q; for (let i = 0; i < 1000; i++) { const p = V.at(i / 4, V.BLACK, {}), d = Math.hypot(c.x - p.x, c.z - p.z); if (d < best) { best = d; q = p; q.s = i / 4; } }
    const lat = (c.x - q.x) * q.rx + (c.z - q.z) * q.rz, h = lat / Math.cos(q.bank) + V.BLACK, floor = h < 0 ? 0 : h < 7 ? h * Math.sin(q.bank) : rimAt(q.s);
    assert.ok(c.y > floor + 0.25 && c.y < 14, `s ${s}, angle ${k} : ${c.y.toFixed(2)} m au-dessus de ${floor.toFixed(2)}`);
  }
});

test('gestes : un simple toucher ne fait rien, un doigt tourne, deux doigts pincent', async () => {
  const { gestures } = await imp('camera-hand.js'), on = {}, log = [];
  const el = { style: {}, clientWidth: 800, clientHeight: 400, setPointerCapture() {}, addEventListener: (t, f) => { on[t] = f; } };
  gestures(el, { drag: (x, y) => log.push(['drag', x, y]), pinch: (k) => log.push(['pinch', k]), end: () => log.push(['end']) });
  const e = (id, x, y) => ({ pointerId: id, clientX: x, clientY: y, button: 0 });
  on.pointerdown(e(1, 100, 100)); on.pointermove(e(1, 103, 101)); on.pointerup(e(1, 103, 101)); assert.deepEqual(log, []);
  on.pointerdown(e(1, 100, 100)); on.pointermove(e(1, 120, 100)); on.pointerup(e(1, 120, 100)); on.lostpointercapture(e(1, 120, 100)); assert.deepEqual(log, [['drag', 20, 0], ['end']]);
  log.length = 0; on.pointerdown(e(1, 100, 100)); on.pointerdown(e(2, 200, 100)); on.pointermove(e(2, 300, 100));
  assert.deepEqual(log.find((x) => x[0] === 'pinch'), ['pinch', 2]);
  on.pointerup(e(2, 300, 100)); log.length = 0; on.pointermove(e(1, 101, 100)); on.pointerup(e(1, 101, 100)); assert.equal(log.at(-1)[0], 'end');
});

test('toucher la vue ne change plus de caméra ; le bouton est dans les deux HUD', () => {
  const b = read('VirtualRide3DRealiste/monde/js/bridge.js'), start = b.slice(b.indexOf('  start() {'), b.indexOf('  wakeSound()'));
  assert.doesNotMatch(start, /app\.camera/); assert.match(start, /type: 'touch'/);
  for (const f of ['hud3d', 'hud-piste']) { const t = read(`Commun/js/jeu/${f}.js`); assert.match(t, /camMenu\.button/); assert.match(t, /E\.cam, E\.menuBtn\)/); assert.doesNotMatch(t, /clic dans la vue/); }
  const c = globalThis.PYR.camMenu.read({ cams: [{ id: 'chase', name: 'Poursuite' }, null, { id: 3 }], camId: 'chase', camLock: true });
  assert.deepEqual(c, { list: [{ id: 'chase', name: 'Poursuite' }], id: 'chase', locked: true, moved: false });
});
