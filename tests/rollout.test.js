/* author : Hugo Joudrier-Faure */
/* Après la ligne (rollout.js) : les arrivés roulent, freinent et s'arrêtent sans se toucher ; le temps accélère quand la route est vide. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { PYR } = require('./helpers.js');
require(path.join(__dirname, '..', 'Commun/js/engine/rollout.js'));
const Ro = PYR.rollout;

/** Paires qui se chevauchent. */
const clash = (R) => { let n = 0; for (const a of R.list) for (const b of R.list) if (a.id < b.id && Math.abs(a.d - b.d) < Ro.LEN - 0.01 && Math.abs(a.y - b.y) < Ro.SIDE - 0.01) n++; return n; };

/** Un sprint massif : rows rangs de `wide` coureurs qui franchissent la ligne à v m/s. */
function sprint(n, hw, v, wide = 5) {
  const R = Ro.create(n, hw), S = 2 * Math.min(hw, 2.4);
  let k = 0, t = 0;
  while (k < n || Ro.rolling(R)) {
    // chaque seconde, ceux qui passent : espacés de 2,2 m par rang
    const rows = Math.max(1, Math.floor(v / 2.2));
    for (let r = 0; r < rows && k < n; r++) for (let c = 0; c < wide && k < n; c++, k++) {
      const d = v - (r + 0.5) * (v / rows);
      Ro.add(R, { id: k, v, y: wide > 1 ? (c / (wide - 1) - 0.5) * S : 0, d, prev: d - v, time: t + (r + 0.5) / rows + c * 1e-3 });
    }
    const was = R.list.map((e) => e.d);
    Ro.step(R); t++;
    assert.equal(clash(R), 0, `pas de chevauchement (${n} coureurs, seconde ${t})`);
    R.list.forEach((e, i) => { if (i < was.length) assert.ok(e.d >= was[i] - 1e-9, 'personne ne recule'); });
    assert.ok(t < 200, 'tout le monde s\'arrête');
  }
  return { R, t };
}

test('arrivée : chacun s\'arrête plus loin, sans se chevaucher, le gagnant le plus loin', () => {
  for (const [n, hw, v] of [[5, 2.65, 17], [40, 2.65, 17], [90, 3.4, 18], [180, 2.65, 16], [40, 1.2, 12]]) {
    const { R } = sprint(n, hw, v, hw < 2 ? 3 : 5);
    const d = R.list.map((e) => e.d);
    assert.equal(Math.max(...d), d[0], 'le gagnant le plus loin'); assert.ok(d[0] >= Ro.FAR - 1, `le gagnant va au bout (${d[0]})`);
    assert.ok(d[0] <= Ro.FAR_MAX && Math.min(...d) > 15, `après la ligne et avant la fin de la route (${Math.min(...d)})`);
    assert.ok(R.list.every((e) => Math.abs(e.y) <= Math.max(hw, 2.4) + 1e-9), 'sur la route');
    assert.ok(R.list.every((e) => Ro.parked(R, e.id)));
  }
});

test('arrivée : pas d\'arrêt brutal, et un coureur lent arrive aussi à sa place', () => {
  const R = Ro.create(1, 2.65); Ro.add(R, { id: 'a', v: 16, y: 1, d: 4, prev: -12, time: 10 });
  let v = 16, worst = 0;
  while (Ro.rolling(R)) { Ro.step(R); worst = Math.max(worst, v - R.list[0].v); v = R.list[0].v; }
  assert.ok(worst < 3, `freinage au plus fort : ${worst} m/s en une seconde`);
  assert.ok(R.t > 8, `il roule encore ${R.t} s`);
  for (const v0 of [0, 1.5, 4]) {
    const S = Ro.create(1, 2.65); Ro.add(S, { id: 'a', v: v0, y: 0, time: 1 });
    let t = 0; do { Ro.step(S); t++; } while (Ro.rolling(S) && t < 200);
    assert.ok(S.list[0].d > Ro.FAR - 1 && t < 60, `${v0} m/s : ${S.list[0].d} m en ${t} s`);
  }
});

test('arrivée : le mouvement est continu à la ligne et entre deux secondes', () => {
  const R = Ro.create(3, 2.65); Ro.add(R, { id: 'a', v: 15, y: 0.4, d: 6, prev: -9, time: 10.6 });
  assert.equal(Ro.at(R, 'a', 0).d, -9); assert.equal(Ro.at(R, 'a', 1).d, 6);
  Ro.step(R); const a = Ro.at(R, 'a', 0); assert.equal(a.d, 6);
  const x = Ro.at(R, 'a', 1, 0.5); assert.ok(x.d > R.list[0].d, 'en direct, prolongé à sa vitesse');
  assert.equal(Ro.at(R, 'b', 1), null);
});

test('places : par le temps, même quand plusieurs passent dans la même seconde', () => {
  const R = Ro.create(3, 2.65);
  for (const [id, time] of [['b', 10.4], ['a', 10.2], ['c', 10.4]]) Ro.add(R, { id, v: 15, time });
  assert.deepEqual(['a', 'b', 'c', 'z'].map((id) => Ro.place(R, id)), [1, 2, 3, 0]);
});

test('temps en attendant les derniers : ×1 autour des arrivées, accéléré dans les creux, jamais en direct', () => {
  const o = { me: true, next: 400, since: 60, rolling: false };
  assert.equal(Ro.pace(o), 60);
  assert.equal(Ro.pace({ ...o, me: false }), 1, 'le joueur roule encore');
  assert.equal(Ro.pace({ ...o, next: 4 }), 1); assert.equal(Ro.pace({ ...o, since: 3 }), 1); assert.equal(Ro.pace({ ...o, live: true }), 1);
  assert.equal(Ro.pace({ ...o, next: 14 }), 11, 'il ralentit à l\'approche'); assert.equal(Ro.pace({ ...o, rolling: true }), 8);
  // huit minutes de vide passent en moins de quinze secondes
  let g = 480, real = 0; while (g > 4) { const k = Ro.pace({ ...o, next: g }); g -= k / 30; real += 1 / 30; }
  assert.ok(real < 15, `${real} s`);
});

test('célébrations : toutes vues avant d\'en revoir une, jamais deux fois de suite', () => {
  let seen = [], last = -1, a = 7; const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }, got = [];
  for (let k = 0; k < 3 * Ro.CELEBRATIONS; k++) { const p = Ro.pick(seen, Ro.CELEBRATIONS, rnd); assert.notEqual(p.i, last); last = p.i; seen = p.seen; got.push(p.i); }
  for (let k = 0; k < 3; k++) assert.equal(new Set(got.slice(k * Ro.CELEBRATIONS, (k + 1) * Ro.CELEBRATIONS)).size, Ro.CELEBRATIONS);
  assert.ok(Ro.pick('abîmé', 5, () => 0.999).i === 4 && Ro.pick([99, -1, 0, 0], 2, () => 0).i === 1, 'réglage enregistré abîmé');
});

test('direct : avant le départ, les joueurs sont rangés derrière la ligne, sans se superposer', () => {
  const list = Array.from({ length: 24 }, (_, k) => ({ id: 'live-' + k, y: [0, 0.6, -0.6, undefined][k % 4] }));
  const B = Ro.gridBack(list, 0), at = list.map((o) => ({ y: o.y || 0, s: -B.get(o.id) })).concat({ y: 0, s: 0 });
  for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.abs(at[i].s - at[j].s) > 2 || Math.abs(at[i].y - at[j].y) >= 0.55, `${i} et ${j}`);
  assert.equal(Ro.backAt(0), 1); assert.equal(Ro.backAt(-3), 1); assert.equal(Ro.backAt(250), 0);
});

test('fantôme : il roule puis s\'arrête après la ligne', () => {
  assert.equal(Ro.ghost(12, 0).d, 0); const e = Ro.ghost(12, 99); assert.ok(e.d > 20 && e.d <= 73 && e.v < 1e-9);
});
