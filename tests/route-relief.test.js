/* author : Hugo Joudrier-Faure */
/* Tests de la maquette 3D d'un parcours (Commun/js/ui/route-relief.js) et des carrousels de l'écran de jeu : athlètes (Commun/js/ui/athletes.js), parcours (Jouer/jouer-parcours.js). */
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
require(file('Commun/donnees/world-tour/index.js'));
for (const f of ['Commun/js/core/library.js', 'Commun/js/core/lib-cache.js', 'Commun/js/engine/gear-kit.js', 'Commun/js/jeu/partie.js', 'Commun/js/jeu/world-tour.js', 'Commun/js/ui/athletes-filtres.js', 'Commun/js/ui/athletes.js', 'Commun/js/ui/route-profil.js', 'Jouer/jouer-parcours.js']) require(file(f));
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
  const boot = read('Commun/js/boot.js'), J = read('Jouer/jouer.js'), Pi = read('Jouer/jouer-piste.js'), F = read('Commun/js/ui/athletes.js'), V = read('Commun/js/ui/route-relief.js');
  const app = boot.slice(boot.indexOf("jouer: { dir: 'Jouer'")).split('\n')[0];
  assert.ok(app.indexOf('route-relief.js') > 0 && app.indexOf('ui/athletes.js') < app.indexOf("'Jouer/jouer.js'"));
  assert.match(J, /if \(!pr\) \{ if \(M3\.box\) closeRelief\(\); return; \}/); assert.match(J, /showroom\(\); relief\(\);/);
  assert.match(V, /gl\.dispose\(\); gl\.forceContextLoss\(\)/);
  assert.equal((J.match(/kind: 'athletes'/g) || []).length, 1, 'un seul choix de coureurs, sur route comme sur piste'); assert.doesNotMatch(Pi, /athletes'/);
  assert.match(F, /radarSvg\(s\)/); assert.match(F, /NEAR = 5/, 'les fiches lointaines attendent');
});

test('course raccourcie : la maquette reste entière, grise avant le départ choisi, colorée après', () => {
  const p = profileOf([{ len: 60000, grade: 0 }, { len: 10000, grade: 0.08 }, { len: 30000, grade: 0 }]), F = R.frame(p), T = R.trace(p, F), G = { R: T }, from = T.length - 20000, cut = Math.ceil(from / T.step);
  for (let i = 0; i < T.n; i++) { assert.notEqual(R.roadColor(T, i, 0), R.GREY); assert.equal(R.roadColor(T, i, from) === R.GREY, i < cut, `point ${i}`); }
  const climbs = [{ km: 70, cat: 1, name: 'Avant' }, { km: 90, cat: 3, name: 'Après' }], names = (f) => R.marks(G, climbs, f).map((m) => m.name + (/passe/.test(m.cls) ? '*' : ''));
  assert.deepEqual(names(0).filter((n) => !/épart|Arr/.test(n)), ['Avant', 'Après']);
  assert.deepEqual(names(from), ['Arrivée', 'Ton départ', 'Après', 'Avant*', 'Départ de la course*']);
  assert.deepEqual(R.marks(G, climbs, from).filter((m) => m.flag).map((m) => m.flag), ['fin', 'debut', 'debut']); assert.ok(R.marks(G, climbs, 0).every((m) => !m.flag === !!m.say), 'un drapeau n’a pas de texte');
  const go = R.marks(G, climbs, from)[1]; assert.ok(Math.abs(go.i * T.step - from) <= T.step);
});

test('cartes des parcours : le profil gris et la suite se rejoignent, sans trou ni chevauchement ; toutes les étapes tiennent dans la carte', () => {
  const { area } = PYR.routeProfil, { rows } = PYR.jouerParcours, a = [0, 1, 0.2, 0.6, 0.4], xs = (d) => [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => m.slice(1).map(Number));
  for (const at of [0.1, 0.25, 0.63, 0.98]) {
    const l = xs(area(a, 0, at, 160, 60)), r = xs(area(a, at, 1, 160, 60));
    assert.deepEqual(l.at(-2), r[1]); assert.equal(l[0][0], 0); assert.ok(Math.abs(l.at(-2)[0] - 160 * at) < 0.1);
    for (const p of [l, r]) for (let i = 1; i < p.length; i++) { assert.ok(p[i][0] >= p[i - 1][0]); assert.ok(p[i][1] > 0 && p[i][1] <= 60); }
  }
  for (let n = 2; n <= 23; n++) assert.ok(Math.ceil(n / rows(n)) <= 8, `${n} étapes`);
});

test('maquette : chaque sprint et chaque côte a sa pastille ; un sommet à l\'arrivée la donne à l\'arrivée', () => {
  const p = profileOf([{ len: 60000, grade: 0 }, { len: 10000, grade: 0.08 }, { len: 30000, grade: 0 }]), T = R.trace(p, R.frame(p)), G = { R: T };
  const climbs = [{ km: 40, cat: '4', name: 'Bosse' }, { km: 70, cat: 'hc', name: 'Col' }, { km: 100, cat: '1', name: 'Sommet' }], ms = R.marks(G, climbs, 0, [{ km: 55, name: 'Bourg' }, { km: 80 }]);
  assert.deepEqual(ms.map((m) => [m.name, m.tag || '']), [['Arrivée', '1'], ['Départ', ''], ['Col', 'HC'], ['Bourg', 'S'], ['Sprint', 'S'], ['Bosse', '4']]);
  assert.ok(Math.abs(ms[3].i * T.step - 55000) <= T.step); assert.match(ms[3].say, /^sprint, km 55/);
  const WT = PYR.worldTour, day = { data: { checkpoints: [] }, wt: { key: 'pr-2025' } }, tour = { data: { checkpoints: [] }, wt: { key: 'tdf-2025-3' } };
  assert.ok(WT.lookup(tour.wt.key)); assert.deepEqual(R.passages(tour), { climbs: [], sprints: [], bare: false }, 'étape sans côte : on n\'en invente pas');
  assert.equal(R.passages(day).climbs, null); assert.equal(R.passages(day).bare, true);
  assert.deepEqual(R.passages({ data: { checkpoints: [{ type: 'sprint', km: 3 }, { type: 'sprint', km: 5, hors: true }] } }), { climbs: null, sprints: [{ type: 'sprint', km: 3 }], bare: false });
});

test('cartes des parcours : les pastilles ne se touchent pas, restent dans la carte et près de leur place', () => {
  const { spread } = PYR.routeProfil, WT = PYR.worldTour;
  assert.deepEqual(spread([], 0.08), []); assert.deepEqual(spread([0.3, 0.6], 0.08), [0.3, 0.6]);
  let n = 0;
  for (const y of WT.seasons()) for (const r of WT.races(y)) for (const e of r.etapes) {
    const xs = WT.marks(e).map((m) => m.x), at = spread(xs, 0.082);
    at.forEach((x, i) => { assert.ok(x >= 0.04 && x <= 0.96, `${r.id} ${e.n}`); if (i) assert.ok(x - at[i - 1] > 0.0819, `${r.id} ${e.n}`); }); n += xs.length;
  }
  assert.ok(n > 900, `${n} passages`);
});

test('profil d\'un parcours : le même dessin dans Jouer, Pace Your Ride et Rouler ; ses sprints et ses côtes, ou celles du relief', () => {
  const { kind, marks, heights, TONES } = PYR.routeProfil, boot = read('Commun/js/boot.js'), pick = read('Commun/js/ui/lib-pick.js'), Q = read('Jouer/jouer-parcours.js');
  assert.equal(boot.split("'Commun/js/ui/route-profil.js', 'Commun/js/ui/lib-pick.js'").length, 3, 'pages légères et pages complètes');
  for (const src of [pick, Q]) assert.match(src, /PYR\.routeProfil\b/); assert.doesNotMatch(pick, /gp-area|elevationProfile/); assert.doesNotMatch(Q, /function (area|spread|heights|marksOf)\b/);
  for (const k of ['plat', 'vallonne', 'montagne']) assert.ok(TONES[k], k);
  const it = { id: 'x', data: { checkpoints: [{ type: 'sprint', km: 9 }, { type: 'sprint', km: 4, hors: true }, { type: 'kom', km: 6, cat: '2' }] } };
  assert.deepEqual(marks(it, col), [{ kind: '2', x: 6 / (col.length / 1000) }, { kind: 's', x: 9 / (col.length / 1000) }]);
  const found = marks({ id: 'y', data: {} }, col); assert.equal(found.length, 1, 'la côte du relief'); assert.ok(Math.abs(found[0].x - 12 / 18) < 0.05);
  const a = heights(col); assert.equal(a.length, 64); assert.equal(Math.min(...a), 0); assert.equal(Math.max(...a), 1);
  assert.equal(kind({ demo: true, id: 'demo:hc', data: {} }), 'montagne'); assert.equal(kind({ id: 'z', data: { route: {} } }, { length: 1000 }), 'plat');
});

test('choix du parcours : un carrousel partout, les étapes dans leur épreuve, le dernier choix gagne', () => {
  const J = read('Jouer/jouer.js'), Q = read('Jouer/jouer-parcours.js'), Pi = read('Jouer/jouer-piste.js'), boot = read('Commun/js/boot.js');
  assert.match(boot, /'Commun\/js\/ui\/athletes\.js', 'Jouer\/jouer-parcours\.js'/);
  assert.equal((Q.match(/kind: 'bande', vue/g) || []).length, 3); assert.match(Pi, /kind: 'bande'/);
  assert.match(Q, /if \(S\.busy !== key\) return;/); assert.match(J, /Par\.whole\(it\)/);
});

test('éditeur : une page à part, ouverte depuis l’accueil et le menu du site ; le jeu ne crée et ne modifie rien', () => {
  const boot = read('Commun/js/boot.js'), page = read('Editeur/index.html'), E = read('Editeur/editeur.js'), game = ['Jouer/jouer', 'Jouer/jouer-parcours', 'Jouer/jouer-reglages', 'Commun/js/ui/athletes'].map((f) => read(`${f}.js`)).join('');
  assert.match(boot, /'Commun\/js\/engine\/forge\.js', 'Editeur\/editeur-valeurs\.js', 'Editeur\/editeur-courbes\.js', 'Editeur\/editeur-athlete\.js', 'Commun\/js\/ui\/route-draft\.js', 'Editeur\/editeur-rayons\.js', 'Editeur\/editeur\.js'/);
  assert.match(boot, /trace: \{.*'Commun\/js\/ui\/route-draft\.js', \.\.\.TRACE\]/); assert.match(boot, /\n +\.\.\.TRACE, 'PaceYourRide\/js\/rider-physio\.js'/); assert.match(E, /PYR\.routeDraft\.begin\(/);      // une seule page trace les parcours
  const trace = read('PaceYourRide/parcours.html'); assert.match(trace, /atelier\.css[\s\S]*parcours-editeur\.css/); assert.match(trace, /class="nav-editeur"[\s\S]*id="grade-legend"[\s\S]*id="draft-foot"/);      // avec l'habillage de l'Éditeur
  for (const r of read('Commun/css/parcours-editeur.css').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/^([^@{}\n][^{}]*)\{/gm)) assert.match(r[1], /par-editeur|-editeur\b|legende-pente|question-trace|pop-menu/, 'Pace Your Ride garde le sien : ' + r[1]);
  assert.match(page, /pieces\.css[\s\S]*editeur\.css[\s\S]*data-app="editeur"/); assert.match(read('Jouer/index.html'), /pieces\.css[\s\S]*jouer\.css/);
  assert.match(read('index.html'), /class="porte" href="Editeur\/index\.html"/);
  assert.doesNotMatch(game, /'Modifier|'Dupliquer|'Supprimer|'Nouveau (parcours|coureur)|editeur/i);
  assert.doesNotMatch(/jouer: \{.*/.exec(boot)[0], /Editeur\//);
  assert.match(E, /WT\.load\(id\.slice\(3\), true\)/, 'regarder une étape ne change pas celle de la partie');
  assert.ok(/getElementById\('toasts'\)/.test(read('Editeur/editeur-athlete.js')), 'les messages passent au-dessus de la page ouverte');
  assert.match(read('.gitlab-ci.yml'), /cp -r .* Editeur /);
});

test('coureurs : les cases décochées se cumulent ; un coureur de la bibliothèque roule sur route et sur piste', () => {
  const { GROUPS, match, blank, active } = PYR.filtres, K = PYR.pistards;
  assert.deepEqual(GROUPS.map((x) => x.id), ['sexe', 'discipline', 'categorie', 'profil']);
  const only = (o) => { const F = blank(); for (const id of Object.keys(o)) F.off[id] = GROUPS.find((g) => g.id === id).opts().map(([v]) => v).filter((v) => ![].concat(o[id]).includes(v)); return F; };
  const road = PYR.pros.all().map((it) => ({ rider: it.data.rider, wt: true, road: it, track: K.twin(it.id) })), track = K.all().filter((k) => !k.road).map((k) => ({ rider: k.data.rider, track: k })), all = road.concat(track);
  const n = (F) => all.filter((f) => match(f, F)).length;
  assert.equal(n(blank()), PYR.pros.RIDERS.length + K.RIDERS.length - K.all().filter((k) => k.road).length, 'chacun une seule fois');
  assert.equal(n(only({ sexe: 'f' })) + n(only({ sexe: 'm' })), all.length); assert.equal(n(only({ sexe: [] })), 0, 'rien de coché : personne');
  assert.equal(n(only({ discipline: ['vitesse', 'endurance'] })), K.RIDERS.length); assert.equal(n(only({ discipline: 'route' })), PYR.pros.RIDERS.length);
  assert.equal(n(only({ discipline: 'vitesse' })) + n(only({ discipline: 'endurance' })), K.RIDERS.length);
  for (const g of GROUPS) for (const [v] of g.opts()) if (g.id !== 'categorie') assert.ok(n(only({ [g.id]: v })) > 10, `${g.id} ${v}`);
  const both = all.filter((f) => match(f, only({ sexe: 'f', discipline: 'vitesse', profil: 'sprinteur' })));
  assert.ok(both.length > 10 && both.every((f) => f.rider.sex === 'f' && f.track.pro.type === 'vitesse'));
  assert.ok(road.every((f) => match(f, only({ categorie: 'pro' }))));
  const mine = { rider: { sex: 'm', weight: 72, ftp: 250 } };
  for (const d of ['route', 'vitesse', 'endurance']) assert.ok(match(mine, only({ discipline: d })));
  assert.ok(!match(mine, only({ sexe: 'f' })) && !match(mine, only({ categorie: 'pro' })));
  assert.equal(active(blank()), 0); assert.equal(active(Object.assign(only({ sexe: 'f', categorie: 'pro' }), { min: { climb: 80 }, max: { poids: 60 } })), 4);
});

test('coureurs : les seuils se lisent comme la fiche, et le bout d\'un curseur ne coupe personne', () => {
  const { SORTS, POWERS, SPANS, match, blank, bounds, crit, read } = PYR.filtres;
  const all = PYR.pros.all().map((it) => ({ name: it.name, fiche: { rider: it.data.rider, wt: true, road: it } })), keep = (k, id, v) => all.filter((o) => match(o.fiche, Object.assign(blank(), { [k]: { [id]: v } })));
  const ids = SORTS.filter((x) => x.note).map((x) => x.id).concat(POWERS, SPANS);
  assert.equal(ids.length, 14);
  for (const id of ids) {
    const c = crit(id), [lo, hi] = bounds(c, all), mid = Number((lo + Math.round((hi - lo) / 2 / c.step) * c.step).toFixed(c.dec || 0)), l = keep('min', id, mid);
    assert.equal(keep('min', id, lo).length, all.length, id); assert.equal(keep('max', id, hi).length, all.length, id);
    assert.ok(l.length > 0 && l.length < all.length && l.every((o) => read(c, o) >= mid), `${id} dès ${mid} : ${l.length}`);
    assert.equal(l.length, all.filter((o) => read(c, o) >= mid).length);
  }
  const F = Object.assign(blank(), { min: { climb: 90, wkg: 6 }, max: { poids: 62 } }), few = all.filter((o) => match(o.fiche, F));
  assert.ok(few.length > 0 && few.every((o) => read(crit('climb'), o) >= 90 && read(crit('wkg'), o) >= 6 && read(crit('poids'), o) <= 62));
  assert.ok(!match({ rider: { weight: 70, ftp: 250, age: 0 } }, Object.assign(blank(), { min: { age: 20 } })), 'un âge inconnu ne passe pas un seuil d\'âge');
});

test('coureurs : le tri suit deux critères, chacun dans son sens ; une valeur inconnue passe à la fin', () => {
  const { SORTS, sort } = PYR.filtres, K = PYR.pistards;
  const all = PYR.pros.all().map((it) => ({ name: it.name, fiche: { rider: it.data.rider, wt: true, road: it } })).concat(K.all().map((k) => ({ name: k.name, fiche: { rider: k.data.rider, track: k } })));
  for (const s of SORTS) for (const up of [true, false]) {
    const l = sort(all, [{ by: s.id, up }]).map(s.of);
    assert.equal(l.length, all.length);
    for (let i = 1; i < l.length; i++) { const d = typeof l[i] === 'string' ? l[i].localeCompare(l[i - 1], 'fr') : l[i] - l[i - 1]; assert.ok(up ? d >= 0 : d <= 0, `${s.id} ${up} rang ${i} : ${l[i - 1]} puis ${l[i]}`); }
  }
  const two = sort(all, [{ by: 'categorie', up: true }, { by: 'wkg', up: false }]), c = SORTS.find((x) => x.id === 'categorie').of, w = SORTS.find((x) => x.id === 'wkg').of;
  for (let i = 1; i < two.length; i++) { assert.ok(c(two[i]) >= c(two[i - 1])); if (c(two[i]) === c(two[i - 1])) assert.ok(w(two[i]) <= w(two[i - 1])); }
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
  assert.match(read('Commun/js/boot.js'), /world-tour\.js', 'Commun\/js\/engine\/pistards\.js', 'Commun\/js\/jeu\/partie\.js', 'Commun\/js\/jeu\/coach-voix\.js', 'Commun\/js\/jeu\/coach\.js'/, 'la course sur route connaît les pistards');
});

test('World Tour : les côtes gardent leur nom jusqu\'à la maquette', () => {
  assert.match(read('Commun/js/jeu/world-tour.js'), /type: 'kom', name: c\[0\]/);
});

test('éditeur : parcours et athlètes se voient ensemble dès l’ouverture, sans onglet à trouver', () => {
  const E = read('Editeur/editeur.js'), R = read('Editeur/editeur-rayons.js'), css = read('Editeur/editeur.css');
  assert.doesNotMatch(read('Editeur/index.html'), /id="onglets"/);
  assert.match(E, /Object\.keys\(VIEWS\)\.map\(\(v\) => shelf\(v, shelves\[v\]\)\)/, 'une rangée par sorte, parcours et athlètes');
  assert.match(R, /class: 'go neuf'/); assert.match(R, /aria-pressed/); assert.match(R, /prefers-reduced-motion/);
  assert.match(E, /if \(route\(v\)\) return PYR\.partie\.demos\(\)/, 'des modèles tant qu’on n’a rien à soi');
  assert.match(css, /@media \(orientation: portrait\) \{ \.accueil \{ grid-template: [^}]*\/ minmax\(0, 1fr\)/, 'écran debout : l’aperçu, puis les deux rangées l’une sous l’autre');
  assert.match(css, /"titre bande" auto "neuf bande"[^}]*"voir bande"/, 'téléphone couché : le titre et les boutons à côté des cartes');
});

test('éditeur : les profils des parcours portent leurs sprints et leurs côtes, dans la liste comme en grand', () => {
  const E = read('Editeur/editeur.js');
  assert.match(E, /RP\.trace\(RP\.heights\([^;]*RP\.marks\(/); assert.match(E, /RP\.trace\(WT\.spark\(e\)[^;]*WT\.marks\(e\)/);
});
