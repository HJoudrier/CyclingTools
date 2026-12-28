/* author : Hugo Joudrier-Faure */
/* Tests des valeurs d'un athlète dans l'éditeur (Editeur/editeur-valeurs.js) et de ce qui en dépend dans forge.js (remake, tune, modelled). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { PYR } = require('./helpers.js');
for (const f of ['Commun/js/engine/pros.js', 'Commun/js/engine/forge.js', 'Commun/js/core/library.js', 'Editeur/editeur-valeurs.js']) require(path.join(__dirname, '..', f));
const A = PYR.editeurValeurs, F = PYR.forge, M = PYR.metabo;
const who = { sex: 'm', age: 30, weight: 70, height: 178 }, make = (o) => Object.assign({ name: 'X' }, who, o, F.make(Object.assign({}, who, o)));
const plain = () => PYR.library.newAthlete({ name: 'Camille', weight: 60, height: 168, ftp: 210 }).rider;

test('valeurs : tout le modèle est là, chaque valeur une fois, dans une famille qui existe', () => {
  const ids = A.FIELDS.map((f) => f.id); assert.equal(new Set(ids).size, ids.length);
  for (const f of M.FIELDS) assert.ok(ids.includes(f.key), f.key);
  for (const k of ['ftp', 'cp', 'wPrime', 'pmax', 'gut', 'weight', 'height', 'cdaRoad', 'cdaSprint', 'cdaTT']) assert.ok(ids.includes(k), k);
  for (const v of A.VIEWS) assert.ok(A.FIELDS.some((f) => f.view === v.id), v.id);
  for (const f of A.FIELDS) { assert.ok(A.VIEWS.some((v) => v.id === f.view)); assert.ok(f.name && f.say && f.min < f.max && f.step > 0, f.id); }
});

test('valeurs : lues pour un débutant, un athlète fabriqué et tous les professionnels, estimées ou posées', () => {
  for (const r of [plain(), make({ type: 'sprinter', level: 30 }), ...PYR.pros.all().map((x) => x.data.rider)]) {
    const v = A.read(r);
    for (const f of A.FIELDS) assert.ok(Number.isFinite(v[f.id].v) && v[f.id].v >= f.min && v[f.id].v <= f.max, `${r.name} ${f.id} ${v[f.id].v}`);
    assert.ok(A.records(r).every((x, i, l) => x.v > 0 && (!i || x.v <= l[i - 1].v)), r.name);
  }
  const v = A.read(plain()); assert.equal(v.ftp.given, true); for (const k of ['cp', 'hrRest', 'cdaRoad', 'heatAcc']) assert.equal(v[k].given, false, k);
});

test('valeurs : on en pose une, on la rend à l’estimation ; bornes tenues, le reste ne bouge pas', () => {
  for (const f of A.FIELDS) {
    const r = make({ type: 'stage', level: 40 }), x = Object.assign({}, r, A.write(r, f.id, f.max * 5)); assert.equal(A.read(x)[f.id].v, f.max, f.id); assert.equal(A.read(x)[f.id].given, true);
    if (A.SURE.includes(f.id)) continue;
    const back = Object.assign({}, x, A.write(x, f.id, '')); assert.equal(A.read(back)[f.id].given, false, f.id);
  }
  const r = plain(), x = Object.assign({}, r, A.write(r, 'heatAcc', 0)); assert.equal(A.read(x).heatAcc.given, true, 'zéro est une vraie valeur');
  assert.deepEqual(Object.keys(A.write(r, 'hrMax', 190)), ['physio']); assert.equal(PYR.metabo.card(x, PYR.physio.buildAthlete(x)).heatAcc, 0);
});

test('valeurs : l’aérodynamisme suit la taille et le poids tant qu’on ne le pose pas', () => {
  const r = plain(), big = Object.assign({}, r, { weight: 90, height: 195 }); assert.ok(A.read(big).cdaRoad.v > A.read(r).cdaRoad.v);
  const set = Object.assign({}, r, A.write(r, 'cdaRoad', 0.25)), v = A.read(Object.assign({}, set, { weight: 90 })); assert.equal(v.cdaRoad.v, 0.25); assert.equal(PYR.physics.bodyCda(set).road, 0.25);
});

test('puissances : une courbe du modèle se redessine, des records réels restent', () => {
  const m = make({ type: 'stage', level: 40 }); assert.ok(F.modelled(m)); assert.ok(F.modelled(PYR.pros.all()[0].data.rider)); assert.ok(!F.modelled(plain()));
  const a = Object.assign({}, m, A.write(m, 'pmax', m.pmax + 300)); assert.ok(a.records[1] > m.records[1] + 200); assert.equal(a.records[3600], m.records[3600]); assert.ok(F.modelled(a));
  const b = Object.assign({}, m, A.write(m, 'ftp', m.ftp + 40)); assert.ok(b.cp > m.cp && b.physio.cp1 > m.physio.cp1 && b.records[3600] === b.ftp);
  const real = Object.assign(plain(), { records: { 5: 800, 300: 250 } }), c = Object.assign({}, real, A.write(real, 'ftp', 230)); assert.deepEqual(c.records, { 5: 800, 300: 250 }); assert.equal(c.ftp, 230);
  const d = Object.assign({}, real, A.setRecord(real, 60, 420)); assert.deepEqual(d.records, { 5: 800, 60: 420, 300: 250 }); assert.deepEqual(A.setRecord(d, 60, '').records, real.records);
  const e = Object.assign({}, m, A.write(m, 'cp', 600)); assert.ok(e.pmax > e.cp && Object.values(e.records).every((x) => x > 0));
});

test('profil : changer de niveau garde ce qui a été réglé à la main', () => {
  const was = Object.assign({ type: 'stage', level: 40 }, who), now = Object.assign({}, was, { level: 70 }), r = make(was);
  assert.deepEqual(F.remake(r, was, now), F.make(now));
  const x = Object.assign({}, r, { physio: Object.assign({}, r.physio, { hrMax: 201, sweatMax: 2.2, vo2max: '' }), gut: 0.5 }), m = F.remake(x, was, now);
  assert.equal(m.physio.hrMax, 201); assert.equal(m.physio.sweatMax, 2.2); assert.equal(m.physio.vo2max, ''); assert.equal(m.gut, 0.5); assert.equal(m.physio.cp1, F.make(now).physio.cp1);
  const n = F.remake(x, null, now); assert.equal(n.physio.hrMax, 201); assert.equal(n.physio.vo2max, F.make(now).physio.vo2max); assert.equal(n.gut, F.make(now).gut); assert.equal(F.remake(x, null, now).physio.sweatMax, 2.2);
});
