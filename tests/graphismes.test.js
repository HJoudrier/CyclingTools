/* author : Hugo Joudrier-Faure */
/* Réglages graphiques détaillés : le catalogue (Commun/js/jeu/graphismes.js) et ce que le monde 3D en fait (VirtualRide3DRealiste/monde/js/quality.js). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('./helpers.js');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const imp = (f) => import('file://' + path.join(ROOT, 'VirtualRide3DRealiste/monde/js', f));
require(path.join(ROOT, 'Commun/js/core/langue.js'));
require(path.join(ROOT, 'Commun/js/jeu/graphismes.js'));
const G = globalThis.PYR.graphismes, by = (id) => G.ITEMS.find((x) => x.id === id);
const CTX = G.RANKS.flatMap((quality) => [{ quality }, { quality, style: 'anime' }, { quality, piste: true }, { quality, vr: true }]);

test('catalogue : des identifiants uniques, un groupe connu, et chaque préréglage a sa valeur parmi les choix', () => {
  assert.equal(new Set(G.ITEMS.map((x) => x.id)).size, G.ITEMS.length);
  for (const it of G.ITEMS) {
    assert.ok(G.GROUPS.some(([g]) => g === it.g), it.id); assert.ok([...it.cost].every((c) => G.COST[c]), it.id);
    for (const o of CTX) { const c = G.context(o); if (G.shown(it, c) && !G.lacks(it, c)) assert.ok(G.choices(it, c).some(([v]) => v === G.preset(it, c)), `${it.id} ${JSON.stringify(o)}`); }
  }
  for (const [g] of G.GROUPS) assert.ok(G.ITEMS.some((x) => x.g === g), g);
});

test('catalogue : ce qui demande un moteur n\'est proposé qu\'avec lui', () => {
  const lacks = (id, o) => G.lacks(by(id), G.context(o));
  assert.equal(lacks('ecran', { quality: 'mobile' }), 'complet'); assert.equal(lacks('ecran', { quality: 'ultra', style: 'anime' }), 'complet'); assert.equal(lacks('ecran', { quality: 'moyenne' }), '');
  assert.equal(lacks('flouFond', { quality: 'moyenne' }), 'haute'); assert.equal(lacks('flouFond', { quality: 'haute' }), '');
  assert.equal(lacks('flouFond', { quality: 'haute', vr: true }), 'haute', 'au casque : le moteur léger');
  assert.equal(lacks('lissage', { quality: 'haute' }), 'leger'); assert.equal(lacks('lissage', { quality: 'mobile' }), '');
  assert.equal(G.shown(by('herbe'), G.context({ quality: 'haute', piste: true })), false);
});

test('réglages enregistrés : illisibles, inconnus, impossibles ou égaux au préréglage, ils ne comptent pas', () => {
  for (const raw of [null, '', '{', '[]', '{"on":true}', '{"on":true,"own":[1]}', '{"on":1,"own":{"sol":512}}']) assert.equal(G.read(raw).on, false, String(raw));
  assert.deepEqual(G.read('{"on":true,"own":{"sol":512}}'), { on: true, own: { sol: 512 } });
  const c = G.context({ quality: 'mobile' });
  assert.equal(G.clean({ sol: 512, ecran: 2, inconnu: 3, constructor: 1, herbe: '3', proches: 9 }, c), null);
  assert.deepEqual(G.clean({ sol: 1024, resolution: 1080, ecran: 2 }, c), { sol: 1024, resolution: 1080 });
  assert.equal(G.clean(null, c), null);
});

test('monde 3D : sans réglage détaillé, les préréglages sont les mêmes objets qu\'avant', async () => {
  const { settings, QUALITY, tier } = await imp('quality.js');
  for (const q of G.RANKS) { assert.equal(settings(q, false, false), QUALITY[q]); assert.equal(settings(q, false, false, null), QUALITY[q]); }
  const row = { a: 1 }; assert.equal(tier(QUALITY.haute, [0, row, 2], [3, 4], null, { herbe: ['a'] }), row);
});

test('monde 3D : chaque réglage ne change que ce qu\'il dit', async () => {
  const { settings, QUALITY, tier } = await imp('quality.js'), own = (q, o, anime) => settings(q, !!anime, false, o);
  const r = own('mobile', { resolution: 1080, lissage: 4, cadence: 30, ombreLoin: 320, relief: 3 });
  assert.equal(Math.round(r.maxPx), 1920 * 1080); assert.equal(r.msaa, 4); assert.equal(r.fps, 30); assert.equal(r.shadowFar, 320); assert.deepEqual(r.terrain, QUALITY.haute.terrain);
  assert.equal(r.lite, 1); assert.equal(r.vrPx, QUALITY.mobile.vrPx, 'le casque garde sa résolution');
  assert.equal(own('haute', { ecran: 0 }).ao, false); assert.equal(own('haute', { ecran: 3 }).ao, true);
  const N = [{ R: 3, d: 30, k: 1 }, { R: 4, d: 40, k: 1 }, { R: 5, d: 50, k: 1 }], L = [{ R: 1, d: 10, every: 2 }, { R: 2, d: 20 }], P = [{ R: 8, d: 80 }, { R: 9, d: 90 }];
  assert.deepEqual(tier(own('mobile', { herbe: 3 }), N, L, P, { herbe: ['R'] }), { R: 4, d: 10, every: 2 }, 'réaliste : la ligne de Haute');
  assert.deepEqual(tier(own('mobile', { herbe: 3 }, true), N, L, P, { herbe: ['R'] }), { R: 8, d: 10, every: 2 }, 'animé : la ligne peinte de Haute');
  assert.deepEqual(tier(own('ultra', { herbe: 2 }, true), N, L, P, { herbe: ['R'] }), { R: 2, d: 90 }, 'animé, Moyenne : le détail de Portable');
  assert.deepEqual(tier(own('ultra', { herbe: 0 }), N, L, null, { herbe: ['R', 'd'] }), { R: 1, d: 10, k: 1 });
  assert.equal(tier(own('mobile', { pluie: 4 }), [7, 8, 9], [1, 2], null, { pluie: true }), 9, 'un nombre seul');
  assert.deepEqual(tier(own('mobile', { public: 4 }), [[1, 2, 3], [4, 5, 6], [7, 8, 9]], [[0, 0, 0], [1, 1, 1]], null, { public: [2] }), [0, 0, 9]);
  assert.deepEqual(N[1], { R: 4, d: 40, k: 1 }, 'les tables ne bougent pas'); assert.deepEqual(L[0], { R: 1, d: 10, every: 2 });
  assert.equal(tier(own('mobile', { sol: 1024 }), N, L, P, { herbe: ['R'] }), L[0], 'un autre réglage ne touche pas à ce système');
});

test('monde 3D : un détail proche poussé plus loin que le suivant repousse le suivant', async () => {
  const { rising } = await imp('quality.js');
  assert.deepEqual(rising([42, 16, 38]), [42, 63, 94.5]); assert.deepEqual(rising([5, 16, 38]), [5, 16, 38]);
});

test('monde 3D : chargement mort avec des réglages détaillés, ils sont mis de côté ; sinon un cran plus bas', async () => {
  const { openTry, LIMIT_KEY, TRY_KEY } = await imp('quality.js');
  const box = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  for (const [name, custom, want] of [['mobile', true, 'mobile'], ['portable', true, 'mobile'], ['haute', true, 'portable'], ['haute', false, 'portable']]) {
    const b = box(); openTry(b).start(name, custom);
    const t = openTry(b); assert.equal(t.died, name); assert.equal(!!t.custom, custom); assert.equal(b.m.get(LIMIT_KEY), want, name); assert.ok(!b.m.has(TRY_KEY));
  }
  const b = box(), t = openTry(b); t.start('mobile', true); assert.equal(t.lost(), true); assert.equal(b.m.get(LIMIT_KEY), 'mobile');
  const c = box(), u = openTry(c); u.start('mobile', false); assert.equal(u.lost(), false); assert.ok(!c.m.has(LIMIT_KEY));
});

test('monde 3D : chaque réglage du catalogue est lu par un système', () => {
  const dir = path.join(ROOT, 'VirtualRide3DRealiste/monde/js'), src = [...fs.readdirSync(dir).map((f) => path.join(dir, f)), ...fs.readdirSync(path.join(dir, 'post')).map((f) => path.join(dir, 'post', f))].filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  for (const it of G.ITEMS) assert.match(src, new RegExp(`\\bown\\.${it.id}\\b|\\b${it.id}: (true|\\[)`), it.id);
});
