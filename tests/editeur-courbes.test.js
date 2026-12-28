/* author : Hugo Joudrier-Faure */
/* Tests des courbes d'un athlète dans l'éditeur (Editeur/editeur-courbes.js) : ce qui est tracé, sans le dessin. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { PYR } = require('./helpers.js');
for (const f of ['Commun/js/engine/pros.js', 'Commun/js/engine/forge.js', 'Commun/js/core/library.js', 'Editeur/editeur-valeurs.js', 'Editeur/editeur-courbes.js']) require(path.join(__dirname, '..', f));
const A = PYR.editeurValeurs, K = PYR.editeurCourbes, F = PYR.forge;
const who = { sex: 'm', age: 30, weight: 70, height: 178 }, make = (o) => Object.assign({ name: 'X' }, who, o, F.make(Object.assign({}, who, o)));
const plain = () => PYR.library.newAthlete({ name: 'Camille', weight: 60, height: 168, ftp: 210 }).rider;
const people = [plain(), make({ type: 'sprinter', level: 0 }), make({ type: 'climber', level: 100 }), Object.assign(plain(), { records: { 5: 800, 300: 250 }, cp: 600, weight: 25 }), ...PYR.pros.all().filter((_, i) => i % 25 === 0).map((x) => x.data.rider)];

test('courbes : tout se trace, dans le cadre, pour un débutant comme pour un professionnel', () => {
  for (const c of K.LIST) { assert.ok(A.VIEWS.some((v) => v.id === c.view));
    for (const r of people) {
      const s = K.data(c.id, r), n = `${c.id} ${r.name}`;
      for (const l of s.series) for (const [x, y] of l.pts) assert.ok(Number.isFinite(x) && Number.isFinite(y) && x >= s.x.min - 1e-6 && x <= s.x.max * 1.0001 && y >= -1e-6 && y <= s.y.max * 1.001, `${n} ${x} ${y} / ${s.y.max}`);
      for (const l of s.levels) assert.ok(l.y > 0 && l.y <= s.y.max * 1.001, n);
      for (const v of [s.stops[0], s.stops[Math.floor(s.stops.length / 2)], s.stops[s.stops.length - 1]]) { const t = s.at(v); assert.ok(t.head && t.rows.every(([a, b]) => a && b && !/NaN|undefined|Infinity/.test(a + b)), n + JSON.stringify(t)); }
      assert.ok(s.table.rows.length > 1 && s.table.rows.every((w) => w.length === s.table.head.length && !/NaN|undefined/.test(w.join())), n); assert.ok(!/NaN|undefined/.test(s.say), n);
    }
  }
});

test('courbe record : elle descend, passe par les records, et ne marque que ceux qu’on a donnés', () => {
  const r = Object.assign(plain(), { records: { 5: 800, 300: 250 } }), s = K.data('records', r), y = s.series[0].pts.map((p) => p[1]);
  assert.ok(y.every((v, i) => !i || v <= y[i - 1] + 1e-6)); assert.deepEqual(s.dots.map(([d, w]) => [d, Math.round(w)]), [[5, 800], [300, 250]]); assert.match(s.at(300).rows[0].join(), /250 W,record/); assert.match(s.at(60).rows[0][1], /estimée/);
  assert.deepEqual(K.data('records', make({ type: 'stage', level: 40 })).dots, [], 'courbe du modèle : pas un point par durée');
});

test('glucides et lipides : les lipides culminent sous le premier seuil, les glucides montent toujours, et les réglages se voient', () => {
  for (const r of people) { const s = K.data('energie', r), cho = s.series[0].pts.map((p) => p[1]); assert.ok(cho.every((v, i) => !i || v >= cho[i - 1] - 1e-6), r.name); assert.ok(s.best > 0 && s.best <= A.read(r).cp1.v * 1.1, `${r.name} ${s.best}`); }
  const r = make({ type: 'stage', level: 40 }), max = (x) => Math.max(...K.data('energie', x).series[1].pts.map((p) => p[1])), more = Object.assign({}, r, A.write(r, 'mfo', 1)); assert.ok(max(more) > max(r) * 1.3);
  assert.equal(K.data('energie', Object.assign({}, r, { gut: 0 })).levels[0].y, 90); assert.equal(K.data('energie', Object.assign({}, r, { gut: 1 })).levels[0].y, 120);
});

test('muscles : les parts font la puissance, la réserve n’apparaît qu’au-dessus de la puissance critique', () => {
  for (const r of people) {
    const s = K.data('fibres', r), cp = PYR.physio.buildAthlete(r).cp, [, , c, d] = s.series;
    d.pts.forEach(([x, y], i) => { assert.ok(Math.abs(y - x) < 0.5, `${r.name} ${x} ${y}`); if (x < cp * 0.98) assert.ok(y - c.pts[i][1] < cp * 0.02, `${r.name} ${x}`); });
  }
});

test('cœur : il monte du repos vers le maximum', () => {
  const r = Object.assign(plain(), A.write(plain(), 'hrMax', 201)), s = K.data('coeur', r), y = s.series[0].pts.map((p) => p[1]); assert.ok(y.every((v, i) => !i || v >= y[i - 1] - 1e-6)); assert.ok(y[0] < 65 && y[y.length - 1] > 150 && y[y.length - 1] <= 201); assert.equal(s.levels[0].y, 201);
});

test('graduations : rondes, de zéro à au-dessus du maximum', () => {
  for (const m of [90, 201, 447, 1351, 2990]) for (const n of [3, 4, 6]) { const t = K.ticks(m, n); assert.equal(t[0], 0); assert.ok(t[t.length - 1] >= m && t.length <= n + 1, `${m} ${n} ${t}`); }
});
