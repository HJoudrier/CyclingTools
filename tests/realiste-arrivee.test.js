/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — le départ et l'arrivée dans le monde : coureurs derrière la ligne et au-delà de l'arrivée, célébrations, caméras de l'arrivée. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
const { PYR } = require('./helpers.js');
register('./three-loader.mjs', pathToFileURL(__filename));
require(path.join(__dirname, '..', 'Commun/js/engine/rollout.js'));
const load = (f) => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', f)).href);
const JS = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');

test('monde : la grille est derrière la ligne et les arrivés au-delà, chacun à sa distance', async () => {
  // world.js charge tout le monde 3D : seules ses deux conversions sont exécutées ici
  const src = fs.readFileSync(path.join(JS, 'world.js'), 'utf8'), i = src.indexOf('  toS(d) {'), j = src.indexOf('  /** Demi-largeur de la chaussée');
  const W = new Function('clamp', `return { ${src.slice(i, j).replace(/\n {2}toRide/, '\n  , toRide')} };`)((v, a, b) => Math.min(b, Math.max(a, v)));
  Object.assign(W, { pyrLen: 5000, kS: 1, route: { toS: (d) => 250 + d, spacing: 1, n: 5501 } });
  assert.equal(W.toS(-6.6), 250, 'les points du parcours restent dedans');
  assert.deepEqual([0, -2.2, -26.4].map((s) => W.toRide(s)), [250, 247.8, 223.6]);
  assert.deepEqual([4999, 5000, 5110].map((s) => W.toRide(s)), [5249, 5250, 5360]);
  assert.ok(W.toRide(-900) > 0 && W.toRide(9000) < 5500, 'jamais hors de la route prolongée');
  assert.ok(PYR.rollout.FAR_MAX < 250, 'on s\'arrête avant la fin du prolongement');
});

test('célébrations : plus de cent, toutes différentes', async () => {
  const C = await load('celebrations.js'), N = C.CELEBRATIONS.length;
  assert.equal(N, PYR.rollout.CELEBRATIONS, 'le jeu en tire autant que le monde en connaît'); assert.ok(N > 100);
  assert.equal(new Set(C.CELEBRATIONS.map((c) => c[0])).size, N, 'chacune son nom'); assert.ok(C.SOBER.every((i) => i >= 0));
  const film = Array.from({ length: N }, (_, i) => Array.from({ length: 90 }, (__, k) => C.celebrate(i, k * 0.08)));
  // écart le plus grand entre deux gestes au même instant : mains, buste, tête (m)
  const gap = (a, b) => { let m = 0; for (let q = 0; q < a.length; q++) { const x = a[q], y = b[q];
    for (const s of [0, 1]) { const u = x.arms[s], v = y.arms[s]; if (!u !== !v) return 9; if (u) m = Math.max(m, Math.hypot(u.p[0] - v.p[0], u.p[1] - v.p[1], u.p[2] - v.p[2])); }
    m = Math.max(m, Math.abs(x.pitch - y.pitch) / 2, Math.abs(x.side - y.side), x.roue !== y.roue ? 1 : 0, Math.abs(x.yaw - y.yaw) / 5, Math.abs(x.nod - y.nod) / 5); } return m; };
  for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) assert.ok(gap(film[i], film[j]) > 0.1, `« ${C.nameOf(i)} » et « ${C.nameOf(j)} » se ressemblent trop`);
});

test('célébrations : bras à portée, mains hors de la tête et du buste, sans saut ; une main lâche le guidon ou y reste', async () => {
  const C = await load('celebrations.js');
  for (let i = 0; i < C.CELEBRATIONS.length + C.DECEPTIONS.length; i++) {
    const n = C.nameOf(i), held = [0, 1].map((s) => !C.celebrate(i, 0).arms[s]); let was = null;
    assert.ok(C.isSad(i) || !(held[0] && held[1]), `${n} : au moins une main`);
    for (let t = 0; t < 9; t += 1 / 60) {
      const g = C.celebrate(i, t);
      for (const s of [0, 1]) {
        const a = g.arms[s]; assert.equal(!a, held[s], `${n} : la main au guidon y reste`); if (!a) continue;
        const [x, y, z] = a.p, sx = s ? 1 : -1;
        assert.ok([x, y, z, ...a.e].every(Number.isFinite) && Math.hypot(x - sx * 0.178, y, z) < 0.64, `${n} : à portée de bras`);
        assert.ok(Math.hypot(x / 0.115, (y - 0.275) / 0.165, (z - 0.085) / 0.155) > 0.93 && Math.hypot(x / 0.2, (y + 0.24) / 0.3, z / 0.165) > 0.93, `${n} : hors du corps (${a.p.map((v) => v.toFixed(2))})`);
        if (was && was.arms[s]) { const p = was.arms[s].p, d = Math.hypot(x - p[0], y - p[1], z - p[2]) * 60; assert.ok(d < 14, `${n} : pas de saut (${d.toFixed(1)} m/s à ${t.toFixed(2)} s)`); }
      }
      assert.ok(Math.abs(g.pitch) < 0.7 && Math.abs(g.side) < 0.15); was = g;
    }
  }
});

test('déceptions : le poing tape plusieurs fois le cintre ; tête basse ; le 2e et le 3e ne font jamais le même geste', async () => {
  const C = await load('celebrations.js'), N = C.CELEBRATIONS.length, bar = [[-0.22, -0.35, 0.42], [0.22, -0.35, 0.42]];
  assert.equal(C.DECEPTIONS.length % 2, 0); assert.equal(new Set(C.DECEPTIONS.concat(C.CELEBRATIONS).map((c) => c[0])).size, N + C.DECEPTIONS.length);
  const tap = C.byName('Le poing qui tape le cintre'); assert.ok(C.isSad(tap) && !C.isSad(N - 1));
  let hits = 0, up = false, top = 0;
  for (let t = 0; t < 2.4; t += 1 / 60) {
    const a = C.celebrate(tap, t, { bar }).arms; assert.equal(a[0], null, 'l\'autre main tient le cintre');
    const h = a[1].p[1] - bar[1][1]; top = Math.max(top, h); if (h > 0.12) up = true; else if (h < 0.03 && up) { up = false; hits++; assert.ok(Math.hypot(a[1].p[0] - bar[1][0], a[1].p[2] - bar[1][2]) < 0.03, 'sur sa prise'); }
  }
  assert.equal(hits, 4); assert.ok(top < 0.2);
  for (let i = N; i < N + C.DECEPTIONS.length; i++) assert.ok(C.celebrate(i, 1).nod > 0 && C.celebrate(i, 1).pitch < 0, C.nameOf(i));
  const all = { true: new Set(), false: new Set() };
  for (const ally of [true, false]) for (let seed = 0; seed < 40; seed++) { const a = C.podiumGesture(ally, 2, seed), b = C.podiumGesture(ally, 3, seed + 7), c = C.podiumGesture(ally, 3, seed); assert.ok(a !== b && a !== c); all[ally].add(a).add(b); }
  assert.deepEqual([...all.true].sort(), [...C.SOBER].sort()); assert.equal(all.false.size, C.DECEPTIONS.length); assert.ok([...all.false].every(C.isSad) && ![...all.true].some(C.isSad));
});

test('gagnant : sa célébration après la ligne, une seule fois ; les autres roulent sans célébrer', async () => {
  const A = await load('rider-anim.js'), ctx = { cp: 280, grade: 0, kappa: 0, ahead: 0, wet: 0, feed: false, bottle: true, win: 0, toLine: 1e9 };
  const run = (a, o, c, T) => { for (let t = 0; t < T; t += 1 / 60) A.advance(a, o, 1 / 60, { ...ctx, ...c }); };
  const a = A.newState(5, 0, 0); a.drink = 0.3;
  run(a, { v: 15, P: 900, pos: 'sprint', fin: false }, { toLine: 5 }, 1); assert.equal(a.vicT, -1, 'pas avant la ligne dans un sprint serré');
  run(a, { v: 14, P: 0, fin: true }, { toLine: -4, win: 1, cel: 42 }, 2); assert.equal(a.mode, 'victory'); assert.equal(a.cel, 42); assert.equal(a.drink, -1, 'il ne boit pas en même temps');
  run(a, { v: 0, P: 0, fin: true }, { toLine: -50, win: 1, cel: 42 }, 12); assert.equal(a.mode, 'finished'); assert.ok(a.vic.x < 0.05, 'mains reposées');
  run(a, { v: 0, P: 0, fin: true }, { toLine: -110, win: 1, cel: 42 }, 12); assert.equal(a.mode, 'finished', 'garé parmi les autres, il ne recommence pas');
  const b = A.newState(6, 0, 0); run(b, { v: 12, P: 0, fin: true }, { toLine: -9 }, 3); assert.equal(b.mode, 'finished'); assert.equal(b.out.cadence, 0, 'il ne pédale plus');
});

test('caméra de l\'arrivée : sur le joueur, puis la ligne ; changer de caméra rend la main ; rien dans un casque', async () => {
  const src = fs.readFileSync(path.join(JS, 'bridge.js'), 'utf8'), i = src.indexOf('  finale(dt) {'), j = src.indexOf('  /* ---------- le film de l'), cam = fs.readFileSync(path.join(JS, 'cameras.js'), 'utf8');
  const D = new Function(`return { index: 0, scene: null, star: null, refused: false, _cut() {}, ${cam.slice(cam.indexOf('  play(scene, star) {'), cam.indexOf('  next() {')).trim().replace(/}$/, '},')}
    ${cam.slice(cam.indexOf('  next() {'), cam.indexOf('  set(id)')).trim()} };`.replace('CAMERAS.length', '7'))();
  const me = { id: 'me', pl: 0, fin: false, v: 12 }, win = { id: 'a', pl: 1, fin: true, v: 0 }, last = { id: 'z', pl: 0, fin: false, v: 9 };
  const B = Object.assign(new Function(`return { ${src.slice(i, j).trim()} };`)(), { app: { director: D, vr: { on: false } }, me, list: [me, win, last] });
  const go = (T) => { for (let t = 0; t < T; t += 0.05) B.finale(0.05); };
  go(1); assert.equal(D.scene, null, 'en course : la caméra du joueur');
  me.fin = true; go(6); assert.equal(D.scene, null, 'arrivé sans gagner : on reste sur lui tant qu\'il roule');
  me.v = 0; go(0.3); assert.equal(D.scene, null, 'juste arrêté : le jeu va demander le film');
  go(3); assert.equal(D.scene, 'line', 'ensuite, la ligne pour ceux qui arrivent'); last.fin = true; go(1); assert.equal(D.scene, null, 'plus personne à attendre : on revient au joueur, pas au gagnant garé');
  last.fin = false; go(0.1); assert.equal(D.scene, 'line');
  D.next(); go(3); assert.equal(D.scene, null, 'le joueur garde sa caméra');
  me.fin = false; go(0.2); me.fin = true; B.app.vr.on = true; go(5); assert.equal(D.scene, null);
  B.app.vr.on = false; me.pl = 1; win.pl = 2; me.v = 12; go(0.1); assert.equal(D.star, me, 'il a gagné : la caméra est sur lui dès la ligne');
  // un équipier repris pendant l'attente : la caméra de course revient avec lui
  B.me = last; last.fin = false; go(0.1); assert.equal(D.scene, null);
});
