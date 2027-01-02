/* author : Hugo Joudrier-Faure */
/* Épreuves World Tour (jeu/world-tour.js) : le calendrier, les fichiers d'étape livrés, le parcours et la météo qu'on en tire, les finals. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PYR } = require('./helpers.js');
const DIR = path.join(__dirname, '../Commun/donnees/world-tour');
for (const f of ['core/library.js', 'core/lib-cache.js', 'jeu/world-tour.js', 'jeu/partie.js']) require(path.join(__dirname, '../Commun/js', f));
require(path.join(DIR, 'index.js'));
require(path.join(DIR, 'femmes.js'));
const WT = PYR.worldTour, L = PYR.library, We = PYR.weather;
const all = [];
for (const y of WT.seasons()) for (const r of WT.everyRace(y)) for (const e of r.etapes) all.push({ y, r, e, key: WT.stageKey(y, r, e) });
const playable = all.filter((x) => WT.playable(x.e));
const read = (key) => { require(path.join(DIR, key + '.js')); return PYR.wtData[key]; };

test('calendrier : deux saisons de 36 épreuves datées, dans l’ordre, avec leur vainqueur ; les trois grands tours complets', () => {
  assert.deepEqual(WT.seasons(), [2025, 2026]);
  for (const y of [2025, 2026]) {
    const R = WT.races(y);
    assert.equal(R.length, 36);
    assert.equal(new Set(R.map((r) => r.id)).size, 36);
    R.forEach((r, i) => {
      assert.match(r.de, new RegExp(`^${y}-\\d\\d-\\d\\d$`)); assert.ok(r.a >= r.de && r.gagne && r.nom && r.pays, r.id);
      if (i) assert.ok(r.de >= R[i - 1].de);
      for (const e of r.etapes) assert.ok(e.d >= r.de && e.d <= r.a, `${r.id} ${y} : étape du ${e.d} hors des dates ${r.de} – ${r.a}`);
    });
    for (const id of ['tdf', 'giro', 'vuelta']) assert.equal(WT.race(y, id).etapes.filter(WT.playable).length, 21, `${id} ${y}`);
  }
  assert.ok(playable.filter((x) => !x.r.f).length >= 270, `${playable.length} parcours`);
});

test('calendrier féminin : ses épreuves, dans l’ordre, avec leur gagnante ; un identifiant à elle, qui ne se confond jamais avec la course des hommes', () => {
  for (const [y, n] of [[2025, 27], [2026, 25]]) {
    const R = WT.races(y, true), men = new Set(WT.races(y).map((r) => r.id));
    assert.equal(R.length, n, `${y} : deux épreuves de 2026 ont été annulées`);
    R.forEach((r, i) => {
      assert.ok(r.f === 1 && /f$/.test(r.id) && !men.has(r.id), r.id); assert.ok(r.a >= r.de && r.nom && r.pays && /^\p{Lu}/u.test(r.gagne) && r.gagne !== 'Cancelled', r.id);
      if (i) assert.ok(r.de >= R[i - 1].de);
      for (const e of r.etapes) assert.ok(e.d >= r.de && e.d <= r.a, `${r.id} ${y} : ${e.d}`);
      assert.ok(!WT.races(y).some((m) => m.nom === r.nom), `${r.nom} : même nom que la course des hommes`);
    });
    assert.equal(WT.race(y, 'tdff').etapes.filter(WT.playable).length, 9); assert.ok(WT.races(y).every((r) => !r.f));
  }
  assert.ok(playable.filter((x) => x.r.f).length >= 54);
  const st = (k) => WT.build(read(k), WT.lookup(k)).data, v = st('tdff-2026-7'), prv = L.routeProfile(v);
  assert.ok(Math.abs(prv.ele[prv.n - 1] - 1900) < 25, 'le Ventoux'); assert.ok(v.checkpoints.some((c) => c.type === 'kom' && /Ventoux/.test(c.name) && c.cat === 'hc' && !c.est));
  assert.ok(st('prf-2025').surfaces.length >= 17 && st('prf-2026').surfaces.length >= 17); assert.ok(st('stradef-2025').surfaces.length >= 12 && st('stradef-2026').surfaces.length >= 10);
});

test('un fichier par étape jouable, ni plus ni moins, et des clés uniques', () => {
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js') && f !== 'index.js' && f !== 'femmes.js').map((f) => f.slice(0, -3)).sort();
  assert.deepEqual(files, playable.map((x) => x.key).sort());
});

test('chaque étape devient un parcours valable : longueur annoncée, pentes de route, points en jeu et secteurs dans le parcours, météo du jour', () => {
  for (const { y, r, e, key } of playable) {
    const it = WT.build(read(key), { year: y, race: r, stage: e }), pr = L.routeProfile(it.data), km = pr.length / 1000;
    assert.equal(it.id, 'wt:' + key);
    assert.ok(Math.abs(km - e.km) < 0.3 + e.km * 0.012, `${key} : ${km.toFixed(1)} km pour ${e.km}`);
    let steep = 0;
    const W = Math.round(200 / pr.step);
    for (let i = 0; i + W < pr.n; i++) steep = Math.max(steep, Math.abs(pr.ele[i + W] - pr.ele[i]) / (W * pr.step));
    assert.ok(steep < 0.27, `${key} : ${(steep * 100).toFixed(0)} % sur 200 m`);
    for (const c of it.data.checkpoints) assert.ok(c.km > 0 && c.km <= km + 0.3 && (c.type !== 'kom' || (c.startKm < c.km && PYR.classif.catOf(c.cat))), `${key} ${JSON.stringify(c)}`);
    for (const s of it.data.surfaces) assert.ok(s.endKm > s.startKm && s.endKm <= km + 0.3 && PYR.physics.SURFACES.some((q) => q.id === s.surface), `${key} ${JSON.stringify(s)}`);
    const w = it.data.weather, sn = We.normalize(w.snapshot);
    assert.ok(sn, key + ' : météo refusée');
    assert.equal(w.startAt.slice(0, 10), e.d, key);
    const h = Number(w.startAt.slice(11, 13));
    assert.ok(h >= 8 && h <= 18, `${key} : départ à ${w.startAt}`);
    assert.ok(sn.stations[0].s === 0 && sn.t0 <= sn.start && sn.t0 + (sn.n - 1) * 3600 >= sn.start + (e.c ? 3600 : km / 40 * 3600), `${key} : heures relevées trop courtes`);
    const T = [].concat(...sn.T);
    assert.ok(Math.min(...T) > -15 && Math.max(...T) < 48, key);
  }
});

test('repères connus : Ventoux 2025, Roubaix et ses pavés, Strade Bianche et sa terre', () => {
  const get = (key) => { const x = all.find((q) => q.key === key); return WT.build(read(key), { year: x.y, race: x.r, stage: x.e }); };
  const v = get('tdf-2025-16'), pr = L.routeProfile(v.data);
  assert.equal(v.name, 'Tour de France 2025, étape 16 : Montpellier – Mont Ventoux');
  assert.ok(Math.abs(pr.ele[pr.n - 1] - 1900) < 25, `arrivée à ${pr.ele[pr.n - 1]} m`);
  const c = v.data.checkpoints.find((x) => x.cat === 'hc');
  assert.ok(c && Math.abs(c.km - c.startKm - 15.7) < 0.2 && pr.length / 1000 - c.km < 0.3);
  assert.equal(v.data.checkpoints.filter((x) => x.type === 'sprint').length, 1);
  assert.equal(v.data.weather.startAt, '2025-07-22T12:40');
  assert.ok(get('pr-2025').data.surfaces.length >= 29);
  assert.ok(get('pr-2025').data.surfaces.some((s) => s.surface === 'cobbles_hard'));
  const st = get('strade-2025').data.surfaces.reduce((a, s) => a + s.endKm - s.startKm, 0);
  assert.ok(Math.abs(st - 81.7) < 0.5, `${st} km de terre`);
});

test('un final : les derniers kilomètres seuls, la même arrivée, et la météo de l’heure de passage', () => {
  const x = all.find((q) => q.key === 'tdf-2025-16'), info = { year: x.y, race: x.r, stage: x.e }, full = WT.build(read(x.key), info), f = WT.build(read(x.key), info, 20);
  const A = L.routeProfile(full.data), B = L.routeProfile(f.data);
  assert.equal(f.id, 'wt:tdf-2025-16@20');
  assert.ok(Math.abs(B.length - 20000) < 100, `${B.length} m`);
  assert.ok(Math.abs(A.ele[A.n - 1] - B.ele[B.n - 1]) < 1);
  assert.ok(f.data.checkpoints.every((c) => c.km <= 20.1) && f.data.checkpoints.some((c) => c.cat === 'hc'));
  const w = We.normalize(f.data.weather.snapshot);
  assert.ok(w && w.stations[0].s === 0 && Math.abs(w.stations[w.stations.length - 1].s - 20000) < 60);
  const later = (w.start - full.data.weather.snapshot.start) / 3600;
  assert.ok(later > 3 && later < 4.5, `${later} h après le départ`);
});

test('l’étape choisie devient le parcours de la partie, et y reste sans le calendrier', () => {
  PYR.wtData = {};
  delete require.cache[require.resolve(path.join(DIR, 'pr-2026.js'))];
  WT.keep(read('pr-2026'));
  PYR.wtData = {};
  const p = PYR.partie.normalize({ route: 'wt:pr-2026' });
  assert.equal(p.wx, 'course');
  assert.equal(PYR.partie.routeId(p), 'wt:pr-2026');
  assert.equal(PYR.partie.route(p).name, 'Paris – Roubaix 2026');
  assert.equal(PYR.partie.normalize({ wx: 'jeu' }).wx, 'jeu');
  assert.equal(WT.item('wt:tdf-2025-1'), null);                      // une autre étape n'est pas là tant qu'on ne l'a pas lue
  assert.notEqual(PYR.partie.routeId(PYR.partie.normalize({ route: 'wt:tdf-2025-1' })), 'wt:tdf-2025-1');
  assert.equal(WT.item('wt:../../x'), null);
});

test('dates et phrases', () => {
  const r = (de, a) => WT.dates({ de, a });
  assert.equal(r('2025-07-05', '2025-07-27'), '5 au 27 juillet');
  assert.equal(r('2025-05-09', '2025-06-01'), '9 mai au 1er juin');
  assert.equal(r('2025-03-22', '2025-03-22'), '22 mars');
  assert.equal(WT.sky({ w: [27, 34, 0, 15] }), '27 à 34 °C, sec, vent 15 km/h');
  assert.equal(WT.sky({ w: [9, 9, 3.1, 11] }), '9 °C, pluie, vent 11 km/h');
});

test('paysage de la saison de l’épreuve : jamais la neige, l’été au Tour, l’automne en Lombardie, les saisons inversées au sud', () => {
  if (!PYR.view3d) require(path.join(__dirname, '../Commun/js/jeu/view3d.js'));
  const A = PYR.view3d.ambianceOf;
  assert.equal(A(203, 44), 'ete');            // Ventoux, 22 juillet
  assert.equal(A(102, 50), 'printemps');      // Roubaix, 12 avril
  assert.equal(A(60, 51), 'printemps');       // Omloop, 1er mars
  assert.equal(A(284, 45), 'automne');        // Lombardie, 11 octobre
  assert.equal(A(21, -35), 'ete');            // Tour Down Under, 21 janvier
  assert.equal(A(48, 24), 'ete');             // Émirats, février
});

test('la vue 3D reçoit le nom de l’épreuve courue, quelle que soit l’année, l’étape ou le final ; rien pour un autre parcours', () => {
  const { read: was } = PYR.partie, store = PYR.store;
  for (const k of ['pr-2026', 'tdf-2025-16']) { delete require.cache[require.resolve(path.join(DIR, k + '.js'))]; read(k); }
  try {
    for (const [route, id] of [['wt:pr-2026', 'pr'], ['wt:tdf-2025-16', 'tdf'], ['wt:tdf-2025-16@20', 'tdf'], ['wt:tdf-2025-99', ''], ['marmottes', ''], [undefined, '']]) {
      const it = WT.item(route || '');
      PYR.partie.read = () => ({ route, wx: 'jeu' }); PYR.store = { state: { route: { name: it ? it.name : 'Col' } } };
      assert.equal(WT.raceId(), id, String(route)); assert.equal(WT.stageId(), id && String(route).slice(3).split('@')[0]);
    }
    PYR.partie.read = () => ({ route: 'wt:pr-2026' }); PYR.store = { state: { route: { name: 'Mon GPX' } } };
    assert.equal(WT.raceId(), '', 'parcours remplacé par un autre');
  } finally { PYR.partie.read = was; PYR.store = store; }
});

/* ---------- sprints et grimpeurs réels ---------- */

const jouee = (key) => { const x = all.find((q) => q.key === key), f = require.resolve(path.join(DIR, key + '.js')); delete require.cache[f]; return { x, raw: read(key), info: { year: x.y, race: x.r, stage: x.e } }; };

test('format : lignes réelles nommées, points et primes de la course, ligne sans points, arrivée ; anciens fichiers relus', () => {
  const { raw, info } = jouee('tdf-2025-16');
  const r = Object.assign({}, raw, { cotes: [['Mont Ventoux', 155, 170.8, 'HC'], ['Bosse', 10, 12, '4', 1]], sprints: [112.11, [120, 'Bédoin', 1], [125, 'Red Bull KM', 0, 'rb']],
    bar: { s: { p: [20, 17], e: [1500, 1000] }, rb: { e: [2500] }, f: { p: [20, 17], e: [11000] }, hc: { p: [20, 15], e: [800] } } });
  const c = WT.build(r, info).data.checkpoints, by = (n) => c.find((q) => q.name === n);
  assert.deepEqual(by('Mont Ventoux').eur, [800]); assert.equal(by('Mont Ventoux').est, undefined);
  assert.equal(by('Bosse').est, true); assert.equal(by('Bosse').eur, undefined, 'prime inconnue : rien');
  assert.deepEqual(by('Bédoin').pts, [20, 17]); assert.equal(by('Bédoin').est, true);
  assert.ok(by('Red Bull KM').hors && by('Red Bull KM').eur[0] === 2500 && !by('Red Bull KM').pts);
  const f = c[c.length - 1]; assert.equal(f.type, 'finish'); assert.deepEqual(f.eur, [11000]);
  const last = WT.build(r, info, 20).data.checkpoints;
  assert.ok(last.every((q) => q.km <= 20.1) && !last.some((q) => q.name === 'Bosse') && last.some((q) => q.type === 'finish'));
});

test('positions introuvables : estimées et signalées dans une course par étapes ; rien d’ajouté à une classique, à un chrono, ni quand la course n’avait pas de côte', () => {
  const { raw, info } = jouee('tdf-2025-16'), nu = Object.assign({}, raw); delete nu.cotes; delete nu.sprints; delete nu.bar;
  const c = WT.build(nu, info).data.checkpoints;
  assert.ok(c.some((q) => q.type === 'sprint') && c.some((q) => q.type === 'kom') && c.every((q) => q.est === true));
  assert.ok(!WT.build(Object.assign({}, nu, { cotes: [], sprints: [50] }), info).data.checkpoints.some((q) => q.type === 'kom'));
  assert.deepEqual(WT.build(Object.assign({}, nu), Object.assign({}, info, { stage: Object.assign({}, info.stage, { c: 'ind' }) })).data.checkpoints, []);
  const pr = jouee('pr-2025'); assert.deepEqual(WT.build(pr.raw, pr.info).data.checkpoints, []);
});

/* Repères pris dans les feuilles de route, les profils officiels et les fiches des courses. */
const passages = (key) => { const { raw, info } = jouee(key); return WT.build(raw, info).data.checkpoints; };
const REPERES = {
  'tdf-2025-14': [['kom', 'Col du Tourmalet', 89.2, 'hc'], ['kom', 'Col de Peyresourde', 149.9, '1'], ['sprint', 'Esquièze-Sère', 69.9]],
  'tdf-2025-16': [['kom', 'Mont Ventoux', 171, 'hc'], ['sprint', 'Châteauneuf-du-Pape', 112]],
  'tdf-2026-20': [['kom', 'Col du Galibier', 111, 'hc'], ['kom', 'Col de Sarenne', 157, 'hc']],
  'giro-2026-7': [['sprint', 'Venafro', 113], ['kom', 'Roccaraso', 167, '2'], ['kom', 'Blockhaus', 245, '1']],
  'vuelta-2025-10': [['sprint', 'Isaba', 153], ['kom', 'El Ferial Larra Belagua', 175, '1']],
  'vuelta-2025-20': [['kom', 'Bola del Mundo', 165, 'hc']],
  'cat-2026-1': [['kom', 'Alt de Romanyà', 8, '3'], ['sprint', 'Salt', 36], ['sprint', 'Hostalric', 102.7]],
};
test('repères : les sprints et les côtes sont où la vraie course les avait', () => {
  for (const [key, L0] of Object.entries(REPERES)) {
    const c = passages(key);
    for (const [type, name, km, cat] of L0) {
      const p = c.find((q) => q.type === type && q.name === name);
      assert.ok(p, `${key} ${name} : ${c.map((q) => q.name).join(', ')}`);
      assert.ok(Math.abs(p.km - km) < 1.2, `${key} ${name} : km ${p.km} pour ${km}`);
      if (cat) assert.equal(p.cat, cat, `${key} ${name}`);
      assert.ok(!p.est);
    }
  }
});

test('primes : celles du Tour, de la Vuelta 2025 et de Paris-Nice 2025 ; rien d’affiché quand le montant n’est pas connu', () => {
  const t = passages('tdf-2025-14'), by = (n) => t.find((q) => q.name === n);
  assert.deepEqual(by('Esquièze-Sère').eur, [1500, 1000, 500]); assert.deepEqual(by('Col du Tourmalet').eur, [800, 450, 300]);
  assert.deepEqual(by('Col du Tourmalet').pts, [20, 15, 12, 10, 8, 6, 4, 2]); assert.equal(t.find((q) => q.type === 'finish').eur[0], 11000);
  assert.ok(passages('vuelta-2025-20').every((q) => q.eur)); assert.ok(passages('pn-2025-7').every((q) => q.eur));
  assert.ok(passages('cat-2026-1').every((q) => !q.eur));
});

test('chaque étape en ligne d’une course par étapes a ses lignes ; seules trois étapes sont estimées ; les courses d’un jour n’en ont pas', () => {
  const est = new Set();
  for (const x of playable) {
    const c = passages(x.key);
    if (!WT.isTour(x.r)) { assert.deepEqual(c, [], x.key); continue; }
    if (x.e.c) continue;
    assert.ok(c.some((q) => q.type === 'sprint' && !q.hors), `${x.key} : pas de sprint`);
    for (const q of c) if (q.type === 'kom') assert.ok(q.km > q.startKm, `${x.key} ${q.name}`);
    if (c.some((q) => q.est)) est.add(x.key);
  }
  assert.deepEqual([...est].filter((k) => !/^(giro|vuelta)f-/.test(k)).sort(), ['giro-2025-21', 'giro-2026-4', 'tdu-2025-6']);      // Giro et Vuelta des femmes : tout y est estimé, et le jeu le dit
});

test('cartes : le calendrier porte les sprints et les côtes de chaque étape, les mêmes que dans la course (tools/world-tour/reperes.js)', () => {
  let n = 0;
  for (const y of WT.seasons()) for (const r of WT.everyRace(y)) for (const e of r.etapes) if (WT.playable(e)) {
    const key = WT.stageKey(y, r, e); require(path.join(DIR, key + '.js'));
    assert.equal(e.q || '', WT.pack(PYR.wtData[key], { year: y, race: r, stage: e }), key); if (e.q) n++;
    const xs = WT.marks(e).map((m) => m.x); assert.ok(xs.every((x, i) => x > 0 && x <= 1 && (!i || x >= xs[i - 1])), key);
    if (!WT.isTour(r)) assert.equal(e.q, undefined, key);
  }
  assert.ok(n > 200);
  assert.deepEqual(WT.marks({ q: 's383 h490 2653' }), [{ kind: 's', x: 0.383 }, { kind: 'hc', x: 0.49 }, { kind: '2', x: 0.653 }]); assert.deepEqual(WT.marks({}), []);
});
