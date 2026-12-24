/* author : Hugo Joudrier-Faure */
/* Le scénario (jeu/scenario.js) : une séance devient un parcours et une course mise en scène, jouée ici avec le vrai moteur (race.js). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { PYR, setupFor } = require('./helpers.js');
for (const f of ['engine/seance.js', 'engine/seances-base.js', 'jeu/scenario.js']) require(path.join(__dirname, '../Commun/js', f));
const X = PYR.scenario, B = PYR.seancesBase, R = PYR.race;
const O = { ftp: 250, mass: 82, cda: 0.32, crr: 0.0045, seed: 7 };

/** Joue une séance entière ; ratio(vue) : part de la cible tenue par le joueur. */
function play(id, ratio, n = 14) {
  const sc = X.write(B.find('base:' + id), O), pts = sc.points, N = pts.length;
  const prof = { n: N, step: 10, length: (N - 1) * 10, lat: Float64Array.from(pts, (p) => p[0]), lng: Float64Array.from(pts, (p) => p[1]), ele: Float32Array.from(pts, (p) => p[2]) };
  const inp = setupFor(prof), race = R.create({ course: inp.course, rules: { peloton: true }, seed: 7, gustSeed: 3, cps: PYR.classif.fromList(sc.checkpoints, inp.course) });
  const me = R.addRider(race, { id: 'me', name: 'Toi', human: true, measured: true, setup: inp.setup, athlete: inp.athlete });
  R.addBots(race, { n, level: 'equal', rider: { age: 35, weight: 72, height: 178, ftp: 250, records: {} }, bike: { weight: 8.5, load: 1.5, frame: 'road', wheels: 'low', tire: 'road', drivetrain: 'clean', wheelMass: 2.2 } });
  PYR.peloton.grid(race);
  const dir = X.direct(sc, race.riders.filter((r) => r !== me).map((r) => ({ id: r.id, name: r.name }))), tick = X.attach(race, me, dir), ev = [], log = [];
  let P = 0, drift = 0, jerk = 0;
  while (!me.finished && race.t < sc.total * 1.5 + 600) {
    tick(P); const v = dir.view(); ev.push(...dir.take());
    P = v.done ? 130 : (v.target || 180) * ratio(v, race.t); me.tac.cmd = P;
    const pre = race.riders.map((r) => r.st.v); R.step(race);
    if (dir.state.clock > 30 && !v.done) drift = Math.max(drift, Math.abs(sc.sched[dir.state.clock] - me.st.s));
    race.riders.forEach((r, i) => { if (i) jerk = Math.max(jerk, Math.abs(r.st.v - pre[i])); });
    log.push(v);
  }
  return { sc, race, me, dir, ev, log, drift, jerk, rep: dir.report() };
}

test('scénario : même séance, même graine, même course ; une autre graine en donne une autre', () => {
  const w = B.find('base:echappee'), a = X.write(w, O), b = X.write(w, O), c = X.write(w, Object.assign({}, O, { seed: 8 }));
  assert.deepEqual(a.points, b.points); assert.notDeepEqual(a.points, c.points);
});

test('scénario : le parcours a la durée de la séance, des pentes et des virages plausibles', () => {
  for (const w of B.LIST) for (const seed of [1, 2]) {
    const sc = X.write(w, Object.assign({}, O, { seed })), p = sc.points;
    assert.equal(sc.sched.length, sc.total + 1); for (let i = 1; i < sc.sched.length; i++) assert.ok(sc.sched[i] > sc.sched[i - 1]);
    const kmh = sc.length / sc.total * 3.6; assert.ok(kmh > 18 && kmh < 45, `${w.id} ${kmh}`);
    for (let i = 1; i < p.length; i++) assert.ok(Math.abs(p[i][2] - p[i - 1][2]) < 1.3, `${w.id} pente`);
    assert.ok(sc.checkpoints.filter((c) => c.type === 'sprint').length <= 3);
  }
});

test('scénario : le col monte, la récupération non ; un seul sommet avec la foule, à la fin du dernier grand effort', () => {
  const sc = X.write(B.find('base:deux-cols'), O), top = sc.list.filter((x) => x.ep === 'sommet');
  assert.equal(top.length, 1); assert.ok(top[0].grade > 0.05); assert.equal(sc.checkpoints.filter((c) => c.cat === 'hc').length, 1);
  assert.ok(sc.list.filter((x) => x.ep === 'recup').every((x) => x.grade < 0.02));
  assert.equal(X.write(B.find('base:fond-60'), O).list.filter((x) => x.ep === 'sommet').length, 0);
});

test('scénario : un petit gabarit au petit seuil ne monte pas au pas', () => {
  const sc = X.write(B.find('base:col-train'), { ftp: 120, mass: 70, seed: 3 });
  for (const x of sc.list) assert.ok((x.s1 - x.s0) / x.s * 3.6 > 8, `${x.ep} ${(x.s1 - x.s0) / x.s * 3.6}`);
});

test('course : à la cible, le terrain arrive avec le bloc et la séance finit avant la ligne', () => {
  for (const id of ['sweet-3x12', 'pma-5x3', 'sprints-8', 'col-attaques', 'echappee']) {
    const r = play(id, () => 1);
    assert.ok(r.me.finished && r.rep.done, id); assert.ok(r.drift < 200, `${id} décalage ${r.drift}`); assert.ok(r.jerk < 2.5, `${id} à-coup ${r.jerk}`);
    assert.equal(r.rep.ok, r.rep.work, id); assert.ok(!r.ev.some((e) => e.type === 'pause'), id);
    assert.ok(Math.abs(r.rep.tss - PYR.seance.stats(r.sc.seance).tss) < 3, id);
  }
});

test('course : sous la cible on perd la roue, au-dessus on creuse', () => {
  const low = play('col-train', (v) => (v.ep === 'train' ? 0.88 : 1)), t = low.log.filter((v) => v.ep === 'train'), end = t[t.length - 1];
  assert.ok(end.gap.m > 20, `perdu ${end.gap.m}`); assert.ok(low.ev.some((e) => e.type === 'verdict' && !e.ok && e.ep === 'train'));
  const a = play('tempo-2x25', () => 1), b = play('tempo-2x25', () => 1.1), g = (r) => { const x = r.log.filter((v) => v.ep === 'ecart'); return x[x.length - 1].gap.m; };
  assert.ok(g(b) > g(a) + 30, `${g(a)} ${g(b)}`);
});

test('course : on s\'arrête de pédaler, la séance attend, puis reprend là où elle en était', () => {
  const r = play('decrassage', (v, t) => (t > 300 && t < 360 ? 0 : 1));
  assert.ok(r.ev.some((e) => e.type === 'pause') && r.ev.some((e) => e.type === 'resume')); assert.ok(r.rep.done); assert.ok(r.me.finished);
  assert.ok(r.me.time > r.sc.total + 40);
});

test('course : les adversaires restent autour du joueur, sans le traverser', () => {
  const sc = X.write(B.find('base:pma-5x3'), O), names = Array.from({ length: 12 }, (_, i) => ({ id: 'b' + i, name: 'B' + i })), d = X.direct(sc, names);
  let s = 0, near = 0;
  for (let t = 0; t < 2000; t++) { const v = sc.sched[t + 1] - sc.sched[t], o = d.tick({ s, v, P: d.view().target, y: 0 }); s += v; if (t > 30) for (const b of o.bots) { assert.ok(Math.abs(b.s - s) < 420); if (Math.abs(b.s - s) < 1.6 && Math.abs(b.y) < 0.45) near++; } }
  assert.ok(near < 40, `recouvrements ${near}`);
});

test('course : sans adversaire, la séance se roule seule', () => { const r = play('30-30', () => 1, 0); assert.ok(r.rep.done); });
