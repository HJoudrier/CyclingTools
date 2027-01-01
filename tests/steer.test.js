/* author : Hugo Joudrier-Faure */
/* Tests de la trajectoire manuelle (steer.js, Course 3D) : dynamique latérale, virages pris trop vite, frein du joueur, bas-côté et
 * sorties de route, chute sur un coureur tombé ; et de la trajectoire automatique (corde ou large, contourner un coureur tombé). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PYR, makeProfile, setupFor } = require('./helpers.js');

const Steer = PYR.steer, Race = PYR.race, Pel = PYR.peloton, Tac = PYR.tactics;

/** Segments d'un virage de deg° (> 0 à droite) de rayon R (m), par pas de 10 m. */
function arc(deg, R) {
  const n = Math.round((Math.abs(deg) * Math.PI / 180 * R) / 10);
  return Array.from({ length: n }, () => ({ len: 10, grade: 0, turn: Math.sign(deg) * (10 / R) * 180 / Math.PI }));
}

/** Un coureur piloté seul : ligne droite de pre m, un virage (deg, R), puis 600 m ; manual : trajectoire manuelle. */
function solo(o) {
  const { deg = 0, R = 30, pre = 300, v0 = 10, P = 0, manual = true, seed = 3, events = false, w = 6 } = o || {};
  const segs = deg ? [{ len: pre, grade: 0 }, ...arc(deg, R), { len: 600, grade: 0 }] : [{ len: pre + 900, grade: 0 }];
  const { course, setup, athlete } = setupFor(makeProfile(segs, { heading: 0 }), {}, { temperature: 20, roadWidth: w });
  const race = Race.create({ course, rules: { peloton: true, events }, seed, gustSeed: 1 });
  const r = Race.addRider(race, { id: 'me', name: 'Moi', human: true, setup, athlete, v0 });
  Tac.setMode(r, 'manual', 0);
  r.tac.cmd = P;
  Pel.setY(r, 0);
  if (manual) { r.lat.manual = true; r.lat.edgeMax = Steer.HALF_3D; Steer.init(r.lat); }
  return { race, r, course };
}

/** n secondes : la trajectoire avance par images de 50 ms (comme l'écran de jeu), puis une seconde de course. u(r) : commande. */
function drive(x, n, u, brake) {
  const { race, r, course } = x;
  for (let t = 0; t < n && !r.finished; t++) {
    if (r.lat.manual && !r.incident) {
      const grip = Steer.gripOf(course, r.cond);
      for (let k = 0; k < 20; k++) Steer.step(r.lat, 0.05, r.st.v, Steer.kappaAt(course, r.st.s + r.st.v * k * 0.05), u ? u(r) : 0, grip);
    }
    r.brakeIn = brake ? brake(r) : 0;
    Race.step(race);
  }
}

test('entrées : zone morte et courbe des axes, rampe des touches, inclinaison du téléphone', () => {
  assert.equal(Steer.axis(0.1), 0);
  assert.equal(Steer.axis(-0.05, 0.1), 0);
  assert.equal(Steer.axis(1), 1);
  assert.equal(Steer.axis(-1), -1);
  assert.ok(Steer.axis(0.5) > 0 && Steer.axis(0.5) < 0.5, 'précis au centre');
  let u = 0;
  for (let i = 0; i < 5; i++) u = Steer.keyRamp(u, 1, 0.05);
  assert.ok(Math.abs(u - 1) < 1e-9, `en appui : ${u}`);
  u = Steer.keyRamp(u, 0, 0.1);
  assert.ok(u > 0 && u < 1);
  for (let i = 0; i < 4; i++) u = Steer.keyRamp(u, 0, 0.05);
  assert.equal(u, 0);
  assert.equal(Steer.tiltAxis(2), 0);
  assert.equal(Steer.tiltAxis(-30), -1);
  assert.ok(Steer.tiltAxis(10) > 0.3 && Steer.tiltAxis(10) < 0.4);
});

test('dynamique : sans commande en ligne droite on reste sur sa voie ; la commande déplace à la vitesse latérale maximale au plus', () => {
  const L = Steer.init({ y: 0.5 });
  for (let i = 0; i < 40; i++) Steer.step(L, 0.05, 10, 0, 0, 6.6);
  assert.ok(Math.abs(L.y - 0.5) < 1e-9);
  const M = Steer.init({ y: 0 });
  let vMax = 0;
  for (let i = 0; i < 40; i++) { Steer.step(M, 0.05, 10, 0, 1, 6.6); vMax = Math.max(vMax, M.vy); }
  assert.ok(M.y > 2 && M.y < 2 * Steer.VY_MAX, `y = ${M.y}`);
  assert.ok(vMax <= Steer.vyMax(10) + 1e-9);
  // à l'arrêt, pas de déplacement de côté
  const S = Steer.init({ y: 0 });
  Steer.step(S, 1, 0, 0, 1, 6.6);
  assert.equal(S.y, 0);
});

test('virage : sous l\'adhérence on suit la route, trop vite on est poussé vers l\'extérieur', () => {
  const k = 1 / 25, grip = 6.6;                  // virage de 25 m vers les y positifs ; vitesse limite √(6,6 × 25) ≈ 12,8 m/s
  const slow = Steer.init({ y: 0 }), fast = Steer.init({ y: 0 });
  for (let i = 0; i < 60; i++) { Steer.step(slow, 0.05, 11, k, 0, grip); Steer.step(fast, 0.05, 15, k, 0, grip); }
  assert.ok(Math.abs(slow.y) < 1e-9, `lent : ${slow.y}`);
  assert.ok(fast.y < -1.5, `trop vite : ${fast.y} (vers l'extérieur)`);
  assert.ok(fast.drift < 0);
  // à la corde la courbure est plus serrée : on décroche à une vitesse plus basse qu'à l'extérieur
  const inside = Steer.init({ y: 2 }), outside = Steer.init({ y: -2 });
  for (let i = 0; i < 20; i++) { Steer.step(inside, 0.05, 12.6, k, 0, grip); Steer.step(outside, 0.05, 12.6, k, 0, grip); }
  assert.ok(inside.y < 2 - 0.03, `corde : ${inside.y}`);
  assert.ok(Math.abs(outside.y + 2) < 1e-9, `extérieur : ${outside.y}`);
});

test('trajectoire manuelle : pas de freinage automatique en virage, le frein du joueur ralentit', () => {
  // virage serré (rayon ≈ 20 m, limite du pilote automatique ≈ 9,4 m/s) abordé à 12 m/s : le pilote automatique freine, pas la
  // trajectoire manuelle (qui le passe de justesse, sous l'adhérence du joueur)
  const auto = solo({ deg: 90, R: 10, pre: 60, v0: 11, P: 280, manual: false });
  const man = solo({ deg: 90, R: 10, pre: 60, v0: 11, P: 280 });
  let brAuto = 0, brMan = 0, vAuto = Infinity, vMan = Infinity;
  for (let t = 0; t < 12; t++) {
    drive(auto, 1); drive(man, 1);
    if (auto.r.st.braking) brAuto++;
    if (man.r.st.braking) brMan++;
    if (Math.abs(Steer.kappaAt(auto.course, auto.r.st.s)) > 0.03) vAuto = Math.min(vAuto, auto.r.st.v);
    if (Math.abs(Steer.kappaAt(man.course, man.r.st.s)) > 0.03) vMan = Math.min(vMan, man.r.st.v);
  }
  assert.ok(brAuto > 0, 'freinage automatique');
  assert.equal(brMan, 0, 'pas de freinage automatique');
  assert.ok(vMan > vAuto + 1, `dans le virage : ${vMan.toFixed(1)} m/s en manuel, ${vAuto.toFixed(1)} m/s en automatique`);
  // frein du joueur : bien plus de vitesse perdue qu'en roue libre
  const a = solo({ v0: 12 }), b = solo({ v0: 12 });
  drive(a, 3, null, () => 1);
  drive(b, 3, null, () => 0);
  assert.ok(a.r.st.v < b.r.st.v - 3, `frein ${a.r.st.v.toFixed(1)} m/s, roue libre ${b.r.st.v.toFixed(1)} m/s`);
  assert.ok(a.r.st.braking);
});

test('virage trop vite sans freiner : sortie de route ; en freinant on passe', () => {
  const fast = solo({ deg: 90, R: 10, pre: 60, v0: 14, P: 400 });
  drive(fast, 12);
  const out = fast.race.events.some((e) => e.type === 'offroad' || e.type === 'verge' || (e.type === 'crash' && e.cause));
  assert.ok(out, 'bas-côté ou sortie de route');
  const careful = solo({ deg: 90, R: 10, pre: 60, v0: 14, P: 400 });
  // on freine jusqu'à 9 m/s avant le virage, puis on le prend
  drive(careful, 25, null, (r) => (r.st.v > 9 ? 1 : 0));
  assert.ok(!careful.race.events.some((e) => e.type === 'offroad' || e.type === 'verge' || (e.type === 'crash' && e.cause)), 'reste sur la route');
});

test('bas-côté : roulement ×3 ; sortie de route : chute d\'autant plus probable qu\'on va vite', () => {
  const road = solo({ v0: 8 }), verge = solo({ v0: 8 });
  verge.r.lat.y = Steer.edgeOf(verge.course, 0, Steer.HALF_3D) + 0.5;
  Race.step(road.race); Race.step(verge.race);
  assert.ok(Math.abs(verge.r.cond.crr / road.r.cond.crr - 3) < 1e-9);
  // risques
  assert.ok(Steer.vergeRisk(15 / 3.6) < 0.01 && Steer.vergeRisk(40 / 3.6) > 0.2);
  assert.ok(Steer.exitRisk(15 / 3.6) < 0.1 && Steer.exitRisk(50 / 3.6) > 0.9);
  for (let k = 10; k < 60; k += 5) assert.ok(Steer.exitRisk((k + 5) / 3.6) >= Steer.exitRisk(k / 3.6));
  // sur des tirages : sortir à 45 km/h fait chuter bien plus souvent qu'à 15 km/h
  const crashes = (v) => {
    let n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const x = solo({ v0: v / 3.6, seed });
      x.r.lat.y = Steer.edgeOf(x.course, 0, Steer.HALF_3D) + Steer.VERGE + 0.5;
      Race.step(x.race);
      if (x.r.incident) { n++; assert.equal(x.r.incident.cause, 'offroad'); }
      else assert.ok(x.race.events.some((e) => e.type === 'offroad'), 'sortie sans chute');
    }
    return n;
  };
  const lo = crashes(15), hi = crashes(45);
  assert.ok(lo < 10 && hi > 30, `chutes : ${lo}/40 à 15 km/h, ${hi}/40 à 45 km/h`);
});

test('après une chute en trajectoire manuelle, on repart sur la chaussée', () => {
  const x = solo({ v0: 11 });
  x.r.lat.y = Steer.edgeOf(x.course, 0, Steer.HALF_3D) + Steer.VERGE + 1;
  Race.incident(x.race, x.r, 'crash', 'offroad');
  for (let t = 0; t < 60 && x.r.incident; t++) Race.step(x.race);
  Race.step(x.race);
  assert.ok(!x.r.incident);
  assert.equal(Steer.zone(x.r.lat.y, Steer.edgeOf(x.course, x.r.st.s, Steer.HALF_3D)), 'road');
});

test('rouler sur un coureur tombé fait chuter (souvent) ; le pilote automatique le contourne', () => {
  let n = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const x = solo({ v0: 9, seed });
    const { setup, athlete } = setupFor(makeProfile([{ len: 1200, grade: 0 }]));
    const o = Race.addRider(x.race, { id: 'o', name: 'Tombé', setup, athlete, v0: 0 });
    o.st.s = 15; Pel.setY(o, 0); Race.incident(x.race, o, 'crash');
    o.incident.until = 1e9;
    for (let t = 0; t < 3 && !x.r.incident; t++) { o.lat.y = 0; drive(x, 1); } // il est resté au milieu de la route
    if (x.r.incident && x.r.incident.cause === 'pileup') n++;
  }
  assert.ok(n >= 12, `chutes : ${n}/20`);
  // pilote automatique : on passe à côté
  const y = solo({ v0: 9, manual: false });
  y.r.lat.linePref = 'inside';
  const { setup, athlete } = setupFor(makeProfile([{ len: 1200, grade: 0 }]));
  const o = Race.addRider(y.race, { id: 'o', name: 'Tombé', setup, athlete, v0: 0 });
  o.st.s = 40; Race.incident(y.race, o, 'crash');
  o.incident.until = 1e9;
  let minGap = Infinity;
  for (let t = 0; t < 8; t++) {
    o.lat.y = 0;                                  // couché au milieu de la route
    Race.step(y.race);
    if (Math.abs(y.r.st.s - o.st.s) < 3) minGap = Math.min(minGap, Math.abs(y.r.lat.y - o.lat.y));
  }
  assert.ok(minGap >= 0.6, `écart en passant : ${minGap.toFixed(2)} m`);
});

test('peloton : la position d\'un coureur en trajectoire manuelle est gardée telle quelle', () => {
  const x = solo({ v0: 10 });
  x.r.lat.y = 1.234;
  Race.step(x.race);
  assert.equal(x.r.lat.y, 1.234);
  x.r.lat.y = 0.5;
  Race.step(x.race);
  assert.equal(x.r.lat.prevY, 1.234, 'position du début de la seconde');
  assert.equal(x.r.lat.y, 0.5);
});

test('pilote automatique large : à l\'extérieur du virage, un peu plus vite', () => {
  const run = (pref) => {
    const x = solo({ deg: 90, R: 30, pre: 200, v0: 10, P: 260, manual: false });
    x.r.lat.linePref = pref;
    let ySum = 0, nIn = 0, mul = 1;
    for (let t = 0; t < 80 && !x.r.finished; t++) {
      Race.step(x.race);
      const k = Steer.kappaAt(x.course, x.r.st.s);
      if (Math.abs(k) > 0.02) { ySum += x.r.lat.y * Math.sign(k); nIn++; mul = Math.max(mul, x.r.cond.vlimMul); }
    }
    return { y: ySum / Math.max(1, nIn), mul };
  };
  const inside = run('inside'), wide = run('wide');
  assert.ok(inside.y > 0.5, `corde : ${inside.y.toFixed(2)}`);
  assert.ok(wide.y < -0.5, `large : ${wide.y.toFixed(2)}`);
  assert.ok(wide.mul > 1.02 && inside.mul === 1);
});

test('déterminisme : deux parties identiques donnent la même trajectoire', () => {
  const one = () => { const x = solo({ deg: 60, R: 25, pre: 80, v0: 12, events: true }); drive(x, 20, (r) => (r.st.t % 6 < 3 ? 0.6 : -0.4)); return [x.r.st.s, x.r.lat.y, x.race.events.length]; };
  assert.deepEqual(one(), one());
});

test('frein du joueur aussi en trajectoire automatique (bouton Freiner) ; les coureurs virtuels l\'ignorent', () => {
  const a = solo({ v0: 12, manual: false }), b = solo({ v0: 12, manual: false });
  drive(a, 3, null, () => 1);
  drive(b, 3, null, () => 0);
  assert.ok(a.r.st.v < b.r.st.v - 3, `frein ${a.r.st.v.toFixed(1)} m/s, roue libre ${b.r.st.v.toFixed(1)} m/s`);
  assert.ok(a.r.st.braking);
  const c = solo({ v0: 12, manual: false });
  c.r.human = false;
  drive(c, 3, null, () => 1);
  assert.ok(Math.abs(c.r.st.v - b.r.st.v) < 0.01, 'un coureur non piloté ne freine pas');
});

/* ---------- commandes du casque ---------- */

test('casque : A sprinte, les grips règlent la consigne, B et la gâchette droite se tiennent ; mêmes commandes à la manette', () => {
  require('../Commun/js/engine/tilt.js'); require('../Commun/js/jeu/steer-input.js');
  const I = PYR.steerInput, real = performance.now, got = [];
  let t = 1000; performance.now = () => t;
  const keep = I.onAction; I.onAction = (act, src) => got.push(src + ':' + act);
  const send = (on, src = 'vr', axes = [0, 0, 0, 0]) => { const b = new Array(17).fill(0); for (const k in on) b[k] = on[k]; I.padState({ src, axes, buttons: b }); };
  try {
    for (let i = 0; i < 3; i++) { send({ 0: 1 }); t += 50; send({}); t += 50; }
    assert.deepEqual(got.splice(0), ['vr:accel', 'vr:accel', 'vr:accel'], 'A : un cran de sprint par appui');
    send({ 5: 1 }); send({}); send({ 4: 1 }); send({}); assert.deepEqual(got.splice(0), ['vr:up', 'vr:down']);
    send({ 5: 1 }); for (let i = 0; i < 20; i++) { t += 50; send({ 5: 1 }); } assert.ok(got.length >= 3 && got.every((x) => x === 'vr:up'), 'grip tenu : la consigne continue de monter'); got.length = 0;
    send({ 1: 1, 7: 1 }, 'vr', [1, 0, 0, 0]);
    assert.deepEqual(got, [], 'B et la gâchette droite ne déclenchent rien : ils se tiennent');
    assert.deepEqual(I.held(), { u: 1, throttle: 1, wheel: true }); assert.equal(I.read(0.02).u, 1);
    send({ 7: 0.53 }); assert.ok(Math.abs(I.held().throttle - 0.5) < 0.01); assert.equal(I.held().wheel, false); send({ 7: 0.04 }); assert.equal(I.held().throttle, 0);
    // une manette branchée en même temps ne fait pas répéter les boutons du casque
    send({ 0: 1 }); send({}, 'gamepad'); send({ 0: 1 }); assert.deepEqual(got.splice(0), ['vr:accel']);
    // mêmes commandes à la manette Xbox : chaque bouton du casque y fait la même chose, tenu ou pressé
    t += 1000; send({}); send({}, 'gamepad');
    for (const b of [0, 1, 2, 3, 4, 5, 6, 7, 10, 11]) {
      const seen = ['vr', 'gamepad'].map((src) => { t += 1000; got.length = 0; send({ [b]: 1 }, src, [0.9, 0, 0, 0]); const o = { acts: got.map((x) => x.split(':')[1]), held: I.held(), read: I.read(0.02).brake }; send({}, src); return o; });
      assert.deepEqual(seen[1], seen[0], 'bouton ' + b);
    }
    got.length = 0; for (const b of [12, 13, 14, 15]) { send({ [b]: 1 }, 'gamepad'); send({}, 'gamepad'); }
    assert.deepEqual(got.splice(0), ['gamepad:front', 'gamepad:cover', 'gamepad:relay', 'gamepad:moveup'], 'la croix, que le casque n\'a pas : les ordres');
    // la page lit elle-même la manette : le même état, relayé en retard par la vue 3D, ne refait pas l'appui
    const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), press = (v) => ({ connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ value: i === 0 ? v : 0 })) });
    let v = 1; Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [press(v)] } });
    try { t += 50; I.read(0.02); send({}, 'gamepad'); I.read(0.02); send({ 0: 1 }, 'gamepad'); I.read(0.02); assert.deepEqual(got.splice(0), ['gamepad:accel'], 'un appui, un cran'); v = 0; I.read(0.02); } finally { if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator; }
    send({ 1: 1, 7: 1 }); t += 1000; assert.equal(I.held(), null, 'contrôleur éteint : rien ne reste enfoncé');
  } finally { performance.now = real; I.onAction = keep; I.release(); }
});

test('casque, B tenu : une seule roue, celle de devant, même quand elle attaque', () => {
  const { DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js');
  const { course, setup, athlete } = setupFor(makeProfile([{ len: 12000, grade: 0 }], { heading: 0 }), {}, { temperature: 20 });
  const race = Race.create({ course, rules: { peloton: true }, seed: 5, gustSeed: 1 });
  const me = Race.addRider(race, { id: 'me', name: 'Moi', human: true, setup, athlete, v0: 8 });
  Race.addBots(race, { n: 5, level: 'equal', rider: DEFAULT_RIDER, bike: DEFAULT_BIKE, v0: 8 }); Pel.grid(race);
  Tac.setMode(me, 'manual', 0); me.tac.cmd = 190;
  for (let i = 0; i < 60; i++) Race.step(race);
  Tac.setMode(me, 'follow', race.t); me.tac.glue = { id: null };
  const wheels = new Set(); let far = 0;
  for (let i = 0; i < 240; i++) { Race.step(race); wheels.add(me.tac.wheel); const w = race.riders.find((r) => r.id === me.tac.wheel); if (i >= 90) far = Math.max(far, w.st.s - me.st.s); }
  assert.equal(wheels.size, 1); assert.ok(far < 15, `à ${far.toFixed(1)} m au plus, même quand elle relance`);
  const w = race.riders.find((r) => r.id === me.tac.wheel);
  Tac.setMode(w, 'attack', race.t);
  for (let i = 0; i < 15; i++) Race.step(race);
  assert.equal(me.tac.wheel, w.id); assert.ok(w.st.s - me.st.s < 20, 'on saute dans sa roue');
  Tac.setMode(me, 'manual', race.t); assert.equal(me.tac.glue, null, 'relâché : plus de roue attitrée');
});
