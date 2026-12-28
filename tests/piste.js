/* author : Hugo Joudrier-Faure */
/* Le moteur de la piste dans Node, pour les tests piste-*.test.js. */
'use strict';
const path = require('path');
require('./helpers.js');
for (const f of ['velodrome', 'piste-course', 'piste-regles', 'piste-tactique', 'pistards', 'piste-concours']) require(path.join(__dirname, '../Commun/js/engine', f + '.js'));
const PYR = globalThis.PYR, C = PYR.pisteCourse, R = PYR.pisteRegles, Q = PYR.pisteConcours;

const PHYS = { cp: 380, w0: 24000, pmax: 1500, recF: 0.75, mass: 85, cda: 0.21, gear: 8.6, cad: 118 };
const AMATEUR = { weight: 74, height: 178, age: 40, ftp: 230, sex: 'm', position: 'hoods_bent', records: {} };
/** Une course vide, ou de n coureurs posés où l'on veut (s : fonction du rang), sans tactique : chacun donne la puissance P. */
function bare(n, s, o) {
  const race = C.create({ seed: 5, k: 1 });
  for (let i = 0; i < n; i++) C.addRider(race, Object.assign({ id: 'r' + i, name: 'R' + i, num: i + 1, s: s(i), v: 14, h: 0.35 }, PHYS, o || {}));
  return race;
}
/** Course simulée jusqu'au bout. each(race) est appelée à chaque quart de seconde. */
function play(race, each, max) { for (let i = 0; i < (max || 12000) && !race.over; i++) { C.step(race); if (each) each(race); } return race; }
/** Sans la tactique : les commandes restent celles du test. */
function manual(fn) { const T = PYR.pisteTactique; PYR.pisteTactique = null; try { return fn(); } finally { PYR.pisteTactique = T; } }
/** Épreuve complète. */
function event(ev, seed, o) {
  const f = Q.field(Object.assign({ event: ev, sex: 'm', level: 'monde', seed }, o || {}));
  return Q.concours({ event: ev, length: 'court', sex: (o && o.sex) || 'm', list: f.list, k: f.k, seed });
}
module.exports = { PYR, C, R, Q, V: PYR.velodrome, PHYS, AMATEUR, bare, play, manual, event };
