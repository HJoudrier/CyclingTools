/* author : Hugo Joudrier-Faure */
/* Physique des virages dans les vues 3D : le vélo pointe là où il va et penche du bon côté (vue réaliste, attitude.js), la trame transmet cap,
 * inclinaison et chute (view3d.js). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { PYR } = require('./helpers.js');
require(path.join(__dirname, '..', 'Commun', 'js', 'jeu', 'view3d.js'));

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', 'attitude.js')).href);
const DT = 1 / 60;
/** Déplacement affiché d'une image à l'autre, comparé à la direction de la roue : route droite vers +z, « à droite » = −x (r = (−tz, tx)). */
const wheel = (steer) => ({ x: Math.sin(-steer), z: Math.cos(steer) });

test('vue réaliste : le vélo pointe là où il va, et penche du côté où il tourne', async () => {
  const { glide, attitude } = await load();
  const c = { lat: 0, laneT: 0, v: 8 }, a = { steer: 0, roll: 0 };
  glide(c, {}, DT, DT);
  c.laneT = 2;
  let worst = 0, roll = 0;
  for (let k = 0; k < 90; k++) {
    const l0 = c.lat;
    glide(c, {}, DT, DT);
    const at = attitude(a, c, DT, c.v, 0, 0);
    const w = wheel(a.steer), move = { x: -(c.lat - l0), z: c.v * DT };
    if (k > 20 && k < 60) { worst = Math.max(worst, Math.abs(Math.atan2(move.x, move.z) - Math.atan2(w.x, w.z))); assert.ok(w.x < 0, 'la roue pointe à droite'); }
    if (k < 20) roll = Math.max(roll, at.roll);
  }
  assert.ok(worst < 0.1 && roll > 0, `écart cap / déplacement : ${worst} rad`);
});

test('vue réaliste : sans cap reçu, aucun décalage à l\'arrêt, ni plus vite que 0,35 fois la vitesse ; placé d\'un coup au départ', async () => {
  const { glide } = await load();
  const c = { lat: 0, laneT: 1.5, v: 0 };
  glide(c, {}, DT, DT);
  assert.equal(c.lat, 1.5);
  c.laneT = 0;
  for (let k = 0; k < 60; k++) glide(c, {}, DT, DT);
  assert.equal(c.lat, 1.5);
  c.v = 4;
  for (let k = 0; k < 60; k++) { const l = c.lat; glide(c, {}, DT, DT * 10); assert.ok(Math.abs(c.lat - l) <= 0.35 * 4 * DT * 10 + 1e-9); }
});

test('vue réaliste : cap, inclinaison et chute viennent de la course ; tombé, le vélo est couché du bon côté puis se relève', async () => {
  const { glide, attitude } = await load();
  const c = { lat: 0, laneT: 0, v: 8 }, a = { steer: 0, roll: 0 };
  for (let k = 0; k < 60; k++) glide(c, { h: 0.1, b: 0.4 }, DT, DT);
  let at = attitude(a, c, DT, 8, 0, 0);
  assert.ok(Math.abs(a.steer - 0.1) < 1e-3 && Math.abs(at.roll - 0.4) < 1e-3 && at.bend < 0, 'guidon tourné à droite');
  for (let k = 0; k < 60; k++) glide(c, { h: 0.1, b: 0, fl: 1 }, DT, DT);
  at = attitude(a, c, DT, 0, 0, 0);
  assert.ok(at.down === 1 && at.roll > 1.3);
  for (let k = 0; k < 120; k++) glide(c, { h: 0, b: 0 }, DT, DT);
  assert.equal(attitude(a, c, DT, 0, 0, 0).down, 0);
});

test('trame : cap, inclinaison, chute et sortie de la chaussée ; absents sans la règle', () => {
  const g = PYR.view3d.frameMessage({ t: 60, rt: 61.23456, me: { id: 'me', s: 10, v: 8, fin: true, ft: 60.12345 }, others: [{ id: 'b', s: 5, v: 8, ft: null }, { id: 'c', s: 9, fin: true, ft: 60.5, pl: 2, al: true }] });
  assert.deepEqual(g.riders.map((r) => r.al), [undefined, undefined, 1], 'le gagnant est de son équipe');
  assert.equal(g.rt, 61.235); assert.deepEqual(g.riders.map((r) => r.ft), [60.123, undefined, 60.5], 'l\'heure de passage, pour le film de l\'arrivée');
  const f = PYR.view3d.frameMessage({ t: 1, run: true, me: { id: 'me', s: 10, v: 8, y: 1, h: 0.12345, b: -0.4, c: 0.0123456, fl: -1, free: 1 }, others: [{ id: 'b', s: 5, v: 8, y: 0 }] });
  assert.deepEqual([f.riders[0].h, f.riders[0].b, f.riders[0].fl, f.riders[0].free], [0.123, -0.4, -1, 1]);
  assert.equal(f.riders[0].c, 0.01235); assert.ok(!('c' in f.riders[1]), 'courbure du calcul : avec l\'inclinaison');
  assert.ok(!('h' in f.riders[1]) && !('b' in f.riders[1]) && !('fl' in f.riders[1]) && !('free' in f.riders[1]));
});

test('fantômes, joueurs en direct : dans un virage, ils penchent du côté où ils tournent, même en coupant vers l\'autre bord', async () => {
  const { attitude } = await load();
  // virage à droite de 60 m de rayon (kappa < 0 : three.js) ; le coureur glisse vers la gauche, cap constant
  const a = { steer: -0.15, roll: 0 }, o = { hdg: -0.15 };
  for (let k = 0; k < 90; k++) attitude(a, o, DT, 8, -1 / 60, 0);
  assert.ok(Math.abs(a.roll - Math.atan(64 / 60 / 9.81)) < 0.01, `penché à droite : ${a.roll}`);
});

test('inclinaison montrée : celle de la course, corrigée de la courbure de la route dessinée', async () => {
  const { leanOn, glide } = await load(), v = 10, lean = (k) => Math.atan(v * v * k / 9.81);
  assert.equal(leanOn(0.2, v, 0), 0.2);
  for (const [calc, seen] of [[0.01, -0.01], [0, 0.02], [0.02, 0.005]]) assert.ok(Math.abs(leanOn(lean(calc), v, seen - calc) - lean(seen)) < 1e-9, `${calc} → ${seen}`);
  assert.ok(Math.abs(leanOn(0, 15, 0.2)) <= 0.6 && Math.abs(leanOn(0.7, 15, 0)) === 0.7, 'bornée, sans toucher à ce que fait la course');
  const c = { laneT: 0, lat: 0, v };
  for (let k = 0; k < 60; k++) glide(c, { h: 0, b: lean(0.01) }, DT, DT, -0.02);
  assert.ok(Math.abs(c.bank - lean(-0.01)) < 1e-3);
});
