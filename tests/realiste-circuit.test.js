/* author : Hugo Joudrier-Faure */
/* Tests du monde réaliste sur un circuit : plusieurs tours, un rond-point pris dans plusieurs sens, une trace GPS et un altimètre qui dérivent.
 * Une seule chaussée par rue, la même altitude à chaque passage, des carrefours sans trou ni marche, des coureurs posés sur la route ; les
 * lacets et les ponts routiers restent séparés. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));

const ROOT = path.join(__dirname, '..');
const imp = (f) => import(pathToFileURL(path.join(ROOT, 'VirtualRide3DRealiste/monde/js', f)).href);
for (const f of ['util', 'route']) require(path.join(ROOT, 'Commun/js/monde', f + '.js'));
const { Route, util } = globalThis.B3D;

const LAT = 45.5, KZ = 6371000 * Math.PI / 180, KX = KZ * Math.cos(LAT * Math.PI / 180);
const geo = (P) => P.map(([x, y, ele]) => ({ lat: LAT + y / KZ, lon: 4 + x / KX, ele }));

/** Rond-point de 15 m de rayon à quatre branches : de l'ouest au nord, de l'est au sud, du sud à l'ouest, à chaque tour ; noise, drift : dérives (m). */
function circuit({ laps = 3, noise = 0, drift = 0 } = {}) {
  const rnd = util.mulberry32(7), P = [], arm = { E: 0, N: Math.PI / 2, W: Math.PI, S: -Math.PI / 2 };
  const ring = (from, to) => { const a = arm[from] + 0.25; let b = arm[to] - 0.25; while (b < a) b += 2 * Math.PI; const n = Math.ceil((b - a) / 0.3); for (let k = 0; k <= n; k++) P.push([15 * Math.cos(a + (b - a) * k / n), 15 * Math.sin(a + (b - a) * k / n)]); };
  P.push([-416, 0], [-260, 0]);
  for (let l = 0; l < laps; l++) {
    P.push([-120, 0], [-40, 0]); ring('W', 'N'); P.push([0, 40], [0, 260], [30, 300], [90, 310], [260, 280], [310, 90], [290, 20], [260, 0], [120, 0], [40, 0]);
    ring('E', 'S'); P.push([0, -40], [0, -260], [-30, -300], [-90, -300], [-120, -260], [-120, -240], [-90, -220], [-30, -220], [0, -200], [0, -120], [0, -40]);
    ring('S', 'W'); P.push([-40, 0], [-260, 0], [-300, 30], [-300, 90], [-260, 110], [-240, 60], [-220, 20], [-180, 0]);
  }
  P.push([-120, 0], [-40, 0]); ring('W', 'E'); P.push([40, 0], [260, 0], [560, -40]);
  const out = []; let nx = 0, ny = 0, ne = 0;
  for (let i = 1; i < P.length; i++) {
    const [x0, y0] = P[i - 1], [x1, y1] = P[i], n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 8));
    for (let k = 0; k < n; k++) {
      const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n, r = () => 2 * rnd() - 1;
      nx += -nx * 0.06 + noise * 0.35 * r(); ny += -ny * 0.06 + noise * 0.35 * r(); ne += -ne * 0.01 + drift * 0.14 * r();
      out.push([x + nx, y + ny, 200 + 0.02 * x + 0.01 * y + ne]);
    }
  }
  return geo(out);
}
const make = (points) => new Route({ name: 'essai', points });
const CASES = { 'tracé exact': {}, 'trace GPS': { noise: 3, drift: 3 }, 'douze tours': { laps: 12, noise: 3, drift: 3 } };

/** Plus grand dénivelé entre deux passages au même endroit (à moins de 1 m l'un de l'autre). */
function worstStep(R) {
  let worst = 0;
  for (let i = R.iStart; i < R.iEnd; i++) for (const j of R.cells.get(Route.key(Math.floor(R.x[i] / 20), Math.floor(R.z[i] / 20))) || []) {
    if (Math.abs(i - j) > 12 && Math.hypot(R.x[i] - R.x[j], R.z[i] - R.z[j]) < 1) worst = Math.max(worst, Math.abs(R.y[i] - R.y[j]));
  }
  return worst;
}

/** La chaussée dessinée de ce tracé : { W (monde), top(x, z) : hauteur visible, -Infinity dans un trou }. */
async function drawn(R) {
  const { RoadPath, Junctions, buildRoad } = await imp('road.js'), { World } = await imp('world.js');
  const n = R.n, any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, set: () => true });
  const old = globalThis.document; globalThis.document = { createElement: () => ({ getContext: () => any }) };
  const L = { roadHalf: 3, bridgeMask: new Uint8Array(n), surf: new Uint8Array(n), surfHalf: new Float32Array(n).fill(3), villageW: new Float32Array(n) };
  const W = Object.assign(Object.create(World.prototype), { seed: 1, route: R, landscape: L, points: {}, engine: { Q: { level: 1, lite: 0 }, prepare() {}, scene: { add() {} } }, atmo: { u: {} }, tex: { road: {}, ground: {} } });
  W.path = new RoadPath(R); W.junctions = new Junctions(R, (i) => L.surfHalf[i]);
  let road; try { road = buildRoad(W); } finally { globalThis.document = old; }
  const cells = new Map(), key = (a, b) => a + ',' + b;
  for (const m of road.group.children) {
    const p = m.geometry.attributes.position.array, u = m.geometry.attributes.uv.array, J = m.geometry.attributes.aJoin.array, I = m.geometry.index.array, o = m.position;
    for (let k = 0; k < I.length; k += 3) {
      const v = [0, 1, 2].map((q) => { const i = I[k + q]; return [p[i * 3] + o.x, p[i * 3 + 1] + o.y, p[i * 3 + 2] + o.z, Math.abs(u[i * 2]), J[i * 2], J[i * 2 + 1]]; }), xs = v.map((q) => q[0]), zs = v.map((q) => q[2]);
      for (let a = Math.floor(Math.min(...xs) / 4); a <= Math.floor(Math.max(...xs) / 4); a++) for (let b = Math.floor(Math.min(...zs) / 4); b <= Math.floor(Math.max(...zs) / 4); b++) { const c = cells.get(key(a, b)); if (c) c.push(v); else cells.set(key(a, b), [v]); }
    }
  }
  const top = (x, z) => {
    let best = -Infinity;
    for (const [A, B, C] of cells.get(key(Math.floor(x / 4), Math.floor(z / 4))) || []) {
      const D = (B[0] - A[0]) * (C[2] - A[2]) - (C[0] - A[0]) * (B[2] - A[2]); if (Math.abs(D) < 1e-9) continue;
      const s = ((x - A[0]) * (C[2] - A[2]) - (C[0] - A[0]) * (z - A[2])) / D, t = ((B[0] - A[0]) * (z - A[2]) - (x - A[0]) * (B[2] - A[2])) / D;
      if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
      const f = (q) => A[q] + (B[q] - A[q]) * s + (C[q] - A[q]) * t, au = f(3), over = f(4), under = f(5);
      if (over > 0.12 || (over > -0.6 && au > 3) || (under > 0.25 && au > 3)) continue;      // comme le shader (js/mat-road.js)
      best = Math.max(best, f(1));
    }
    return best;
  };
  return { W, top };
}

for (const [name, o] of Object.entries(CASES)) {
  test(`circuit (${name}) : une seule chaussée par rue, à la même altitude à chaque passage`, () => {
    const R = make(circuit(o));
    let len = 0; for (let i = R.iStart; i <= R.iEnd; i++) if (!R.dup[i]) len += R.spacing;
    assert.ok(len > 2300 && len < 3000, `${Math.round(len)} m de chaussée pour 2,6 km de rues`);
    assert.ok(worstStep(R) < 0.12, `${worstStep(R).toFixed(2)} m entre deux passages`);
    let g = 0; for (let i = R.iStart; i <= R.iEnd; i++) g = Math.max(g, Math.abs(R.grade[i])); assert.ok(g < 0.07, `rattrapage en pente douce (${(g * 100).toFixed(1)} %)`);
  });
}

test('circuit : la chaussée dessinée n\'a ni trou ni marche, et les coureurs roulent dessus', async () => {
  for (const o of [CASES['tracé exact'], CASES['trace GPS']]) {
    const R = make(circuit(o)), { W, top } = await drawn(R), q = {};
    let holes = 0, off = 0, tot = 0, far = 0;
    for (let s = R.sStart; s < R.sEnd; s += 1.7) for (const lat of [-2.2, -0.9, 0, 1.1, 2.2]) {
      W.path.sample(s, q); const h = top(q.x + q.rx * lat, q.z + q.rz * lat), e = Math.abs(q.y + 0.04 + W.roadLift(s, lat) - h);
      tot++; if (h === -Infinity) holes++; else { far = Math.max(far, e); if (e > 0.04) off++; }
    }
    assert.ok(holes === 0, `${holes} trous sur ${tot} points`);
    assert.ok(off / tot < 0.002 && far < 0.12, `${off} points sur ${tot} à plus de 4 cm, au pire ${(far * 100).toFixed(1)} cm`);
  }
});

test('chaussée : elle continue sous la grille de départ et après l\'arrivée, là où les coureurs s\'arrêtent (sinon ils flottent au-dessus du terrain)', async () => {
  const droit = geo(Array.from({ length: 151 }, (_, i) => [i * 10, 30 * Math.sin(i / 25), 300 + 3 * Math.sin(i / 20)]));
  for (const R of [make(droit), make(circuit({}))]) {
    const { W, top } = await drawn(R), q = {}; let far = 0;
    for (const [a, b] of [[R.sStart - 200, R.sStart], [R.sEnd - 5, R.sEnd + 235]]) for (let s = a; s < b; s += 1.7) for (const lat of [-2.2, 0, 1.1]) {
      W.path.sample(s, q); const h = top(q.x + q.rx * lat, q.z + q.rz * lat);
      assert.ok(h > -Infinity, `pas de chaussée à ${(s - R.sEnd).toFixed(0)} m de l'arrivée`); far = Math.max(far, Math.abs(q.y + 0.04 + W.roadLift(s, lat) - h));
    }
    assert.ok(far < 0.12, `au pire ${(far * 100).toFixed(1)} cm`);
  }
});

test('circuit : les lacets, un pont routier et un parcours sans reprise ne sont pas touchés', () => {
  const lacets = []; for (let k = 0, x = 0, ele = 800; k < 6; k++) { const d = k % 2 ? -1 : 1; for (let j = 0; j < 30; j++, x += 10 * d, ele += 0.8) lacets.push([x, k * 16, ele]); }
  const R = make(geo(lacets)); assert.equal(R.ties.size, 0); assert.equal(R.dup.reduce((a, b) => a + b, 0), 0);
  // un pont, 7 m au-dessus de la route qu'il croise à angle droit
  const pont = [[-400, 0, 100], [400, 0, 100], [420, 200, 104], [0, 220, 107], [0, -400, 107]], P = [];
  for (let i = 1; i < pont.length; i++) for (let t = 0; t < 1; t += 0.02) P.push(pont[i].map((v, k) => pont[i - 1][k] + (v - pont[i - 1][k]) * t));
  const B = make(geo(P)); assert.equal(B.ties.size, 0, 'les deux niveaux restent séparés');
});

test('circuit : arrivée sur une rue déjà parcourue, la route la suit au lieu de partir tout droit', () => {
  const N = 90, tour = Array.from({ length: N * 2 + 1 }, (_, i) => { const a = 2 * Math.PI * i / N; return [200 * Math.cos(a), 200 * Math.sin(a), 100]; });
  const R = make(geo(tour)), out = (i) => Math.abs(Math.hypot(R.x[i] - R.x0c, R.z[i] - R.z0c) - R.rc);
  let x = 0, z = 0, c = 0; for (let i = R.iStart; i <= R.iEnd; i++) { x += R.x[i]; z += R.z[i]; c++; } R.x0c = x / c; R.z0c = z / c; R.rc = Math.hypot(R.x[R.iStart + 40] - R.x0c, R.z[R.iStart + 40] - R.z0c);
  for (const i of [R.iEnd + 10, R.iEnd + 30, R.n - 1, R.iStart - 10, R.iStart - 30, 0]) assert.ok(out(i) < 5, `échantillon ${i} à ${out(i).toFixed(0)} m de la rue`);
});
