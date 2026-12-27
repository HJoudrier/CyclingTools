/* author : Hugo Joudrier-Faure */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./helpers');
const P = globalThis.PYR.pros, Ph = globalThis.PYR.physio;

const byName = (n) => P.all().find((x) => x.name === n);

test('coureurs World Tour : identifiants uniques, équipes et types connus, valeurs bornées', () => {
  const all = P.all();
  assert.ok(all.length >= 200, 'un peloton complet');
  assert.equal(new Set(all.map((x) => x.id)).size, all.length);
  for (const it of all) {
    const r = it.data.rider, f = r.sex === 'f', in_ = (v, a, b) => v >= a && v <= b;
    assert.equal(r.sex, P.teamSex(it.pro.team), it.name + ' : sexe'); assert.equal(it.pro.sex, r.sex);
    assert.ok(P.TEAMS[it.pro.team], it.name + ' : équipe');
    assert.ok(P.TYPES[it.pro.type], it.name + ' : type');
    assert.ok(f ? in_(r.weight, 40, 76) && in_(r.height, 150, 186) : in_(r.weight, 55, 90) && in_(r.height, 160, 200), it.name + ' : morphologie');
    assert.ok(f ? in_(r.cp / r.weight, 4.2, 6.3) : in_(r.cp / r.weight, 4.8, 7.1), it.name + ' : PC en W/kg');
    assert.ok(f ? in_(r.pmax / r.weight, 10, 20.5) : in_(r.pmax / r.weight, 13, 26), it.name + ' : Pmax en W/kg');
    assert.ok(f ? in_(r.wPrime, 8, 25) : in_(r.wPrime, 12, 40), it.name + ' : W′');
    assert.ok(r.ftp < r.cp && r.ftp > 0.9 * r.cp, it.name + ' : FTP sous la PC');
    assert.ok(in_(r.physio.vo2max, f ? 56 : 65, f ? 80 : 92) && r.physio.fI >= 38 && r.physio.fI <= 75, it.name + ' : carte physiologique');
    let last = Infinity;
    for (const d of Object.keys(r.records).map(Number).sort((a, b) => a - b)) { assert.ok(r.records[d] <= last, it.name + ' : courbe décroissante à ' + d); last = r.records[d]; }
  }
});

test('coureurs World Tour : les types se distinguent (grimpeur W/kg, rouleur W/CdA, sprinteur Pmax)', () => {
  const kg = (n) => byName(n).pro.wkg, pm = (n) => byName(n).data.rider.pmax / byName(n).data.rider.weight;
  assert.ok(kg('Tadej Pogačar') > kg('Jonathan Milan') && kg('Jonas Vingegaard') > kg('Filippo Ganna'), 'les leaders et grimpeurs ont la meilleure PC par kilo');
  assert.ok(pm('Jonathan Milan') > pm('Jonas Vingegaard') && pm('Mathieu van der Poel') > pm('Sepp Kuss'), 'sprinteurs et coureurs de classiques : Pmax');
  assert.ok(byName('Filippo Ganna').data.rider.cp > byName('Jonas Vingegaard').data.rider.cp, 'le rouleur est plus puissant en valeur absolue');
  assert.ok(P.wattsPerCdA(byName('Filippo Ganna')) > P.wattsPerCdA(byName('Sepp Kuss')), 'bon rapport W/CdA pour le rouleur');
  assert.ok(kg('Tadej Pogačar') > kg('Marco Haller'), 'le niveau compte dans un même type');
});

test('coureuses du World Tour : seize équipes de 2025, types au féminin, et les rapports entre elles se tiennent', () => {
  const f = P.all('f'), m = P.all('m'); assert.equal(f.length + m.length, P.all().length); assert.ok(f.length >= 170, f.length + ' coureuses');
  assert.equal(new Set(f.map((x) => x.pro.team)).size, 16);
  for (const it of f) assert.ok(!m.some((x) => x.pro.team === it.pro.team), it.name);
  const kg = (n) => byName(n).pro.wkg, pm = (n) => byName(n).data.rider.pmax;
  assert.ok(kg('Demi Vollering') > kg('Lorena Wiebes') && pm('Lorena Wiebes') > pm('Demi Vollering'));
  assert.ok(kg('Demi Vollering') < kg('Tadej Pogačar') && kg('Demi Vollering') > 5.5);
  const said = f.map((x) => x.sub + ' ' + JSON.stringify(x.pro)).join(' '); assert.doesNotMatch(said, /Grimpeur\b|Puncheur\b|Sprinteur\b|Équipier\b/);
});

test('coureurs World Tour : un profil est exploitable par le moteur et retrouvé par son identifiant', () => {
  const it = P.find('pro:tadej-pogacar');
  assert.equal(it.name, 'Tadej Pogačar');
  assert.ok(P.has(it.id) && !P.has('pro:inconnu') && P.find('pro:inconnu') === null);
  const a = Ph.buildAthlete(it.data.rider);
  assert.equal(a.cp, it.data.rider.cp);
  assert.equal(a.cpSource, 'saisie');
  assert.ok(Math.abs(a.fit.cp - a.cp) / a.cp < 0.03, 'la PC saisie est cohérente avec la courbe');
  assert.ok(a.mmp(1200) > a.mmp(3600) && a.mmp(300) > a.mmp(1200));
  assert.deepEqual(P.build(P.RIDERS[0]), P.build(P.RIDERS[0]), 'profil déterministe');
});

test('coureurs virtuels du World Tour : vrais noms et profils, tirage fixé par la graine, course jusqu\'à l\'arrivée', () => {
  const { PYR, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js');
  const Race = PYR.race;
  const prof = makeProfile([{ len: 4000, grade: 0 }, { len: 3000, grade: 0.07 }, { len: 3000, grade: -0.06 }]);
  const draw = (level, seed) => {
    const { course } = setupFor(prof);
    const race = Race.create({ course, rules: {}, seed, gustSeed: 1, cps: [] });
    return Race.addBots(race, { n: 12, level, rider: Object.assign({}, DEFAULT_RIDER, { name: 'Moi' }), bike: DEFAULT_BIKE, v0: 0 });
  };
  const a = draw('worldtour', 5), b = draw('worldtour', 5), c = draw('worldtour', 6);
  assert.deepEqual(a.map((r) => r.name), b.map((r) => r.name), 'même graine, même peloton');
  assert.notDeepEqual(a.map((r) => r.name), c.map((r) => r.name), 'autre graine, autre tirage');
  assert.equal(new Set(a.map((r) => r.name)).size, 12);
  for (const r of a) assert.ok(P.has('pro:' + r.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')), r.name);
  const top = draw('worldtour-top', 5);
  assert.equal(top[0].name, 'Tadej Pogačar');
  const w = (r) => r.athlete.cp / byName(r.name).data.rider.weight;
  assert.ok(top.reduce((s, r) => s + w(r), 0) / 12 > a.reduce((s, r) => s + w(r), 0) / 12, 'les stars sont plus fortes que le tirage au hasard');
  const { course } = setupFor(prof);
  const race = Race.create({ course, rules: {}, seed: 5, gustSeed: 1, cps: [] });
  Race.addBots(race, { n: 6, level: 'worldtour', rider: DEFAULT_RIDER, bike: DEFAULT_BIKE, v0: 0 });
  let n = 0; while (race.riders.some((r) => !r.finished) && n++ < 20000) Race.step(race);
  assert.ok(race.riders.every((r) => r.finished), 'tous arrivent');
});

test('coureurs World Tour : la version modifiée enregistrée dans la bibliothèque remplace le profil d\'origine (et revient quand on la retire)', () => {
  const it = P.find('pro:primoz-roglic'), base = it.data.rider.cp;
  const mod = JSON.parse(JSON.stringify(it.data.rider)); mod.cp = base + 40;
  P.setOverrides([{ id: 'l1', name: 'Primož Roglič', savedAt: 9, data: { rider: mod } }, { id: 'l2', name: 'Quelqu\'un d\'autre', savedAt: 9, data: { rider: mod } }]);
  const o = P.find('pro:primoz-roglic');
  assert.equal(o.data.rider.cp, base + 40);
  assert.ok(o.edited && o.libId === 'l1' && o.pro.wkg > it.pro.wkg);
  assert.equal(P.idOfName('PRIMOZ ROGLIC'), 'pro:primoz-roglic');
  assert.equal(P.idOfName('Quelqu\'un d\'autre'), '');
  // les coureurs virtuels du World Tour prennent la version modifiée
  const { makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js');
  const { course } = setupFor(makeProfile([{ len: 3000, grade: 0 }]));
  const race = globalThis.PYR.race.create({ course, rules: {}, seed: 1, gustSeed: 1, cps: [] });
  const bots = globalThis.PYR.race.addBots(race, { n: 12, level: 'worldtour-top', rider: DEFAULT_RIDER, bike: DEFAULT_BIKE, v0: 0 });
  const roglic = bots.find((b) => b.name === 'Primož Roglič');
  if (roglic) assert.equal(Math.round(roglic.athlete.cp), base + 40);
  P.setOverrides([]);
  assert.equal(P.find('pro:primoz-roglic').data.rider.cp, base);
  assert.ok(!P.find('pro:primoz-roglic').edited);
});

test('peloton du World Tour : une coureuse court contre des femmes, un coureur contre des hommes', () => {
  const { PYR, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js'), Race = PYR.race;
  const prof = makeProfile([{ len: 4000, grade: 0 }, { len: 3000, grade: 0.05 }]);
  for (const sex of ['f', 'm']) for (const level of ['worldtour', 'worldtour-top']) {
    const race = Race.create({ course: setupFor(prof).course, rules: {}, seed: 3, gustSeed: 1, cps: [] });
    const bots = Race.addBots(race, { n: 20, level, rider: Object.assign({}, DEFAULT_RIDER, { name: 'Moi', sex }), bike: DEFAULT_BIKE, v0: 0 });
    assert.equal(bots.length, 20);
    for (const r of bots) { assert.equal(r.sex, sex, r.name); assert.equal(P.find(P.all().find((x) => x.name === r.name).id).data.rider.sex, sex, r.name); }
  }
});

test('peloton choisi : femmes, hommes ou mixte (autant des deux), quel que soit le coureur', () => {
  const { PYR, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js'), Race = PYR.race;
  const prof = makeProfile([{ len: 4000, grade: 0 }]);
  const draw = (field, level, n, rider) => Race.addBots(Race.create({ course: setupFor(prof).course, rules: { peloton: true, strategy: true }, seed: 3, gustSeed: 1, cps: [] }), { n, level, field, rider: Object.assign({}, DEFAULT_RIDER, { name: 'Moi' }, rider), bike: DEFAULT_BIKE, v0: 0 });
  const nb = (l, s) => l.filter((r) => r.sex === s).length;
  for (const level of ['worldtour', 'worldtour-top']) for (const sex of ['f', 'm']) {
    assert.equal(nb(draw('f', level, 30, { sex }), 'f'), 30); assert.equal(nb(draw('m', level, 30, { sex }), 'm'), 30);
    const x = draw('x', level, 30, { sex }); assert.equal(nb(x, 'f'), 15); assert.equal(nb(x, 'm'), 15);
  }
  assert.ok(draw('x', 'worldtour-top', 4).some((r) => r.name === 'Tadej Pogačar'), 'les meilleurs des deux');
  assert.equal(PYR.pros.fieldOf('', 'f'), 'f'); assert.equal(PYR.pros.fieldOf('x', 'f'), 'x'); assert.equal(PYR.pros.fieldOf('?', undefined), 'm');
});

test('grand départ en solo : des équipes entières de neuf, aux couleurs et aux tactiques d\'équipe ; un coureur du World Tour retrouve la sienne', () => {
  const { PYR, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js'), Race = PYR.race;
  const prof = makeProfile([{ len: 4000, grade: 0 }]);
  const start = (field, rider) => { const race = Race.create({ course: setupFor(prof).course, rules: { peloton: true, strategy: true }, seed: 3, gustSeed: 1, cps: [] });
    return { race, bots: Race.addBots(race, { n: 999, level: 'worldtour-teams', field, rider: Object.assign({}, DEFAULT_RIDER, rider), bike: DEFAULT_BIKE, v0: 0 }) }; };
  const count = (bots) => { const n = {}; for (const r of bots) n[r.teamId] = (n[r.teamId] || 0) + 1; return n; };
  for (const [field, teams, bots] of [['m', 20, 179], ['x', 20, 179], ['f', 16, 144]]) {
    const s = start(field, { name: 'Moi', sex: 'm' }), n = count(s.bots);
    assert.equal(s.bots.length, bots, field); assert.equal(Object.keys(n).length, teams, field); assert.equal(Object.values(n).filter((k) => k === 9).length, bots === 179 ? 19 : 16, field);
    assert.equal(new Set(s.bots.map((r) => r.name)).size, bots, 'personne deux fois');
    assert.equal(s.race.strat.teams.length, teams); assert.ok(s.bots.every((r) => r.strat && r.strat.team >= 0 && r.color === PYR.pros.TEAM_COLORS[r.teamId]));
    if (field === 'x') assert.equal(Object.keys(n).filter((t) => PYR.pros.teamSex(t) === 'f').length, 10);
  }
  const { bots } = start('', { name: 'Tadej Pogačar', sex: 'm' });
  assert.equal(bots.length, 179); assert.equal(count(bots).UAE, 8, 'huit équipiers : neuf avec lui'); assert.ok(bots.every((r) => r.name !== 'Tadej Pogačar'));
  assert.equal(Object.values(count(bots)).filter((k) => k === 9).length, 19);
});
