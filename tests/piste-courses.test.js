/* author : Hugo Joudrier-Faure */
/* Piste : les pistards, et des épreuves entières (allures, tours pris, équilibre des tactiques, omnium, tournoi). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { PYR, C, R, Q, V, AMATEUR, play, event } = require('./piste.js');
const P = PYR.pistards, L = V.L;
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const kmh = (race) => race.rules.laps * L / (race.rules.tWin - race.events.find((e) => e.type === 'depart').t) * 3.6;

test('pistards : assez de monde dans chaque épreuve, des profils plausibles, des pays connus', () => {
  for (const sex of ['m', 'f']) for (const f of ['vitesse', 'endurance']) assert.ok(P.all(sex, f).length >= 24, `${sex} ${f}`);
  const ids = new Set();
  for (const r of P.RIDERS) {
    assert.ok(!ids.has(r.id), r.id); ids.add(r.id); assert.ok(P.NATIONS[r.nat], r.name);
    const it = P.item(r), p = P.phys(it.data.rider, r.type), w = it.data.rider.weight;
    assert.ok(p.cp / w > 3.7 && p.cp / w < 7.6, `${r.name} cp ${(p.cp / w).toFixed(2)}`);
    assert.ok(p.pmax / w > 13 && p.pmax / w < 28, `${r.name} pmax ${(p.pmax / w).toFixed(1)}`);
  }
});

test('un pistard modifié dans la bibliothèque court avec son nouveau profil', () => {
  const r = P.RIDERS[0], rider = Object.assign({}, P.item(r).data.rider, { ftp: 111, cp: 111 });
  P.setOverrides([{ id: 'x', name: r.name, savedAt: 5, data: { rider } }]);
  assert.equal(P.find(r.id).data.rider.ftp, 111); assert.ok(P.find(r.id).edited);
  P.setOverrides([]); assert.ok(!P.find(r.id).edited);
});

test('adversaires « à ton niveau » : la même puissance critique que la tienne, par prise au vent', () => {
  const f = Q.field({ event: 'points', sex: 'm', level: 'toi', seed: 2, me: { id: 'me', name: 'Moi', rider: AMATEUR } });
  assert.equal(f.list.length, 20); assert.equal(f.list.filter((x) => x.human).length, 1);
  const o = f.list.filter((x) => !x.human).map((x) => x.phys.cp / x.phys.cda), me = f.list[0].phys;
  assert.ok(Math.abs(o.reduce((s, x) => s + x, 0) / o.length / (me.cp / me.cda) - 1) < 0.03); assert.ok(f.k < 0.95);
});

test('keirin : les trois façons de courir gagnent, et le 200 m final est celui des championnats du monde', () => {
  const win = { tete: 0, roue: 0, arriere: 0 }, last = [], N = 120;
  for (let i = 0; i < N; i++) {
    const race = event('keirin', 100 + i).next(); let t0 = NaN;
    play(race, (rc) => { if (Number.isNaN(t0)) { const h = rc.riders.reduce((a, b) => (a.d > b.d ? a : b)); if (h.d >= 1300) t0 = rc.t; } });
    assert.ok(race.over);
    win[R.standing(race)[0].ai.style]++; last.push(race.rules.tWin - t0);
  }
  for (const s in win) assert.ok(win[s] / N > 0.1 && win[s] / N < 0.6, `${s} ${win[s]}`);
  assert.ok(med(last) > 9.6 && med(last) < 11, `200 m : ${med(last)}`);
});

test('course aux points : allure, tours pris, plusieurs vainqueurs, et personne ne se chevauche longtemps', () => {
  for (const sex of ['m', 'f']) {
    const v = [], win = new Set(); let bad = 0, n = 0;
    for (let i = 0; i < 5; i++) {
      const race = event('points', 40 + i, { sex }).next();
      play(race, (rc) => { const a = R.active(rc); for (let x = 0; x < a.length; x++) for (let y = x + 1; y < a.length; y++) { n++; if (Math.abs(C.rel(a[x], a[y])) < 1.5 && Math.abs(a[x].h - a[y].h) < 0.35) bad++; } });
      assert.ok(race.over); v.push(kmh(race)); win.add(R.standing(race)[0].id);
      for (const r of race.riders) assert.ok(r.taken <= 3, `${r.name} ${r.taken} tours`);
    }
    assert.ok(sex === 'm' ? med(v) > 48 && med(v) < 55 : med(v) > 43 && med(v) < 51, `${sex} ${med(v)} km/h`);
    assert.ok(win.size > 1); assert.ok(bad / n < 2e-4, `chevauchements ${bad} / ${n}`);
  }
});

test('scratch, tempo, élimination : la course va au bout, le classement est complet', () => {
  for (const ev of ['scratch', 'tempo', 'elimination']) {
    const race = event(ev, 77).next(); play(race);
    assert.ok(race.over, ev); const st = R.standing(race); assert.equal(new Set(st.map((r) => r.id)).size, 20);
    assert.ok(kmh(race) > 45 && kmh(race) < 57, `${ev} ${kmh(race)}`);
  }
});

test('omnium : quatre courses, le barème des trois premières puis les points de la dernière', () => {
  const M = event('omnium', 21), kinds = [];
  for (;;) { const race = M.next(); if (!race) break; kinds.push(race.rules.kind); play(race); M.close(); }
  assert.deepEqual(kinds, ['scratch', 'tempo', 'elimination', 'points']); assert.ok(M.done);
  for (const x of M.standing) { assert.equal(x.detail.length, 4); assert.equal(x.detail.reduce((a, b) => a + b, 0), x.pts); }
  const p = M.standing.filter((x) => !x.out).map((x) => x.pts); assert.deepEqual(p, p.slice().sort((a, b) => b - a));
});

test('tournoi de keirin : toutes les issues se terminent', () => {
  const seen = new Set();
  for (const [rider, seed] of [[AMATEUR, 1], [AMATEUR, 2], [Object.assign({}, AMATEUR, { ftp: 420, pmax: 2300, weight: 90 }), 3], [Object.assign({}, AMATEUR, { ftp: 420, pmax: 2300, weight: 90 }), 4]]) {
    const M = event('tournoi', seed, { level: seed > 2 ? 'monde' : 'toi', me: { id: 'me', name: 'Moi', rider } }); let n = 0;
    while (!M.done && n++ < 6) { const race = M.next(); if (!race) break; race.riders.find((r) => r.human).ctl.mode = seed > 2 ? 'sprint' : 'tempo'; play(race); M.close(); seen.add(M.stage); }
    assert.ok(M.done && n <= 4);
  }
  assert.ok(seen.has('serie') && seen.has('repechage'));
});

test('joueur sur home trainer : la puissance du capteur passe telle quelle, sans jamais bloquer la course', () => {
  const race = event('scratch', 8, { level: 'toi', me: { id: 'me', name: 'Moi', rider: AMATEUR, measured: true } }).next(), me = race.riders.find((r) => r.human);
  me.ctl.P = 260; for (let i = 0; i < 200; i++) C.step(race);
  assert.ok(Math.abs(me.P - 260) < 1);
  me.ctl.P = 0; play(race); assert.ok(race.over);
});

test('joueur : la hauteur à la main', () => {
  const race = event('scratch', 8, { level: 'toi', me: { id: 'me', name: 'Moi', rider: AMATEUR } }).next(), me = race.riders.find((r) => r.human);
  me.ctl.auto = false; me.ctl.mode = 'seuil'; me.ctl.u = 1; for (let i = 0; i < 40; i++) C.step(race);
  assert.ok(me.h > 3, `h ${me.h}`); me.ctl.u = -1; for (let i = 0; i < 80; i++) C.step(race);
  assert.ok(me.h < 2.5);
});
