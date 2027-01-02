/* author : Hugo Joudrier-Faure */
/* La partie (Commun/js/jeu/partie.js) : l'enregistrement commun à tous les styles, et ce que l'écran de course en reprend. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { PYR } = require('./helpers.js');
const js = (f) => path.join(__dirname, '..', 'Commun/js', f);
require(js('core/library.js'));
require(js('core/lib-cache.js'));
for (const f of ['demo-routes.js', 'jeu/partie.js']) if (fs.existsSync(js(f))) require(js(f));
if (!globalThis.B3D || !globalThis.B3D.demoRoutes) require(path.join(__dirname, '..', fs.readFileSync(js('boot.js'), 'utf8').match(/'([^']*demo-routes\.js)'/)[1]));
const P = PYR.partie;
const reset = () => { store.clear(); PYR.libCache.load(); PYR.libCache.state.lib = PYR.library.empty(); PYR.libCache.state.project = null; PYR.libCache.state.memo = {}; };

test('partie : complète dès la première visite, prête à partir', () => {
  reset();
  assert.equal(P.known(), false);
  const p = P.read();
  assert.equal(p.style, 'anime'); assert.equal(p.bots, 40); assert.equal(p.source, 'avatar'); assert.equal(p.vr, false);
  const r = P.route(p);
  assert.equal(r.id, 'demo:hc');
  assert.ok(r.data.route.legs[0].coords.length > 100, 'un vrai tracé');
  assert.deepEqual(P.demos().map((d) => d.id), ['demo:hc', 'demo:col', 'demo:campagne']);
});

test('partie : un enregistrement abîmé est remis d\'aplomb', () => {
  const p = P.normalize({ bots: 999, level: 'dieu', style: 'peinture', source: 'fusée', route: 12, team: null });
  assert.equal(p.bots, P.MAX_BOTS); assert.equal(p.level, 'equal'); assert.equal(p.style, 'anime'); assert.equal(p.source, 'avatar'); assert.equal(p.route, '');
  assert.equal(P.normalize('n\'importe quoi').bots, P.DEFAULTS.bots);
  reset(); store.set(P.KEY, '{cassé');
  assert.equal(P.read().style, 'anime');
});

test('partie : le casque se joue dans les deux styles', () => {
  reset();
  let p = P.choose(P.read(), { vr: true });
  assert.equal(p.style, 'anime'); assert.equal(p.vr, true);
  for (const style of ['realiste', 'anime']) { p = P.choose(p, { style }); assert.equal(p.style, style); assert.equal(p.vr, true, style); }
});

test('partie : enregistrée quand le jeu avait un style cartoon et une carte 2D, elle reprend dans le monde 3D avec ses autres choix', () => {
  reset();
  store.set(P.KEY, JSON.stringify({ style: 'cartoon', map: false, bots: 12, route: 'demo:col' }));
  let p = P.read();
  assert.deepEqual([p.style, p.bots, p.route, P.game(p).dir], ['anime', 12, 'demo:col', 'VirtualRide3DRealiste']);
  store.set(P.KEY, JSON.stringify({ style: 'realiste', map: true, bots: 5 }));
  p = P.read();
  assert.deepEqual([p.style, p.bots, 'map' in p, P.game(p).dir], ['realiste', 5, false, 'VirtualRide3DRealiste']);
  store.set(P.STYLE_KEY, 'realiste'); store.set(P.KEY, JSON.stringify({ style: 'cartoon' }));
  assert.equal(P.read().style, 'realiste', 'le dernier style choisi dans le monde 3D');
});

test('partie : écrite, elle est relue telle quelle, et le monde réaliste suit son style', () => {
  reset();
  P.write(Object.assign(P.read(), { style: 'realiste', bots: 5, route: 'demo:col', source: 'trainer' }));
  assert.equal(P.known(), true);
  assert.equal(store.get(P.STYLE_KEY), 'realiste');
  const p = P.read();
  assert.deepEqual([p.style, p.bots, p.route, p.source], ['realiste', 5, 'demo:col', 'trainer']);
  P.write(P.choose(p, { style: 'anime' }));
  assert.equal(store.get(P.STYLE_KEY), 'anime');
});

test('partie : réglages recopiés vers le jeu, et repris de la page de réglages', () => {
  reset();
  const g = {}, p = P.normalize({ bots: 12, level: 'stronger', source: 'trainer' });
  P.applyTo(g, p);
  const back = P.capture(P.read(), g);
  assert.deepEqual([back.bots, back.level, back.source, back.team.on], [12, 'stronger', 'trainer', false]);
});

test('partie : tenue et vélo choisis sur l\'écran de jeu, recopiés vers la course, repris des réglages, et remis d\'aplomb', () => {
  reset();
  const gear = { items: { frame: 'tt', helmet: 'aero' }, jersey: '#2F9E58', maillot: '', paint: '#d62839', bike: '', outfit: 'none' };
  const p = P.write(P.choose(P.read(), { gear })), g = { pick: { athlete: 'x' } };
  assert.equal(p.gear.jersey, '#2f9e58');
  assert.deepEqual(P.read().gear, p.gear, 'relue telle quelle');
  P.applyTo(g, p);
  assert.deepEqual([g.gearEdit, g.jersey, g.paint, g.pick], [{ frame: 'tt', helmet: 'aero' }, '#2f9e58', '#d62839', { athlete: 'x', bike: '', outfit: 'none' }]);
  g.gearEdit.frame = 'climber';
  assert.equal(p.gear.items.frame, 'tt', 'la course a sa propre copie');
  assert.equal(P.capture(P.read(), g).gear.items.frame, 'climber');
  assert.deepEqual(P.normalize({ gear: { items: { frame: 3, wheels: 'low' }, jersey: 'rouge', paint: 7 } }).gear, { items: { wheels: 'low' }, jersey: '', maillot: '', paint: '', bike: '', outfit: '' });
  assert.deepEqual(P.normalize({ gear: 'cassé' }).gear, P.DEFAULTS.gear);
});

test('partie : enregistrée avant ce choix, elle reprend le matériel déjà réglé dans la page de réglages', () => {
  reset();
  store.set(P.KEY, JSON.stringify({ bots: 5 }));
  store.set('paceyourride.jeu3dr.v1', JSON.stringify({ game: { gearEdit: { frame: 'aero' }, pick: { bike: 'none' } } }));
  const p = P.read();
  assert.deepEqual([p.gear.items, p.gear.bike, p.bots], [{ frame: 'aero' }, 'none', 5]);
});

test('partie : le cycliste équipé pour la vitrine, avec les articles choisis par-dessus ceux de départ', () => {
  reset();
  const suit = PYR.catalog.ITEMS.suit[0].id, gear = { items: { frame: 'tt', suit }, jersey: '', paint: '', bike: '', outfit: '' };
  const base = P.kit(P.read()), st = P.kit(P.choose(P.read(), { gear }));
  assert.equal(base.bike.frame, 'road');
  assert.deepEqual([st.bike.frame, st.shop.frame, st.rider.helmet], ['tt', 'tt', 'road']);
  assert.equal(st.rider.clothing, PYR.catalog.get('suit', suit).rider.clothing);
});

test('partie : un parcours ou un coureur supprimé retombe sur le premier proposé', () => {
  reset();
  assert.equal(P.routeId(P.normalize({ route: 'disparu' })), 'demo:hc');
  assert.equal(P.athleteId(P.normalize({ athlete: 'disparu' })), P.athleteId(P.normalize({})));
});

test('pages : l\'accueil ouvre l\'écran de jeu, qui ouvre la course du style choisi', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const home = read('index.html');
  for (const h of ['Jouer/index.html', 'Entrainer/index.html', 'PaceYourRide/index.html', 'Compteur/index.html', 'documentation.html']) assert.ok(home.includes(`href="${h}"`), h);
  assert.match(read('Jouer/index.html'), /data-app="jouer"/);
  // Pace Your Ride : la porte de l'accueil, puis la ligne du projet et son bouton
  assert.match(home, /href="PaceYourRide\/index\.html"[^>]*>\s*<h2>Pace Your Ride<\/h2>/); assert.doesNotMatch(home, /Préparer/);
  const pyr = read('PaceYourRide/index.html'), at = ['<h1 class="titre"><a href="../index.html"', '>Pace Your Ride</a></h1>', 'id="scene"', 'id="hm-plan">Calculer la stratégie<', 'id="ath-dlg"'].map((x) => pyr.indexOf(x));
  assert.ok(at.every((x, i) => x > (at[i - 1] || 0)), String(at)); assert.match(read('PaceYourRide/equipement.html'), /data-vues="[^"]*calibrer:/);
  for (const s of Object.values(P.STYLES)) assert.ok(fs.existsSync(path.join(__dirname, '..', s.dir, 'course.html')), s.dir);
});

test('partie : une séance d\'entraînement remplace le parcours, et un parcours remplace la séance', () => {
  reset();
  const w = { name: 'Essai', blocks: [{ k: 'warm', s: 600, a: 0.5, b: 0.7 }, { k: 'reps', n: 3, s: 120, a: 1.1, s2: 120, b: 0.5 }] };
  let p = P.write(P.choose(P.read(), { team: { on: true }, seance: { w, seed: 42, plan: 'p1|2026-12-24' } }));
  assert.equal(P.read().seance.w.blocks.length, 2); assert.equal(p.seance.erg, true); assert.equal(p.seance.plan, 'p1|2026-12-24'); assert.equal(p.team.on, false, 'une séance se roule sans équipe');
  p = P.choose(p, { style: 'realiste' }); assert.equal(p.seance.seed, 42);
  p = P.choose(p, { route: 'demo:col' }); assert.equal(p.seance, null);
  assert.equal(P.normalize({ seance: { w: { blocks: 'abc' } } }).seance, null);
});

test('journal et bibliothèque : séances faites, séances et plans rangés à côté des parcours', () => {
  reset();
  require(js('engine/journal.js'));
  const J = PYR.journal, L = PYR.library, T = Date.UTC(2026, 11, 24, 12);
  J.add({ plan: 'p1|a', s: 1000, total: 3600, tss: 12.34, score: 0.8 }, T); assert.equal(J.doneOf('p1|a'), null, 'abandonnée trop tôt');
  J.add({ plan: 'p1|a', s: 3500, total: 3600, tss: 60, score: 0.95 }, T + 1); assert.equal(J.doneOf('p1|a').score, 0.95);
  assert.equal(J.list().length, 2); J.remove(T); assert.equal(J.list().length, 1);
  store.set(J.KEY, 'abîmé'); assert.deepEqual(J.list(), []);
  const old = L.normalize({ routes: [], athletes: [] }); assert.deepEqual([old.workouts, old.plans], [[], []], 'une bibliothèque d\'avant se lit telle quelle');
  L.add(old, 'workout', 'Ma séance', { blocks: [] }); L.add(old, 'plan', 'Mon plan', { goal: 'col' });
  const m = L.merge(L.empty(), old); assert.equal(m.workouts[0].name, 'Ma séance'); assert.equal(m.plans[0].data.goal, 'col');
});

test('défis des anciens jeux (carte 2D, cartoon) : repris une seule fois, sans toucher à leurs sauvegardes', () => {
  reset();
  const was = PYR.appId;
  delete PYR.store; PYR.appId = 'jeu3dr'; PYR.storageNs = 'paceyourride.jeu3dr';
  const old = JSON.stringify({ challenges: { a: { id: 'a', name: 'Col' } } });
  store.set('paceyourride.jeu2d.v1', old); store.set('paceyourride.jeu3d.v1', '{cassé');
  delete require.cache[js('core/store.js')]; require(js('core/store.js'));
  PYR.store.load();
  assert.deepEqual(Object.keys(PYR.store.state.challenges), ['a']);
  delete PYR.store.state.challenges.a; PYR.store.saveNow(); PYR.store.load();
  assert.deepEqual(Object.keys(PYR.store.state.challenges), [], 'un défi supprimé ne revient pas');
  assert.equal(store.get('paceyourride.jeu2d.v1'), old);
  PYR.appId = was;
});

test('maillot : un coureur du World Tour porte celui de son équipe, sauf autre choix', () => {
  const P = PYR.partie, it = PYR.pros.all().find((x) => x.name === 'Tadej Pogačar'), red = PYR.pros.TEAM_COLORS.UAE.toLowerCase();
  const p = P.normalize({ athlete: it.id });
  assert.equal(P.jersey(p), red); assert.equal(P.applyTo({}, p).jersey, red);
  assert.equal(P.capture(p, P.applyTo({}, p)).gear.jersey, '', 'laissé tel quel, il reste celui de l\'équipe');
  assert.equal(P.capture(p, Object.assign(P.applyTo({}, p), { jersey: '' })).gear.jersey, '#eb6834', 'l\'orange choisi à la place');
  assert.equal(P.jersey(P.normalize({ athlete: it.id, gear: { jersey: '#2f9e58' } })), '#2f9e58');
});

test('maillot : celui d\'une équipe d\'hier, choisi sur l\'écran de jeu, va jusqu\'à la course et en revient', () => {
  const P = PYR.partie, Ma = PYR.maillots, p = P.normalize({ gear: { jersey: '#2f9e58', maillot: 'MOLTENI' } }), g = P.applyTo({}, p);
  assert.equal(P.jersey(p), Ma.color('MOLTENI')); assert.deepEqual([g.jersey, g.maillot], [Ma.color('MOLTENI'), 'MOLTENI']);
  assert.deepEqual([P.capture(p, g).gear.maillot, P.capture(p, g).gear.jersey], ['MOLTENI', '#2f9e58'], 'la couleur choisie avant est gardée dessous');
  assert.deepEqual([P.capture(p, Object.assign({}, g, { jersey: '#1d9ab0' })).gear.maillot, P.capture(p, Object.assign({}, g, { jersey: '#1d9ab0' })).gear.jersey], ['', '#1d9ab0']);
  assert.equal(P.normalize({ gear: { maillot: 'INCONNU' } }).gear.maillot, '');
  assert.equal(P.pisteMe(P.normalize({ piste: { event: 'keirin' }, gear: { maillot: 'SUNWEB' } })).maillot, 'SUNWEB', 'sur piste aussi');
});

test('partie : le peloton (femmes, hommes, mixte) passe aux réglages du jeu et en revient, en solo comme en équipe', () => {
  reset();
  let p = P.choose(P.read(), { bots: 179, level: 'worldtour-teams', field: 'x' });
  assert.deepEqual([p.bots, p.level, p.field, p.team.field], [179, 'worldtour-teams', 'x', 'x']);
  const g = P.applyTo({ team: {} }, p);
  assert.equal(g.field, 'x'); assert.equal(g.team.field, 'x');
  assert.equal(P.capture(p, Object.assign({}, g, { field: 'f' })).field, 'f', 'solo : le réglage du jeu');
  p = P.choose(p, { team: Object.assign({}, p.team, { on: true, team: 'SDW' }) });
  const t = P.applyTo({ team: {} }, p); t.team.field = 'm';
  assert.equal(P.capture(p, t).field, 'm', 'équipe : le sien');
  assert.equal(P.normalize({ field: 'z' }).field, '');
});
