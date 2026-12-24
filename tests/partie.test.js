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
  const p = P.normalize({ bots: 999, level: 'dieu', style: 'peinture', source: 'fusée', route: 12, team: null, vr: true });
  assert.equal(p.bots, P.MAX_BOTS); assert.equal(p.level, 'equal'); assert.equal(p.style, 'anime'); assert.equal(p.source, 'avatar'); assert.equal(p.route, '');
  assert.equal(p.vr, false, 'le casque demande un style qui l\'accepte');
  assert.equal(P.normalize('n\'importe quoi').bots, P.DEFAULTS.bots);
  reset(); store.set(P.KEY, '{cassé');
  assert.equal(P.read().style, 'anime');
});

test('partie : le casque impose le cartoon ; un autre style ou la carte enlève le casque', () => {
  reset();
  let p = P.choose(P.read(), { vr: true });
  assert.equal(p.style, 'cartoon'); assert.equal(p.vr, true); assert.equal(p.map, false);
  p = P.choose(p, { style: 'realiste' });
  assert.equal(p.style, 'realiste'); assert.equal(p.vr, false);
  p = P.choose(P.choose(p, { vr: true }), { map: true });
  assert.equal(p.map, true); assert.equal(p.vr, false);
});

test('partie : écrite, elle est relue telle quelle, et le monde réaliste suit son style', () => {
  reset();
  P.write(Object.assign(P.read(), { style: 'realiste', bots: 5, route: 'demo:col', source: 'trainer' }));
  assert.equal(P.known(), true);
  assert.equal(store.get(P.STYLE_KEY), 'realiste');
  const p = P.read();
  assert.deepEqual([p.style, p.bots, p.route, p.source], ['realiste', 5, 'demo:col', 'trainer']);
  P.write(P.choose(p, { style: 'cartoon' }));
  assert.equal(store.get(P.STYLE_KEY), 'realiste', 'le cartoon ne change pas le style du monde réaliste');
});

test('partie : réglages recopiés vers le jeu, et repris de la page de réglages', () => {
  reset();
  const g = {}, p = P.normalize({ bots: 12, level: 'stronger', source: 'trainer' });
  P.applyTo(g, p);
  const back = P.capture(P.read(), g);
  assert.deepEqual([back.bots, back.level, back.source, back.team.on], [12, 'stronger', 'trainer', false]);
});

test('partie : un parcours ou un coureur supprimé retombe sur le premier proposé', () => {
  reset();
  assert.equal(P.routeId(P.normalize({ route: 'disparu' })), 'demo:hc');
  assert.equal(P.athleteId(P.normalize({ athlete: 'disparu' })), P.athleteId(P.normalize({})));
});

test('pages : l\'accueil ouvre l\'écran de jeu, qui ouvre la course du style choisi', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const home = read('index.html');
  for (const h of ['Jouer/index.html', 'Jouer/index.html?ouvre=pedales', 'PaceYourRide/index.html', 'Compteur/index.html', 'documentation.html']) assert.ok(home.includes(`href="${h}"`), h);
  assert.match(read('Jouer/index.html'), /data-app="jouer"/);
  for (const s of Object.values(P.STYLES)) assert.ok(fs.existsSync(path.join(__dirname, '..', s.dir, 'course.html')), s.dir);
});
