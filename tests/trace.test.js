/* author : Hugo Joudrier-Faure */
/* La page Parcours, côté tracé (Commun/js/ui/route-model.js, engine/trace.js) : la route connue ne bouge pas, ce qui est posé dessus la suit. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { PYR, makeProfile } = require('./helpers.js');
const at = (f) => path.join(__dirname, '..', f);
for (const f of ['Commun/js/core/library.js', 'Commun/js/ui/services.js', 'Commun/js/core/store.js', 'Commun/js/engine/trace.js']) require(at(f));
const { haversine } = PYR.util, G = PYR.trace, S = PYR.services, store = PYR.store, We = PYR.weather, L = PYR.library;

const later = () => new Promise((r) => setTimeout(r, 5));
const log = { asked: 0, said: [], down: false };
PYR.dom = Object.assign({}, PYR.dom, { toast: (t) => log.said.push(t) });
/** Services simulés : deux points → la droite entre eux, à 100 m d'altitude. */
S.route = async (a, b, mode) => {
  log.asked++;
  if (log.down) return { mode, fallback: 'straight', coords: [[a.lat, a.lng, null], [b.lat, b.lng, null]] };
  return { mode, coords: [[a.lat, a.lng, 100], [(a.lat + b.lat) / 2, (a.lng + b.lng) / 2, 100], [b.lat, b.lng, 100]] };
};
S.completeElevations = async (c) => { if (log.down) throw new Error('réseau'); c.forEach((p) => { p[2] = 100; }); };
const P = (km, side) => ({ lat: 45 + km / 111.195, lng: 6 + (side || 0) });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what || ''} ${a} ≠ ${b}`);
/** Un vrai parcours : une montée de 10 km entre 5 et 15, avec un virage. */
function real() {
  const p = makeProfile([{ len: 5000, grade: 0, turn: 40 }, { len: 10000, grade: 0.07, turn: -70 }, { len: 5000, grade: -0.03 }]), coords = Array.from({ length: p.n }, (_, i) => [p.lat[i], p.lng[i], p.ele[i]]);
  return { route: { name: 'Col', mode: 'fastbike', fixed: null, waypoints: [{ lat: coords[0][0], lng: coords[0][1] }, { lat: coords.at(-1)[0], lng: coords.at(-1)[1] }], legs: [{ coords }] }, winds: [], feedZones: [],
    surfaces: [{ id: 'a', startKm: 2, endKm: 3, surface: 'cobbles' }, { id: 'b', startKm: 17, endKm: 18, surface: 'dirt' }], checkpoints: [{ id: 'k', type: 'kom', km: 15, startKm: 5, cat: 'hc', name: 'Le col' }, { id: 's', type: 'sprint', km: 19 }] };
}
/** Le modèle du tracé, neuf, sur ce parcours (null : vide). */
function editor(data) {
  Object.assign(log, { asked: 0, said: [], down: false });
  const st = store.state;
  L.startRoute(st); st.road = { width: 6 }; st.weather = { enabled: false, source: 'api', snapshot: null, fetchedFor: '', custom: { baseT: 20, temp: [], rain: [] } };
  if (data) Object.assign(st, data);
  delete require.cache[at('Commun/js/ui/route-model.js')]; require(at('Commun/js/ui/route-model.js'));
  const M = PYR.routeModel; M.refine(); M.rebuildProfile(); M.watch();
  return { M, st, get len() { return G.total(st.route.legs); }, split(km) { const x = G.place(st.route.legs, km * 1000); M.insert(x.leg, { lat: x.at[0], lng: x.at[1] }); return x.leg + 1; } };
}
const kms = (e) => e.st.checkpoints.map((c) => c.km);

test('tracé : les points posés un à un font un parcours que la bibliothèque sait lire', async () => {
  const e = editor(null), { M, st } = e;
  M.add(P(0)); M.add(P(2)); M.add(P(5)); assert.equal(M.pending, 2); await later();
  assert.equal(log.asked, 2); near(store.profile.length, 5000, 5); assert.ok(st.route.legs.every((l) => l.status === 'ok' && !l.eleMissing)); assert.match(st.route.name, /^Parcours/);
  near(L.routeProfile(JSON.parse(JSON.stringify(L.extract('route', st)))).length, 5000, 5);
  M.loop(); await later(); near(e.len, 10000, 10); const w = st.route.waypoints; near(haversine(w[0].lat, w[0].lng, w[3].lat, w[3].lng), 0, 0.01);
});

test('tracé : un vrai parcours garde sa route ; un point posé dessus ne change rien, le retirer non plus', () => {
  const e = editor(real()), L0 = e.len; near(L0, 20000, 60); assert.ok(e.st.route.waypoints.length >= 3 && e.st.route.waypoints.length <= 31);
  const i = e.split(1.5); near(e.len, L0, 0.5); e.M.remove(i); near(e.len, L0, 0.5); assert.equal(log.asked, 0); assert.deepEqual(kms(e), [15, 19]);
});

test('tracé : déplacer un point ne recalcule que ses voisins, et ce qui est posé suit', async () => {
  const e = editor(real()), a = e.split(3.5), b = e.split(4), L0 = e.len, w = e.st.route.waypoints[a];
  e.M.move(a, { lat: w.lat, lng: w.lng + 0.02 }); assert.equal(b, a + 1); assert.deepEqual(kms(e), [15, 19], 'rien ne bouge avant que la route soit là'); await later();
  const more = (e.len - L0) / 1000; assert.equal(log.asked, 2); assert.ok(more > 1);
  const moved = () => { near(e.st.checkpoints[0].km, 15 + more, 0.02); near(e.st.checkpoints[0].startKm, 5 + more, 0.02); near(e.st.checkpoints[1].km, 19 + more, 0.02); near(e.st.surfaces[1].endKm, 18 + more, 0.02); };
  moved(); e.M.undo(); near(e.len, L0, 0.5); assert.deepEqual(kms(e), [15, 19]); e.M.redo(); moved(); assert.equal(log.asked, 2, 'rétablir ne redemande rien');
});

test('tracé : annuler pendant le calcul, puis rétablir, retrouve la route', async () => {
  const e = editor(null); e.M.add(P(0)); e.M.add(P(3)); e.M.undo(); assert.equal(e.st.route.legs.length, 0); await later(); e.M.redo(); await later(); near(store.profile.length, 3000, 5); assert.equal(e.M.pending, 0);
});

test('tracé : ne garder qu’une zone coupe la route et ce qui est posé dehors', () => {
  const e = editor(real()), L0 = e.len;
  assert.equal(e.M.keep(100, 150), false, 'trop court');
  assert.ok(e.M.keep(8000, 16000)); near(e.len, 8000, 1); assert.deepEqual(e.st.surfaces, []); assert.deepEqual(e.st.checkpoints.map((c) => c.id), ['k']); near(e.st.checkpoints[0].km, 7, 0.01); assert.equal(e.st.checkpoints[0].startKm, 0);
  e.M.undo(); near(e.len, L0, 0.5); assert.equal(e.st.surfaces.length, 2); assert.deepEqual(kms(e), [15, 19]);
});

test('tracé : à l’envers, les secteurs se retournent et les côtes sont celles de ce sens', () => {
  const e = editor(real()), L0 = e.len / 1000; e.M.reverse();
  const s = e.st.surfaces.slice().sort((a, b) => a.startKm - b.startKm); near(s[0].startKm, L0 - 18, 0.02); near(s[1].endKm, L0 - 2, 0.02);
  const k = e.st.checkpoints.filter((c) => c.type === 'kom'); assert.equal(k.length, 1); assert.ok(k[0].km < 6, 'la descente finale est devenue la montée'); assert.ok(store.profile.ele[0] > store.profile.ele.at(-1));
});

test('tracé : poser, régler et retirer s’annulent comme le tracé ; l’état retrouvé porte le même numéro', () => {
  const e = editor(real()), n0 = e.M.stamp;
  e.st.road.width = 9; store.emit('road'); assert.notEqual(e.M.stamp, n0);
  e.M.undo(); assert.notEqual(e.st.road.width, 9); assert.equal(e.M.stamp, n0); e.M.redo(); assert.equal(e.st.road.width, 9); assert.notEqual(e.M.stamp, n0);
});

test('tracé : une portion sur tout le parcours le couvre encore quand il s’allonge', async () => {
  const e = editor(null); e.M.add(P(0)); e.M.add(P(3)); await later();
  e.st.surfaces.push({ id: 't', startKm: 0, endKm: 3, surface: 'gravel' }); store.emit('surfaces'); e.M.add(P(8)); await later(); near(e.st.surfaces[0].endKm, 8, 0.02);
});

test('tracé : un parcours du jeu reste un lieu inventé tant qu’on ne l’efface pas', async () => {
  const d = real(); d.route.fiction = true; const e = editor(d); e.M.keep(3000, 20000); assert.equal(e.st.route.fiction, true); assert.equal(JSON.parse(store.exportProject()).route.fiction, true);
  e.M.clear(); e.M.add(P(0)); e.M.add(P(2)); await later(); assert.equal(e.st.route.fiction, undefined); assert.deepEqual(e.st.checkpoints, []);
});

test('tracé : service en panne, la route file droit et on le dit', async () => {
  const e = editor(null); log.down = true; e.M.add(P(0)); e.M.add(P(2)); await later(); log.down = false;
  near(e.len, 2000, 5); assert.equal(e.M.pending, 0); assert.ok(e.st.route.legs[0].eleMissing); assert.ok(log.said.some((t) => /ligne droite/.test(t)));
});

test('météo par défaut : partout, puis par endroits ; la bibliothèque et l’enregistrement la gardent', () => {
  const p = makeProfile([{ len: 20000, grade: 0 }]), custom = { baseT: 12, baseRain: 2, baseWind: { dir: 270, speed: 36, gust: 50 }, temp: [], rain: [{ id: 'r', startKm: 10, endKm: 20, rain: 6 }] };
  const s = We.fromCustom(p, custom, [], { start: 1782896400, off: 0 }), last = s.rain.length - 1;
  assert.equal(s.T[0][0], 12); assert.equal(s.rain[0][0], 2); assert.equal(s.rain[last][0], 6);
  const sky = (w) => L.sky({ weather: w }); assert.equal(sky({ enabled: false, source: 'custom', custom }), null); assert.equal(sky({ enabled: true, source: 'api', fetchedFor: '2026-07-01', snapshot: s, custom }), null, 'des prévisions ne sont pas la météo du parcours');
  const own = sky({ enabled: true, source: 'custom', custom }); assert.equal(own.own, true); assert.match(own.text, /12 °C.*vent de l’ouest/);
  editor(real()); Object.assign(store.state.weather, { enabled: true, source: 'custom', custom: JSON.parse(JSON.stringify(custom)) });
  const back = JSON.parse(store.exportProject()).weather.custom; assert.equal(back.baseRain, 2); assert.deepEqual(back.baseWind, custom.baseWind);
  delete store.state.weather.custom.baseRain; delete store.state.weather.custom.baseWind; assert.ok(!('baseRain' in JSON.parse(store.exportProject()).weather.custom), 'rien d’écrit quand il n’y a rien');
});
