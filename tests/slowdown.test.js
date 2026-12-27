/* author : Hugo Joudrier-Faure */
/* Tests de la vitesse du temps en course : choix par évènement (rien, ×1, pause), zones avant les points de passage, réserves basses,
 * reprise à la demande, et reprise des anciens réglages. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { PYR } = require('./helpers.js');
require(path.join(__dirname, '..', 'Commun/js/engine/slowdown.js'));

const Sd = PYR.slowdown;
const L = 5246;
const cps = PYR.classif.normalize([
  { type: 'sprint', s: 2000, pts: [5, 3, 1] },
  { type: 'kom', s: 3500, start: 2800, len: 700, gain: 50, cat: '4' },
], L);
const game = Object.assign(Sd.defaults(), { slowSprintMode: 'pause', slowSprintPause: 3, slowKom: 500, slowFinishMode: 'pause', slowFinishPause: 2, slowAttackMode: 'pause', slowAttackPause: 4, slowCrashMode: 'off', slowPuncture: 30, slowPunctureMode: 'x1' });

test('réglages par défaut : ceux de la fiche', () => {
  const d = Sd.defaults(), act = (id) => Sd.setting(d, id).act;
  assert.equal(Sd.enabled(d, true), true, 'actif en Arcade');
  assert.equal(Sd.enabled(d, false), false, 'désactivé en Simulation');
  for (const id of ['attack', 'sprint', 'kom', 'finish']) assert.equal(act(id), 'x1', id);
  for (const id of ['crash', 'puncture', 'wbal', 'energy']) assert.equal(act(id), 'pause', id);
  assert.equal(act('other'), 'off');
  assert.deepEqual(Sd.eventSpec(d, 'crash'), { dur: 60, pause: 5 });
  assert.deepEqual(Sd.eventSpec(d, 'wbal'), { dur: 30, pause: 5 });
  // store.js porte les mêmes valeurs
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'Commun/js/core/store.js'), 'utf8'), /PYR\.slowdown \? PYR\.slowdown\.defaults\(\) : \{\}/);
});

test('évènements : rien, ×1 (sans pause) ou pause puis ×1', () => {
  assert.deepEqual(Sd.eventSpec(game, 'attack'), { dur: 60, pause: 4 });
  assert.deepEqual(Sd.eventSpec(game, 'puncture'), { dur: 30, pause: 0 });
  assert.equal(Sd.eventSpec(game, 'crash'), null);
  assert.equal(Sd.eventSpec(game, 'feed'), null);
  assert.deepEqual(Sd.eventSpec(Object.assign({}, game, { slowAttack: 0 }), 'attack'), { dur: 0, pause: 4 }, 'pause seule');
  assert.equal(Sd.eventSpec(Object.assign({}, game, { slowPuncture: 0 }), 'puncture'), null, '×1 pendant 0 s');
});

test('ton incident et celui d\'un autre coureur sont deux cas', () => {
  assert.equal(Sd.caseOf('crash', true), 'crash');
  assert.equal(Sd.caseOf('puncture', true), 'puncture');
  assert.equal(Sd.caseOf('crash', false), 'other');
  assert.equal(Sd.caseOf('puncture', false), 'other');
  assert.equal(Sd.caseOf('attack', false), 'attack');
  assert.equal(Sd.caseOf('bump', true), null);
});

test('sprint intermédiaire : zone sur les N derniers mètres, seulement tant qu\'il n\'est pas franchi', () => {
  assert.equal(Sd.zoneFor(cps, 0, 999, game), null);
  assert.deepEqual(Sd.zoneFor(cps, 0, 1000, game), { k: 0, kind: 'sprint', pause: 3 });
  assert.equal(Sd.zoneFor(cps, 0, 1999.9, game).kind, 'sprint');
  assert.equal(Sd.zoneFor(cps, 1, 1500, game), null, 'déjà franchi (nextCp après le sprint)');
});

test('côte classée : sur les N derniers mètres avant le sommet, pas dès le pied', () => {
  assert.equal(Sd.zoneFor(cps, 1, 2800, game), null, 'au pied de la côte (km 2,8)');
  assert.equal(Sd.zoneFor(cps, 1, 2999, game), null, 'dans la côte, loin du sommet');
  assert.deepEqual(Sd.zoneFor(cps, 1, 3000, game), { k: 1, kind: 'kom', pause: 0 }); // sommet à 3 500 m, 500 m avant
  assert.equal(Sd.zoneFor(cps, 1, 3499, game).kind, 'kom');
  assert.equal(Sd.zoneFor(cps, 2, 3499, game), null, 'sommet franchi');
});

test('arrivée : le dernier kilomètre ; « Rien » ou 0 m désactive le cas', () => {
  assert.deepEqual(Sd.zoneFor(cps, 2, L - 1000, game), { k: 2, kind: 'finish', pause: 2 });
  assert.equal(Sd.zoneFor(cps, 2, L - 1001, game), null);
  assert.equal(Sd.zoneFor(cps, 2, L - 500, Object.assign({}, game, { slowFinish: 0 })), null);
  assert.equal(Sd.zoneFor(cps, 2, L - 500, Object.assign({}, game, { slowFinishMode: 'off' })), null);
  assert.equal(Sd.zoneFor(null, 0, 1500, game), null);
});

test('déroulé : pause en temps réel, puis ×1 en temps de course, puis la vitesse choisie revient', () => {
  const S = Sd.create(), d = Sd.defaults();
  assert.equal(Sd.fire(S, d, 'crash', 100, 1000), true);
  assert.equal(Sd.holdLeft(S, 1000), 5);
  assert.equal(Sd.holdLeft(S, 6000), 0);
  assert.equal(Sd.slowed(S, 100), true);
  assert.equal(Sd.why(S, 100), 'chute');
  assert.equal(Sd.slowed(S, 159.9), true);
  assert.equal(Sd.slowed(S, 160), false);
  assert.equal(Sd.fire(S, d, 'other', 200, 0), false, '« Rien » ne fait rien');
});

test('attaques : au moins 5 minutes de course entre deux ralentis ; une chute passe toujours', () => {
  const S = Sd.create(), d = Sd.defaults();
  assert.equal(Sd.fire(S, d, 'attack', 100, 0), true);           // ralenti jusqu'à 160
  assert.equal(Sd.fire(S, d, 'attack', 161, 0), false);
  assert.equal(Sd.fire(S, d, 'attack', 459, 0), false);
  assert.equal(Sd.fire(S, d, 'attack', 460, 0), true);
  assert.equal(Sd.fire(S, d, 'crash', 470, 0), true);
  assert.equal(Sd.fire(S, d, 'crash', 480, 0), true);
});

test('reprise à la demande : fin de la pause et du ralenti, sans nouveau ralenti avant la même ligne', () => {
  const S = Sd.create(), d = Sd.defaults();
  Sd.fire(S, d, 'crash', 1100, 0);
  Sd.enter(S, d, cps, 0, 1100, 0, true);
  assert.equal(Sd.why(S, 1100), 'sprint', 'la ligne passe avant');
  Sd.resume(S);
  assert.equal(Sd.slowed(S, 1100), false);
  assert.equal(Sd.holdLeft(S, 0), 0);
  Sd.enter(S, d, cps, 0, 1200, 0, true);
  assert.equal(Sd.slowed(S, 1200), false, 'même sprint : on ne ralentit plus');
  Sd.enter(S, d, cps, 1, 2600, 0, true);
  assert.equal(Sd.slowed(S, 1300), true, 'côte suivante : on ralentit');
});

test('entrée dans une zone : une seule pause, et aucune si le temps est déjà à ×1', () => {
  const S = Sd.create();
  Sd.enter(S, game, cps, 0, 1000, 0, true);
  assert.equal(Sd.holdLeft(S, 0), 3);
  Sd.enter(S, game, cps, 0, 1010, 9000, true);
  assert.equal(Sd.holdLeft(S, 9000), 0);
  const S1 = Sd.create();
  Sd.enter(S1, game, cps, 0, 1000, 0, false);
  assert.equal(Sd.holdLeft(S1, 0), 0);
});

test('réserves basses : une seule alerte tant qu\'elles n\'ont pas vraiment remonté', () => {
  const S = Sd.create(), at = (wf, energy, id = 'me') => Sd.low(S, id, wf, energy);
  assert.deepEqual(at(0.9, 0.9), []);
  assert.deepEqual(at(0.19, 0.9), ['wbal']);
  assert.deepEqual(at(0.22, 0.9), []);
  assert.deepEqual(at(0.18, 0.9), [], 'oscille autour de 20 %');
  assert.deepEqual(at(0.5, 0.19), ['energy']);
  assert.deepEqual(at(0.19, 0.3), ['wbal'], 'rechargé à 50 % : alerte de nouveau');
  assert.deepEqual(at(0.19, 0.15), []);
  assert.deepEqual(at(0.1, 0.1, 'autre'), [], 'coureur déjà épuisé dont on prend la main : rien');
  assert.deepEqual(Sd.low(Sd.create(), 'x', 0.9, null), [], 'sans alimentation');
});

test('vitesses : un cran au-dessus ou au-dessous, bornées', () => {
  assert.deepEqual(Sd.SPEEDS, [1, 2, 5, 10, 20, 50]);
  assert.equal(Sd.nextSpeed(5, 1), 10);
  assert.equal(Sd.nextSpeed(5, -1), 2);
  assert.equal(Sd.nextSpeed(50, 1), 50);
  assert.equal(Sd.nextSpeed(1, -1), 1);
  assert.equal(Sd.nextSpeed(7, 1), 10, 'valeur hors liste');
  assert.equal(Sd.nextSpeed(7, -1), 5);
});

test('anciens réglages : activé, il garde ses choix ; jamais activé, les nouveaux s\'appliquent, avec des pauses de 5 s', () => {
  const old = (x) => Object.assign({ slowOn: false, slowAttack: 60, slowAttackPause: 0, slowCrash: 60, slowCrashPause: 0, slowPuncture: 60, slowPuncturePause: 0, slowSprint: 1000, slowSprintPause: 0, slowKom: 1000, slowKomPause: 0, slowFinish: 1000, slowFinishPause: 0 }, x);
  const merged = (x) => Object.assign(Sd.defaults(), Sd.upgrade(old(x)));
  const a = merged({});
  assert.equal(Sd.enabled(a, false), false);
  assert.deepEqual(Sd.eventSpec(a, 'crash'), { dur: 60, pause: 5 });
  const b = merged({ slowOn: true, slowAttackPause: 8, slowCrash: 0 });
  assert.equal(Sd.enabled(b, false), true, 'reste activé en Simulation');
  assert.deepEqual(Sd.eventSpec(b, 'attack'), { dur: 60, pause: 8 });
  assert.equal(Sd.eventSpec(b, 'crash'), null);
  assert.deepEqual(Sd.eventSpec(b, 'puncture'), { dur: 60, pause: 0 }, '×1 comme avant');
  assert.deepEqual(Sd.eventSpec(b, 'other'), null, 'chute à 0 : l\'incident d\'un autre aussi');
  assert.equal(merged({ slowOn: true }).slowOtherMode, 'x1', 'avant, une chute d\'un autre ralentissait aussi');
  const n = Sd.defaults(); n.slowCrashMode = 'off';
  assert.equal(Sd.upgrade(n).slowCrashMode, 'off', 'nouveaux réglages : inchangés');
});
