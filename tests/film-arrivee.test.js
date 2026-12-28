/* author : Hugo Joudrier-Faure */
/* Le film de l'arrivée : ce que la vue 3D garde de la course (monde/js/arrival-film.js), ce qu'elle en rejoue, la photo finish, et la demande du jeu (jeu/film.js). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const mod = import(pathToFileURL(path.join(ROOT, 'VirtualRide3DRealiste/monde/js/arrival-film.js')).href);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const LINE = 1000, T0 = 500;
/** Une arrivée filmée. field : [{id, ft, v, y, off (m d'erreur sur la place)}] ; les places suivent les heures, sauf pl. dt : s de course entre deux images. */
async function shoot(field, o = {}) {
  const { Arrival } = await mod, A = new Arrival({ side: 'lat', line: () => LINE, free: () => [-3, 3] });
  const order = field.filter((r) => !r.ghost).sort((a, b) => a.ft - b.ft), end = o.end || order[0].ft + 60;
  for (let t = T0; t < end; t += o.dt || 1 / 30) {
    A.add(t, field.map((r) => {
      const v = r.v || 15, fin = t >= r.ft, u = t - r.ft, s = fin ? LINE + (u < v / 1.5 ? v * u - 0.75 * u * u : v * v / 3) : LINE + v * u;
      return { id: r.id, fin, ft: fin ? r.ft : undefined, pl: fin ? r.pl || order.indexOf(r) + 1 : 0, ghost: r.ghost, x: { s: s + (r.off || 0), lat: r.y || 0, v: fin ? Math.max(0, v - 1.5 * u) : v, P: 300 } };
    }));
  }
  return A;
}
/** Tout le film, image par image (60 par seconde). */
const watch = (F) => { const out = []; for (let n = 0, x; (x = F.step(1 / 60)) && n < 9000; n++) out.push(x); return out; };
const S = (x, id) => x.riders.find((r) => r.id === id);

test('film : l\'approche, la ligne au ralenti, puis le vainqueur de face ; il finit tout seul', async () => {
  const F = (await shoot([{ id: 'a', ft: 530.4 }, { id: 'b', ft: 532.1, y: 1 }, { id: 'c', ft: 534, y: -1 }])).cut(), X = watch(F);
  assert.equal(F.star, 'a'); assert.equal(F.photo, null, 'premier de loin : pas de photo');
  assert.ok(Math.abs(X[0].t - 525.4) < 0.1, 'cinq secondes avant la ligne');
  assert.deepEqual([...new Set(X.map((x) => x.shot))], ['line', 'face']);
  assert.ok(X.length / 60 > 11 && X.length / 60 < 20, `${X.length / 60} s`);
  const line = X.find((x) => x.t >= 530.3); assert.ok(line.rate < 0.5, 'au ralenti sur la ligne'); assert.equal(X[0].rate, 1); assert.equal(X[X.length - 1].rate, 1);
  assert.ok(X.every((x) => S(x, 'a').fin === x.t >= 530.4)); assert.equal(S(X[X.length - 1], 'a').pl, 1); assert.equal(S(X[0], 'a').pl, 0, 'on ne sait pas encore qui gagne');
  // personne ne recule ni ne saute
  for (const id of ['a', 'b', 'c']) for (let i = 1; i < X.length; i++) { const d = S(X[i], id).x.s - S(X[i - 1], id).x.s; assert.ok(d > -1e-3 && d < 0.6, `${id} : ${d} m d'une image à l'autre`); }
});

test('film : l\'arrivée serrée s\'arrête sur la photo finish, dans l\'ordre du classement', async () => {
  const { WHEEL, CLOSE } = await mod;
  // les places filmées sont fausses de quelques décimètres : b paraît devant
  const F = (await shoot([{ id: 'a', ft: 530.41, off: -0.4 }, { id: 'b', ft: 530.45, off: 0.5 }, { id: 'c', ft: 530.58 }, { id: 'd', ft: 533 }])).cut(), X = watch(F);
  assert.deepEqual(F.photo.map((p) => [p.id, p.place, +p.gap.toFixed(3)]), [['a', 1, 0], ['b', 2, 0.04], ['c', 3, 0.17]]);
  assert.deepEqual([...new Set(X.map((x) => x.shot))], ['line', 'photo', 'face']);
  const P = X.filter((x) => x.shot === 'photo'); assert.ok(P.length / 60 > 4.5 && P.length / 60 < 5.5); assert.ok(P.every((x) => x.rate === 0 && x.t === P[0].t));
  const w = (id) => S(P[0], id).x.s + WHEEL - LINE;
  assert.ok(Math.abs(w('a')) < 0.05, `la roue du vainqueur touche la ligne (${w('a')})`); assert.ok(w('b') < w('a') - 0.4 && w('c') < w('b') - 1, `${w('a')} ${w('b')} ${w('c')}`);
  assert.ok(CLOSE >= 0.1 && CLOSE <= 0.5);
  assert.equal((await shoot([{ id: 'a', ft: 530 }, { id: 'b', ft: 530.6 }])).cut().photo, null, 'à une longueur et plus, l\'œil suffit');
  assert.equal((await shoot([{ id: 'a', ft: 530, pl: 2 }, { id: 'b', ft: 530.05, pl: 1 }])).cut().photo, null, 'gagné aux points : la ligne ne décide pas');
});

test('film : deux coureurs au même endroit sur la photo sont écartés, sur la route', async () => {
  const F = (await shoot([{ id: 'a', ft: 530, y: 2.9 }, { id: 'b', ft: 530.02, y: 2.9 }, { id: 'c', ft: 530.03, y: 2.8 }])).cut(), P = watch(F).find((x) => x.shot === 'photo');
  const y = ['a', 'b', 'c'].map((id) => S(P, id).x.lat);
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) assert.ok(Math.abs(y[i] - y[j]) > 0.6, y.join(' '));
  assert.ok(y.every((v) => Math.abs(v) <= 3)); assert.equal(y[0], 2.9, 'le premier garde sa place');
});

test('film : le temps accéléré, une échappée, un joueur seul ou arrivé après tout le monde', async () => {
  const far = await shoot([{ id: 'a', ft: 530.4 }, { id: 'b', ft: 560 }, { id: 'f', ft: 520, ghost: true }], { dt: 0.4 }), F = far.cut(), X = watch(F);
  assert.equal(F.star, 'a', 'le fantôme ne compte pas'); assert.ok(X.length > 600); assert.equal(S(X[0], 'a').pl, 1, 'seul en tête : il lève les bras avant la ligne'); assert.ok(!S(X[0], 'f'));
  for (let i = 1; i < X.length; i++) { const d = S(X[i], 'a').x.s - S(X[i - 1], 'a').x.s; assert.ok(d > -1e-3 && d < 0.6, `${d}`); }
  // l'enregistrement s'arrête quelques secondes après le premier : une heure d'attente ne remplit pas la mémoire
  assert.ok(Math.max(...[...far.log.values()].map((l) => l.length)) < 60);
  assert.ok((await shoot([{ id: 'me', ft: 530 }])).cut(), 'seul : son arrivée');
  const { Arrival } = await mod, none = new Arrival({ side: 'lat', line: () => LINE, free: () => [-3, 3] });
  assert.equal(none.cut(), null, 'la vue vient de s\'ouvrir : rien à montrer');
  none.add(900, [{ id: 'a', fin: true, ft: 400, pl: 1, x: { s: 1100, lat: 0, v: 0 } }]); assert.equal(none.cut(), null, 'ouverte après l\'arrivée');
  far.add(3, [{ id: 'a', fin: false, x: { s: 0, lat: 0, v: 5 } }]); assert.equal(far.cut(), null, 'une autre course : le film d\'avant est effacé');
});

test('film côté jeu : la vue répond, se tait, ou le joueur le passe', () => {
  const g = {}; new Function('globalThis', read('Commun/js/jeu/film.js'))(g);
  let t = 0; const sent = [], F = g.PYR.arrivalFilm((on) => sent.push(on), () => t);
  assert.equal(F.on, false); F.stop(); assert.deepEqual(sent, []);
  F.play(); assert.equal(F.on, true); t += 1600; assert.equal(F.on, false, 'pas de réponse : on n\'attend pas');
  F.play(); F.message({ on: true }); t += 20000; assert.equal(F.on, true); F.message({ on: false }); assert.equal(F.on, false);
  F.play(); F.message({ on: false }); assert.equal(F.on, false, 'rien à montrer');
  F.play(); F.message({ on: true }); F.stop(); assert.equal(F.on, false); assert.deepEqual(sent, [true, true, true, true, false]);
  const boot = read('Commun/js/boot.js'); assert.equal(boot.split("'Commun/js/jeu/film.js'").length, 3, 'chargé sur la route et sur la piste');
});
