/* author : Hugo Joudrier-Faure */
/* Piste : les règles des épreuves, coureurs posés à la main. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { C, R, Q, V, bare, manual, play, event, AMATEUR } = require('./piste.js');
const L = V.L;

/** Fait avancer chacun à sa vitesse, sans physique : v(i) en m/s. */
function drive(race, v, seconds, each) {
  for (let i = 0; i < seconds * 4 && !race.over; i++) {
    race.riders.forEach((r, j) => { r.ds = r.gone ? 0 : v(j, race) * C.DT; r.s += r.ds; r.d += r.ds; });
    race.t += C.DT; R.update(race, C.DT); if (each) each(race);
  }
  return race;
}
const types = (race, t) => race.events.filter((e) => e.type === t);

test('course aux points : 5, 3, 2, 1 tous les dix tours, et le double au dernier', () => {
  const race = bare(6, (i) => -10 - i * 3); R.init(race, { kind: 'points', laps: 20 });
  drive(race, () => 14, 500);
  assert.ok(race.over);
  assert.deepEqual(race.rules.sprints.map((s) => [s.lap, s.order.join(' ')]), [[10, 'r0 r1 r2 r3'], [20, 'r0 r1 r2 r3']]);
  assert.deepEqual(race.riders.map((r) => r.pts), [15, 9, 6, 3, 0, 0]);
  assert.equal(types(race, 'cloche').length, 2);
});

test('à égalité de points, le sprint final départage', () => {
  const race = bare(5, (i) => -10 - i * 3); R.init(race, { kind: 'points', laps: 10 });
  drive(race, (i) => 14 + i * 0.02, 260);
  const st = R.standing(race);
  assert.equal(st[4].pts, 0); assert.equal(st[4].id, race.rules.order[4]);
});

test('un tour pris ne compte qu’une fois : +20 points, et le coureur repart avec le peloton', () => {
  const race = bare(8, (i) => (i ? -10 - i * 3 : 0)); R.init(race, { kind: 'points', laps: 60 });
  drive(race, (i, rc) => (i || rc.riders[0].taken ? 13 : 16), 200);
  const r = race.riders[0];
  assert.equal(r.taken, 1); assert.equal(types(race, 'tour-pris').length, 1);
  assert.ok(Math.abs(r.d - race.riders[7].d) < 20 && r.s - r.d === L);
  assert.equal(race.riders.reduce((s, x) => s + x.lost, 0), 0);
});

test('un tour perdu : −20 points, et trois tours perdus sortent de la course', () => {
  const race = bare(8, (i) => -10 - i * 3); R.init(race, { kind: 'points', laps: 100 });
  drive(race, (i) => (i === 7 ? 9 : 14), 260);
  assert.equal(race.riders[7].lost, 3); assert.equal(race.riders[7].pts, -60); assert.equal(race.riders[7].out.why, 'tours');
  assert.equal(R.standing(race)[7].id, 'r7');
});

test('un groupe entier prend un tour : chacun est crédité, le peloton ne perd rien', () => {
  const race = bare(12, (i) => (i < 3 ? 6 - i * 2.4 : -20 - i * 2.4)); R.init(race, { kind: 'scratch', laps: 80 });
  drive(race, (i, rc) => (i < 3 && !rc.riders[i].taken ? 16 : 13), 240);
  assert.deepEqual(race.riders.map((r) => r.taken), [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(race.riders.reduce((s, x) => s + x.lost, 0), 0);
});

test('peloton coupé en deux : la moitié la plus nombreuse est le peloton, à égalité la plus avancée', () => {
  const race = bare(9, (i) => (i < 4 ? 80 - i * 3 : -i * 3)); R.init(race, { kind: 'points', laps: 40 });
  drive(race, () => 13, 1);
  assert.equal(race.rules.field.riders.length, 5);
  const b = bare(8, (i) => (i < 4 ? 80 - i * 3 : -i * 3)); R.init(b, { kind: 'points', laps: 40 });
  drive(b, () => 13, 1);
  assert.equal(b.rules.field.riders[0].id, 'r0');
});

test('scratch : les tours d’abord, l’ordre à l’arrivée ensuite, avec des coureurs à +1 et à −1 tour', () => {
  const race = bare(10, (i) => -4 - i * 2.4); R.init(race, { kind: 'scratch', laps: 30 });
  drive(race, (i, rc) => (i === 9 ? (rc.riders[9].taken ? 13 : 15.2) : i === 8 ? (rc.riders[8].lost ? 13 : 11) : 13), 700);
  assert.ok(race.over);
  const st = R.standing(race);
  assert.equal(st[0].id, 'r9'); assert.equal(st[0].taken, 1); assert.equal(st[9].id, 'r8'); assert.equal(st[9].lost, 1);
});

test('la cloche sonne au passage de la tête, un tour avant chaque sprint et avant l\'arrivée', () => {
  for (const [kind, laps, want] of [['points', 30, [[9, 'sprint'], [19, 'sprint'], [29, 'dernier']]], ['scratch', 12, [[11, 'dernier']]], ['tempo', 12, [[4, 'sprint'], [11, 'dernier']]], ['keirin', 6, [[5, 'dernier']]]]) {
    const race = bare(5, (i) => -10 - i * 3), rung = []; R.init(race, { kind, laps }); race.onEvent = (e) => { if (e.type === 'cloche') rung.push([race.rules.lap, e.why, Math.max(...race.riders.map((r) => r.d))]); };
    drive(race, () => 14, laps * 25);
    assert.deepEqual(rung.map((x) => x.slice(0, 2)), want, kind);
    for (const [lap, , d] of rung) assert.ok(d >= lap * 250 && d < lap * 250 + 4, `${kind} : à la ligne (${d.toFixed(1)} m)`);
  }
});

test('course tempo : un point au premier de chaque tour, dès la fin du cinquième', () => {
  const race = bare(4, (i) => -4 - i * 2.4); R.init(race, { kind: 'tempo', laps: 20 });
  drive(race, () => 14, 420);
  assert.equal(race.riders[0].pts, 16); assert.equal(race.rules.sprints[0].lap, 5);
});

test('élimination : tous les deux tours le dernier sort, les deux derniers font un sprint', () => {
  const race = bare(6, (i) => -4 - i * 2.4); R.init(race, { kind: 'elimination', laps: R.lapsOf('elimination', 'court', 'm', 6) });
  assert.equal(race.rules.laps, 10);
  drive(race, () => 14, 300);
  assert.deepEqual(types(race, 'elimination').map((e) => e.id), ['r5', 'r4', 'r3', 'r2']);
  assert.deepEqual(R.standing(race).map((r) => r.id), ['r0', 'r1', 'r2', 'r3', 'r4', 'r5']);
  assert.ok(race.over);
});

test('la course s’arrête même si quelqu’un ne pédale plus', () => {
  const race = bare(5, (i) => -4 - i * 2.4); R.init(race, { kind: 'scratch', laps: 10 });
  drive(race, (i) => (i === 4 ? 0.1 : 14), 400);
  assert.ok(race.over); assert.equal(R.standing(race)[4].id, 'r4');
});

test('barème de l’omnium : 40, 38, 36… 2 au vingtième, 1 ensuite', () => {
  assert.deepEqual([1, 2, 3, 20, 21, 24].map(Q.omniumPts), [40, 38, 36, 2, 1, 1]);
});

test('keirin : personne devant le derny, même à fond ; il sort à trois tours de la fin', () => {
  const M = event('keirin', 6, { level: 'toi', me: { id: 'me', name: 'Moi', rider: AMATEUR } }), race = M.next(), me = race.riders.find((r) => r.human);
  let ahead = 0;
  play(race, (rc) => { me.ctl.mode = 'sprint'; if (rc.derny.on) for (const r of rc.riders) if (r.s > rc.derny.s - C.GAP + 0.01) ahead++; });
  assert.equal(ahead, 0);
  const out = race.events.find((e) => e.type === 'derny');
  assert.ok(Math.abs(out.v * 3.6 - 50 * race.k) < 0.5); assert.ok(race.over);
});
test('sans tactique, manual() rend bien la main', () => { manual(() => 0); assert.ok(globalThis.PYR.pisteTactique); });
