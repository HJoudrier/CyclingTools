/* Commentateurs et sons enregistrés du monde 3D : ce qui est annoncé correspond à la course, chaque réplique a son fichier.
   node --test tests/realiste-commentaires.test.js */
'use strict';
require('../Commun/js/core/langue.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
require('node:module').register('./three-loader.mjs', pathToFileURL(__filename));

const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde');
const imp = async (f) => { const m = await import(pathToFileURL(path.join(MONDE, 'js', f)).href); if (m.ready) await m.ready; return m; };
const FIN = 100000;

/** Course jouée d'avance : 20 coureurs à 10 m/s, dont `n` échappés qui prennent de l'avance ; step(s) avance d'une seconde de course à la fois. */
async function course(opt = {}) {
  await imp('commentary-lines.js'); const { RaceReader } = await imp('commentary-core.js'), R = new RaceReader(), all = [];
  const riders = Array.from({ length: opt.field || 20 }, (_, i) => ({ id: 'r' + i, s: (opt.at || 0) + 40 - i * 2, v: 10, kind: 'bot' }));
  const o = { t: opt.t || 0, k: 1, run: true, me: 'r5', end: FIN, s0: 0, riders, grade: 0, koms: [], sprints: [], feeds: [], sectors: [], sky: 'soleil', wind: 2, ...opt.road };
  const step = (n, f) => { const out = []; for (let i = 0; i < n; i++) { o.t += 1; for (const r of riders) if (!r.fin && !r.st) r.s += r.v; if (f) f(o); out.push(...R.read(1, o)); } all.push(...out); return out; };
  return { R, o, riders, step, all };
}
const types = (l) => l.map((e) => e.type);

test('commentaires : le départ, puis une attaque à trois loin de l\'arrivée', async () => {
  const c = await course(), { SCENES } = await imp('commentary-lines.js');
  assert.deepEqual(types(c.step(1)), ['depart']);
  assert.deepEqual(types(c.step(60)), [], 'un peloton groupé ne dit rien');
  for (const r of c.riders.slice(0, 3)) r.v = 12;
  const a = c.step(60).filter((e) => e.type === 'attaque');
  assert.equal(a.length, 1); assert.deepEqual(a[0].keys, ['attaque.3', 'attaque.loin']);
  assert.match(SCENES['attaque.3'][0][0].text, /^Attaque de trois coureurs en tête du peloton/);
  assert.match(SCENES['attaque.loin'][0][0].text, /un peu loin de l'arrivée, mais c'est l'occasion de montrer le maillot/);
  assert.ok(a[0].ok(c.R.sit)); assert.equal(c.R.sit.front, 3);
});

test('commentaires : l\'écart annoncé est le vrai, à la hausse puis à la baisse, et la jonction n\'est dite qu\'une fois', async () => {
  const c = await course(); c.step(30);
  for (const r of c.riders.slice(0, 3)) r.v = 11;
  let up = 0;
  for (let i = 0; i < 6000 && c.R.sit.gap < 250; i++) for (const e of c.step(1)) if (e.type === 'ecart') { const g = +e.keys[0].split('.')[2]; assert.ok(e.keys[0].startsWith('ecart.plus.')); assert.ok(Math.abs(c.R.sit.gap - g) <= Math.max(3, 0.06 * g), e.keys[0] + ' ' + c.R.sit.gap); assert.ok(g > up); up = g; }
  assert.ok(up >= 180);
  for (const r of c.riders.slice(0, 3)) r.v = 8;
  let down = 1e9, fin = [];
  for (let i = 0; i < 4000 && !fin.length; i++) { const l = c.step(1); for (const e of l) if (e.type === 'ecart') { assert.ok(e.keys[0].startsWith('ecart.moins.')); down = +e.keys[0].split('.')[2]; } fin = l.filter((e) => e.type === 'repris'); }
  assert.ok(down <= 60); assert.equal(fin.length, 1); assert.equal(c.R.sit.front, 0);
  for (const r of c.riders) r.v = 10;
  assert.equal(c.step(200).filter((e) => e.type === 'repris').length, 0);
});

test('commentaires : quinze minutes d\'avance, « c\'est peut-être le bon coup »', async () => {
  const c = await course(), { SCENES } = await imp('commentary-lines.js'); c.step(30);
  for (const r of c.riders.slice(0, 3)) r.s += 8900;
  const l = c.step(400, () => { for (const r of c.riders.slice(0, 3)) r.v = 10.5; }).filter((e) => e.type === 'ecart');
  assert.deepEqual(l[0].keys, ['ecart.plus.900', ['ecart.mot.900', 'ecart.zone.loin.1200', 'ecart.zone.loin.1200.groupe', 'ecart.grand.avis']]);
  assert.match(SCENES['ecart.plus.900'][0][0].text, /quinze minutes d'avance/); assert.match(SCENES['ecart.grand.avis'][0][0].text, /peut-être le bon coup/);
});

test('commentaires : chaque écart a ses phrases, à la seconde jusqu\'à treize, et sa remarque ; la distance restante change l\'avis', async () => {
  const { SCENES, valuesOf } = await imp('commentary-lines.js'), { worth, pause } = await imp('commentary-core.js'), L = valuesOf('ecart.plus'), seq = (a, b, k) => Array.from({ length: (b - a) / k + 1 }, (_, i) => a + i * k);
  assert.deepEqual(L, [...seq(2, 13, 1), ...seq(15, 60, 5), ...seq(75, 180, 15), ...seq(210, 600, 30), 720, 900, 1200]); assert.equal(L.length, 47);
  for (const g of L) {
    for (const [k, n] of [['plus', 3], ['moins', 3], ['stable', 1], ['chasse', 2], ['mot', 1]]) assert.ok((SCENES[`ecart.${k}.${g}`] || []).length >= n, `ecart.${k}.${g}`);
    for (const left of [80000, 30000, 5000]) assert.ok(SCENES[worth(g, left)], worth(g, left));
  }
  for (const k of Object.keys(SCENES).filter((x) => /^ecart\.zone\..*\.groupe$/.test(x))) assert.ok(SCENES[k.slice(0, -7)], k);
  assert.equal(worth(13, 5000), 'ecart.zone.fin.13'); assert.equal(worth(15, 60000), 'ecart.zone.loin.30');
  assert.deepEqual([60000, 30000, 8000, 2000].map((l) => pause(l)), [90, 40, 20, 12]); assert.equal(pause(60000, true), 40);
});

test('commentaires : dans le final, la poursuite se suit presque seconde par seconde, jusqu\'à la jonction', async () => {
  const c = await course({ at: FIN - 30000, t: 9000 }); c.step(5); for (const r of c.riders.slice(0, 3)) r.s += 260; c.step(21500 / 10);
  for (const r of c.riders.slice(0, 3)) r.v = 9.6;
  const said = []; let fin = 0;
  for (let i = 0; i < 690 && !fin; i++) for (const e of c.step(1)) { if (e.type === 'ecart' && e.keys[0].startsWith('ecart.moins.')) { const g = +e.keys[0].split('.')[2]; assert.ok(Math.abs(c.R.sit.gap - g) <= Math.max(0.6, 0.06 * g), g + ' dit, ' + c.R.sit.gap); said.push(g); } if (e.type === 'repris') fin = c.R.sit; }
  assert.ok(fin, 'jonction dite'); assert.ok(said.filter((g) => g <= 13).length >= 6, said.join(' ')); assert.ok(said.at(-1) <= 3, said.join(' '));
  assert.deepEqual(said, [...said].sort((a, b) => b - a));
});

test('commentaires : un peloton étiré ne fait pas d\'attaques en série ; repris puis ressorti, une jonction et une attaque de plus', async () => {
  const c = await course({ at: FIN - 30000, t: 9000 }); c.step(2100);
  c.riders.forEach((r, i) => { r.s -= i * 16; }); const l = c.step(300, (o) => o.riders.forEach((r, i) => { r.v = 10 + 0.6 * Math.sin(o.t / 7 + i * 2); }));
  assert.ok(types(l).filter((t) => t === 'attaque').length <= 1, types(l).join(' '));
  const d = await course(); d.step(30); d.riders[0].s += 120; d.step(40); d.riders[0].s = d.riders[1].s + 2; d.step(40); d.riders[0].s += 120; d.step(60);
  assert.deepEqual(types(d.all).filter((t) => t === 'attaque' || t === 'repris'), ['attaque', 'repris', 'attaque']);
});

test('commentaires : un contre derrière l\'échappée n\'est pas « du renfort en tête », et son écart est dit', async () => {
  const c = await course(), { Booth } = await imp('commentary-core.js'); c.step(30); for (const r of c.riders.slice(0, 2)) r.s += 1500; c.step(60);
  for (const r of c.riders.slice(2, 5)) r.s += 700;
  const l = c.step(300); assert.ok(types(l).includes('contre'), types(l).join(' ')); assert.ok(!types(l).includes('renfort')); assert.equal(c.R.sit.chase.n, 3); assert.equal(c.R.sit.duel, 2);
  const e = l.find((x) => x.type === 'chasse'); assert.ok(e, types(l).join(' ')); assert.ok(Math.abs(+e.keys[0].split('.')[2] - c.R.sit.chase.gap) <= 6, e.keys[0] + ' ' + c.R.sit.chase.gap);
  for (const r of c.riders.slice(2, 5)) r.s = c.riders[1].s - 3;
  const m = c.step(60).find((x) => x.type === 'renfort'); assert.deepEqual(m.keys, ['renfort.5']);
  const B = new Booth(() => 0.5); B.push([{ type: 'ecart', prio: 45, ttl: 12, keys: ['ecart.plus.20', ['ecart.mot.20', 'ecart.zone.loin.30']] }], 0);
  B.next(0, false, c.R.sit, {}); assert.equal(B.next(2, false, c.R.sit, {}).lines.length, 2, 'une liste de situations : une seule est dite');
});

test('commentaires : un écart figé est redit une fois, puis plus rien ; en course accélérée, l\'écart dit est encore vrai', async () => {
  const c = await course(); c.step(30); for (const r of c.riders.slice(0, 3)) r.s += 1220;
  const l = c.step(3600).filter((e) => e.type === 'ecart'); assert.deepEqual(l.map((e) => e.keys[0]), ['ecart.plus.120', 'ecart.stable.120']);
  const d = await course(); d.step(30); for (const r of d.riders.slice(0, 3)) r.v = 11;
  let n = 0; for (let i = 0; i < 300; i++) { d.o.t += 10; for (const r of d.riders) r.s += r.v * 10; d.o.k = 10; for (const e of d.R.read(1, d.o)) if (e.type === 'ecart') { n++; assert.ok(e.ok(d.R.sit), e.keys[0]); } }
  assert.ok(n >= 3);
});

/** L'étape 16 du Tour 2025 (Montpellier – mont Ventoux) : ses points, lus dans le jeu. */
function etape16() {
  const dir = path.join(__dirname, '..', 'Commun'), g = {}, src = fs.readFileSync(path.join(dir, 'js', 'jeu', 'world-tour.js'), 'utf8');
  new Function('PYR', fs.readFileSync(path.join(dir, 'donnees', 'world-tour', 'tdf-2025-16.js'), 'utf8'))(g);
  const decode = new Function(src.slice(src.indexOf('function decode('), src.indexOf('function cumul(')).replace(/\/\*[\s\S]*$/, '') + '\nreturn decode;')();
  return decode(g.wtData['tdf-2025-16'].pts).map((p) => ({ lat: p[0], lon: p[1], ele: p[2] }));
}

test('le savant : chaque fiche a son lieu, ses sources et des phrases qui valent pour toutes les courses ; l\'index est à jour', async () => {
  const { readSpots, frame, numbersIn } = await imp('commentary-places.js'), dir = path.join(MONDE, 'commentaires', 'culture'), files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort(), seen = new Set();
  const index = {};
  for (const f of files) {
    const S = readSpots(fs.readFileSync(path.join(dir, f), 'utf8')); index[f] = frame(S);
    for (const p of S) {
      assert.ok(!seen.has(p.name), p.name); seen.add(p.name); assert.ok(p.sources.length && p.list.length, p.name); assert.ok(p.r >= 1000 && p.r <= 40000, p.name);
      for (const ex of p.list) {
        assert.equal(ex.length, 1, p.name); const t = ex[0].slice(2);
        assert.match(ex[0], /^S [A-ZÀÉÈÊÎÔ].*[.!?]$/, t); assert.ok(t.length > 120 && t.length < 420, `${t.length} caractères : ${t}`);
        assert.doesNotMatch(t, /\d|\b(coureu(r|se)s?|peloton|étape|regarde[zr]?|cette année|récemment|l'an dernier)\b/i, t);
        if (!ex.races) assert.doesNotMatch(t, /\b(Tour de|Giro|Vuelta|maillot jaune|Roubaix)\b/, t);
      }
    }
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')), index, 'relancer : node tools/culture.mjs');
  assert.deepEqual(numbersIn('En mille trois cent trente-six, il y a quatre-vingt-quatorze ans ; vingt et un, deux.'), [1336, 94, 21]);
});

test('les coureurs par leur nom : chacun a ses phrases, au moins une histoire pour toutes les courses, ni équipe ni chiffre ; un palmarès porte sa marque', async () => {
  for (const f of ['core/util.js', 'engine/pros.js']) require(path.join(__dirname, '..', 'Commun', 'js', f));
  const { sections } = await imp('commentary-lines.js');
  const S = new Map(sections(fs.readFileSync(path.join(MONDE, 'commentaires', 'coureurs.md'), 'utf8'))), names = globalThis.PYR.pros.RIDERS.map((r) => r.name);
  assert.equal(S.size, names.length * 4, 'une section de trop, ou un nom inconnu du jeu');
  for (const n of names) {
    for (const k of ['.tete', '.avec', '.victoire']) { const l = S.get(n + k); assert.ok(l && l.length, n + k); for (const ex of l) assert.ok(ex[0].includes(n), ex[0]); }
    const L = S.get(n); assert.ok(L && L.some((ex) => !ex.races), n);
    for (const ex of L) {
      assert.equal(ex.length, 2, n); assert.ok(ex[0].startsWith('M ') && ex[0].includes(n), n); assert.match(ex[1], /^[CR] .*[.!?]$/, n); assert.ok(ex[1].length > 60 && ex[1].length < 300, `${n} : ${ex[1].length} caractères`);
      assert.doesNotMatch(ex[1], /\d/, n);
      if (!ex.races) assert.doesNotMatch(ex[1], /\b(Tour (de|d'|des)|Giro|Vuelta|Roubaix|San Remo|Liège|maillot (jaune|rose|rouge|vert)|championne? olympique sur route)\b/, n);
    }
  }
});

test('les coureurs par leur nom : jusqu\'à trois devant, chacun est nommé, une fois ; au-delà, les deux plus connus ; un inconnu reste anonyme', async () => {
  const { loadRiders } = await imp('commentary-lines.js'), known = await loadRiders(), noms = (l) => l.filter((e) => e.type === 'noms').map((e) => e.keys);
  const play = async (who, n) => { const c = await course({ road: { known } }); who.forEach((w, i) => { c.riders[i].who = w; }); c.step(40); for (let i = 0; i < n; i++) c.riders[i].v = 11; c.step(400); return c; };
  const a = await play(['Marianne Vos', 'Jean Inconnu', 'Lotte Kopecky'], 3), L = noms(a.all);
  assert.equal(L.length, 1); assert.equal(L[0].length, 2);
  assert.match(L[0][0], /^coureur\.tete\|(Marianne Vos|Lotte Kopecky)$/); assert.match(L[0][1], /^coureur\.avec\|(Marianne Vos|Lotte Kopecky)$/);
  const i = a.all.findIndex((e) => e.type === 'noms'); assert.ok(a.all.slice(0, i).some((e) => e.type === 'attaque'), 'l\'attaque d\'abord');
  assert.deepEqual([...a.R.sit.portraits].sort(), ['Lotte Kopecky', 'Marianne Vos']);
  const b = await play(['Kaja Rysz', 'Nina Berton', 'Mathieu van der Poel', 'Tadej Pogačar', 'Linda Zanetti'], 5);
  assert.deepEqual(noms(b.all).map((k) => k.map((x) => x.split('|')[1]).sort()), [['Mathieu van der Poel', 'Tadej Pogačar']]);
  assert.deepEqual(noms((await play(['Jean Inconnu', 'Anne Onyme'], 2)).all), []);
});

test('les coureurs par leur nom : une histoire dans un moment calme, une fois par course, et le palmarès seulement dans sa course', async () => {
  const { loadRiders, SCENES } = await imp('commentary-lines.js'), { Booth } = await imp('commentary-core.js'); await loadRiders();
  const hear = (race) => {
    let x = 7; const B = new Booth(() => (x = (x * 16807) % 2147483647) / 2147483647), sit = { run: true, big: true, field: 20, front: 1, duel: 1, gap: 90, grade: 0, left: 50000, race, portraits: ['Lotte Kopecky'] }, out = [];
    for (let t = 0; t < 3000; t++) { const q = B.next(t, false, sit, {}); if (q && SCENES['coureur|Lotte Kopecky'].includes(q.lines)) out.push(q.lines); }
    return out;
  };
  const r = hear('rvv'), o = hear(''); assert.equal(r.length, 1); assert.deepEqual(r[0].races, ['rvv']); assert.equal(o.length, 1); assert.equal(o[0].races, undefined);
});

test('les coureurs par leur nom : le vainqueur est nommé, tout de suite s\'il est seul, après la ligne au sprint, après la photo si elle décide', async () => {
  const { loadRiders } = await imp('commentary-lines.js'), known = await loadRiders();
  const end = async (gap, who = 'Jonas Vingegaard') => {
    const c = await course({ at: FIN - 4000, t: 5000, road: { known } }); c.riders[0].who = who; if (gap > 3) c.riders[0].s += 10 * gap; c.step(20);
    c.step(500, (o) => { let p = o.riders.filter((r) => r.fin).length; for (const r of o.riders) if (!r.fin && r.s >= FIN) { r.fin = true; r.pl = ++p; r.ft = p === 1 ? o.t : c.riders[0].ft + gap; r.v = 0; } });
    return c.all.filter((e) => ['arrivee', 'nom', 'photo'].includes(e.type)).map((e) => [e.type, ...e.keys]);
  };
  const V = 'coureur.victoire|Jonas Vingegaard', solo = await end(40), sprint = await end(0.3), photo = await end(0.01);
  assert.equal(solo[0][1], V); assert.ok(!solo.some((e) => e[0] === 'nom'));
  assert.equal(sprint[0][1], 'arrivee.sprint'); assert.ok(sprint.some((e) => e[0] === 'nom' && e[1] === V));
  assert.deepEqual(photo.find((e) => e[0] === 'photo'), ['photo', 'arrivee.photo', V]); assert.ok(!photo.some((e) => e[0] === 'nom'));
  assert.equal((await end(40, 'Jean Inconnu'))[0][1], 'arrivee.seul');
});

test('entraînement : chaque objectif, chaque épisode et chaque zone a ses encouragements, dits par les deux voix, sans chiffre ni accord au masculin', async () => {
  const { PYR: P } = require('./helpers.js'), S = new Map(); for (const f of ['engine/seance.js', 'jeu/scenario.js']) require(path.join(__dirname, '..', 'Commun', 'js', f));
  for (const l of fs.readFileSync(path.join(MONDE, 'commentaires', 'entrainement.md'), 'utf8').split('\n')) {
    if (l.startsWith('## ')) { const k = l.slice(3).trim(); assert.ok(!S.has(k), k); S.set(k, []); } else if (S.size && l && !l.startsWith('#')) { assert.match(l, /^- [DE]!? (\{n:\w+\}|[A-ZÀÇÉÈÊÎÔ]).*[.!?]$/, l); S.get([...S.keys()].at(-1)).push(l); }
  }
  for (const [k, L] of S) {
    for (const v of 'DE') assert.ok(L.some((l) => l[2] === v), `${k} : voix ${v}`);
    for (const l of L) { assert.doesNotMatch(l, /\d/, l); assert.doesNotMatch(l, /\btu (es|as été) (\w+ )?(prêt|seul|fort|parti|arrivé|allé|resté|revenu|fatigué)s?\b/i, l); }
  }
  for (const g of Object.keys(P.seance.GOALS)) assert.ok(S.has('debut.' + g), g);
  for (const e of Object.keys(P.scenario.EPISODES)) if (!['depart', 'recup', 'retour'].includes(e)) assert.ok(S.has('episode.' + e), e);
});

test('le savant : sur Montpellier – mont Ventoux, une dizaine d\'histoires, chacune une fois, chacune chez elle, et rien dans le final ; rien au Groenland', async () => {
  const { loadCulture, SCENES } = await imp('commentary-lines.js'), { Booth, RaceReader } = await imp('commentary-core.js'), { spotsOn } = await imp('commentary-course.js'), { frameOf } = await imp('commentary-places.js'), pts = etape16();
  assert.deepEqual(await loadCulture([70, -45, 71, -44]), []);
  const L = await loadCulture(frameOf(pts)), end = 170862, spots = spotsOn({ pts, length: end, toS: (d) => d }, L); assert.ok(spots.length >= 10);
  for (const k of [1, 10]) {
    let x = 11, t = 0, busy = 0; const B = new Booth(() => (x = (x * 16807) % 2147483647) / 2147483647), R = new RaceReader(), told = [];
    const riders = Array.from({ length: 20 }, (_, i) => ({ id: 'r' + i, s: 40 - i * 2, v: 11, kind: 'bot' })), o = { t: 0, k, run: true, me: 'r5', end, s0: 0, riders, grade: 0, koms: [{ s0: 155160, s1: 170860, cat: 0 }], sprints: [], feeds: [], sectors: [], sky: 'soleil', wind: 2, race: 'tdf' };
    for (; riders[0].s < end - 2000; t++) {
      o.t += k; for (const r of riders) r.s += r.v * k;
      B.push(R.read(1, o), t); const sc = B.next(t, t < busy, R.sit, { spots }); if (!sc) continue;
      busy = t + sc.lines.reduce((a, l) => a + l.text.length / 15 + 0.3, 0);
      const say = sc.lines.find((l) => l.voice === 'savant'); if (!say) continue;
      const p = spots.find((q) => SCENES[q.key].some((ex) => ex[0].id === say.id) && riders[0].s >= q.s0 && riders[0].s <= q.s1); assert.ok(p, say.text); assert.ok(riders[0].s + (busy - t) * 11 * k <= p.s1 + 400 * k, 'fini avant de quitter le lieu : ' + say.text);
      assert.ok(R.sit.left > 10000); if (told.length) assert.ok(t - told.at(-1).t >= 75); told.push({ t, id: say.id });
    }
    assert.equal(new Set(told.map((q) => q.id)).size, told.length); assert.ok(told.length >= (k === 1 ? 10 : 8) && told.length <= 14, `×${k} : ${told.length}`);
  }
});

test('le savant : il se tait après une attaque, une attaque lui coupe la parole, et l\'histoire coupée peut être reprise', async () => {
  const { loadCulture } = await imp('commentary-lines.js'), { Booth } = await imp('commentary-core.js'); await loadCulture();
  const spots = [{ key: 'lieu.grave|Bédoin', region: false, grave: true, s0: 0, s1: 9000 }], sit = { run: true, big: true, field: 20, front: 0, gap: 0, grade: 0, left: 50000, lead: 1000, pace: 11, calm: 5 }, B = new Booth(() => 0.05);
  B.next(0, false, sit, { spots }); assert.equal(B.next(7, false, sit, { spots }), null, 'une attaque vient d\'avoir lieu');
  sit.calm = 60; const a = B.next(8, false, sit, { spots }); assert.equal(a.lines.length, 1); assert.equal(a.lines[0].voice, 'savant'); assert.equal(a.prio, 15);
  B.push([{ type: 'attaque', prio: 70, ttl: 20, keys: ['attaque.1'] }], 12); const b = B.next(12, true, sit, { spots }); assert.equal(b.cut, true); assert.notEqual(b.lines[0].voice, 'savant');
  B.list = []; B.last = 200; const c = B.next(210, false, sit, { spots }); assert.equal(c.lines[0].id, a.lines[0].id);
  B.next(230, false, sit, { spots }); B.last = 300; B.wait = 1e9; assert.equal(B.next(400, false, sit, { spots }), null, 'dite en entier : plus dans cette course');
  for (const no of [{ ending: true }, { top: true }, { pace: 2000 }]) { const D = new Booth(() => 0.5); D.next(0, false, sit, {}); D.wait = 1e9; assert.equal(D.next(50, false, { ...sit, ...no }, { spots }), null); }
});

test('commentaires : une course entière, à vitesse réelle et accélérée dix fois : les voix occupent moins de la moitié du temps', async () => {
  const { Booth } = await imp('commentary-core.js');
  for (const k of [1, 10]) {
    let x = 7; const c = await course(), B = new Booth(() => (x = (x * 16807) % 2147483647) / 2147483647); let busy = 0, said = 0, t = 0; c.o.k = k;
    for (; c.riders[0].s < FIN; t++) {
      c.o.t += k; c.riders.forEach((r, i) => { r.v = i < 3 ? (r.s < 10000 ? 10 : r.s < 50000 ? 10.5 : c.R.sit.gap > 0.5 ? 9.6 : 10) : 10; r.s += r.v * k; });
      B.push(c.R.read(1, c.o), t); const sc = B.next(t, t < busy, c.R.sit, {});
      if (sc) { const d = sc.lines.reduce((a, l) => a + l.text.length / 16 + 0.3, 0); said += sc.cut ? d - (busy - t) : d; busy = t + d; }
    }
    assert.ok(said / t > 0.08 && said / t < 0.5, `×${k} : ${(100 * said / t).toFixed(0)} %`);
  }
});

test('commentaires : une crevaison de l\'échappé, ou l\'arrivée des premiers, ne passe pas pour une jonction', async () => {
  const c = await course(); c.step(30); c.riders[0].s += 600; c.step(20);
  c.riders[0].st = true;
  assert.deepEqual(types(c.step(20)), ['arret']);
  const d = await course({ at: FIN - 4000, t: 9000 }); d.step(5); for (const r of d.riders.slice(0, 3)) r.s += 900; d.step(20);
  const l = d.step(400, (o) => { for (const r of o.riders) if (r.s >= FIN) r.fin = true; });
  assert.ok(!types(l).includes('repris'), types(l).join(' '));
  assert.deepEqual(types(l).filter((t) => ['flamme', 'final', 'arrivee', 'joueur'].includes(t)), ['flamme', 'final', 'arrivee', 'joueur']);
  assert.equal(l.find((e) => e.type === 'arrivee').keys[0], 'arrivee.sprint');
});

test('commentaires : le joueur vainqueur, deuxième, ou seul sur la route', async () => {
  const fin = (o) => { for (const r of o.riders) if (r.s >= FIN) r.fin = true; };
  const a = await course({ at: FIN - 1500, t: 9000 }); a.step(3); a.riders[5].s += 700; const l = a.step(300, fin);
  assert.deepEqual(l.find((e) => e.type === 'arrivee').keys, ['arrivee.seul', 'joueur.1']); assert.ok(!types(l).includes('joueur'));
  const b = await course({ at: FIN - 1500, t: 9000 }); b.step(3); b.riders[0].s += 800; b.riders[5].s += 700;
  assert.deepEqual(b.step(300, fin).find((e) => e.type === 'joueur').keys, ['joueur.2']);
  const s = await course({ field: 1 }); s.o.me = 'r0'; s.riders[0].s = 0;
  assert.deepEqual(s.step(1)[0].keys, ['depart.seul']);
  const m = s.step(10100, fin); assert.ok(m.every((e) => !/attaque|ecart|repris|cassure/.test(e.type))); assert.deepEqual(m.at(-1).keys, ['seul.fin']);
});

test('commentaires : cols, sprints, pavés et kilomètres au passage de la tête ; reprise et pause ne racontent pas le passé', async () => {
  const c = await course({ at: 1000, road: { koms: [{ s0: 3000, s1: 9000, cat: 1 }], sprints: [12000], sectors: [{ s0: 14000, title: 'SECTEUR PAVÉ' }] } });
  c.step(1500); const t = types(c.all);
  for (const x of ['col', 'approche', 'sommet', 'sprint', 'paves']) assert.ok(t.includes(x), x);
  assert.equal(c.all.find((e) => e.type === 'col').keys[0], 'col.pied.1');
  // saut dans le temps : six cols de plus, une échappée déjà partie, rien n'est annoncé
  c.o.t += 3000; for (const r of c.riders) r.s += 30000; c.riders[0].s += 2000;
  assert.deepEqual(types(c.step(10)), []);
  c.o.run = false; for (const r of c.riders) r.v = 0; assert.deepEqual(types(c.step(10)), []);
});

test('commentaires : la cabine ne coupe la parole que pour l\'important, oublie ce qui n\'est plus vrai, et ne se répète pas', async () => {
  await imp('commentary-lines.js'); const { Booth } = await imp('commentary-core.js'); let x = 7; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const B = new Booth(rnd), sit = { run: true, big: true, field: 20, front: 0, gap: 0, grade: 0, left: 50000 }, place = {};
  B.push([{ type: 'attaque', prio: 70, ttl: 20, keys: ['attaque.3', 'attaque.loin'], ok: (s) => s.front > 0 }], 0);
  assert.equal(B.next(0.1, false, sit, place), null, 'l\'échappée n\'existe déjà plus');
  sit.front = 3; B.push([{ type: 'attaque', prio: 70, ttl: 20, keys: ['attaque.3', 'attaque.loin'], ok: (s) => s.front > 0 }], 1);
  const s = B.next(1, false, sit, place); assert.equal(s.lines.length, 2); assert.notEqual(s.lines[0].voice, s.lines[1].voice);
  B.push([{ type: 'km', prio: 36, ttl: 15, keys: ['km.50'] }], 2); assert.equal(B.next(2, true, sit, place), null);
  B.push([{ type: 'arrivee', prio: 100, ttl: 20, keys: ['arrivee.seul'] }], 3); assert.equal(B.next(3, true, sit, place).cut, true);
  assert.equal(B.next(300, false, sit, place), null, 'après l\'arrivée, plus de remplissage');
  B.over = false; const seen = [];
  for (let t = 400; t < 1200; t += 0.5) { const q = B.next(t, false, sit, place); if (q) seen.push(q.lines[0].id); }
  assert.ok(seen.length > 5 && seen.length < 55); assert.equal(new Set(seen).size, seen.length, 'aucune phrase d\'ambiance deux fois en un quart d\'heure');
});

test('commentaires : six voix, toutes les clés existent, et chaque réplique a son enregistrement (sinon : tools/voix.py)', async () => {
  const { SCENES, allLines, valuesOf, loadCulture, loadRiders, loadCoach } = await imp('commentary-lines.js'); await loadCulture(); await loadRiders(); await loadCoach(); const L = allLines(), dir = path.join(MONDE, 'sons', 'voix');
  assert.deepEqual([...new Set(L.map((l) => l.voice))].sort(), ['consultante', 'directeur', 'equipiere', 'meneur', 'moto', 'savant']);
  const voix = fs.readdirSync(dir).filter((f) => f.endsWith('.mp3'));
  assert.deepEqual(voix.sort(), L.map((l) => l.id + '.mp3').sort());
  for (const f of voix) assert.ok(fs.statSync(path.join(dir, f)).size > 3000, f);
  // clés écrites en toutes lettres dans le lecteur de course
  const src = ['commentary-core.js', 'commentary-course.js', 'commentary-piste.js'].map((f) => fs.readFileSync(path.join(MONDE, 'js', f), 'utf8')).join('\n');
  for (const [, k] of src.matchAll(/'((?:depart|attaque|ecart|repris|seul|cassure|col|sprint|ravito|paves|gravier|mi|km|flamme|final|arrivee|joueur|calme|arret|chute|pente|film|piste|vent|eclaircie|annonce|programme|montee|descente|secteur|reste)(?:\.[a-z0-9]+)*)'/g)) assert.ok(SCENES[k] || valuesOf(k).length || /^(attaque|km|sprint|col|chute|arrivee|joueur|ecart|final|secteur|programme|montee|descente|piste\.(omnium|regle|tours|cloche|pays|reste|calme|joueur))$/.test(k), k);
  for (const w of ['fin', 'col', 'loin', 'milieu']) assert.ok(SCENES['attaque.' + w]);
  assert.ok(valuesOf('ecart.plus').length > 10); assert.deepEqual(valuesOf('ecart.plus'), valuesOf('ecart.moins')); assert.ok(valuesOf('km').length > 8);
  for (const q of ['longue', 'reguliere', 'irreguliere', 'mur', 'finit.raide', 'commence.raide', 'roulante', 'pavee', 'mi']) assert.ok(SCENES['montee.' + q], q);
  for (const q of ['technique', 'rapide', 'raide']) assert.ok(SCENES['descente.' + q], q);
  for (const s of ['pluie', 'orage', 'neige']) assert.ok(SCENES[s]);
});

test('commentaires : textes lus dans commentaires/*.md — nombres en toutes lettres, tableaux de lieux, récits rattachés à un lieu', async () => {
  const L = await imp('commentary-lines.js'), say = (k) => (L.SCENES[k] || []).map((e) => e[0].text).join(' / ');
  assert.deepEqual([0, 21, 71, 80, 81, 92, 200, 201, 1000, 1994].map(L.words), ['zéro', 'vingt et un', 'soixante et onze', 'quatre-vingts', 'quatre-vingt-un', 'quatre-vingt-douze', 'deux cents', 'deux cent un', 'mille', 'mille neuf cent quatre-vingt-quatorze']);
  assert.match(say('ecart.moins.60'), /plus qu'une minute/); assert.match(say('ecart.plus.90'), /une minute trente/); assert.match(say('longueur.13000'), /[Tt]reize kilomètres/);
  assert.match(say('pente.moyenne.7.5'), /sept virgule cinq pour cent/i); assert.match(say('denivele.1100'), /mille cent mètres/);
  for (const r of L.allLines()) { assert.doesNotMatch(r.text, /[{}\d]|\bque une?\b|\bde une?\b/, r.text); assert.match(r.text, /[.!?…]$/, r.text); }
  const names = new Set(L.PLACES.map((p) => p.name));
  for (const k of Object.keys(L.SCENES)) if (k.startsWith('recit|')) assert.ok(names.has(k.slice(6)), 'récit sans lieu : ' + k);
  for (const n of ['la trouée d\'Arenberg', 'le Carrefour de l\'Arbre', 'Mons-en-Pévèle', 'le Vieux Quaremont', 'le Koppenberg', 'le mur de Grammont', 'le mur de Huy', 'le Poggio', 'le col du Tourmalet', 'le mont Ventoux', 'l\'Alpe d\'Huez', 'le passo Giau', 'l\'Angliru', 'Monte Sante Marie']) assert.ok(names.has(n), n);
  for (const p of L.PLACES) { assert.ok(p.len >= 200 && p.len < 45000 && [...p.a, ...p.b].every(Number.isFinite), p.name); assert.ok(L.SCENES['annonce|' + p.name], p.name); if (p.avg) assert.ok(p.avg < 20 && (!p.max || p.max >= p.avg), p.name); }
  // ajouter une ligne suffit : section, échange à deux voix, tableau
  assert.deepEqual(L.sections('# t\n## a.b\ntexte libre\n- M! Un !\n  C Deux.\n- R Trois.'), [['a.b', [['M! Un !', 'C Deux.'], ['R Trois.']]]]);
});

test('commentaires : une anecdote sur une course ne se raconte que pendant cette course', async () => {
  const L = await imp('commentary-lines.js'), { Booth, RaceReader } = await imp('commentary-core.js'), C = await imp('commentary-course.js'), text = (ex) => ex.map((r) => r.text).join(' ');
  assert.deepEqual(L.sections('## a\n- [tdf giro] M Un.\n  C Deux.\n- C Trois.')[0][1].map((ex) => [[...ex], ex.races]), [[['M Un.', 'C Deux.'], ['tdf', 'giro']], [['C Trois.'], undefined]]);
  // chaque marque est une épreuve du calendrier ; une phrase qui nomme une course, ou un épisode de son histoire, en porte une
  require('../Commun/donnees/world-tour/index.js');
  const ids = new Set(Object.values(globalThis.PYR.wtIndex.saisons).flat().map((r) => r.id)), all = Object.values(L.SCENES).flat();
  for (const ex of all) {
    for (const r of ex.races || []) assert.ok(ids.has(r), 'épreuve inconnue : ' + r);
    if (/\b(le|du|au|son) Tour\b|Tour d[e']|Giro\b|Vuelta|maillots? (jaune|rose|vert|à pois)|Roubaix, le vainqueur|enfer du Nord|San Remo|Liège|dix-neuf cent/.test(text(ex))) assert.ok(ex.races, 'à quelle course cette phrase est-elle réservée ? ' + text(ex));
  }
  // une heure de calme : le maillot jaune au Tour seulement, et jamais l'anecdote d'une autre course
  const hear = (race) => {
    let x = 11; const B = new Booth(() => (x = (x * 16807) % 2147483647) / 2147483647), sit = { run: true, big: true, field: 20, front: 0, gap: 0, grade: 0, left: 50000, race }, said = new Set();
    for (let t = 0; t < 40000; t += 1) { const q = B.next(t, false, sit, { quiet: ['calme.savoir', 'recit|le col du Tourmalet'] }); if (q) said.add(q.lines[0].id); }
    return all.filter((ex) => said.has(ex[0].id));
  };
  const jaune = (l) => l.some((ex) => /maillot jaune/.test(text(ex)));
  assert.ok(jaune(hear('tdf')));
  for (const race of ['pr', 'giro', '', undefined]) { const l = hear(race); assert.ok(l.length > 10); assert.ok(!jaune(l), String(race)); for (const ex of l) assert.ok(!ex.races || ex.races.includes(race), race + ' : ' + text(ex)); }
  // le lecteur transmet l'épreuve ; un lieu dont le seul récit est réservé à une autre course garde un avis sur la montée
  const c = await course({ road: { race: 'giro' } }); c.step(2); assert.equal(c.R.sit.race, 'giro'); assert.ok(RaceReader);
  const p = L.PLACES.find((q) => q.name === 'le ballon d\'Alsace'), x = C.roadbook({ pts: track(p), length: 0, toS: (d) => d, koms: [], sectors: [] }).items[0];
  assert.ok(C.enter(x, true, 'meneur', 'tdf').includes('recit|' + p.name)); const K = C.enter(x, true, 'meneur', 'dauph'); assert.ok(!K.includes('recit|' + p.name)); assert.ok(K.some((k) => /^col\..*avis$/.test(k)), K.join(' '));
});

test('commentaires : l\'épreuve disputée est celle du monde affiché', async () => {
  const { Commentary } = await imp('commentary.js'), { T } = stage(Commentary), W = { opts: { epreuve: 'pr' }, points: {}, pyrLen: 1000, toS: (d) => d, sectors: [], atmo: { state: 'soleil', wind: { length: () => 0 } }, path: { sample: () => ({ grade: 0 }) } };
  const app = { world: W, driver: { list: [], t: 0 } }, scape = { ctxt: { village: 0 }, crowd: { x: 0 } };
  assert.equal(T._read(app, scape).race, 'pr'); W.opts = {}; assert.equal(T._read(app, scape).race, '');
});

/** Tracé de théâtre : 5 km de plat vers le nord, la montée du lieu (tout droit), puis `after` m ; back : dans l'autre sens. */
function track(p, after = 5000, back = false) {
  const M = 1 / 111195, mid = Math.cos(p.a[0] * Math.PI / 180), d = Math.hypot(p.b[0] - p.a[0], (p.b[1] - p.a[1]) * mid) / M, u = [(p.b[0] - p.a[0]) / d, (p.b[1] - p.a[1]) / d], k = p.len / d, out = [], up = p.len * (p.avg || 0) / 100;
  // le chemin réel est plus long que la ligne droite : zigzags de 40 m
  const at = (x, side) => ({ lat: p.a[0] + u[0] * x - u[1] * mid * side, lon: p.a[1] + u[1] * x + u[0] / mid * side }), z = 20 * Math.sqrt(Math.max(0, k * k - 1));
  for (let x = -5000; x < 0; x += 20) out.push({ ...at(x, 0), ele: 200 });
  for (let x = 0, i = 0; x < d; x += 20, i++) out.push({ ...at(x, i % 2 ? z : 0), ele: 200 + up * x / d });
  for (let x = 0; x <= after; x += 20) out.push({ ...at(d + x, 0), ele: 200 + up - (up ? Math.min(up, x * 0.06) : 0) });
  return back ? out.reverse() : out;
}

test('commentaires : une montée connue est reconnue dans son sens, décrite avec ses chiffres, et remplace le grand prix de la montagne', async () => {
  const { PLACES, SCENES } = await imp('commentary-lines.js'), C = await imp('commentary-course.js'), p = PLACES.find((q) => q.name === 'l\'Alpe d\'Huez'), pts = track(p);
  const B = C.roadbook({ pts, length: 0, toS: (d) => d, koms: [{ s0: 5200, s1: 5000 + p.len - 100, cat: 0 }], sectors: [] }), x = B.items[0];
  assert.equal(B.items.length, 1); assert.equal(x.name, 'l\'Alpe d\'Huez'); assert.equal(x.cat, 0); assert.ok(Math.abs(x.s0 - 5000) < 400, x.s0); assert.ok(x.down);
  const texts = C.announce(x, 3000, 'meneur').map((k) => SCENES[k.split('@')[0]][0][0].text).join(' ');
  assert.match(texts, /l'Alpe d'Huez/); assert.match(texts, /kilomètres/); assert.match(texts, /pour cent/); assert.match(texts, /mille .*mètres/);
  assert.equal(C.findPlaces(C.profile(track(p, 5000, true))).filter((f) => f.place === p).length, 0, 'descendue, elle n\'est pas une montée');
  const top = C.roadbook({ pts: track(p, 0), length: 0, toS: (d) => d, koms: [], sectors: [] }).items[0]; assert.ok(top.finish); assert.ok(C.announce(top, 3000, 'meneur').includes('annonce.arrivee'));
});

test('commentaires : un secteur pavé est nommé, avec ses étoiles et sa longueur ; un secteur inconnu est décrit sans nom', async () => {
  const { PLACES } = await imp('commentary-lines.js'), C = await imp('commentary-course.js'), p = PLACES.find((q) => q.name === 'la trouée d\'Arenberg');
  const B = C.roadbook({ pts: track(p), length: 0, toS: (d) => d, koms: [], sectors: [{ s0: 1000, s1: 2200, title: 'SECTEUR PAVÉ' }, { s0: 5000, s1: 5000 + p.len, title: 'SECTEUR PAVÉ' }] }), [a, b] = B.items;
  assert.equal(a.name, null); assert.deepEqual(C.announce(a, 1000, 'meneur'), ['annonce.paves', 'secteur.longueur.1200']);
  assert.equal(b.name, p.name); assert.equal(b.stars, 5); const K = C.announce(b, 2000, 'meneur');
  for (const k of ['annonce|' + p.name, 'secteur.longueur.2300', 'secteur.etoiles.5', 'annonce.cle']) assert.ok(K.includes(k), k);
  assert.ok(C.enter(b, true, 'meneur').includes('recit|' + p.name));
});

test('commentaires : profil d\'une montée — régulière, irrégulière, mur, fin raide — et relief manquant', async () => {
  const C = await imp('commentary-course.js'), road = (g) => { const pts = []; let e = 100; for (let i = 0; i <= g.length * 10; i++) { pts.push({ lat: 45 + i * 50 / 111195, lon: 6, ele: e }); e += (g[Math.min(g.length - 1, Math.floor(i / 10))] || 0) / 2; } const P = C.profile(pts); return C.measure(P, 0, P.n - 1); };
  assert.equal(road([7, 7, 7, 7, 7, 7, 7, 7, 7, 7]).shape, 'reguliere'); assert.equal(road([3, 3, 11, 11, 3, 3, 11, 11, 3, 3, 11, 11, 3, 3, 11, 11, 4, 4]).shape, 'irreguliere'); assert.equal(road([12, 12]).shape, 'mur');
  assert.equal(road([4, 4, 4, 4, 9, 9, 10]).shape, 'finit.raide'); assert.equal(road([10, 9, 9, 4, 4, 4, 4]).shape, 'commence.raide'); assert.ok(Math.abs(road([7, 7, 7, 7, 7, 7, 7, 7]).avg - 7) < 0.3);
  const flat = [0, 1, 2, 3].map((i) => ({ lat: 45 + i * 0.05, lon: 6, ele: null })), B = C.roadbook({ pts: flat, length: 0, toS: (d) => d, koms: [{ s0: 2000, s1: 5000, cat: 3 }], sectors: [] });
  assert.equal(B.items.length, 1); assert.ok(C.announce(B.items[0], 1000, 'meneur').every((k) => !/pente|denivele/.test(k)));
});

test('commentaires : la montée est annoncée avant le pied, abordée, puis quittée au sommet ; une attaque coupe la description', async () => {
  const { PLACES } = await imp('commentary-lines.js'), C = await imp('commentary-course.js'), { Booth } = await imp('commentary-core.js'), p = PLACES.find((q) => q.name === 'l\'Alpe d\'Huez');
  const book = C.roadbook({ pts: track(p, 9000), length: 0, toS: (d) => d, koms: [], sectors: [] }), x = book.items[0], c = await course({ at: 100, road: { book } });
  const seen = []; c.step(Math.ceil((x.s1 + 300) / 10), (o) => { seen.lead = o.riders[0].s; }); for (const e of c.all) seen.push(e.type);
  const i = (t) => seen.indexOf(t); assert.equal(seen.filter((t) => t === 'annonce').length, 1); assert.ok(i('programme') < i('annonce') && i('annonce') < i('col') && i('col') < i('sommet'), seen.join(' '));
  assert.ok(!seen.includes('paves')); const ann = c.all.find((e) => e.type === 'annonce'); assert.ok(ann.long); assert.equal(ann.ok({ lead: x.s0 + 10 }), false);
  const B = new Booth(() => 0.5), sit = { run: true, big: true, field: 20, front: 3, gap: 0, grade: 0, left: 50000, lead: x.s0 - 2900 };
  B.next(0, false, sit, {}); B.push([ann], 0); const s = B.next(2, false, sit, {}); assert.ok(s.lines.length >= 5, 'la description va jusqu\'au bout');
  B.push([{ type: 'attaque', prio: 70, ttl: 20, keys: ['attaque.3'] }], 3); assert.equal(B.next(3, true, sit, {}).cut, true);
});

test('sons enregistrés : tous les fichiers sont là et crédités ; plus aucun bruit de respiration', async () => {
  const { FILES } = await imp('audio-files.js'), dir = path.join(MONDE, 'sons'), cr = fs.readFileSync(path.join(dir, 'CREDITS.md'), 'utf8');
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort(), FILES.map((f) => f + '.mp3').sort());
  for (const f of FILES) assert.ok(cr.includes('`' + f + '`'), f);
  for (const f of ['sound.js', 'audio-bank.js', 'audio-scape.js', 'feel.js']) assert.doesNotMatch(fs.readFileSync(path.join(MONDE, 'js', f), 'utf8'), /breath|respiration/i, f);
});

/** Contexte audio de théâtre : l'horloge avance à la main, les fichiers arrivent quand on le décide. */
function stage(Commentary) {
  const ctx = { currentTime: 10, createGain: () => ({ gain: { value: 1 }, connect() {} }), createBufferSource: () => { const s = { connect() {}, start(t) { s.at = t; }, stop(t) { s.end = t; } }; return s; } };
  const T = new Commentary({ ctx, bus: { voix: {} } }), wait = [];
  T._load = () => new Promise((ok) => wait.push(ok));
  return { ctx, T, arrive: async () => { wait.splice(0).forEach((ok) => ok({ duration: 2 })); await new Promise((r) => setTimeout(r)); } };
}
const scene = (cut) => ({ lines: [{ id: 'a' }], cut });

test('commentaires : l\'ambiance ne baisse que lorsqu\'une voix se fait entendre, pas pendant le chargement', async () => {
  const { Commentary } = await imp('commentary.js'), { ctx, T, arrive } = stage(Commentary);
  T._say(scene(false)); assert.equal(T.speaking, false); assert.equal(T.busy, true, 'rien d\'autre n\'est choisi en attendant');
  ctx.currentTime += 3; assert.equal(T.speaking, false); await arrive();
  assert.equal(T.speaking, true); ctx.currentTime += 5; assert.equal(T.speaking, false); assert.equal(T.busy, false);
});

test('voix de l\'entraînement : dans la vue, chaque consigne est dite une fois ; l\'urgente coupe, l\'autre attend, la périmée est oubliée, et la case les fait taire', async () => {
  const { Commentary } = await imp('commentary.js'), { loadCoach, SCENES } = await imp('commentary-lines.js'); await loadCoach();
  const { ctx, T, arrive } = stage(Commentary), said = []; const say = T._say.bind(T); T._say = (sc) => { said.push(sc.lines.map((l) => l.id)); return say(sc); };
  T.coach({ n: 0, keys: [], prio: 0, a: 0 }, true); assert.equal(said.length, 0);
  const A = { n: 1, keys: ['seance.debut', 'seance.debut.pma'], prio: 80, a: 0 }; T.coach(A, true); await arrive(); T.coach(A, true); ctx.currentTime += 1;
  assert.equal(said.length, 1); assert.equal(said[0].length, 2, 'deux phrases à la suite, même de la même voix'); assert.ok(SCENES['seance.debut'].some((ex) => ex[0].id === said[0][0]));
  T.coach({ n: 2, keys: ['seance.milieu'], prio: 51, a: 1 }, true); assert.equal(said.length, 1, 'attend la fin de la phrase');
  T.coach({ n: 3, keys: [['seance.effort.pma', 'seance.episode.trou']], prio: 64, a: 0 }, true); assert.equal(said.length, 2, 'un nouvel effort n\'attend pas'); await arrive(); ctx.currentTime += 10;
  T.coach({ n: 4, keys: ['seance.milieu'], prio: 51, a: 8 }, true); T.coach({ n: 5, keys: ['seance.milieu'], prio: 51, a: 0 }, false); assert.equal(said.length, 2);
  T.coach({ n: 5, keys: ['seance.milieu'], prio: 51, a: 1 }, true); assert.equal(said.length, 3);
});

test('commentaires : une voix coupée parle jusqu\'à ce que la suivante soit prête ; une phrase arrivée trop tard est oubliée', async () => {
  const { Commentary } = await imp('commentary.js'), { ctx, T, arrive } = stage(Commentary);
  T._say(scene(false)); await arrive(); const first = T.playing[0];
  T._say(scene(true)); assert.equal(first.end, undefined); assert.equal(T.speaking, true); await arrive(); assert.ok(first.end > 0); assert.equal(T.playing.length, 1);
  ctx.currentTime += 10; T._say(scene(false)); ctx.currentTime += 9; await arrive(); assert.equal(T.speaking, false); assert.equal(T.busy, false);
});

test('commentaires d\'une course de femmes : chaque réplique qui parle des coureurs a sa version au féminin, dite par la même voix', async () => {
  const { SCENES, FEMININE } = await imp('commentary-lines.js'), said = Object.values(SCENES).flat(2), byId = new Map(said.map((r) => [r.id, r]));
  assert.ok(FEMININE.size > 300);
  for (const [id, r] of FEMININE) { const o = byId.get(id); assert.ok(o, 'réplique ordinaire absente : ' + r.text); assert.equal(r.voice, o.voice, r.text); assert.notEqual(r.text, o.text); assert.doesNotMatch(r.text, /\b(coureurs?|équipiers?|sprinteurs|grimpeurs|hommes de tête)\b/i, r.text); }
  // restent au masculin : l'histoire de la course et ses champions
  const free = /19|dix-neuf cent|Une coureuse ou un coureur|Tom Simpson|en passant/;
  // (ce que l'on raconte d'un coureur, commentaires/coureurs.md, est déjà écrit pour lui ou pour elle)
  const own = new Set(Object.keys(SCENES).filter((k) => k.startsWith('coureur')).flatMap((k) => SCENES[k]).flat());
  for (const r of said) if (!own.has(r) && /\b(coureurs?|équipiers?|sprinteurs|grimpeurs|hommes de tête)\b/i.test(r.text) && !free.test(r.text)) assert.ok(FEMININE.has(r.id), 'sans version au féminin (commentaires/feminin.md) : ' + r.text);
});

test('commentaires de la victoire : la photo, l\'écart, la roue arrière, l\'équipe sur le podium ou la déception — une seule fois', async () => {
  const run = async (gaps, more = {}, roue = false) => {
    const c = await course({ at: FIN - 1500, t: 9000 }); c.o.roue = roue; c.step(3); c.riders.slice(0, 3).forEach((r, i) => { r.s = FIN - 400 - gaps[i] * 10; Object.assign(r, more[i]); });
    const l = c.step(260, (o) => { let n = o.riders.filter((r) => r.fin).length; for (const r of o.riders.slice().sort((a, b) => b.s - a.s)) if (!r.fin && r.s >= FIN) { r.fin = true; r.ft = o.t - (r.s - FIN) / r.v; r.pl = ++n; } });
    return l.filter((e) => ['photo', 'marge', 'fete', 'podium'].includes(e.type)).flatMap((e) => e.keys);
  };
  assert.deepEqual(await run([0, 0.02, 0.5]), ['arrivee.photo', 'arrivee.decu']);
  assert.deepEqual(await run([0, 30.2, 31], { 1: { ally: true } }, true), ['arrivee.roue', 'arrivee.ecart.30', 'arrivee.equipe']);
  assert.deepEqual(await run([0, 3, 4]), ['arrivee.ecart.3', 'arrivee.decu']);
  // le joueur passe la ligne pendant que l'on parle du vainqueur : la photo est dite quand même, après lui
  const { Booth } = await imp('commentary-core.js'), B = new Booth(() => 0.5), sit = { run: true, field: 20 }, ev = (type, prio, key) => ({ type, prio, ttl: 20, keys: [key] });
  B.push([ev('km', 62, 'km.2'), ev('arrivee', 100, 'arrivee.sprint')], 0); B.next(0, false, sit, {}); assert.equal(B.list.length, 0);
  B.push([ev('photo', 92, 'arrivee.photo'), ev('joueur', 98, 'joueur.fin')], 1); assert.equal(B.next(4, false, sit, {}).prio, 98); assert.equal(B.next(9, false, sit, {}).prio, 92);
  // reprise d'une course déjà gagnée (après le film) : rien n'est redit
  const c = await course({ at: FIN - 20, t: 9000 }); c.riders.slice(0, 3).forEach((r, i) => { r.fin = true; r.pl = i + 1; r.ft = 8990 + i * 0.01; }); assert.ok(!types(c.step(8)).some((t) => /photo|podium|fete|marge/.test(t)));
});

test('commentaires du film de l\'arrivée : une phrase par plan, chacune à sa place, sans se couper', async () => {
  const { Commentary } = await imp('commentary.js'), { filmKey } = await imp('commentary-core.js'), { SCENES } = await imp('commentary-lines.js'), { CELEBRATIONS, isWheelie } = await imp('celebrations.js');
  assert.equal(filmKey({ first: true, shot: 'photo' }), 'film.debut'); assert.equal(filmKey({ shot: 'line', alone: true }), 'film.seul'); assert.equal(filmKey({ shot: 'line' }), 'film.lance'); assert.equal(filmKey({ shot: 'line', slow: true }), 'film.ralenti');
  assert.equal(filmKey({ shot: 'photo', slow: true }), 'film.photo'); assert.equal(filmKey({ shot: 'face' }), 'film.geste'); assert.equal(filmKey({ shot: 'face', roue: true }), 'film.roue');
  const { ctx, T, arrive } = stage(Commentary), roue = CELEBRATIONS.findIndex((c, i) => isWheelie(i)), D = { film: { shot: 'line', slow: false }, list: [{ sex: 'f' }, { sex: 'f' }], fr: { cel: roue } }, said = [];
  T.texts = true; const tell = T._say; T._say = (sc) => { said.push(Object.keys(SCENES).find((k) => SCENES[k].some((ex) => ex[0].id === sc.lines[0].id)) + (sc.women ? ' f' : '')); return tell.call(T, sc); };
  for (let i = 0; i < 160; i++) { if (i === 60) D.film.slow = true; if (i === 90) { D.film.shot = 'photo'; D.film.slow = false; } if (i === 120) D.film.shot = 'face'; ctx.currentTime += 0.1; T.film(D); await arrive(); }
  assert.deepEqual(said, ['film.debut f', 'film.lance f', 'film.ralenti f', 'film.photo f', 'film.roue f']);
});

test('commentaires de la piste : chaque épreuve jouée en entier est racontée, du départ au vainqueur et à son pays', async () => {
  const { trackEvents, trackQuiet } = await imp('commentary-piste.js'), { SCENES } = await imp('commentary-lines.js'), { event, C, R } = require('./piste.js'); require('../Commun/js/jeu/piste-suivi.js');
  const Y = globalThis.PYR.pisteSuivi, me = { id: 'me', name: 'Moi', rider: { weight: 74, height: 178, age: 40, ftp: 250, sex: 'm', records: {} } };
  for (const ev of ['keirin', 'points', 'scratch', 'tempo', 'elimination']) for (const seed of [4, 31]) {
    const race = event(ev, seed, { me }).next(), mine = race.riders.find((r) => r.human), keys = [];
    race.onEvent = (e) => { const f = JSON.parse(JSON.stringify(Y.fact(race, e, mine))); for (const x of trackEvents(f)) { assert.ok(x.prio > 0 && x.ttl > 0); keys.push(...x.keys); } };
    for (let i = 0; i < 12000 && !race.over; i++) { Y.mark(race); C.step(race); }
    const has = (k) => keys.filter((x) => x.startsWith(k)).length, win = R.standing(race)[0];
    assert.equal(has('piste.depart'), 1, ev); assert.equal(has('piste.cloche.dernier'), 1, ev); assert.equal(has(win === mine ? 'piste.joueur.1' : 'piste.pays.' + win.nat), 1, `${ev} : ${win.nat} ${keys.join(' ')}`);
    assert.equal(has('piste.pays.') + has('piste.joueur.1'), 1, ev + ' : un seul vainqueur');
    if (ev === 'keirin') assert.equal(has('piste.derny'), 1); if (ev === 'points') { assert.ok(has('piste.cloche.sprint') >= 3); assert.equal(has('piste.compte'), 1); } if (ev === 'elimination') assert.ok(has('piste.reste.') >= 5 && has('piste.arrivee.elimination') === 1);
    assert.ok(trackQuiet(ev, 20).length === 4 && trackEvents({ what: 'presente', kind: ev, step: 2 })[0].keys.length === 2);
  }
  const list = globalThis.PYR.pistards.RIDERS; for (const r of list) assert.ok(SCENES['piste.pays.' + r.nat], 'pays sans phrase : ' + r.nat);
  // femmes : toutes les phrases où il est question du coureur du joueur changent
  assert.deepEqual(trackEvents({ what: 'arrivee', kind: 'scratch', rank: 1, mine: true, alone: true })[0].keys, ['piste.arrivee.seul', 'piste.joueur.1']);
});

test('commentaires de la piste : la cabine présente, donne le départ, meuble, puis se tait dans les derniers tours et reprend au vainqueur', async () => {
  const { TrackCommentary } = await imp('commentary-piste.js'), { SCENES } = await imp('commentary-lines.js'), { ctx, T, arrive } = stage(TrackCommentary); T.texts = true;
  const app = { driver: { timeK: 1, list: [{ sex: 'm' }], fr: { piste: { left: 20 } } } }, said = [], tell = T._say; T._say = (sc) => { said.push(Object.keys(SCENES).find((k) => SCENES[k].some((ex) => ex[0].id === sc.lines[0].id))); return tell.call(T, sc); };
  const go = async (sec) => { for (let i = 0; i < sec * 4; i++) { ctx.currentTime += 0.25; T.update(0.25, app); await arrive(); } };
  await go(1); assert.deepEqual(said, []); T.fact({ what: 'presente', kind: 'scratch' }); await go(6); T.fact({ what: 'depart', kind: 'scratch' }); await go(4); assert.deepEqual(said, ['piste.regle.scratch', 'piste.depart']);
  await go(120); const n = said.length; assert.ok(n >= 5 && n <= 9, said.join(' ')); assert.ok(said.slice(2).every((k) => k.startsWith('piste.calme.')));
  app.driver.fr.piste.left = 2; await go(60); assert.equal(said.length, n); T.fact({ what: 'arrivee', kind: 'scratch', rank: 1, nat: 'FRA' }); await go(3); assert.equal(said.at(-1), 'piste.arrivee.sprint');
});

test('cloche du vélodrome : franche, plus longue au dernier tour, et les commentateurs la laissent sonner', async () => {
  const { brass, peal, TrackSound } = await imp('velodrome-sound.js'), d = brass(24000), e = (a, b) => { let s = 0; for (let i = a * 24000 | 0; i < (b * 24000 | 0); i++) s += d[i] * d[i]; return Math.sqrt(s / ((b - a) * 24000)); };
  assert.ok(d.every(Number.isFinite) && Math.max(...d) <= 0.91); assert.ok(e(0, 0.1) > 0.15 && e(0.4, 0.5) > 0.05 && e(2, 2.1) < 0.02);
  assert.ok(peal(true).at(-1)[0] > 2.5 && peal(false).at(-1)[0] < 2 && peal(true).length > peal(false).length);
  // elle ne passe pas par l'ambiance, que l'on baisse
  const shots = [], S = Object.create(TrackSound.prototype); Object.assign(S, { on: true, bankReady: true, clap: {}, B: { brass: 1 }, ctx: { currentTime: 5 }, mx: { shot: (b, bus, o) => shots.push([bus, o.when]) } });
  S.event('cloche', 1); assert.equal(shots.length, 14); assert.ok(shots.every((x) => x[0] === 'voix')); assert.ok(S.bellT > 7.5);
  const { TrackCommentary } = await imp('commentary-piste.js'), { ctx, T, arrive } = stage(TrackCommentary); T.texts = true; let said = 0; const tell = T._say; T._say = (sc) => { said = ctx.currentTime; return tell.call(T, sc); };
  T.fact({ what: 'cloche', kind: 'points', why: 'sprint' }); const t0 = ctx.currentTime; for (let i = 0; i < 40; i++) { ctx.currentTime += 0.1; T.update(0.1, { driver: { timeK: 1, list: [] } }); await arrive(); }
  assert.ok(said - t0 >= 1.6 && said - t0 < 2.2, said - t0);
});
