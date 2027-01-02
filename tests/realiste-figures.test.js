/* author : Hugo Joudrier-Faure */
/* Tests des figures de Virtual Ride 3D Réaliste (js/figures.js, js/figure-store.js) : corps, public et arbres fabriqués dans un fil à part et gardés
 * dans le navigateur. Une figure périmée ou différente se verrait à l'écran sans erreur : la version suit le code, et l'aller-retour ne change rien. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));
const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde');
const imp = (f) => import(pathToFileURL(path.join(MONDE, 'js', f)).href);
const same = (a, b) => {
  assert.deepEqual(Object.keys(a.attributes).sort(), Object.keys(b.attributes).sort());
  for (const k in a.attributes) { const x = a.attributes[k], y = b.attributes[k]; assert.equal(x.itemSize, y.itemSize); assert.equal(x.normalized, y.normalized); assert.deepEqual(x.array, y.array, k); }
  assert.deepEqual(a.index.array, b.index.array);
};

test('figures : la version suit le code qui les fabrique, et le fil sait lire tous ses fichiers', async () => {
  const { graph, version } = await import(pathToFileURL(path.join(MONDE, 'tools', 'figure-version.mjs')).href), { VERSION } = await imp('figure-version.js');
  assert.equal(VERSION, version(), 'lancer : node VirtualRide3DRealiste/monde/tools/figure-version.mjs');
  const G = graph('figure-worker.js');
  assert.ok(G.files.includes('body.js') && G.files.includes('foliage.js'));
  assert.deepEqual(G.bare, [], 'un fil n\'a pas de carte d\'import : « three » doit y être nommé par son chemin');
});

test('figures : réunir des géométries donne le même résultat que three.js', async () => {
  const { joinGeometries } = await imp('geo-pack.js'), { mergeGeometries } = await import(pathToFileURL(path.join(MONDE, 'vendor/three/addons/utils/BufferGeometryUtils.js')).href), T = await import(pathToFileURL(path.join(MONDE, 'vendor/three/three.module.min.js')).href);
  const list = [new T.BoxGeometry(1, 2, 3), new T.SphereGeometry(1, 12, 8), new T.TorusGeometry(1, 0.2, 6, 9)];
  same(joinGeometries(list), mergeGeometries(list));
});

test('figures : l\'aller-retour en tableaux garde chaque nombre, les bornes et la hauteur des arbres', async () => {
  const { cook, crowdRecipes, TREES } = await imp('figures.js'), { fromArrays, toArrays } = await imp('geo-pack.js'), { buildModels } = await imp('foliage.js');
  const [a] = cook(crowdRecipes(1)[0]);
  for (const lite of [0, 1, 2]) { const n = cook(crowdRecipes(lite)[1]).map((g) => g.index.count / 3); assert.equal(n.length, 4); assert.ok(n[0] > n[1] && n[1] > n[2] && n[2] > 2 * n[3] && n[3] <= 210, n.join(' ')); }
  same(fromArrays(structuredClone(toArrays(a))), a);
  const trees = cook(TREES), M = buildModels(trees), N = buildModels(trees.map((g) => fromArrays(structuredClone(toArrays(g)))));
  for (const k in M) M[k].forEach((m, v) => {
    const n = N[k][v];
    assert.equal(n.height, m.height); assert.equal(n.radius, m.radius); assert.equal(n.lods.length, 3); assert.deepEqual(n.lods[2].boundingSphere, m.lods[2].boundingSphere);
  });
});

test('figures : la recette du joueur ignore les roues, et change avec sa tenue ou sa position', async () => {
  const { figuresFor } = await imp('riders.js'), { QUALITY } = await imp('quality.js'), key = (g) => JSON.stringify(figuresFor(QUALITY.mobile, g).riders[0]);
  assert.equal(key({ wheels: 'c45' }), key({ wheels: 'disc' }));
  for (const g of [{ position: 'drops' }, { helmet: 'aero' }, { sex: 'f' }, { frame: 'gravel' }]) assert.notEqual(key({}), key(g));
  assert.equal(figuresFor(QUALITY.mobile, {}).crowd.length, 4);
});

test('figures : la page partage le travail avec le fil, et se passe de lui s\'il échoue', async () => {
  const { cook, crowdRecipes } = await imp('figures.js'), { toArrays } = await imp('geo-pack.js'), S = await imp('figure-store.js');
  const had = globalThis.Worker, limit = S.LIMIT.ms, R = crowdRecipes(1), keys = R.map(S.keyOf);
  // un fil qui fabrique une figure après l'autre, comme le vrai, ou qui se fige après la première
  const fake = (frozen) => {
    const log = { done: [], skip: [], stop: 0 };
    globalThis.Worker = class {
      constructor() { this.q = []; }
      postMessage(m) { if (m.skip) { log.skip.push(m.skip); this.q = this.q.filter((j) => j.id !== m.skip); } else { this.q.push(...m.jobs); setTimeout(() => this.next(), 0); } }
      next() { const j = this.q.shift(); if (!j || (frozen && log.done.length)) return; log.done.push(j.id); this.onmessage({ data: { id: j.id, geos: cook(j.recipe).map((g) => toArrays(g)) } }); setTimeout(() => this.next(), 0); }
      terminate() { log.stop++; }
    };
    return log;
  };
  try {
    let log = fake(false);
    await S.prepare(R); await S.need(R);
    assert.deepEqual([...log.done, ...log.skip.slice().reverse()], keys, 'chacune une seule fois : le fil par le début, la page par la fin');
    assert.ok(log.skip.length >= 1 && log.stop === 1, 'le fil se ferme quand tout est fait');
    for (const r of R) same(S.take(r)[2], cook(r)[2]);
    S.LIMIT.ms = 50; log = fake(true);
    await S.prepare(R); await S.need(R);
    assert.equal(log.done.length, 1);
    for (const r of R) same(S.take(r)[2], cook(r)[2]);
  } finally { globalThis.Worker = had; S.LIMIT.ms = limit; }
  // plus de fil du tout : take fabrique
  globalThis.Worker = class { constructor() { throw new Error('refusé'); } };
  try {
    const L = crowdRecipes(2).slice(0, 2);
    await S.prepare(L); await S.need(L);
    assert.ok(S.take(L[0])[0].attributes.position.count > 100);
  } finally { globalThis.Worker = had; }
});
