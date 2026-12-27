/* author : Hugo Joudrier-Faure */
/* Le matériel d'une partie (Commun/js/engine/gear-kit.js) et son choix sur l'écran de jeu (Jouer/jouer.js, « Tenue, vélo »). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PYR } = require('./helpers.js');
PYR.dom = { h() {}, $() {}, $$() { return []; } };
const file = (f) => path.join(__dirname, '..', f), read = (f) => fs.readFileSync(file(f), 'utf8');
require(file('Commun/js/core/store.js'));
require(file('Commun/js/jeu/view3d.js'));
const K = PYR.gearKit;

test('matériel : le cycliste de départ est celui des applications, et chaque partie y reconnaît son article', () => {
  const b = K.base(), d = PYR.store.state;
  for (const k of ['rider', 'bike']) for (const f of Object.keys(b[k])) assert.equal(b[k][f], d[k][f], `${k}.${f}`);
  for (const p of K.PARTS) assert.equal(K.options(p).filter((o) => K.isOn(b, o)).length, 1, p.label);
});

test('matériel : les choix gardés ne mêlent pas maillot et combinaison, et s\'oublient par vélo ou par tenue', () => {
  const suit = { cat: 'suit', id: PYR.catalog.ITEMS.suit[0].id }, kit = { cat: 'kit', id: PYR.catalog.ITEMS.kit[0].id };
  let it = K.withItem({ frame: 'tt' }, kit);
  it = K.withItem(it, suit);
  assert.deepEqual(it, { frame: 'tt', suit: suit.id });
  assert.deepEqual(K.withItem(it, kit), { frame: 'tt', kit: kit.id });
  assert.deepEqual([K.without(it, 'bike'), K.without(it, 'outfit')], [{ suit: suit.id }, { frame: 'tt' }]);
});

test('matériel : couleurs du maillot et du cadre valides et toutes différentes, celles d\'origine en premier', () => {
  for (const list of [K.JERSEYS, K.PAINTS]) {
    for (const [hex, name] of list) assert.match(hex, /^#[0-9a-f]{6}$/, name);
    assert.equal(new Set(list.map((x) => x[0])).size, list.length);
  }
  assert.ok(read('Commun/js/jeu/tab-game.js').includes(`const ME_COLOR = '${K.JERSEYS[0][0]}'`));
  assert.ok(read('VirtualRide3DRealiste/monde/js/riders.js').includes(`o.bikeColor || '${K.PAINTS[0][0]}'`));
});

test('matériel : la peinture du cadre va jusqu\'au monde 3D, pour le joueur seulement', () => {
  const m = PYR.view3d.frameMessage({ me: { id: 'me', bc: '#d62839', color: '#2f9e58' }, others: [{ id: 'b1' }] });
  assert.deepEqual(m.riders.map((r) => r.bc), ['#d62839', undefined]);
  assert.match(read('VirtualRide3DRealiste/monde/js/bridge.js'), /c\.bikeColor = [^;]*o\.bc/);
  assert.match(read('VirtualRide3DRealiste/monde/js/vitrine.js'), /ME\.bikeColor = S\.bikeColor/);
});

test('écran de jeu : un choix « Tenue, vélo », et la vue 3D seulement tant qu\'il est ouvert', () => {
  const J = read('Jouer/jouer.js');
  assert.match(J, /const TILES = \['route', 'coureur', 'materiel',/);
  assert.match(J, /const on = S\.tab === 'materiel' && !S\.frame;/);
  assert.match(J, /if \(!on\) \{ if \(V3\.frame\)/);
});
