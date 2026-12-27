/* author : Hugo Joudrier-Faure */
/* La vitesse du temps dans la boucle de course (tab-game.js) : choix du joueur, retour à ×1, pauses, reprise. La partie du module est
 * exécutée telle quelle, avec un faux coureur et un faux magasin de réglages. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { PYR } = require('./helpers.js');
const ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'Commun/js/engine/slowdown.js'));

const SRC = fs.readFileSync(path.join(ROOT, 'Commun/js/jeu/tab-game.js'), 'utf8');
const BODY = SRC.slice(SRC.indexOf('/* ---------- vitesse du temps'), SRC.indexOf('    /**\n     * Dans un gros peloton, les évènements des autres'));

/** Une partie en cours : base (vitesse choisie), arcade, mode ('solo', 'live'), src (présence), coach (séance). */
function play(o = {}) {
  const clock = { ms: 1000 }, toasts = [], game = Object.assign(PYR.slowdown.defaults(), { timeScale: o.base || 5 }, o.game);
  const me = { id: 'me', st: { t: 1000, s: 500, wbal: 1 }, ctx: {}, fuel: { G: 1, G0: 1 }, nextCp: 0 };
  const G = { mode: o.mode || 'solo', rules: { arcade: o.arcade !== false }, slow: PYR.slowdown.create(), slowed: false, st: me.st, me, ready: true, running: true, finished: false, cps: o.cps || [{ type: 'finish', s: 90000 }],
    race: { riders: [me, { id: 'pres', st: { s: 700 } }, { id: 'loin', st: { s: 900 } }] } };
  const env = {
    G, Sd: PYR.slowdown, PYR: { slowdown: PYR.slowdown, sim: { w0Of: () => 1 }, app: { refreshBindings() {} } }, D: { toast: (x) => toasts.push(x) },
    store: { state: { game }, set: (k, v) => { game[k.replace('game.', '')] = v; } }, performance: { now: () => clock.ms },
    coach: () => !!o.coach, meId: () => 'me', source: () => o.src || 'avatar',
    timeScale: () => (G.mode === 'live' || (o.src || 'avatar') !== 'avatar' ? 1 : game.timeScale),
  };
  const T = new Function(...Object.keys(env), `const T = { togglePause() { G.running = !G.running; }, ${BODY} }; return T;`)(...Object.values(env));
  return { T, G, me, game, clock, toasts, eff: () => T.effScale(env.timeScale()) };
}

test('chute : pause minutée, puis ×1, puis la vitesse choisie revient seule', () => {
  const p = play();
  assert.equal(p.eff(), 5);
  p.T.onSlowEvent({ type: 'crash', id: 'me' });
  let s = p.T.speedState();
  assert.equal(s.hold, 5); assert.equal(s.eff, 1); assert.equal(s.base, 5); assert.equal(s.why, 'chute');
  p.clock.ms += 5000; s = p.T.speedState();
  assert.equal(s.hold, 0); assert.equal(s.slowed, true);
  p.me.st.t += 60;
  assert.equal(p.eff(), 5);
});

test('attaque : ×1 si le coureur est proche, rien au-delà de 250 m', () => {
  const p = play();
  p.T.onSlowEvent({ type: 'attack', id: 'loin' });
  assert.equal(p.eff(), 5);
  p.T.onSlowEvent({ type: 'attack', id: 'pres' });
  assert.equal(p.eff(), 1);
  assert.equal(p.T.speedState().hold, 0);
});

test('jamais en direct, avec un home-trainer, pendant une séance, à ×1, ni en Simulation sans le demander', () => {
  for (const o of [{ mode: 'live' }, { src: 'trainer' }, { coach: true }, { base: 1 }, { arcade: false }]) {
    const p = play(o);
    p.T.onSlowEvent({ type: 'crash', id: 'me' });
    assert.equal(p.T.speedState().hold, 0, JSON.stringify(o));
    assert.equal(p.T.speedState().slowed, false, JSON.stringify(o));
  }
  const p = play({ arcade: false, game: { slowSim: true } });
  p.T.onSlowEvent({ type: 'crash', id: 'me' });
  assert.equal(p.eff(), 1);
  for (const o of [{ mode: 'live' }, { src: 'trainer' }]) { const q = play(o); q.T.setSpeed(20); assert.equal(q.game.timeScale, 5, 'temps réel imposé'); }
});

test('réserves : l\'effort court presque vide met en pause, sauf près d\'une ligne', () => {
  const p = play();
  p.T.updateSlow();
  p.me.st.wbal = 0.15; p.T.updateSlow();
  assert.equal(p.T.speedState().why, 'effort court'); assert.equal(p.T.speedState().hold, 5);
  const q = play({ cps: [{ type: 'finish', s: 1000 }] });
  q.T.updateSlow(); q.me.st.wbal = 0.15; q.T.updateSlow();
  assert.equal(q.T.speedState().why, 'arrivée'); assert.equal(q.T.speedState().hold, 0);
});

test('reprendre, choisir, un cran de plus ou de moins', () => {
  const p = play();
  p.T.onSlowEvent({ type: 'crash', id: 'me' }); p.T.resumeSpeed();
  assert.equal(p.eff(), 5); assert.equal(p.T.speedState().hold, 0);
  p.T.stepSpeed(1); assert.equal(p.game.timeScale, 10);
  p.T.stepSpeed(-1); p.T.stepSpeed(-1); assert.equal(p.game.timeScale, 2);
  p.T.setSpeed(20); assert.equal(p.eff(), 20);
  p.T.setSpeed(3); assert.equal(p.game.timeScale, 20, 'valeur hors liste refusée');
  p.T.onSlowEvent({ type: 'crash', id: 'me' }); p.T.stepSpeed(1);
  assert.equal(p.eff(), 20, '+ pendant un ralenti : la vitesse choisie');
  p.T.onSlowEvent({ type: 'crash', id: 'me' }); p.T.stepSpeed(-1);
  assert.equal(p.game.timeScale, 1, '− pendant un ralenti : on reste à ×1');
  assert.equal(p.T.speedState().hold, 0);
});

test('choisir une vitesse pendant la pause du joueur relance la course ; Espace pendant une pause minutée l\'efface à la reprise', () => {
  const p = play(); p.G.running = false;
  assert.equal(p.T.speedState().paused, true);
  p.T.setSpeed(10);
  assert.equal(p.G.running, true);
  assert.match(SRC, /G\.running = true;\n\s+G\.slow\.holdUntil = 0;/);
});

test('annonce du passage à ×1 et du retour', () => {
  const p = play();
  p.T.onSlowEvent({ type: 'attack', id: 'pres' }); p.T.watchSlow(); p.T.watchSlow();
  p.me.st.t += 60; p.T.watchSlow();
  assert.deepEqual(p.toasts, ['Vitesse ×1 : attaque', 'Vitesse ×5 rétablie']);
});
