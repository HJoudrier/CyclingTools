/* author : Hugo Joudrier-Faure */
/* Tests de la page « Choisis ton athlète » (Commun/js/ui/athletes.js), la même dans l'écran de jeu et dans Pace Your Ride : la fiche, la liste, et les deux pages qui s'en servent. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { PYR } = require('./helpers.js');
const file = (f) => path.join(__dirname, '..', f), read = (f) => fs.readFileSync(file(f), 'utf8');
require('./piste.js');
for (const f of ['Commun/js/core/library.js', 'Commun/js/ui/athletes-filtres.js', 'Commun/js/ui/athletes.js']) require(file(f));
const R = PYR.riderRadar, A = PYR.athletes, pro = (id) => PYR.pros.find(id);
const mine = (name, rider) => ({ id: 'x-' + name, name, savedAt: 1, data: { rider: Object.assign({ name, sex: 'm', weight: 70, height: 180, age: 30, ftp: 280 }, rider) } });

test('fiche : âge, taille, poids ; puis CP2, W′, Pmax ; CP2 en W/kg et W/CdA ; CP1 et FTP', () => {
  const r = pro('pro:tadej-pogacar').data.rider, f = R.facts(r, R.metrics(r));
  assert.deepEqual(f.map((l) => l.map((x) => x[1])), [['Âge', 'Taille', 'Poids'], ['CP2', 'W′', 'Pmax'], ['CP2', 'CP2'], ['CP1', 'FTP']]);
  const units = [[/ ans$/, / cm$/, / kg$/], [/ W$/, / kJ$/, / W$/], [/ W\/kg$/, / W\/CdA$/], [/ W$/, / W$/]];
  f.forEach((l, i) => l.forEach(([, name, v], k) => assert.match(v, units[i][k], `${name} : ${v}`)));
});

test('fiche : CP2 par kilo et par CdA viennent de la puissance critique ; CP1 est celui du profil, sinon les trois quarts de CP2, jamais au-dessus de 95 %', () => {
  for (const it of PYR.pros.all().slice(0, 40)) {
    const r = it.data.rider, m = R.metrics(r), cp = PYR.physio.buildAthlete(r).cp;
    assert.ok(Math.abs(m.cpKg - cp / r.weight) < 1e-9); assert.ok(Math.abs(m.cpCda - cp / PYR.physics.bodyCda(r).road) < 1e-9); assert.ok(m.cp1 > 0 && m.cp1 < m.cp);
  }
  const base = mine('Alex').data.rider, cp = R.metrics(base).cp;
  assert.ok(Math.abs(R.metrics(base).cp1 - 0.75 * cp) <= 0.5);
  assert.equal(R.metrics(Object.assign({}, base, { physio: { cp1: 190 } })).cp1, 190);
  assert.ok(Math.abs(R.metrics(Object.assign({}, base, { physio: { cp1: 2 * cp } })).cp1 - 0.95 * cp) < 1e-6);
});

test('fiche : sans âge ni taille, un tiret', () => {
  const r = { sex: 'm', weight: 70, ftp: 250 }, f = R.facts(r, R.metrics(r));
  assert.deepEqual(f[0].map((x) => x[2]), ['—', '—', '70 kg']);
});

test('liste : tes athlètes d’abord, chaque professionnel une seule fois, un seul choix', () => {
  const lib = [mine('Alex'), mine('Tadej Pogačar', { weight: 64 })];
  PYR.pros.setOverrides(lib);
  const l = A.rows({ lib, project: null, id: 'x-Tadej Pogačar' }), pogi = l.filter((o) => o.name === 'Tadej Pogačar');
  assert.equal(l[0].name, 'Alex'); assert.equal(l[0].fiche.who, 'Ton athlète');
  assert.equal(pogi.length, 1, 'le profil modifié prend la place de l’original'); assert.ok(pogi[0].on && pogi[0].edited); assert.equal(pogi[0].fiche.rider.weight, 64);
  assert.equal(l.filter((o) => o.on).length, 1); assert.equal(new Set(l.map((o) => o.id)).size, l.length);
  PYR.pros.setOverrides([]);
  assert.equal(l.length, 1 + PYR.pros.RIDERS.length + PYR.pistards.all().filter((k) => !k.road).length);
});

test('liste : l’athlète du projet se retrouve sur sa fiche, professionnel, bibliothèque ou seul', () => {
  const on = (project, lib = []) => { const l = A.rows({ lib, project, id: project ? project.id : '' }).filter((o) => o.on); assert.equal(l.length, 1); return l[0]; };
  const as = (name) => Object.assign(mine(name), { id: '__project__', name: `${name} · projet en cours` });
  assert.equal(on(as('Tadej Pogačar')).id, 'pro:tadej-pogacar'); assert.equal(on(as('Harrie Lavreysen')).id, 'piste:harrie-lavreysen');
  assert.equal(on(as('Joshua Tarling')).id, 'pro:josh-tarling', 'route et piste : une seule fiche');
  assert.equal(on(as('Alex'), [mine('Alex')]).id, 'x-Alex'); assert.equal(on(as('Alex')).name, 'Alex');
  assert.equal(on(null).name, 'Toi', 'rien nulle part : le profil par défaut');
  assert.equal(A.rows({ lib: [], project: null, id: null }).filter((o) => o.on).length, 0, 'en équipe, aucun coureur seul');
});

test('au vélodrome, ceux de la piste passent devant', () => {
  const l = A.rows({ lib: [], project: null, id: '', piste: true }).slice(1), n = PYR.pistards.RIDERS.length;
  assert.ok(l.slice(0, n).every((o) => o.fiche.track)); assert.ok(l.slice(n).every((o) => !o.fiche.track));
});

test('les deux pages dessinent la même : même composant, même liste, même feuille de style', () => {
  const J = read('Jouer/jouer.js'), P = read('PaceYourRide/js/projet.js'), boot = read('Commun/js/boot.js');
  for (const s of [J, P]) { assert.match(s, /const Ath = PYR\.athletes\(\);/); assert.match(s, /PYR\.athletes\.rows\(\{ lib: /); assert.match(s, /Ath\.draw\(box, /); }
  for (const f of ['Jouer/index.html', 'PaceYourRide/index.html']) assert.match(read(f), /css\/fil\.css[\s\S]*css\/fiches\.css/);
  for (const app of [/jouer: \{ dir.*/, /'pro-home': \{.*/]) assert.match(app.exec(boot)[0], /'Commun\/js\/ui\/athletes-filtres\.js', 'Commun\/js\/ui\/athletes\.js'/);
  assert.match(/const HOME = .*/.exec(boot)[0], /pistards\.js'.*home\.js'/, 'Pace Your Ride connaît aussi les pistards');
  assert.match(read('Commun/js/ui/lib-pick.js'), /riderRadar\.facts\(/, 'la Bibliothèque montre les mêmes valeurs');
});

test('Pace Your Ride : le choix de l’athlète prend tout l’écran, sans en-tête ni bas de page, dans le même cadre que le jeu', () => {
  const css = read('PaceYourRide/css/projet.css'), jeu = read('Jouer/jouer.css'), html = read('PaceYourRide/index.html');
  assert.match(css, /\.athletes \.topbar \{ display: none; \}/);
  const top = html.slice(html.indexOf('<header class="topbar">'), html.indexOf('</header>'));
  assert.match(top, /<nav class="pages"/, 'le bas de page du téléphone est dans l’en-tête : il part avec lui');
  assert.match(read('PaceYourRide/js/projet.js'), /ath = S\.tab === 'athlete';\s+body\.toggle\('athletes', ath\)/, 'seulement sur cette page');
  const pads = (s, from) => /padding: calc\((\d+vh) .*?var\(--bord\) calc\((\d+vh)/.exec(s.slice(s.indexOf(from))).slice(1, 3);
  assert.deepEqual(pads(css, '.athletes .pj { position: fixed'), pads(jeu, '.ecran { position: fixed'), 'mêmes marges');
});
