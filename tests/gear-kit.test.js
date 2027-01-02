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
  const m = PYR.view3d.frameMessage({ me: { id: 'me', bc: '#d62839', kit: 'MOLTENI', color: '#2f9e58' }, others: [{ id: 'b1' }] });
  assert.deepEqual(m.riders.map((r) => r.bc), ['#d62839', undefined]); assert.deepEqual(m.riders.map((r) => r.kit), ['MOLTENI', undefined]);
  for (const f of ['bridge.js', 'bridge-piste.js']) assert.match(read('VirtualRide3DRealiste/monde/js/' + f), /c\.kit = typeof o\.kit === 'string'/);
  assert.match(read('VirtualRide3DRealiste/monde/js/bridge.js'), /c\.bikeColor = [^;]*o\.bc/);
  assert.match(read('VirtualRide3DRealiste/monde/js/vitrine.js'), /ME\.bikeColor = S\.bikeColor/);
});

test('écran de jeu : un choix « Tenue, vélo », et la vue 3D seulement tant qu\'il est ouvert', () => {
  const J = read('Jouer/jouer.js');
  assert.match(J, /const STEPS = \['route', 'coureur', 'materiel',/);
  assert.match(J, /const on = S\.tab === 'materiel' && !S\.frame;/);
  assert.match(J, /if \(!on\) \{ if \(V3\.box\) closeShowroom\(\)/);
});

test('matériel : chaque article a son image, dans les deux styles, et l\'écran de jeu la montre sans attendre la 3D', () => {
  require(file('Commun/js/ui/gear-art.js'));
  const A = PYR.gearArt, seen = new Set();
  for (const style of ['realiste', 'anime']) for (const sex of ['m', 'f']) {
    const list = K.PARTS.flatMap((p) => K.options(p)).map((o) => [o.cat, o.id]).concat([['piste', 'tenue']]);
    for (const [cat, id] of list) {
      const f = A.thumb(cat, id, { style, sex }), b = fs.readFileSync(file(f)); seen.add(f);
      assert.equal(b.toString('latin1', 8, 12), 'WEBP', f); assert.ok(b.length > 2000 && b.length < 60000, f);
    }
  }
  const there = ['realiste', 'anime'].flatMap((s) => fs.readdirSync(file('Commun/img/materiel/' + s)));
  assert.equal(there.length, seen.size, 'pas d\'image orpheline : relancer monde/tools/images-materiel.js après un changement du catalogue');
  const J = read('Jouer/jouer.js'), V = read('VirtualRide3DRealiste/monde/js/vitrine.js');
  assert.match(J, /img: thumb\(o\.cat, o\.id, st\)/);
  assert.match(J, /V3\.timer = setTimeout\(\(\) => \{\s*V3\.frame = h\('iframe'/, 'le cadre de la 3D s\'ouvre après le premier dessin de l\'écran');
  // le corps se fabrique dans un autre fil et les programmes se compilent avant le premier dessin
  assert.match(V, /await prepare\(\[body\]\);[\s\S]*await need\(\[body\]\)[\s\S]*await prepareShaders\(engine, shade\)[\s\S]*warm = true/);
  assert.match(V, /if \(!S\.running \|\| !warm\) return;/);
});
