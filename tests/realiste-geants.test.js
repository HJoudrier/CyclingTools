/* author : Hugo Joudrier-Faure */
/* Dinosaures de Virtual Ride 3D Réaliste (js/fauna-legends.js) : ils vivent loin de la route, sur leur territoire, sans s'occuper de la course. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const imp = (f) => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', f)).href);
const seq = (a) => () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };

/** Un groupe vit T secondes autour de (0, 0). each(m, t, dt) à chaque image. */
async function live(kind, o, each) {
  const { SPECIES } = await imp('fauna-rules.js'), { pack, roam } = await imp('fauna-legends.js'), S = SPECIES[kind], r = seq(o.seed || 7), dt = 1 / 30, env = { free: o.free || (() => true) };
  const L = pack({ kind, n: S.n[1], x: 0, z: 0, seed: 3 }, S, env.free, r), acts = [];
  for (let t = 0; t < (o.T || 200); t += dt) for (const m of L) { roam(m, S, dt, env, L, r); if (m.call) { acts.push(m.call); m.call = ''; } if (m.thud) { acts.push('choc'); m.thud = 0; } each(m, t, dt, L); }
  return { acts, L };
}

test('dinosaures : plus de quatorze mètres pour le tyrannosaure, plus de vingt-cinq pour le diplodocus', async () => {
  const { faunaGeometry } = await imp('fauna-shapes.js');
  for (const [kind, len] of [['trex', 14], ['diplo', 25]]) { const g = faunaGeometry(kind, true); g.computeBoundingBox(); assert.ok(g.boundingBox.max.z - g.boundingBox.min.z > len, kind); }
});

test('dinosaures : placés loin de la route, là où on les voit', async () => {
  const { planWild, SPECIES } = await imp('fauna-rules.js'), { RANGE } = await imp('fauna-legends.js'), seen = { trex: 0, diplo: 0 };
  for (let seed = 1; seed <= 12; seed++) {
    const P = planWild({ s0: 0, s1: 20000, seed, k: 1, south: false, half: () => 3, alt: () => 200, height: () => 0, at: (s, lat) => ({ x: lat, z: s }), place: () => null, hides: (x, z) => z % 1000 < 300 && Math.abs(x) > 20 && Math.abs(x) < 40,
      fits: (kind, x) => Math.abs(x) > 3 + (SPECIES[kind].clear || 6.4) }, []);
    for (const h of P.legends) if ((SPECIES[h.kind] || {}).giant) { seen[h.kind]++; assert.ok(Math.abs(h.x) > 50 && Math.abs(h.x) < 140, `${h.kind} à ${h.x.toFixed(0)} m`); }
  }
  assert.ok(seen.trex > 10 && seen.diplo > 10, JSON.stringify(seen)); assert.ok(RANGE < 45);
});

test('dinosaures : chacun fait sa vie, sur son territoire, sans saut ni bête figée ; aucun numéro pour la course', async () => {
  const want = { trex: ['flaire', 'guette', 'mange', 'marche', 'rugit'], diplo: ['broute', 'cabre', 'feuille', 'fouet', 'marche'] };
  for (const kind of ['trex', 'diplo']) {
    const last = new Map(), states = new Set(); let still = 0, worst = 0, way = 0, calls = 0;
    for (let seed = 1; seed <= 6; seed++) {
      last.clear();
      const { acts } = await live(kind, { seed: seed * 97, T: 240 }, (m, t, dt, L) => {
        const w = last.get(m), P = m.pose; states.add(m.state); assert.ok([m.x, m.z, m.yaw, m.v, m.head, m.gait, m.phase, ...P].every(Number.isFinite));
        assert.ok(Math.hypot(m.x, m.z) < 52, `il reste chez lui : ${Math.hypot(m.x, m.z).toFixed(0)} m`); assert.ok(m.v < 3, 'il ne court pas');
        for (const n of L) assert.ok(n === m || Math.hypot(n.x - m.x, n.z - m.z) > 5, 'deux bêtes l\'une dans l\'autre');
        if (w) {
          const d = Math.hypot(m.x - w.x, m.z - w.z), turn = Math.abs(Math.atan2(Math.sin(m.yaw - w.yaw), Math.cos(m.yaw - w.yaw))); assert.ok(d < 0.12 && turn < 0.03, 'sans saut'); way += d;
          still = d + Math.abs(m.head - w.head) + Math.abs(P[0] - w.look) + Math.abs(P[3] - w.up) < 2e-4 ? still + dt : 0; worst = Math.max(worst, still);
        }
        last.set(m, { x: m.x, z: m.z, yaw: m.yaw, head: m.head, look: P[0], up: P[3] });
      });
      calls += acts.length;
    }
    assert.deepEqual([...states].sort(), want[kind]); assert.ok(worst < 1.5, `${kind} figé ${worst.toFixed(1)} s`); assert.ok(way > 300, `${kind} marche ${way.toFixed(0)} m`); assert.ok(calls > 3, kind + ' : des cris');
  }
});

test('diplodocus : de temps en temps, l\'un se cabre et retombe, un autre fait claquer sa queue ; le troupeau reste ensemble', async () => {
  let rear = 0, whip = 0, apart = 0; const { acts } = await live('diplo', { T: 600, seed: 31 }, (m, t, dt, L) => { rear = Math.max(rear, m.pose[3]); whip = Math.max(whip, Math.abs(m.pose[2])); apart = Math.max(apart, Math.hypot(m.x - L[0].x, m.z - L[0].z)); });
  assert.ok(rear > 0.45 && rear < 0.56 && whip > 0.03 && apart < 80); assert.ok(acts.includes('appel') && acts.includes('choc'));
});

test('dinosaures : un obstacle les détourne, ils ne le traversent jamais', async () => {
  const free = (x, z) => x < 14 && Math.hypot(x + 15, z - 12) > 5;
  for (const kind of ['trex', 'diplo']) for (let seed = 1; seed <= 6; seed++) { let way = 0, w = null; await live(kind, { seed: seed * 31, T: 300, free }, (m) => { assert.ok(m.x < 14.5 && free(m.x, m.z)); if (!m.i) { if (w) way += Math.hypot(m.x - w.x, m.z - w.z); w = { x: m.x, z: m.z }; } }); assert.ok(way > 40, `${kind} bloqué : ${way.toFixed(0)} m`); }
});

test('dinosaures : les commentateurs les remarquent, plus aucune réplique ne les met sur la route', async () => {
  const { SCENES, ready } = await imp('commentary-lines.js'); await ready;
  for (const k of ['trex', 'trex.rugit', 'diplo', 'diplo.appel']) assert.ok(SCENES['legende.' + k].length, k);
  // assez de phrases pour ne pas se répéter, et vraies de loin : aucun dinosaure n'approche de la route
  for (const k of ['trex', 'diplo']) assert.ok(SCENES['legende.' + k].length >= 10 && SCENES[`legende.${k}.${k === 'trex' ? 'rugit' : 'appel'}`].length >= 6, k);
  for (const k of Object.keys(SCENES).filter((q) => /^legende\.(trex|diplo)/.test(q))) for (const r of SCENES[k].flat()) assert.doesNotMatch(r.text, /bord de la route|sur la route|traverse/, r.text);
  for (const k of ['trex.traverse', 'trex.course']) assert.equal(SCENES['legende.' + k], undefined);
  const { Commentary } = await imp('commentary.js'), T = Object.create(Commentary.prototype); T.mx = { ctx: { currentTime: 3 } };
  T.creature('trex', 'vu'); assert.equal(T.legend, 'trex'); T.creature('trex', 'rugit'); assert.equal(T.legend, 'trex.rugit'); T.creature('diplo', 'appel'); assert.equal(T.legend, 'diplo.appel');
});
