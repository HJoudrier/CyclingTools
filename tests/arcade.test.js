/* author : Hugo Joudrier-Faure */
/* Tests du niveau Arcade (règle `arcade`, réglage game.realism) : seuls comptent l'intensité de l'effort, le glycogène (endurance) et le W′
 * (effort court) ; ni chaleur, ni hydratation ; la courbe de puissance record ne limite pas, la dépasser coûte du W′. Et la FC simple (fuel.js), sans le modèle physiologique. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PYR, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js');

const Race = PYR.race, Fu = PYR.fuel, Sim = PYR.sim, Tac = PYR.tactics;

function newRace(rules, len) {
  const { course, setup, athlete } = setupFor(makeProfile([{ len: len || 6000, grade: 0 }]));
  const race = Race.create({ course, rules, seed: 11, gustSeed: 1 });
  const me = Race.addRider(race, { id: 'me', name: 'Moi', human: true, setup, athlete, v0: 8, rider: DEFAULT_RIDER });
  return { race, me, athlete };
}

test('règles : le niveau Arcade impose l\'énergie et écarte le modèle physiologique', () => {
  const a = Race.normRules({ realism: 'arcade', fuel: false, physio: true });
  assert.equal(a.arcade, true);
  assert.equal(a.fuel, true);
  assert.equal(a.physio, false);
  assert.equal(Race.normRules({ arcade: true }).arcade, true);
  const s = Race.normRules({ realism: 'simulation', fuel: true, physio: true });
  assert.equal(s.arcade, false);
  assert.equal(s.physio, true);
  assert.equal(Race.normRules({}).arcade, false);
});

test('Arcade : la courbe de puissance record ne limite pas la puissance', () => {
  const run = (rules) => {
    const { race, me, athlete } = newRace(rules, 9000), P = 1.25 * me.ctx.cp;
    Race.step(race); Tac.setMode(me, 'manual', 0); me.tac.cmd = P;
    let low = 0, capped = 0;
    for (let i = 0; i < 1500 && !me.st.finished; i++) { me.st.wbal = me.ctx.w0; Race.step(race); if (me.st.t > 60 && me.st.v < 14) { if (me.lastP < P - 1) low++; if (me.st.capped) capped++; } }
    return { me, athlete, low, capped };
  };
  const a = run({ realism: 'arcade' });
  assert.equal(a.low, 0, 'la consigne passe toujours'); assert.equal(a.capped, 0);
  assert.ok(Sim.recordUsage(a.me.ctx, a.me.st).use > 1.05, 'au-dessus du record');
  assert.equal(Sim.availablePower(a.me.ctx, a.me.st).cap, Sim.powerTop(a.athlete), 'il ne reste que le haut de la barre');
  assert.notEqual(Race.timeToExhaustion(a.me, 1.2 * a.me.ctx.cp).by, 'record');
  assert.ok(run({ fuel: true }).capped > 100, 'Simulation : la courbe record limite toujours');
});

/** Un état après `sec` secondes à P watts (W′ remis à `w` à la fin), sans la route. */
function after(me, P, sec, w) {
  const { ctx } = me, st = Sim.initState(ctx, 8), H = st.hist; for (let i = 0; i < sec; i++) H[i + 1] = H[i] + P; st.t = sec; st.wbal = w; return st;
}
const second = (me, st, P) => { const c = {}, w = st.wbal; Sim.conditions(me.ctx, 0, st.t, c); c.raw = true; Sim.step(me.ctx, st, P, c); return st.wbal - w; };

test('Arcade : le coefficient part de 1 au record, double tous les 5 % et plafonne à 5', () => {
  const K = Sim.overCoef, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} au lieu de ${b}`);
  near(K(0.5), 1); near(K(1), 1); near(K(1.05), 2); near(K(1.1), 4); near(K(1.2), 5); near(K(3), 5);
  assert.ok(K(1.001) < 1.02, 'pas de saut au passage du record');
});

test('Arcade : au-dessus du record, le W′ se vide plus vite et se recharge moins vite, du même coefficient', () => {
  const { me, athlete } = newRace({ realism: 'arcade' }), cp = me.ctx.cp, w0 = me.ctx.w0;
  const frais = after(me, 0, 400, w0 / 2);
  assert.ok(Math.abs(second(me, frais, cp + 60) + 60) < 1e-6 && !frais.over && frais.overK === 1, 'sous le record : 1 J par watt');
  const r0 = second(me, after(me, 0, 400, w0 / 2), 0);
  let last = 1;
  for (const x of [1.03, 1.06, 1.1]) {
    const P = x * athlete.mmp(300), a = after(me, P, 300, w0 / 2), d = second(me, a, cp + 60);
    assert.ok(a.over && a.overK > last * 1.2, `coefficient croissant à ${x}`); last = a.overK;
    assert.ok(Math.abs(d + 60 * a.overK) < 1e-6 && Math.abs(a.overK - Sim.overCoef(a.overUse)) < 1e-9);
    const b = after(me, P, 300, w0 / 2), r = second(me, b, 0);
    assert.ok(r > 0 && Math.abs(r0 / r / b.overK - 1) < 0.03, `recharge divisée par ${b.overK.toFixed(2)}`);
  }
  // au repos, la moyenne repasse sous le record et la recharge redevient normale
  const st = after(me, 1.1 * athlete.mmp(300), 300, w0 / 2);
  let n = 0; do { second(me, st, 0); n++; } while (st.overK > 1 && n < 3600);
  assert.ok(n > 5 && n < 600, `fin de la pénalité après ${n} s`);
  // une seconde de sprint très au-dessus du record : le plafond borne ce qu'elle coûte
  const sp = after(me, 0, 400, w0), c = 1.5 * athlete.mmp(1), cost = -second(me, sp, c);
  assert.equal(sp.overK, Sim.OVER_MAX); assert.ok(Math.abs(cost - Sim.OVER_MAX * (c - cp)) < 1e-6);
  // réserve presque vide : la pénalité la met à zéro, sans dette à rembourser ensuite
  const vide = after(me, 1.1 * athlete.mmp(300), 300, 100); second(me, vide, cp + 60); assert.equal(vide.wbal, 0);
  // en Simulation, rien de tout cela
  const sim = newRace({ fuel: true }).me, s2 = after(sim, 1.1 * athlete.mmp(300), 300, w0 / 2);
  assert.ok(Math.abs(second(sim, s2, cp + 60) + 60) < 1e-6 && !s2.over);
});

test('Arcade : la durée tenable suit la pénalité que le simulateur applique', () => {
  const { me, athlete } = newRace({ realism: 'arcade' }), cp = me.ctx.cp;
  assert.equal(Sim.timeToExhaustion(me.ctx, after(me, 0, 400, 6000), cp + 100).wprime, 60, 'loin du record');
  assert.equal(Sim.timeToExhaustion(me.ctx, after(me, 0, 400, 6000), cp).t, Infinity);
  for (const [x, w, over] of [[1.05, 6000, 100], [1.1, 9000, 60], [1.02, 15000, 40], [0.9, 15000, 120]]) {
    const st = after(me, x * athlete.mmp(300), 300, w), T = Sim.timeToExhaustion(me.ctx, st, cp + over);
    assert.equal(T.record, Infinity); assert.equal(T.by, 'wprime');
    let n = 0; while (st.wbal > 0 && n < 3000) { second(me, st, cp + over); n++; }
    assert.ok(Math.abs(T.t - n) <= 1 + 0.03 * n, `annoncé ${T.t.toFixed(1)} s, réel ${n} s`);
  }
});

test('Arcade : la chaleur ne réduit pas la capacité, en Simulation si', () => {
  const orig = Sim.conditions;
  Sim.conditions = function (ctx, s, t, c) { orig.apply(this, arguments); c.heatK = 0.8; c.Tapp = 38; };
  try {
    const a = newRace({ realism: 'arcade' });
    const b = newRace({ fuel: true });
    for (let i = 0; i < 5; i++) { Race.step(a.race); Race.step(b.race); }
    assert.ok(a.me.st.capK > 0.99, `Arcade : capK ${a.me.st.capK}`);
    assert.ok(b.me.st.capK < 0.85, `Simulation : capK ${b.me.st.capK}`);
  } finally { Sim.conditions = orig; }
});

test('Arcade : ni sueur ni boisson, pour le joueur comme pour les coureurs virtuels', () => {
  const { race, me } = newRace({ realism: 'arcade' }, 15000);
  const bots = Race.addBots(race, { n: 3, level: 'equal', rider: DEFAULT_RIDER, bike: DEFAULT_BIKE, v0: 8 });
  Tac.setMode(me, 'manual', 0);
  me.tac.cmd = 1.0 * me.ctx.cp;
  for (let i = 0; i < 900; i++) Race.step(race);
  for (const r of [me, ...bots]) {
    const s = Fu.status(r.fuel);
    assert.equal(s.hydration, 1, `${r.name} : hydratation ${s.hydration}`);
    assert.equal(r.fuel.deficit, 0);
    assert.ok(s.energy < 1, `${r.name} : le glycogène baisse`);
  }
  assert.equal(Fu.drink(me.fuel, me.st.t), 0, 'pas de boisson en Arcade');
});

test('Arcade : manger fait remonter l\'endurance en moins d\'une minute', () => {
  const f = Fu.create(72, { arcade: true });
  f.G = 0.5 * f.G0;
  const g0 = f.G;
  assert.equal(Fu.eat(f, 100, 'gel'), 'gel');
  for (let i = 0; i < 40; i++) Fu.step(f, 0, 250, 20);
  assert.equal(f.fast, 0, 'tout le gel est passé');
  assert.ok(f.G - g0 > 20, `+${(f.G - g0).toFixed(1)} g en 40 s`);
  // la durée avant la fringale tient compte de la réserve rapide
  f.G = 0.3 * f.G0;
  const before = Fu.timeToBonk(f, 250, 250);
  Fu.eat(f, 200, 'bar');
  assert.ok(Fu.timeToBonk(f, 250, 250) > before);
});

test('FC simple : elle suit l\'intensité avec retard, entre la FC de repos et la FC maximale', () => {
  const f = Fu.create(72, { arcade: true, hrRest: 50, hrMax: 190 });
  assert.equal(Fu.status(f).hr, 50);
  for (let i = 0; i < 10; i++) Fu.step(f, 250, 250, 20);
  const early = Fu.status(f).hr;
  for (let i = 0; i < 600; i++) Fu.step(f, 250, 250, 20);
  const steady = Fu.status(f).hr;
  assert.ok(early > 50 && early < steady, `FC après 10 s : ${early}, après 10 min : ${steady}`);
  assert.ok(steady > 170 && steady <= 190, `FC à la PC : ${steady}`);
  for (let i = 0; i < 600; i++) Fu.step(f, 500, 250, 20);
  assert.ok(Fu.status(f).hr <= 190, 'jamais au-delà de la FC maximale');
  for (let i = 0; i < 900; i++) Fu.step(f, 0, 250, 20);
  assert.ok(Fu.status(f).hr < 90, `retour au calme : ${Fu.status(f).hr}`);
  // en Simulation sans modèle physiologique, la même FC simple est donnée
  const g = Fu.create(72, {});
  for (let i = 0; i < 300; i++) Fu.step(g, 200, 250, 20);
  assert.ok(Fu.status(g).hr > 100);
});

test('Arcade : la FC du coureur suit les bornes de son profil', () => {
  const rider = Object.assign({}, DEFAULT_RIDER, { age: 40, physio: { hrRest: 48, hrMax: 182 } });
  const { course, setup, athlete } = setupFor(makeProfile([{ len: 3000, grade: 0 }]));
  const race = Race.create({ course, rules: { realism: 'arcade' }, seed: 3, gustSeed: 1 });
  const me = Race.addRider(race, { id: 'me', name: 'Moi', human: true, setup, athlete, v0: 8, rider });
  assert.equal(me.fuel.hrRest, 48);
  assert.equal(me.fuel.hrMax, 182);
  const other = Race.addRider(race, { id: 'o', name: 'Autre', setup, athlete, v0: 8, rider: Object.assign({}, DEFAULT_RIDER, { age: 40 }) });
  assert.equal(other.fuel.hrMax, Math.round(208 - 0.7 * 40));
});
