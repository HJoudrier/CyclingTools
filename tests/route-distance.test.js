/* author : Hugo Joudrier-Faure */
/* Route dessinée (Commun/js/monde/route.js) et parcours de la course : le coureur est montré là où il en est, virage pour virage. La route est lissée, donc plus
 * courte dans les lacets ; une simple règle de trois le décalait de plus de 80 m dans la montée de Courchevel, et il penchait à l'envers du virage affiché. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { PYR, setupFor } = require('./helpers.js');
const ROOT = path.join(__dirname, '..');
for (const f of ['core/library.js', 'core/lib-cache.js', 'jeu/world-tour.js', 'monde/util.js', 'monde/ambiances.js', 'monde/anneau.js', 'monde/route.js']) require(path.join(ROOT, 'Commun/js', f));
require(path.join(ROOT, 'Commun/donnees/world-tour/index.js'));
const B = globalThis.B3D, WT = PYR.worldTour;

function stage(key, km) {
  require(path.join(ROOT, 'Commun/donnees/world-tour', key + '.js'));
  const data = WT.build(PYR.wtData[key], WT.lookup(key), km).data, p = PYR.library.routeProfile(data), { course } = setupFor(p, {}, { temperature: 20 });
  const points = Array.from(p.lat, (lat, i) => ({ lat, lon: p.lng[i], ele: p.ele[i] }));
  return { p, course, points, route: new B.Route({ name: key, points }, { length: course.length }) };
}

test('lacets : chaque point du parcours est montré à sa place, et le virage dessiné tourne du même côté que celui du calcul', () => {
  for (const [key, km] of [['tdf-2025-18', 20], ['tdf-2025-21', 20]]) {
    const { p, course: C, route: R } = stage(key, km), a = {}, b = {}, q = {};
    let bends = 0, wrong = 0, far = 0, prev = -1;
    for (let i = 5; i < p.n - 5; i++) {
      const d = i * p.step, s = R.sAt(d), x = (p.lng[i] - R.lon0) * R.kx, z = -(p.lat[i] - R.lat0) * R.kz;
      assert.ok(s > prev, `${key} : toujours vers l'avant`); prev = s;
      R.sample(s, q); far = Math.max(far, Math.abs((x - q.x) * q.tx + (z - q.z) * q.tz));
      R.sample(s - 5, a); R.sample(s + 5, b);
      const seen = (a.tx * b.tz - a.tz * b.tx) / 10, calc = PYR.handling.kappaAt(C, d);
      if (Math.abs(seen) > 1 / 120 && Math.abs(calc) > 1 / 200) { bends++; if (seen * calc < 0) wrong++; }
    }
    assert.ok(bends > 100, `${key} : ${bends} points en virage`);
    assert.equal(wrong, 0, `${key} : virages à l'envers`);
    assert.ok(far < 16, `${key} : décalé de ${far.toFixed(1)} m le long de la route`);
  }
});

test('bouts du parcours, et tracé aux points irréguliers (démonstration)', () => {
  const { route: R, course: C, points } = stage('tdf-2025-18', 20);
  assert.equal(R.sAt(0), R.sStart); assert.equal(R.sAt(-5), R.sStart); assert.equal(R.sAt(C.length), R.sEnd); assert.equal(R.sAt(C.length + 9), R.sEnd);
  // un point sur trois dans la première moitié : sans longueur donnée, la distance est mesurée sur le tracé
  const some = points.filter((p, i) => i > points.length / 2 || i % 3 === 0), I = new B.Route({ name: 'x', points: some }), L = I.dist[I.dist.length - 1];
  assert.ok(Math.abs(L - C.length) < 0.03 * C.length); assert.equal(I.sAt(L), I.sEnd);
});
