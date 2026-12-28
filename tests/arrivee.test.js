/* author : Hugo Joudrier-Faure */
/* Après l'arrivée du joueur (tab-game.js) : la course continue à l'écran jusqu'au dernier, les creux passent vite, et les résultats sont ceux qu'on aurait eus
 * en terminant tout d'un coup. La partie du module est exécutée telle quelle, avec une vraie course. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { PYR, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js');
const ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'Commun/js/engine/rollout.js'));
const Race = PYR.race, Ro = PYR.rollout;
const SRC = fs.readFileSync(path.join(ROOT, 'Commun/js/jeu/tab-game.js'), 'utf8');
const BODY = SRC.slice(SRC.indexOf('/* ---------- après la ligne : la course continue'), SRC.indexOf('    /** Course de femmes : tous les coureurs'));

/** Une course de 6 km, menée jusqu'à l'arrivée du joueur (power : part de sa PC). */
function arrive(o = {}) {
  const { course, setup, athlete } = setupFor(makeProfile([{ len: 3000, grade: 0 }, { len: 3000, grade: 0.05 }]));
  const race = Race.create({ course, rules: { realism: 'arcade', peloton: true, strategy: true, grip: true }, seed: 5, gustSeed: 1 });
  const me = Race.addRider(race, { id: 'me', name: 'Moi', human: true, setup, athlete, v0: 8, rider: DEFAULT_RIDER });
  if (o.bots) { Race.addBots(race, { n: o.bots, level: 'mixed', rider: DEFAULT_RIDER, bike: DEFAULT_BIKE, v0: 8 }); PYR.peloton.grid(race); }
  me.tac.cmd = athlete.ftp * (o.power || 1.05);
  const paints = [], G = { race, me, st: me.st, mode: o.mode || 'solo', roll: null, after: null, running: true, finished: false, acc: 0 }, seen = { mobile: 0, results: 0 };
  const el = { hidden: true, disabled: false, textContent: '' };
  const env = {
    G, Ro, Race, PYR: { live: o.live, peloton: PYR.peloton, teamPanel: { result() {} } }, U: PYR.util, D: { clear() {} }, h: () => ({}), $: () => el, STEP_BUDGET_MS: 1e9, setStatus() {},
    mobile: () => { seen.mobile++; }, performance: { now: () => 0 }, meId: () => 'me',
  };
  const T = new Function(...Object.keys(env), `const T = { paint(now, f) { paints(f); }, render() {}, renderHud() {}, renderStats() {}, renderRaceResults() { results(); }, ${BODY} }; return T;`
    .replace('const T = {', 'let paints, results; const T = { hook(a, b) { paints = a; results = b; },'))(...Object.values(env));
  T.hook((f) => paints.push(f), () => { seen.results++; });
  while (!me.finished && race.t < 7200) { Race.step(race); T.trackArrivals(); }
  G.finished = true; G.after = { k: 1, slot: {} };
  return { T, G, race, me, course, paints, seen, env };
}

test('arrivée : la course continue jusqu\'au dernier, plus vite dans les creux, puis les résultats s\'ouvrent', () => {
  const x = arrive({ bots: 12, power: 1.15 }), L = x.course.length, t0 = x.race.t;
  assert.ok(x.race.riders.some((r) => !r.finished), 'il en reste à arriver');
  let n = 0, top = 0, fast = 0;
  const before = x.race.riders.filter((r) => r.finished).length;
  while (x.T.afterFrame(n * 50, 0.05) && n < 40000) {
    n++; top = Math.max(top, x.G.after.k);
    // quand un coureur passe la ligne, le temps est à ×1
    if (x.race.riders.some((r) => !r.finished && (L - r.st.s) / Math.max(5, r.st.v) < 2) && x.G.after.k > 2) fast++;
    if (!Ro.parked(x.G.roll, 'me')) assert.equal(x.G.after.k, 1, '×1 tant que le joueur roule');
  }
  const real = n * 0.05, race = x.race.t - t0;
  assert.ok(x.race.riders.every((r) => r.finished) && before < 13, 'tout le monde est arrivé');
  assert.ok(top > 5, `les creux passent vite (×${top})`); assert.equal(fast, 0, 'jamais accéléré à une arrivée');
  assert.ok(real < race * 0.8, `${race} s de course en ${real} s`);
  assert.ok(!x.G.after && !x.G.running && x.seen.mobile === 1 && x.seen.results === 1);
  assert.ok(x.race.riders.every((r) => Ro.at(x.G.roll, r.id, 1).d > 15), 'chacun s\'est arrêté après la ligne');
});

test('arrivée : mêmes temps et même classement qu\'en terminant la course d\'un coup, avec ou sans attendre', () => {
  const list = (x) => Race.results(x.race).map((r) => [r.id, r.time]);
  const a = arrive({ bots: 12, power: 1.15 }), b = arrive({ bots: 12, power: 1.15 }), c = arrive({ bots: 12, power: 1.15 });
  Race.runToEnd(a.race);
  for (let n = 0; b.T.afterFrame(0, 0.2) && n < 40000; n++);
  c.T.afterFrame(0, 0.05); c.T.settle();
  assert.deepEqual(list(b), list(a)); assert.deepEqual(list(c), list(a));
  assert.ok(!Ro.rolling(c.G.roll) && c.G.roll.list.length === 13, '« Voir le résultat » : tous sont rangés après la ligne');
  c.T.settle(); assert.equal(c.seen.results, 1, 'une seule fois');
});

test('arrivée : seul en course, on s\'arrête puis le résultat s\'ouvre', () => {
  const x = arrive({}); let n = 0; while (x.T.afterFrame(0, 0.05) && n < 5000) n++;
  assert.ok(n * 0.05 > 6 && n * 0.05 < 40, `${n * 0.05} s`); assert.equal(Ro.place(x.G.roll, 'me'), 1);
});

test('arrivée en direct : jamais accélérée, les autres joueurs s\'arrêtent aussi après la ligne', () => {
  const foe = { id: 'z', s: 5900, v: 6, finished: false, y: 0.5, time: null };
  const x = arrive({ mode: 'live', live: { opponents: () => [foe] } }), t = x.race.t;
  x.T.liveAfter(t + 90.4); assert.equal(x.race.t, t + 90); assert.ok(x.G.after, 'il attend l\'autre joueur'); assert.equal(x.T.afterPace(), 1);
  assert.equal(x.T.afterInfo().in, 1); assert.equal(x.T.afterInfo().total, 2);
  Object.assign(foe, { finished: true, time: x.me.time + 95, s: 6000, v: 0 });
  x.T.liveAfter(t + 92); assert.equal(Ro.place(x.G.roll, 'live-z'), 2); assert.ok(Ro.at(x.G.roll, 'live-z', 1).v > 3, 'il roule encore, à la vitesse d\'avant la ligne');
  x.T.liveAfter(t + 150); assert.ok(!x.G.after && x.seen.results === 1);
});

test('équipe : à l\'arrivée du coureur piloté, on reste sur lui ; un équipier se reprend par le menu, et la course se rejoue avec lui', () => {
  const x = arrive({ bots: 8, power: 1.15 }), { T, G, race } = x, mate = race.riders.find((r) => !r.finished);
  G.team = { own: [x.me, mate] };
  // rien ne change de coureur tout seul, ni dans la boucle de course ni à l'arrivée
  const frame = SRC.slice(SRC.indexOf('    frame(now, noLoop) {'), SRC.indexOf('    /** ', SRC.indexOf('    frame(now, noLoop) {'))), finish = SRC.slice(SRC.indexOf('    finish() {'), SRC.indexOf('/* ---------- après la ligne'));
  assert.doesNotMatch(frame + finish, /switchRider\(/); assert.doesNotMatch(SRC, /teamAdvance/);
  for (let n = 0; n < 200; n++) T.afterFrame(0, 0.05);
  assert.equal(G.me, x.me); assert.ok(G.after && G.finished);
  // la liste de l'équipe ouverte : le temps ne file pas
  for (let n = 0; n < 400 && !Ro.parked(G.roll, 'me'); n++) T.afterFrame(0, 0.05);
  x.env.PYR.hud3d = { choosing: () => true }; assert.equal(T.afterPace(), 1); x.env.PYR.hud3d = undefined;
  let loops = 0; globalThis.requestAnimationFrame = () => { loops++; };
  try { T.resume(); } finally { delete globalThis.requestAnimationFrame; }
  assert.ok(!G.after && !G.finished && G.running && loops === 1); assert.ok(Ro.at(G.roll, 'me', 1), 'l\'arrivé reste arrêté après la ligne');
  const sw = SRC.slice(SRC.indexOf('    switchRider(id) {'), SRC.indexOf('      G.me = r; G.ctx')); assert.match(sw, /if \(r\.finished\)[\s\S]*if \(G\.after\) T\.resume\(\);/);
});

test('arrivée : le joueur arrêté, la course attend la fin du film ; « Passer le film » le coupe, « Voir le résultat » aussi ; une seule fois', () => {
  const x = arrive({ bots: 12, power: 1.15 }), film = { on: false, plays: 0, play() { this.plays++; this.on = true; }, stop() { this.on = false; } };
  x.env.PYR.view3d = { on: true, film };
  let n = 0; while (!film.on && n++ < 5000) x.T.afterFrame(0, 0.05);
  assert.ok(film.on && Ro.parked(x.G.roll, 'me'), 'dès qu\'il est arrêté');
  const t = x.race.t; for (let i = 0; i < 100; i++) assert.equal(x.T.afterFrame(0, 0.05), true);
  assert.equal(x.race.t, t, 'personne n\'arrive pendant le film'); x.T.skipFilm(); assert.equal(film.on, false);
  for (n = 0; x.T.afterFrame(0, 0.05) && n < 40000; n++); assert.equal(film.plays, 1); assert.equal(x.seen.results, 1); assert.ok(x.race.t > t);
  // arrivé après tout le monde : le film passe quand même avant le résultat
  const late = arrive({ bots: 3, power: 0.5 }), f4 = { on: false, plays: 0, play() { this.plays++; this.on = true; } }; late.env.PYR.view3d = { on: true, film: f4 };
  assert.ok(late.race.riders.every((r) => r.finished)); for (n = 0; !f4.on && late.T.afterFrame(0, 0.05) && n < 5000; n++); assert.ok(f4.on && late.G.after); assert.equal(late.seen.results, 0);
  f4.on = false; for (n = 0; late.T.afterFrame(0, 0.05) && n < 5000; n++); assert.equal(late.seen.results, 1); assert.equal(f4.plays, 1);
  // seul en course : pas de film ; vue 3D fermée : pas d'attente
  const solo = arrive({}), f2 = { on: false, play() { assert.fail('seul'); } }; solo.env.PYR.view3d = { on: true, film: f2 }; for (n = 0; solo.T.afterFrame(0, 0.05) && n < 5000; n++); assert.equal(solo.seen.results, 1);
  const flat = arrive({ bots: 3, power: 1.15 }); flat.env.PYR.view3d = { on: false, film: f2 }; for (n = 0; flat.T.afterFrame(0, 0.05) && n < 40000; n++); assert.equal(flat.seen.results, 1);
  const cut = arrive({ bots: 3, power: 1.15 }), f3 = { on: false, play() { this.on = true; }, stop() { this.on = false; } }; cut.env.PYR.view3d = { on: true, film: f3 };
  for (n = 0; !f3.on && n < 5000; n++) cut.T.afterFrame(0, 0.05); cut.T.settle(); assert.equal(f3.on, false); assert.equal(cut.seen.results, 1);
});

test('2e et 3e : le jeu sait si le gagnant est de leur équipe (course par équipes, World Tour, joueur au nom d\'un pro)', () => {
  const src = SRC.slice(SRC.indexOf('    squadOf(id) {'), SRC.indexOf('    /** Vue 3D (view3d.js) : la place de chacun'));
  const riders = [{ id: 'a', proTeamId: 'UAE' }, { id: 'b', proTeamId: 'UAE' }, { id: 'c', teamId: 'TVL', proTeamId: 'UAE' }, { id: 'd' }, { id: 'me' }], roll = { list: [], by: new Map() };
  riders.forEach((r, i) => { const e = { id: r.id, time: 100 + i }; roll.list.push(e); roll.by.set(r.id, e); });
  const store = { state: { rider: { name: 'Toi' } } }, pros = { idOfName: (n) => (n === 'Pro' ? 'pro:x' : ''), find: (id) => (id ? { pro: { team: 'UAE' } } : null) };
  const T = new Function('G', 'Ro', 'PYR', 'store', 'meId', `const T = { ${src} }; return T;`)({ me: riders[4], roll, race: { riders } }, Ro, { pros }, store, () => 'me');
  assert.deepEqual(riders.map((r) => T.allied(r.id)), [true, true, false, false, false], 'c court pour une autre équipe, d n\'en a pas');
  store.state.rider.name = 'Pro'; assert.equal(T.allied('me'), true);
  roll.by.get('d').time = 1; assert.deepEqual(['a', 'b', 'me'].map((id) => T.allied(id)), [false, false, false], 'gagné par un coureur sans équipe');
});
