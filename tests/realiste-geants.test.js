/* author : Hugo Joudrier-Faure */
/* Dinosaures de Virtual Ride 3D Réaliste (js/fauna-legends.js) : ils bougent sans arrêt, font leur numéro quand la course passe, et ne touchent jamais un coureur. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const imp = (f) => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', f)).href);
const seq = (a) => () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
const EDGE = 3.5;

/** Une course de n coureurs à v m/s passe devant le groupe placé à 1000 m. each(m, race) à chaque image. */
async function pass(kind, o, each) {
  const { SPECIES } = await imp('fauna-rules.js'), { pack, roam } = await imp('fauna-legends.js'), S = SPECIES[kind], r = seq(o.seed || 7), dt = 1 / 30;
  const L = pack({ kind, n: S.n[1], s: 1000, lat: (o.side || 1) * (EDGE + S.clear + 6), seed: 3 }, S, r), v = o.v || 11, riders = Array.from({ length: o.n || 1 }, (_, i) => ({ s: (o.from || 700) - 1.7 * i, v }));
  const env = { half: () => EDGE, free: o.free || (() => true) }, race = { s: 0, v, riders }, acts = [];
  for (let t = 0; t < (o.T || 60); t += dt) {
    for (const q of riders) q.s += v * dt; race.s = riders[0].s;
    for (const m of L) { roam(m, S, dt, race, env, r); if (m.call) { acts.push(m.call); m.call = ''; } if (m.thud) { acts.push('choc'); m.thud = 0; } each(m, race, t, dt); }
  }
  return acts;
}

test('dinosaures : plus de quatorze mètres pour le tyrannosaure, plus de vingt-cinq pour le diplodocus', async () => {
  const { faunaGeometry } = await imp('fauna-shapes.js');
  for (const [kind, len] of [['trex', 14], ['diplo', 25]]) { const g = faunaGeometry(kind, true); g.computeBoundingBox(); assert.ok(g.boundingBox.max.z - g.boundingBox.min.z > len, kind); }
});

test('dinosaures : jamais figés, même sans course ; ni saut, ni demi-tour sur place', async () => {
  for (const kind of ['trex', 'diplo']) {
    const L = new Map(); let run = 0, worst = 0;
    await pass(kind, { from: -9000, v: 0.001, T: 150 }, (m, race, t, dt) => {
      const w = L.get(m); if (w) {
        assert.ok(Math.hypot(m.s - w.s, m.lat - w.lat) < 0.6 && Math.abs(m.a - w.a) < 0.06, kind + ' : sans saut'); run = m.v > 0.3 ? 0 : run + dt; if (!m.i) worst = Math.max(worst, run);
      }
      L.set(m, { s: m.s, lat: m.lat, a: m.a }); assert.ok([m.s, m.lat, m.a, m.v, m.head, m.gait, m.phase, ...m.pose].every(Number.isFinite));
      assert.ok(m.lat > EDGE + 4 && m.lat < 60 && Math.abs(m.s - 1000) < 90, `il reste chez lui : ${m.s.toFixed(0)} ${m.lat.toFixed(0)}`);
    });
    assert.ok(worst < 8, kind + ' immobile ' + worst.toFixed(1) + ' s');
  }
});

test('tyrannosaure : il rugit, traverse devant la course ou court à côté d\'elle ; il ne touche personne, et sa queue non plus', async () => {
  const seen = new Set(); let beside = 0;
  for (let seed = 1; seed <= 16; seed++) for (const [v, n] of [[4, 1], [11, 1], [11, 40], [18, 12]]) for (const side of [-1, 1]) {
    let w = null, still = 0, on = 0;
    const acts = await pass('trex', { seed: seed * 97, v, n, side, T: 460 / v + 25 }, (m, race, t, dt) => {
      // devant la course qui approche, il bouge ou il rugit : jamais planté là
      const far = m.s - race.s; on = far < 190 && far > -20 && m.v < 0.4 ? on + dt : 0; still = Math.max(still, on);
      const tail = 9 * m.size, ds = -Math.cos(m.a) * tail, dl = Math.sin(m.a) * tail;
      for (const q of race.riders) {
        const g = m.s - q.s; if (Math.abs(g) < 6) { assert.ok(m.lat > EDGE + 3, `à ${m.lat.toFixed(1)} m d'un coureur (${m.state}, ${v} m/s)`); beside += dt / n; }
        if (Math.abs(g + ds) < 1.5) assert.ok(m.lat + dl > EDGE, 'la queue sur la route : ' + m.state);
      }
      if (w) assert.ok(Math.hypot(m.s - w.s, m.side * m.lat - w.y) < 14.5 * dt + 0.05, 'vitesse'); w = { s: m.s, y: m.side * m.lat };
    });
    assert.ok(still < 4.2, `immobile ${still.toFixed(1)} s devant la course (${v} m/s)`);
    acts.forEach((a) => seen.add(a)); assert.ok(acts.includes('rugit') && acts.length >= 2, `${v} m/s : ${acts}`);
  }
  assert.deepEqual([...seen].sort(), ['course', 'rugit', 'traverse']); assert.ok(beside > 60, 'il accompagne la course : ' + beside.toFixed(0));
});

test('tyrannosaure : bloqué par une forêt, il s\'arrête, rugit et repart', async () => {
  const acts = await pass('trex', { seed: 5, T: 90, free: (s, lat) => s < 1030 && s > 940 && Math.abs(lat) < 60 }, (m) => assert.ok(m.s < 1031));
  assert.ok(acts.length >= 2);
});

test('diplodocus : le cou passe au-dessus de la route quand la course arrive, un autre se cabre et retombe', async () => {
  const { GIANTS } = await imp('fauna-legends.js'); let arch = 0, rear = 0, whip = 0;
  const acts = await pass('diplo', { T: 60 }, (m, race) => {
    assert.ok(m.lat > EDGE + 4.4, 'le corps reste au bord'); assert.ok(m.pose[3] > -0.2 && m.pose[3] < 0.56);
    // la tête : pivot du cou, puis cou penché de m.head
    const [y, z] = [4.3 * 1.6, 3.25 * 1.6], c = Math.cos(m.head), s = Math.sin(m.head), up = 3.9 * 1.6 + y * c - z * s, out = m.lat - Math.sin(m.a) * (1.7 * 1.6 + y * s + z * c);
    if (out < EDGE) { assert.ok(up * m.size > 6, 'assez haut pour passer dessous : ' + up); if (m.state === 'arche' && Math.abs(m.s - race.s) < 6) arch++; }
    if (m.state === 'cabre') rear = Math.max(rear, m.pose[3]); if (m.state === 'fouet') whip = Math.max(whip, Math.abs(m.pose[2]));
  });
  assert.ok(arch > 5, 'la course passe sous le cou'); assert.ok(rear > 0.45 && whip > 0.03); assert.ok(acts.includes('appel') && acts.includes('choc')); assert.ok(GIANTS.diplo.r > 0);
});

test('dinosaures : chaque numéro a ses commentaires', async () => {
  const { SCENES, ready } = await imp('commentary-lines.js'); await ready;
  for (const k of ['trex', 'trex.traverse', 'trex.course', 'diplo']) assert.ok(SCENES['legende.' + k].length > 2, k);
  const { Commentary } = await imp('commentary.js'), T = Object.create(Commentary.prototype); T.mx = { ctx: { currentTime: 3 } };
  T.creature('trex', 'course'); assert.equal(T.legend, 'trex.course'); T.creature('trex', 'rugit'); assert.equal(T.legend, 'trex'); T.creature('diplo', 'appel'); assert.equal(T.legend, 'diplo');
});
