/* author : Hugo Joudrier-Faure */
/* Séances d'entraînement (engine/seance.js, seances-base.js) et plan (plan-entrainement.js) : charge, écriture et relecture des fichiers, cycles. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { PYR } = require('./helpers.js');
for (const f of ['seance.js', 'seances-base.js', 'plan-entrainement.js']) require(path.join(__dirname, '../Commun/js/engine', f));
const S = PYR.seance, B = PYR.seancesBase, P = PYR.planEntrainement;
const enc = (x) => (typeof x === 'string' ? new TextEncoder().encode(x) : x);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} ≠ ${b}`);

test('séance : une heure au seuil vaut 100 de charge', () => {
  const st = S.stats(S.normalize({ blocks: [{ k: 'steady', s: 3600, a: 1 }] }), 250);
  near(st.tss, 100, 0.01); near(st.IF, 1, 1e-6); near(st.kj, 900, 0.5); assert.equal(st.zones[3], 3600);
});

test('séance : valeurs hors bornes ramenées, blocs illisibles écartés', () => {
  const w = S.normalize({ name: ' x  y ', blocks: [{ k: 'steady', s: 1, a: 9 }, { k: 'zzz' }, null, { k: 'reps', n: 999, s: 'a', a: null, s2: 30, b: 0.5 }] });
  assert.equal(w.name, 'x y'); assert.equal(w.blocks.length, 2); assert.equal(w.blocks[0].s, 5); assert.equal(w.blocks[0].a, 3); assert.equal(w.blocks[1].n, 60);
  assert.equal(S.normalize({ blocks: [] }), null); assert.equal(S.normalize(null), null);
});

test('étapes : elles se suivent sans trou, la dernière finit la séance', () => {
  for (const w of B.LIST) {
    let t = 0; for (const x of S.steps(w)) { assert.equal(x.t, t); t += x.s; }
    assert.equal(t, S.duration(w), w.id);
  }
});

test('bibliothèque : chaque famille a ses séances, identifiants uniques', () => {
  assert.equal(new Set(B.LIST.map((w) => w.id)).size, B.LIST.length);
  for (const g of Object.keys(S.GOALS)) assert.ok(B.of(g).length >= 2, g);
});

for (const ext of ['zwo', 'mrc', 'erg', 'fit']) test(`${ext} : chaque séance livrée, écrite puis relue, garde sa durée et sa charge`, () => {
  for (const w of B.LIST) {
    const r = S.parse('a.' + ext, enc(S.FORMATS[ext].make(w, 250, 1.7e12)), 250), a = S.stats(w, 250), b = S.stats(r, 250);
    near(b.s, a.s, 2, w.id); near(b.tss, a.tss, 1.5 + a.tss * 0.02, w.id);
    if (ext !== 'fit') assert.equal(r.name, w.name);
  }
});

test('zwo : le nom, les consignes et les caractères spéciaux reviennent intacts', () => {
  const w = S.normalize({ name: 'Côte & <vent>', note: 'l\'"essai"', blocks: [{ k: 'warm', s: 600, a: 0.4, b: 0.7 }, { k: 'reps', n: 4, s: 30, a: 1.2, s2: 30, b: 0.5, cad: 100, cad2: 85, txt: 'À fond > "vite"' }, { k: 'free', s: 60 }] });
  const r = S.parse('x.zwo', enc(S.FORMATS.zwo.make(w)));
  assert.deepEqual(r.blocks, w.blocks); assert.equal(r.name, w.name); assert.equal(r.note, w.note);
});

test('fit : somme de contrôle juste, répétitions en boucle, étapes comptées dans la limite des compteurs', () => {
  const w = B.find('base:40-20'), f = S.FORMATS.fit.make(w, 250, 1.7e12), n = f.length;
  assert.equal(PYR.planWorkout.crc16(f, 0, 0, n - 2), f[n - 2] | (f[n - 1] << 8));
  const r = S.parse('x.fit', f, 250);
  assert.equal(r.blocks.filter((b) => b.k === 'reps' && b.n === 8).length, 3);
});

test('erg : les watts se relisent avec le seuil écrit dans le fichier', () => {
  const w = B.find('base:seuil-3x10'), r = S.parse('x.erg', enc(S.FORMATS.erg.make(w, 300)), 200);
  near(r.blocks.find((b) => b.k === 'reps').a, 0.98, 0.004);
});

test('lecture : un fichier qui n\'est pas une séance donne une erreur lisible', () => {
  for (const [n, x] of [['a.zwo', 'bonjour'], ['a.fit', 'bonjour tout le monde'], ['a.json', '{"blocks":[]}'], ['a.zwo', '<workout_file></workout_file>']]) assert.throws(() => S.parse(n, enc(x)), /fichier|Format/, n);
});

test('plan : macro-cycles, semaines allégées, affûtage, difficulté qui monte', () => {
  for (const goal of Object.keys(P.GOALS)) for (const weeks of [4, 7, 12, 24]) {
    const p = P.build({ goal, weeks, hours: 7, days: [1, 3, 5, 6], start: '2027-01-06' });
    assert.equal(p.weeks.length, weeks); assert.equal(p.weeks[0].start, '2027-01-04');
    assert.equal(p.phases.reduce((t, f) => t + f.weeks, 0), weeks);
    p.weeks.forEach((w, i) => {
      assert.deepEqual(w.days.map((d) => d.day), [1, 3, 5, 6]); assert.ok(w.days.every((d) => d.w && S.duration(d.w) >= 1500), `${goal} ${i}`);
      if (w.easy) assert.ok(w.minutes < p.weeks[i - 1].minutes * 0.8, `${goal} semaine ${i + 1} allégée`);
    });
    const max = Math.max(...p.weeks.map((w) => w.minutes)); assert.ok(max <= 7 * 60 * 1.2, `${goal} ${weeks} ${max}`);
    assert.ok(p.weeks[weeks - 1].minutes < max * 0.75, 'la dernière semaine est légère');
  }
});

test('plan : la date de l\'objectif fixe le nombre de semaines, et rien n\'est prévu après', () => {
  const p = P.build({ goal: 'course', event: '2027-04-10', hours: 8, days: [0, 2, 4, 5, 6], start: '2027-01-04' }), last = p.weeks[p.weeks.length - 1];
  assert.equal(p.weeks.length, 14); assert.ok(last.days[last.days.length - 1].event); assert.equal(last.days[last.days.length - 1].date, '2027-04-10');
});

test('plan : mêmes réglages, même plan ; peu de jours ou peu d\'heures restent possibles', () => {
  const r = { goal: 'sprint', hours: 2, days: [5], weeks: 8, start: '2027-01-04' };
  assert.deepEqual(P.build(r), P.build(r)); assert.ok(P.build(r).weeks.every((w) => w.days.length >= 2));
});
