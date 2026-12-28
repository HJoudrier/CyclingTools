/* author : Hugo Joudrier-Faure */
/* Tests de la fabrique d'athlètes (Commun/js/engine/forge.js) et de leur enregistrement depuis le jeu (lib-cache.js : put, remove, freeName). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { PYR, makeProfile } = require('./helpers.js');
PYR.storageNs = 'paceyourride.jouer';
for (const f of ['Commun/js/engine/pros.js', 'Commun/js/engine/forge.js', 'Commun/js/engine/rider-radar.js', 'Commun/js/core/library.js', 'Commun/js/core/lib-cache.js']) require(path.join(__dirname, '..', f));
PYR.cloud = PYR.cloud || { status: () => ({ connected: false }) };
const F = PYR.forge, L = PYR.library, C = PYR.libCache;
const who = { sex: 'm', age: 30, weight: 70, height: 178 }, rider = (o) => Object.assign({}, who, o, F.make(Object.assign({}, who, o)));

test('forge : le niveau va du débutant au meilleur du monde, sans jamais redescendre', () => {
  for (const type of F.IDS) for (const sex of ['m', 'f']) {
    let last = null;
    for (let level = 0; level <= 100; level += 5) {
      const m = F.make(Object.assign({}, who, { sex, type, level }));
      if (last) for (const k of ['ftp', 'cp', 'wPrime', 'pmax']) assert.ok(m[k] >= last[k], `${type} ${level} ${k}`);
      assert.ok(m.pmax > m.cp * 1.5 && m.records[5] > m.records[60] && m.records[60] > m.records[300] && m.records[300] > m.records[3600]); last = m;
    }
  }
  const low = F.make(Object.assign({}, who, { type: 'stage', level: 0 })), top = F.make(Object.assign({}, who, { type: 'stage', level: 100 }));
  assert.ok(low.ftp / 70 > 1.7 && low.ftp / 70 < 2.4, String(low.ftp / 70)); assert.ok(top.ftp / 70 > 6.3 && top.ftp / 70 < 6.9);
});

test('forge : chaque profil ressort dans sa branche de la toile', () => {
  for (const level of [15, 40, 65, 95]) {
    const s = (type) => PYR.riderRadar.scores(rider({ type, level })).scores, c = s('climber'), v = s('sprinter'), p = s('puncher'), t = s('tt');
    assert.ok(c.climb > c.sprint + 15, `grimpeur ${level}`); assert.ok(p.punch >= p.sprint && p.punch > p.flat, `puncheur ${level}`); assert.ok(t.flat > t.punch && t.flat > t.climb, `rouleur ${level}`);
    assert.ok(v.sprint - v.climb > c.sprint - c.climb + 25, `sprinteur ${level}`);
  }
  assert.deepEqual(F.IDS.map((t) => F.label(t, 'f')), ['Grimpeuse', 'Puncheuse', 'Courses par étapes', 'Classiques', 'Rouleuse', 'Sprinteuse', 'Équipière']);
});

test('forge : on retrouve le profil et le niveau d’un athlète fabriqué, et on reconnaît un autre', () => {
  for (const type of F.IDS) for (const level of [0, 17, 50, 83, 100]) { const g = F.guess(rider({ type, level })); assert.ok(g.exact, `${type} ${level} → ${JSON.stringify(g)}`); assert.equal(g.type, type); assert.equal(g.level, level); }
  const g = F.guess({ weight: 72, ftp: 250, records: {} }); assert.equal(g.exact, false); assert.ok(g.level > 15 && g.level < 45, String(g.level));
  assert.equal(F.guess(PYR.pros.find('pro:tim-merlier').data.rider).type, 'sprinter');
});

test('forge : puissances posées à la main, le reste suit sans absurdité', () => {
  const r = rider({ type: 'stage', level: 40 }), m = F.powers(r, { ftp: r.ftp * 1.1 });
  assert.equal(m.ftp, Math.round(r.ftp * 1.1)); assert.ok(Math.abs(m.cp / r.cp - 1.1) < 0.01); assert.equal(m.pmax, r.pmax); assert.equal(m.records[3600], m.ftp);
  const low = F.powers(r, { pmax: 100, ftp: 9999 }); assert.equal(low.ftp, 600); assert.ok(low.pmax > low.cp);
  assert.ok(Object.values(F.powers({ weight: 60, ftp: 200, records: {} }, { wPrime: 15 }).records).every((x) => x > 0));
});

/* ---------- la bibliothèque ---------- */

const route = (name, len) => { const p = makeProfile([{ len, grade: 0.03 }]); return { route: { name, mode: 'fastbike', fixed: null, waypoints: [], legs: [{ coords: Array.from({ length: p.n }, (_, i) => [p.lat[i], p.lng[i], p.ele[i]]) }] }, surfaces: [], winds: [], feedZones: [], checkpoints: [] }; };
function start(project) {
  store.clear(); const home = L.empty(); L.add(home, 'route', 'Col', route('Col', 5000), 1000); L.add(home, 'athlete', 'Camille', { rider: { name: 'Camille', weight: 58, ftp: 210 } }, 1000);
  store.set('paceyourride.library.v1', JSON.stringify(home)); if (project) store.set('paceyourride.v1', JSON.stringify(project));
  C.load(); C.state.memo = {};
}

test('bibliothèque : modifier garde l’identifiant et suit dans le projet en cours ; supprimer ne laisse pas de fantôme', async () => {
  start(Object.assign({ version: 1, bike: { weight: 7 } }, route('Col', 5000), { rider: { name: 'Camille', weight: 58, ftp: 210, helmet: 'aero' } }));
  const [r] = C.items('route'), [a] = C.items('athlete'); assert.equal(C.items('route').length, 1); assert.equal(C.items('athlete').length, 1);
  assert.equal((await C.put('route', r.id, 'Col long', route('Col long', 9000))).item.id, r.id);
  assert.deepEqual(C.items('route').map((x) => x.name), ['Col long']); assert.equal(JSON.parse(store.get('paceyourride.v1')).route.name, 'Col long'); assert.ok(Number(store.get('paceyourride.v1.mtime')) > 0);
  await C.put('athlete', a.id, 'Camille', { rider: { name: 'Camille', weight: 60, ftp: 230 } });
  assert.equal(C.items('athlete').length, 1); const pj = JSON.parse(store.get('paceyourride.v1')); assert.equal(pj.rider.ftp, 230); assert.equal(pj.rider.helmet, 'aero'); assert.equal(pj.bike.weight, 7);
  await C.remove('route', r.id); await C.remove('athlete', a.id);
  assert.deepEqual(C.items('route'), []); assert.deepEqual(C.items('athlete'), []); C.load(); assert.deepEqual(C.items('route'), []); assert.deepEqual(C.items('athlete'), []);
});

test('bibliothèque : ce qui n’est pas à toi devient un nouvel élément, sans toucher au projet d’un autre', async () => {
  start(Object.assign({ version: 1 }, route('Autre', 3000)));
  const n = (await C.put('route', 'wt:tdf-2025-16', 'Ventoux', route('Ventoux', 4000))).item; assert.notEqual(n.id, 'wt:tdf-2025-16'); assert.equal(C.find('route', n.id).name, 'Ventoux'); assert.equal(JSON.parse(store.get('paceyourride.v1')).route.name, 'Autre');
  const p = (await C.put('route', C.PROJECT_ID, 'Autre', route('Autre', 3500))).item; assert.equal(C.items('route').filter((x) => /Autre/.test(x.name)).length, 1); assert.ok(C.find('route', p.id));
});

test('bibliothèque : un nom libre, jamais celui d’un professionnel', () => {
  start(); const id = C.items('athlete')[0].id;
  assert.equal(C.freeName('athlete', 'Léa'), 'Léa'); assert.equal(C.freeName('athlete', 'camille'), 'camille (copie)'); assert.equal(C.freeName('athlete', 'Camille', id), 'Camille');
  assert.equal(C.freeName('athlete', 'Tadej Pogačar'), 'Tadej Pogačar (copie)'); assert.ok(C.freeName('athlete', 'x'.repeat(50)).length <= 30);
  L.add(C.state.lib, 'route', 'Col (copie)', route('b', 2000)); assert.equal(C.freeName('route', 'Col'), 'Col (copie 2)'); assert.equal(C.freeName('route', 'Col (copie)'), 'Col (copie 2)');
});
