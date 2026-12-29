/* author : Hugo Joudrier-Faure */
/* Physique des virages dans la course (règle `grip`) : tout le peloton roule dans l'axe de ses roues, sans se chevaucher ni sortir de la route ;
 * chutes par perte d'adhérence, glissade, reprise ; sans la règle, le moteur est celui d'avant. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PYR, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js');

const Race = PYR.race, Pel = PYR.peloton, H = PYR.handling, Steer = PYR.steer, Tac = PYR.tactics, Dr = PYR.draft;
const turns = (n, g) => { const a = [{ len: 400, grade: 0 }]; for (let k = 0; k < n; k++) { for (let i = 0; i < 5; i++) a.push({ len: 10, grade: g, turn: k % 2 ? -24 : 24 }); a.push({ len: 200, grade: g }); } a.push({ len: 400, grade: 0 }); return a; };

function pack(o) {
  o = Object.assign({ n: 24, g: -0.05, seed: 4, events: false, grip: true, surface: null, turns: 8 }, o);
  const { course } = setupFor(makeProfile(turns(o.turns, o.g), { ele0: 1200 }), { surfaces: o.surface ? [{ startKm: 0, endKm: 9, surface: o.surface }] : [] }, { temperature: 20, roadWidth: 6 });
  const race = Race.create({ course, rules: { peloton: true, events: o.events, grip: o.grip }, seed: o.seed, gustSeed: 1 });
  Race.addBots(race, { n: o.n, level: 'equal', rider: DEFAULT_RIDER, bike: DEFAULT_BIKE, v0: 0 });
  Pel.grid(race);
  return race;
}
/** Le joueur seul ; manual : images de 50 ms comme à l'écran, u(r) la commande, brake(r) le frein. */
function solo(o) {
  o = Object.assign({ g: 0, v0: 9, P: 0, seed: 3, events: false, manual: true, aid: 'none', surface: null, n: 1 }, o);
  const { course, setup, athlete } = setupFor(makeProfile(turns(o.n, o.g), { ele0: 900 }), { surfaces: o.surface ? [{ startKm: 0, endKm: 9, surface: o.surface }] : [] }, { temperature: 20, roadWidth: 6 });
  const race = Race.create({ course, rules: { peloton: true, events: o.events, grip: true }, seed: o.seed, gustSeed: 1 });
  const r = Race.addRider(race, { id: 'me', name: 'Moi', human: true, setup, athlete, v0: o.v0 });
  Tac.setMode(r, 'manual', 0);
  r.tac.cmd = o.P; r.lat.edgeMax = 3; r.lat.manual = o.manual; r.lat.stepY = 0; r.lat.guard = !!o.guard;
  return { race, r, course, aid: o.aid, guard: !!o.guard, over: 0 };
}
function drive(x, n, u, brake) {
  const { race, r, course } = x;
  for (let t = 0; t < n && !r.finished; t++) {
    const b = brake ? brake(r) : 0;
    r.brakeIn = b;
    for (let k = 0; k < 20 && !r.incident && !r.lat.fall; k++) {
      const s = r.st.s + r.st.v * k * 0.05;
      const edge = x.guard ? Math.min(Steer.edgeOf(course, s, 3), Steer.edgeOf(course, s + r.st.v, 3)) : 0;
      const imposed = x.guard ? Math.max(0, r.prevV - r.st.v) : 0;
      H.manual(r.lat, 0.05, u ? u(r, H.kappaAt(course, s)) : 0, { v: r.st.v, kappa: H.kappaAt(course, s), mu: r.lat.mu || 0.8, brake: b * r.ctx.aBrake + imposed, aid: x.aid, edge, kappaAhead: x.guard ? H.kappaAt(course, s + 0.25 * r.st.v) : undefined });
      x.over = Math.max(x.over, Math.abs(r.lat.y) - Steer.edgeOf(course, s, 3));
    }
    Race.step(race);
  }
}

test('peloton : personne n\'avance en travers, ne chevauche son voisin, ne quitte la route ni ne tombe sans se tromper', () => {
  for (const surface of [null, 'gravel_loose', 'wet']) {
    const race = pack({ surface });
    let moved = 0;
    for (let t = 0; t < 260 && race.riders.some((r) => !r.finished); t++) {
      Race.step(race);
      const on = race.riders.filter((r) => !r.finished).sort((a, b) => b.st.s - a.st.s);
      for (const r of on) {
        const L = r.lat, dy = Math.abs(L.y - L.prevY), v = 0.5 * (r.prevV + r.st.v);
        moved = Math.max(moved, dy);
        assert.ok(dy <= 0.36 * Math.max(v, r.prevV) + 0.02, `décalage de ${dy.toFixed(2)} m en 1 s à ${v.toFixed(1)} m/s`);
        assert.ok(Math.abs(L.y) <= 2.66, `sur la chaussée : ${L.y}`);
        assert.equal(L.slip, 0);
        assert.ok(L.phi === 0 || G(L.phi) <= 0.93 * L.mu, 'dans son adhérence');
      }
      for (let i = 0; i + 1 < on.length; i++) for (let j = i + 1; j < on.length && on[i].st.s - on[j].st.s < Dr.BIKE; j++) assert.ok(Math.abs(on[i].lat.y - on[j].lat.y) >= 0.47);
    }
    assert.ok(moved > 0.5 && !race.events.some((e) => e.type === 'crash'));
  }
});
const G = (phi) => Math.tan(Math.abs(phi));

test('peloton : on se penche du bon côté, d\'après la vitesse et le virage', () => {
  const race = pack({ n: 8 });
  let seen = 0;
  for (let t = 0; t < 200; t++) {
    Race.step(race);
    for (const r of race.riders) {
      const k = H.kappaAt(race.course, r.st.s);
      if (r.finished || Math.abs(k) < 0.03 || r.st.v < 6) continue;
      seen++;
      assert.ok(r.lat.phi * k > 0, 'penché vers l\'intérieur');
    }
  }
  assert.ok(seen > 40);
});

test('départ arrêté : aucun décalage à vitesse nulle', () => {
  const { race, r } = solo({ v0: 0, manual: false });
  Pel.steerTo(r, 2, 0, 30, race.course);
  for (let t = 0; t < 4; t++) Race.step(race);
  assert.equal(r.st.v, 0);
  assert.equal(r.lat.y, 0);
});

test('sans la règle, rien ne change : ni les temps, ni les positions, ni les défis et courses en direct déjà créés', () => {
  assert.equal(Race.normRules({ peloton: true }).grip, false);
  assert.equal(Race.normRules({ grip: true }).grip, false, 'seulement avec le peloton en 2D');
  assert.equal(Race.normRules({ grip: true, peloton: true }).grip, true);
  const race = pack({ grip: false });
  for (let t = 0; t < 60; t++) Race.step(race);
  assert.ok(race.riders.every((r) => r.lat.phi === 0 && r.lat.psi === 0 && !r.cond.vLimArr));
});

test('déterminisme : deux courses identiques, incidents compris, donnent le même résultat', () => {
  const one = () => { const race = pack({ events: true, surface: 'wet', n: 12 }); for (let t = 0; t < 150; t++) Race.step(race); return race.riders.map((r) => [r.st.s, r.lat.y, r.lat.psi]).concat(race.events.length); };
  assert.deepEqual(one(), one());
});

test('incidents : un coureur qui rate son virage sur route mouillée glisse et tombe ; pas sans l\'option', () => {
  const falls = (events) => { let n = 0; for (let seed = 1; seed <= 6; seed++) { const race = pack({ events, surface: 'wet', n: 20, seed, g: -0.06 }); let done = false;
    for (let t = 0; t < 200; t++) { if (!done && t === 60) { for (const r of race.riders) { r.lat.turn = true; r.lat.err = events ? 1.6 : 0; } } Race.step(race); }
    n += race.events.filter((e) => e.type === 'crash' && e.cause === 'slide').length; } return n; };
  assert.ok(falls(true) >= 1);
  assert.equal(falls(false), 0);
});

test('manuel sans aide : direction lâchée, on sort du virage ; avec l\'aide complète, la même vitesse passe', () => {
  const out = solo({ v0: 9, P: 150 });
  drive(out, 60);
  assert.ok(out.race.events.some((e) => e.type === 'verge' || e.type === 'offroad' || e.type === 'crash'));
  const ok = solo({ v0: 9, P: 150, aid: 'full' });
  drive(ok, 130);
  assert.ok(ok.r.finished && !ok.race.events.some((e) => ['verge', 'offroad', 'crash'].includes(e.type)));
});

test('« Rester sur la route » : quoi que fasse le joueur, ni bas-côté, ni sortie, ni glissade, et le vélo ralentit pour les virages', () => {
  const rnd = PYR.util.mulberry32(7), hands = { lachée: null, droite: () => 1, gauche: () => -1, 'au hasard': (() => { let u = 0, k = 0; return () => { if (k++ % 15 === 0) u = 2 * rnd() - 1; return u; }; })() };
  for (const surface of [null, 'wet', 'gravel_loose']) for (const aid of ['none', 'light', 'full']) for (const [name, u] of Object.entries(hands)) {
    const x = solo({ v0: 14, P: 250, g: -0.06, n: 6, surface, aid, guard: true });
    drive(x, 260, u);
    const what = `${surface || 'sec'}, aide ${aid}, direction ${name}`;
    assert.ok(x.r.finished, what + ' : arrive');
    assert.deepEqual(x.race.events.filter((e) => ['verge', 'offroad', 'crash'].includes(e.type)).map((e) => e.type), [], what);
    assert.ok(x.over <= 0, `${what} : ${x.over.toFixed(2)} m hors de la chaussée`);
  }
  const free = solo({ v0: 14, P: 250, g: -0.06, n: 6 });
  drive(free, 260);
  assert.ok(free.race.events.some((e) => ['verge', 'offroad', 'crash'].includes(e.type)), 'sans elle, la même descente finit hors de la route');
});

test('manuel sans aide : en se penchant ce qu\'il faut, on prend le virage', () => {
  // un pilote simple : il regarde où il va et penche en proportion
  const pilot = (r, k) => { const L = r.lat, v = r.st.v, a = v * v * k * 1.05 - 4 * v * Math.sin(L.psi) - 1.5 * L.y; return Math.max(-1, Math.min(1, a / (H.SAFE * H.MU_REF * H.G))); };
  const x = solo({ v0: 8, P: 150 });
  drive(x, 130, pilot);
  assert.ok(x.r.finished && !x.race.events.some((e) => ['verge', 'offroad', 'crash'].includes(e.type)));
});

test('manuel : garder la direction à fond hors de la route ne répète pas « sortie de route » chaque seconde', () => {
  const x = solo({ v0: 4, P: 120 });
  drive(x, 20, () => 1);
  const n = x.race.events.filter((e) => e.type === 'offroad').length;
  assert.ok(n === 1 || (n === 0 && x.race.events.some((e) => e.type === 'crash')), `${n} sorties annoncées`);
});

test('manuel : direction à fond sur route mouillée, on glisse et on tombe ; sur sec, le pneu tient', () => {
  const x = solo({ v0: 9, surface: 'wet' });
  for (let t = 0; t < 6 && !x.r.incident; t++) drive(x, 1, () => 1);
  assert.equal(x.r.incident && x.r.incident.cause, 'slide');
  const y = solo({ v0: 9 });
  drive(y, 1, () => 1);
  assert.ok(!y.r.incident && y.r.lat.slip === 0);
});

test('chute : le coureur glisse en ralentissant, reste au sol, puis repart droit sur la chaussée', () => {
  const x = solo({ v0: 12, surface: 'wet' });
  drive(x, 1);
  Race.incident(x.race, x.r, 'crash', 'slide');
  const s0 = x.r.st.s; let prev = Infinity;
  for (let t = 0; t < 6; t++) { const a = x.r.st.s; drive(x, 1); const d = x.r.st.s - a; assert.ok(d <= prev + 1e-9); prev = d; }
  assert.ok(x.r.st.s - s0 > 8 && x.r.st.s - s0 < 40 && prev === 0, `glissade de ${(x.r.st.s - s0).toFixed(1)} m`);
  for (let t = 0; t < 60 && x.r.incident; t++) Race.step(x.race);
  assert.ok(!x.r.incident && x.r.lat.psi === 0 && x.r.lat.phi === 0 && Math.abs(x.r.lat.y) < 3);
});

test('chute juste avant l\'arrivée : la glissade ne franchit pas la ligne', () => {
  const x = solo({ v0: 14 });
  x.r.st.s = x.course.length - 6;
  Race.incident(x.race, x.r, 'crash', 'slide');
  for (let t = 0; t < 5; t++) Race.step(x.race);
  assert.ok(!x.r.finished && x.r.st.s < x.course.length);
});

test('séance d\'entraînement (course mise en scène) : on ne tombe jamais', () => {
  const x = solo({ v0: 10, surface: 'wet' });
  x.r.staged = true;
  drive(x, 25, () => 1);
  assert.ok(!x.race.events.some((e) => e.type === 'crash'));
});

test('gravier meuble : le pilote automatique ralentit assez pour passer', () => {
  const vmin = (surface) => {
    const { course, setup, athlete } = setupFor(makeProfile(turns(2, -0.04), { ele0: 900 }), { surfaces: surface ? [{ startKm: 0, endKm: 9, surface }] : [] }, { temperature: 20 });
    const race = Race.create({ course, rules: { peloton: true, grip: true }, seed: 1, gustSeed: 1 });
    const r = Race.addRider(race, { id: 'me', name: 'Moi', human: true, setup, athlete, v0: 8 });
    Tac.setMode(r, 'manual', 0); r.tac.cmd = 250;
    let v = 99;
    for (let t = 0; t < 120 && !r.finished; t++) { Race.step(race); assert.equal(r.lat.slip, 0); if (Math.abs(H.kappaAt(course, r.st.s)) > 0.035) v = Math.min(v, r.st.v); }
    return v;
  };
  assert.ok(vmin('gravel_loose') < 0.92 * vmin(null));
});
