/* author : Hugo Joudrier-Faure */
/* Piste : la forme du vélodrome, et la seconde de course (énergie, hauteur, abri, place occupée). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { PYR, C, V, PHYS, bare, manual } = require('./piste.js');

test('vélodrome : 250 m à la ligne noire, 42 à 43° dans les virages, et la piste se referme', () => {
  const a = V.at(0, 0.2, 0), b = V.at(V.L - 1e-6, 0.2, 0);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.01, 'raccord');
  let d = 0, p = a, bank = 0, flat = 1;
  for (let s = 0.25; s <= V.L; s += 0.25) { const q = V.at(s, 0.2, 0); d += Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); p = q; bank = Math.max(bank, q.bank); flat = Math.min(flat, q.bank); }
  assert.ok(Math.abs(d - 250) < 0.7, `tour mesuré : ${d}`);
  assert.ok(bank > 41 * Math.PI / 180 && bank < 45 * Math.PI / 180); assert.ok(flat > 10 * Math.PI / 180 && flat < 15 * Math.PI / 180);
});

test('vélodrome : rouler haut rallonge le tour', () => {
  assert.ok(Math.abs(V.lap(V.BLACK) - 250) < 0.05);
  const blue = V.lap(V.BLUE) - 250;
  assert.ok(blue > 8 && blue < 14, `ligne bleue : +${blue} m`);
  assert.ok(V.lap(6) > V.lap(4));
});

test('sans air ni roulement, l’énergie se conserve quand on monte puis redescend dans les planches', () => manual(() => {
  const race = bare(1, () => 40, { cda: 0 }), r = race.riders[0];
  r.mass = 85; const crr = r.mass; const e0 = C.energy(r); let hi = 0, lo = 99, work = 0;
  for (let i = 0; i < 240; i++) {
    r.cmd.P = 0; r.cmd.hT = i < 60 ? 5 : 0.35; const s0 = r.s, v0 = r.v;
    C.step(race); work += C.drag(r, v0, s0) * (r.s - s0);        // ce que le roulement a pris
    hi = Math.max(hi, r.h); lo = Math.min(lo, r.v);
  }
  assert.ok(hi > 4.5 && lo < 13.2, 'il monte, et perd de la vitesse');
  assert.ok(Math.abs(C.energy(r) + work - e0) < 0.02 * e0, `écart ${((C.energy(r) + work - e0) / e0 * 100).toFixed(2)} %`);
  assert.equal(crr, 85);
}));

test('plonger du haut des planches donne de la vitesse', () => manual(() => {
  const go = (h, hT) => { const race = bare(1, () => 210, {}), r = race.riders[0]; r.h = h; for (let i = 0; i < 16; i++) { r.cmd.P = 380; r.cmd.hT = hT; C.step(race); } return r.v; };
  const gain = (go(5, 0.35) - go(0.35, 0.35)) * 3.6;
  assert.ok(gain > 4 && gain < 18, `+${gain.toFixed(1)} km/h`);
}));

test('l’abri vient de la place réelle : un coureur qui a un tour d’avance abrite comme les autres, de part et d’autre de la ligne', () => manual(() => {
  for (const at of [100, 1.5]) {
    const race = bare(2, (i) => (i ? at + V.L : at - 2.3)), r = race.riders[0];
    r.s = r.d = at - 2.3 + (at < 2 ? V.L : 0); race.riders[1].s = at + V.L * 3;
    r.cmd.P = 300; C.step(race);
    assert.ok(r.R > 0.25, `abri à ${at} m : ${r.R}`);
  }
}));

test('personne ne traverse personne', () => manual(() => {
  const race = bare(2, (i) => i * 12); race.riders[1].v = 11;
  for (let i = 0; i < 80; i++) { race.riders[0].cmd.P = 900; race.riders[1].cmd.P = 250; C.step(race); assert.ok(Math.abs(race.riders[1].s - race.riders[0].s) > C.GAP - 0.02 || Math.abs(race.riders[0].h - race.riders[1].h) > 0.5); }
}));

test('W′ : il se vide au-dessus de la puissance critique, revient en dessous, et la puissance baisse avec lui', () => manual(() => {
  const race = bare(1, () => 0), r = race.riders[0], p0 = C.available(r);
  for (let i = 0; i < 120; i++) { r.cmd.P = 1500; C.step(race); }
  const low = r.w; assert.ok(low < 0.35 * PHYS.w0); assert.ok(C.available(r) < 0.75 * p0);
  for (let i = 0; i < 400; i++) { r.cmd.P = 120; C.step(race); }
  assert.ok(r.w > low + 3000);
}));

test('sous 25 km/h, le vélo ne tient plus en haut du virage', () => manual(() => {
  const race = bare(1, () => 40), r = race.riders[0]; r.v = 4; r.h = 5; r.ctl.auto = true;
  for (let i = 0; i < 20; i++) { r.v = 4; r.cmd.P = 100; r.cmd.hT = 5; C.step(race); }
  assert.ok(r.h < 4.7, `h ${r.h}`);
}));

test('les échanges avec la vue ne modifient rien : deux courses de même graine sont identiques', () => {
  const { Q } = require('./piste.js');
  const run = () => { const f = Q.field({ event: 'scratch', sex: 'm', level: 'monde', seed: 12 }), race = Q.start({ kind: 'scratch', laps: 20, list: f.list, k: f.k, seed: 12 }); for (let i = 0; i < 600; i++) C.step(race); return race.riders.map((r) => [r.id, r.s, r.h, r.w]); };
  assert.deepEqual(run(), run());
  assert.ok(PYR.pisteCourse === C);
});
