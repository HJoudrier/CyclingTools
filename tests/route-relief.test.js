/* author : Hugo Joudrier-Faure */
/* Tests de la maquette 3D d'un parcours (Commun/js/ui/route-relief.js) et du carrousel de coureurs de l'écran de jeu (Jouer/jouer-fiches.js). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { PYR, makeProfile } = require('./helpers.js');
const file = (f) => path.join(__dirname, '..', f), read = (f) => fs.readFileSync(file(f), 'utf8');
require(file('Commun/js/ui/route-thumb.js'));
require(file('Commun/js/ui/route-relief.js'));
require('./piste.js');
for (const f of ['Commun/js/core/library.js', 'Commun/js/core/lib-cache.js', 'Commun/js/engine/gear-kit.js', 'Commun/js/jeu/partie.js', 'Jouer/jouer-fiches.js']) require(file(f));
const R = PYR.routeRelief;
const profileOf = (seg) => { const p = makeProfile(seg); return { n: p.n, length: p.length, lat: p.lat, lng: p.lng, ele: p.ele, hasEle: true }; };
const col = profileOf([{ len: 3000, grade: 0.01 }, { len: 9000, grade: 0.08 }, { len: 6000, grade: -0.06 }]);

test('maquette : le cadre contient toute la route avec une marge, en mailles paires', () => {
  const F = R.frame(col), T = R.trace(col, F);
  assert.ok(F.nx % 2 === 0 && F.nz % 2 === 0 && Math.max(F.nx, F.nz) === 384);
  for (let i = 0; i < T.n; i++) assert.ok(Math.abs(T.x[i]) < F.w * 0.42 && Math.abs(T.z[i]) < F.d * 0.42);
  assert.ok(Math.abs(T.length - col.length) < col.length * 0.01);
});

test('maquette : la pente de la route est celle du profil', () => {
  const F = R.frame(col), T = R.trace(col, F), g = (km) => T.grade[Math.round(km * 1000 / T.step)];
  assert.ok(Math.abs(g(1.5) - 0.01) < 0.004); assert.ok(Math.abs(g(8) - 0.08) < 0.004); assert.ok(Math.abs(g(15) + 0.06) < 0.004);
});

test('maquette : le terrain passe à l\'altitude de la route, relief inventé ou relevé, et garde du relief autour', () => {
  const F = R.frame(col), T = R.trace(col, F);
  const flat = new Float32Array((F.nx + 1) * (F.nz + 1)).fill(5000);
  for (const h of [R.invent(F, T), R.soften(flat, F, 3)]) {
    R.settle(h, F, T);
    let worst = 0;
    for (let i = 0; i < T.n; i++) worst = Math.max(worst, Math.abs(R.at(h, F.nx, F.nz, T.x[i] / F.cell + F.nx / 2, T.z[i] / F.cell + F.nz / 2) - T.alt[i]));
    assert.ok(worst < 25, `écart le plus grand : ${worst.toFixed(1)} m`);
    assert.ok(h.every(Number.isFinite));
  }
  const h = R.invent(F, T), hi = h.reduce((a, b) => Math.max(a, b)), top = T.alt.reduce((a, b) => Math.max(a, b));
  assert.ok(hi > top + 20, 'des sommets dépassent la route');
  assert.deepEqual(R.invent(F, T), h, 'le même parcours donne toujours le même terrain');
});

test('maquette : le relief est agrandi quand il est faible, jamais plus de huit fois ; la peinture est opaque', () => {
  const F = R.frame(col);
  assert.equal(R.exaggerate(F, 5), 8); assert.equal(R.exaggerate(F, 1e6), 1);
  const f = { nx: 4, nz: 4, cell: 30 }, px = R.paint(new Float32Array(25).fill(300), f, 2, true, new Uint8ClampedArray(100));
  for (let k = 3; k < 100; k += 4) assert.equal(px[k], 255);
});

test('maquette : au plus neuf tuiles d\'altitude, qui couvrent le cadre', () => {
  for (const seg of [[{ len: 4000, grade: 0.02 }], [{ len: 190000, grade: 0.001 }]]) { const t = R.tiles(R.frame(profileOf(seg))); assert.ok(t.nx <= 3 && t.ny <= 3 && t.z <= 13 && t.nx >= 1); }
});

test('écran de jeu : maquette et carrousel sont chargés et branchés ; quitter le choix rend la carte graphique', () => {
  const boot = read('Commun/js/boot.js'), J = read('Jouer/jouer.js'), Pi = read('Jouer/jouer-piste.js'), F = read('Jouer/jouer-fiches.js'), V = read('Commun/js/ui/route-relief.js');
  const app = boot.slice(boot.indexOf("jouer: { dir: 'Jouer'")).split('\n')[0];
  assert.ok(app.indexOf('route-relief.js') > 0 && app.indexOf('jouer-fiches.js') < app.indexOf("'Jouer/jouer.js'"));
  assert.match(J, /if \(!pr\) \{ if \(M3\.box\) closeRelief\(\); return; \}/); assert.match(J, /showroom\(\); relief\(\);/);
  assert.match(V, /gl\.dispose\(\); gl\.forceContextLoss\(\)/);
  assert.equal((J.match(/kind: 'carrousel'/g) || []).length, 1, 'un seul choix de coureurs, sur route comme sur piste'); assert.doesNotMatch(Pi, /carrousel'/);
  assert.match(F, /radarSvg\(s\)/); assert.match(F, /NEAR = 5/, 'les fiches lointaines attendent');
});

test('coureurs : les filtres se cumulent ; un coureur de la bibliothèque roule sur route et sur piste', () => {
  const { FILTERS, match } = PYR.jouerFiches, K = PYR.pistards;
  assert.deepEqual(FILTERS.map((x) => x.id), ['sexe', 'discipline', 'categorie', 'profil']);
  const road = PYR.pros.all().map((it) => ({ rider: it.data.rider, wt: true, road: it, track: K.twin(it.id) })), track = K.all().filter((k) => !k.road).map((k) => ({ rider: k.data.rider, track: k })), all = road.concat(track);
  const n = (F) => all.filter((f) => match(f, F)).length;
  assert.equal(n({}), PYR.pros.RIDERS.length + K.RIDERS.length - K.all().filter((k) => k.road).length, 'chacun une seule fois');
  assert.equal(n({ sexe: 'f' }) + n({ sexe: 'm' }), all.length);
  assert.equal(n({ discipline: 'piste' }), K.RIDERS.length); assert.equal(n({ discipline: 'route' }), PYR.pros.RIDERS.length);
  assert.equal(n({ discipline: 'vitesse' }) + n({ discipline: 'endurance' }), K.RIDERS.length);
  for (const x of FILTERS) for (const [v] of x.opts()) if (x.id !== 'categorie') assert.ok(n({ [x.id]: v }) > 10, `${x.id} ${v}`);
  const both = all.filter((f) => match(f, { sexe: 'f', discipline: 'vitesse', profil: 'sprinteur' }));
  assert.ok(both.length > 10 && both.every((f) => f.rider.sex === 'f' && f.track.pro.type === 'vitesse'));
  assert.ok(road.every((f) => match(f, { categorie: 'pro' })));
  const mine = { rider: { sex: 'm', weight: 72, ftp: 250 } };
  for (const d of ['route', 'piste', 'vitesse', 'endurance']) assert.ok(match(mine, { discipline: d }));
  assert.ok(!match(mine, { sexe: 'f' }) && !match(mine, { categorie: 'pro' }));
});

test('coureurs : le tri suit deux critères, chacun dans son sens ; une valeur inconnue passe à la fin', () => {
  const { SORTS, sort } = PYR.jouerFiches, K = PYR.pistards;
  const all = PYR.pros.all().map((it) => ({ name: it.name, fiche: { rider: it.data.rider, wt: true, wkg: it.pro.wkg, road: it } })).concat(K.all().map((k) => ({ name: k.name, fiche: { rider: k.data.rider, wkg: k.pro.wkg, track: k } })));
  for (const s of SORTS) for (const up of [true, false]) {
    const l = sort(all, [{ by: s.id, up }]).map(s.of);
    assert.equal(l.length, all.length);
    for (let i = 1; i < l.length; i++) { const d = typeof l[i] === 'string' ? l[i].localeCompare(l[i - 1], 'fr') : l[i] - l[i - 1]; assert.ok(up ? d >= 0 : d <= 0, `${s.id} ${up} rang ${i} : ${l[i - 1]} puis ${l[i]}`); }
  }
  const two = sort(all, [{ by: 'categorie', up: true }, { by: 'wkg', up: false }]), c = SORTS.find((x) => x.id === 'categorie').of;
  for (let i = 1; i < two.length; i++) { assert.ok(c(two[i]) >= c(two[i - 1])); if (c(two[i]) === c(two[i - 1])) assert.ok(two[i].fiche.wkg <= two[i - 1].fiche.wkg); }
  const row = (name, age) => ({ name, fiche: { rider: { weight: 70, ftp: 250, age } } }), door = { name: 'Ajouter' };
  for (const up of [true, false]) assert.deepEqual(sort([door, row('sans âge', 0), row('a', 30), row('b', 20)], [{ by: 'age', up }]).map((o) => o.name), (up ? ['b', 'a'] : ['a', 'b']).concat('sans âge', 'Ajouter'));
  assert.equal(sort(all.concat(row('moi', 40)), [{ by: 'niveau', up: false }])[0].name, 'moi', 'tes coureurs d’abord, sans autre tri');
});

test('coureurs : un pistard se choisit pour la route, et celui qui court les deux garde son nom au vélodrome', () => {
  PYR.libCache.load();
  const P = PYR.partie, K = PYR.pistards, me = (id) => P.pisteMe(P.normalize({ athlete: id, piste: { event: 'keirin' } }));
  assert.equal(P.athlete(P.normalize({ athlete: 'piste:harrie-lavreysen' })).name, 'Harrie Lavreysen');
  assert.equal(me('piste:harrie-lavreysen').nat, 'NED');
  assert.equal(K.twin('pro:josh-tarling').id, 'piste:joshua-tarling'); assert.equal(K.twin('pro:tadej-pogacar'), null);
  assert.equal(me('pro:lorena-wiebes').piste, 'piste:lorena-wiebes'); assert.equal(me('pro:tadej-pogacar').piste, '');
  assert.match(read('Commun/js/boot.js'), /world-tour\.js', 'Commun\/js\/engine\/pistards\.js', 'Commun\/js\/jeu\/partie\.js', 'Commun\/js\/jeu\/coach\.js'/, 'la course sur route connaît les pistards');
});

test('World Tour : les côtes gardent leur nom jusqu\'à la maquette', () => {
  assert.match(read('Commun/js/jeu/world-tour.js'), /type: 'kom', name: c\[0\]/);
});
