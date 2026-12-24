/* author : Hugo Joudrier-Faure */
/* Tests des animaux de Virtual Ride 3D Réaliste : corps fermés, troupeaux déterministes et hors de la route, gestes, écureuil, oiseaux. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const imp = (f) => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', f)).href);
const seq = (a) => () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };

test('animaux : corps fermés, faces vers l\'extérieur, sabots au sol, peu de triangles', async () => {
  const { faunaGeometry } = await imp('fauna-shapes.js');
  const tall = { cow: [1.5, 1.8], horse: [1.9, 2.2], sheep: [0.9, 1.05], goat: [1.2, 1.4], squirrel: [0.3, 0.45], bird: [0, 0.1] };
  for (const kind of Object.keys(tall)) {
    let before = 1e9;
    for (const fine of [true, false]) {
      const g = faunaGeometry(kind, fine), I = g.index.array, P = g.attributes.position, n = I.length / 3, E = new Map();
      assert.ok(n < 1400 && n < before, kind + ' : ' + n + ' triangles'); before = n;
      for (const [k, a] of Object.entries(g.attributes)) assert.ok(a.count === P.count && a.array.every(Number.isFinite), kind + ' ' + k);
      let vol = 0; const v = (i) => [P.getX(i), P.getY(i), P.getZ(i)];
      for (let t = 0; t < I.length; t += 3) {
        const [a, b, c] = [v(I[t]), v(I[t + 1]), v(I[t + 2])];
        vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
        for (let k = 0; k < 3; k++) { const e = I[t + k] + '>' + I[t + (k + 1) % 3]; assert.ok(!E.has(e), 'arête parcourue deux fois dans le même sens'); E.set(e, 1); }
      }
      for (const e of E.keys()) assert.ok(E.has(e.split('>').reverse().join('>')), kind + ' : trou');
      assert.ok(vol > 0, kind + ' : faces retournées');
      g.computeBoundingBox(); const b = g.boundingBox;
      if (kind !== 'bird') assert.ok(Math.abs(b.min.y) < 0.03, kind + ' : pieds au sol');
      assert.ok(b.max.y > tall[kind][0] && b.max.y < tall[kind][1], kind + ' : hauteur ' + b.max.y);
      assert.ok(Math.abs(b.min.x + b.max.x) < 0.06, kind + ' : symétrique');
    }
  }
});

test('animaux : les troupeaux sont les mêmes pour tous, dans les prés, hors de la route, et visibles depuis elle', async () => {
  const { planHerds, members, SPECIES, herdKind } = await imp('fauna-rules.js');
  const world = (o) => Object.assign({ s0: 0, s1: 8000, seed: 42, k: 1, south: false, half: () => 3.2, alt: () => 500, height: () => 0, at: (s, lat) => ({ x: lat, z: s }), meadow: (x, z) => (Math.floor(z / 400) % 2 || Math.abs(x) < 9 ? -1 : 0.08) }, o);
  const A = planHerds(world()), B = planHerds(world());
  assert.deepEqual(A, B); assert.notDeepEqual(A, planHerds(world({ seed: 43 })));
  assert.ok(A.length > 15 && A.length < 160, A.length + ' troupeaux en 8 km');
  assert.equal(new Set(A.map((h) => h.kind)).size, 4, 'vaches, moutons, chèvres et chevaux');
  for (const h of A) {
    const S = SPECIES[h.kind], ok = (x, z) => world().meadow(x, z) >= 0, L = members(h, ok, seq(h.seed));
    assert.ok(Math.abs(h.x) > 9 && Math.floor(h.z / 400) % 2 === 0, 'dans un pré');
    assert.ok(h.n >= S.n[0] && h.n <= S.n[1] && L.length > 0 && L.length <= h.n);
    for (const m of L) { assert.ok(ok(m.x, m.z)); for (const q of L) assert.ok(q === m || Math.hypot(q.x - m.x, q.z - m.z) > S.gap * 0.6, 'bêtes l\'une dans l\'autre'); }
  }
  assert.equal(planHerds(world({ k: 0 })).length, 0);
  assert.equal(planHerds(world({ meadow: () => 0.8 })).length, 0, 'trop raide');
  assert.equal(planHerds(world({ height: (x) => (Math.abs(x) > 4 && Math.abs(x) < 8 ? 6 : 0) })).length, 0, 'caché par un talus');
  assert.ok(['goat', 'sheep'].includes(herdKind(0.9, 500, false, 0.4)), 'pas de vaches ni de chevaux dans la pente');
});

test('animaux : une bête vit sans quitter son pré, ni sauter, ni glisser', async () => {
  const { members, live, SPECIES } = await imp('fauna-rules.js');
  for (const kind of Object.keys(SPECIES)) {
    const r = seq(7), ok = (x, z) => Math.hypot(x, z) < 24, h = { kind, x: 0, z: 0, n: 6, r: 14, seed: 5 }, L = members(h, ok, r), seen = new Set();
    const race = { d: 200, yaw: 1, v: 9 };
    for (let i = 0; i < 9000; i++) {
      race.d = Math.abs(((i / 30) % 60) - 30) * 7;
      for (const m of L) {
        const x = m.x, z = m.z, head = m.head; live(m, 1 / 30, race, ok, r); seen.add(m.state);
        assert.ok(ok(m.x, m.z) && Math.hypot(m.x - x, m.z - z) < 0.25 && Math.abs(m.head - head) < 0.2 && m.phase >= 0 && m.phase < 1);
        assert.ok(m.gait < 2.05 * SPECIES[kind].step && (m.lie === 0 || (m.x === x && m.z === z)), 'couchée, elle ne bouge pas');
      }
    }
    for (const s of ['graze', 'walk', 'look']) assert.ok(seen.has(s), kind + ' ' + s);
    assert.equal(seen.has('run'), kind === 'horse', 'seuls les chevaux courent avec la course');
  }
});

test('animaux : l\'écureuil monte par à-coups jusqu\'en haut ; les oiseaux arrivent de derrière, restent à côté, repartent', async () => {
  const { climb, escort } = await imp('fauna-rules.js');
  let y = 0, stops = 0, t = 0;
  for (; !climb(t, 6).done && t < 30; t += 1 / 60) { const c = climb(t, 6); assert.ok(c.y >= y - 1e-9 && c.y - y < 0.06); if (!c.move) stops++; y = c.y; }
  assert.ok(t > 4 && t < 15 && stops > 60);
  for (const side of [-1, 1]) {
    assert.ok(escort(0, 15, side).ds < -20 && escort(15, 15, side).ds > 30 && escort(15, 15, side).up > 12);
    let p = null; for (let q = 0; q <= 15; q += 1 / 30) { const o = escort(q, 15, side); assert.ok(o.lat * side > 1.5 && o.up > 1.7, 'jamais dans un coureur'); if (p) assert.ok(Math.hypot(o.ds - p.ds, o.lat - p.lat, o.up - p.up) < 1); p = o; }
  }
});
