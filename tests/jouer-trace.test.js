/* author : Hugo Joudrier-Faure */
/* Tests de l'éditeur de parcours de l'écran de jeu, côté tracé (Jouer/jouer-trace.js) : la route connue ne bouge pas, ce qui est posé dessus la suit. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { PYR, makeProfile } = require('./helpers.js');
for (const f of ['Commun/js/engine/classif.js', 'Commun/js/core/library.js', 'Commun/js/ui/services.js', 'Jouer/jouer-trace.js']) require(path.join(__dirname, '..', f));
const { haversine } = PYR.util;

const later = () => new Promise((r) => setTimeout(r, 5));
/** Un service de route : deux points → la droite entre eux, avec un crochet si detour, à 100 m d'altitude. */
function editor(data, detour) {
  const log = { asked: 0, warn: [] };
  const T = PYR.jouerTrace.create(data, { changed() {}, warn: (w) => log.warn.push(w), fill: async (c) => c.forEach((p) => { p[2] = 100; }),
    route: async (a, b, mode) => { log.asked++; const mid = [(a.lat + b.lat) / 2, (a.lng + b.lng) / 2 + (detour || 0), 100]; return { mode, coords: [[a.lat, a.lng, 100], mid, [b.lat, b.lng, 100]] }; } });
  return { T, log };
}
const P = (km, side) => ({ lat: 45 + km / 111.195, lng: 6 + (side || 0) });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what || ''} ${a} ≠ ${b}`);
/** Un vrai parcours : une montée de 10 km entre 5 et 15, avec un virage. */
function real() {
  const p = makeProfile([{ len: 5000, grade: 0, turn: 40 }, { len: 10000, grade: 0.07, turn: -70 }, { len: 5000, grade: -0.03 }]), coords = Array.from({ length: p.n }, (_, i) => [p.lat[i], p.lng[i], p.ele[i]]);
  return { route: { name: 'Col', mode: 'fastbike', fixed: null, waypoints: [{ lat: coords[0][0], lng: coords[0][1] }, { lat: coords.at(-1)[0], lng: coords.at(-1)[1] }], legs: [{ coords }] }, winds: [], feedZones: [],
    surfaces: [{ id: 'a', startKm: 2, endKm: 3, surface: 'cobbles' }, { id: 'b', startKm: 17, endKm: 18, surface: 'dirt' }], checkpoints: [{ id: 'k', type: 'kom', km: 15, startKm: 5, cat: 'hc', name: 'Le col' }, { id: 's', type: 'sprint', km: 19 }], weather: { enabled: true } };
}

test('tracé : les points posés un à un font un parcours que la bibliothèque sait lire', async () => {
  const { T, log } = editor(null);
  T.add(P(0)); T.add(P(2)); T.add(P(5)); assert.equal(T.pending, 2); assert.equal(T.profile(), null); await later();
  assert.equal(log.asked, 2); near(T.profile().length, 5000, 5);
  const d = T.data('Essai'); assert.equal(d.route.waypoints.length, 3); assert.ok(d.route.legs.every((l) => l.status === 'ok' && !l.eleMissing));
  near(PYR.library.routeProfile(JSON.parse(JSON.stringify(d))).length, 5000, 5);
  T.close(); await later(); near(T.length, 10000, 10); const w = T.wps; near(haversine(w[0].lat, w[0].lng, w[3].lat, w[3].lng), 0, 0.01);
});

test('tracé : un vrai parcours garde sa route et sa météo ; un point posé dessus ne change rien, le retirer non plus', async () => {
  const { T, log } = editor(real()), L0 = T.length, before = JSON.stringify(T.data('x').route.legs.flatMap((l) => l.coords).length);
  near(L0, 20000, 60); assert.ok(T.wps.length >= 3 && T.wps.length <= 31); assert.ok(T.data('x').weather);
  const i = T.split(P(1.5)); near(T.length, L0, 0.5); assert.ok(T.data('x').weather, 'le tracé est le même');
  T.drop(i); near(T.length, L0, 0.5); assert.equal(log.asked, 0); near(JSON.parse(before), T.data('x').route.legs.flatMap((l) => l.coords).length, 4);
  assert.deepEqual(T.list.checkpoints.map((c) => c.km), [15, 19]);
});

test('tracé : déplacer un point ne recalcule que ses voisins, et ce qui est posé suit', async () => {
  const { T, log } = editor(real()), a = T.split({ lat: T.place(3500).at[0], lng: T.place(3500).at[1] }), b = T.split({ lat: T.place(4000).at[0], lng: T.place(4000).at[1] }), L0 = T.length;
  const w = T.wps[a]; T.move(a, { lat: w.lat, lng: w.lng + 0.02 }); assert.equal(b, a + 1);
  assert.deepEqual(T.list.checkpoints.map((c) => c.km), [15, 19], 'rien ne bouge avant que la route soit là'); await later();
  const more = (T.length - L0) / 1000; assert.equal(log.asked, 2); assert.ok(more > 1);
  near(T.list.checkpoints[0].km, 15 + more, 0.02); near(T.list.checkpoints[0].startKm, 5 + more, 0.02); near(T.list.checkpoints[1].km, 19 + more, 0.02); near(T.list.surfaces[1].endKm, 18 + more, 0.02);
  assert.equal(T.data('x').weather, undefined, 'la météo valait pour l’ancien tracé');
  T.undo(); near(T.length, L0, 0.5); assert.deepEqual(T.list.checkpoints.map((c) => c.km), [15, 19]); assert.ok(T.data('x').weather);
  T.redo(); near(T.list.checkpoints[0].km, 15 + more, 0.02); assert.equal(log.asked, 2, 'rétablir ne redemande rien');
});

test('tracé : annuler pendant le calcul, puis rétablir, retrouve la route arrivée entre-temps', async () => {
  const { T } = editor(null); T.add(P(0)); T.add(P(3)); T.undo(); assert.equal(T.legs.length, 0); await later(); T.redo(); near(T.profile().length, 3000, 5); assert.equal(T.pending, 0);
});

test('tracé : commencer ou finir ici coupe la route et ce qui est posé dehors', () => {
  const { T } = editor(real()), L0 = T.length;
  T.cut(8000, 'avant'); near(T.length, L0 - 8000, 1); assert.deepEqual(T.list.surfaces.map((s) => s.id), ['b']); near(T.list.checkpoints[0].km, 7, 0.01); assert.equal(T.list.checkpoints[0].startKm, 0);
  T.cut(8000, 'apres'); near(T.length, 8000, 1); assert.deepEqual(T.list.checkpoints.map((c) => c.id), ['k']); assert.deepEqual(T.list.surfaces, []);
  T.undo(); T.undo(); near(T.length, L0, 0.5); assert.equal(T.list.surfaces.length, 2);
});

test('tracé : à l’envers, les secteurs se retournent et les côtes sont celles de ce sens', () => {
  const { T } = editor(real()), L0 = T.length / 1000; T.reverse();
  near(T.list.surfaces[0].startKm, L0 - 18, 0.02); near(T.list.surfaces[1].endKm, L0 - 2, 0.02);
  const k = T.list.checkpoints.filter((c) => c.type === 'kom'); assert.equal(k.length, 1); assert.ok(k[0].km < 6, 'la descente finale est devenue la montée');
  assert.ok(T.profile().ele[0] > T.profile().ele.at(-1));
});

test('tracé : les côtes trouvées ne doublent pas celles déjà posées', () => {
  const { T } = editor(real()); assert.deepEqual(T.climbs(), []);
  T.marks((m) => { m.checkpoints = []; }); const c = T.climbs(); assert.equal(c.length, 1); near(c[0].km, 15, 0.3); assert.equal(c[0].cat, '1');
});

test('tracé : un parcours du jeu reste un lieu inventé tant qu’il en garde un point', async () => {
  const d = real(); d.route.fiction = true; const { T } = editor(d); T.cut(3000, 'avant'); assert.equal(T.data('x').route.fiction, true);
  T.clear(); T.add(P(0)); T.add(P(2)); await later(); assert.equal(T.data('x').route.fiction, undefined);
});

test('tracé : service en panne, la route file droit et on le dit', async () => {
  const log = [], T = PYR.jouerTrace.create(null, { changed() {}, warn: (w) => log.push(w), route: async () => { throw new Error('réseau'); }, fill: async () => { throw new Error('réseau'); } });
  T.add(P(0)); T.add(P(2)); await later(); assert.deepEqual(log, ['route']); near(T.length, 2000, 5); assert.equal(T.pending, 0); assert.ok(T.data('x').route.legs[0].eleMissing);
});
