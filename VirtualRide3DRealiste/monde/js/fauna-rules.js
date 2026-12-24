/* Virtual Ride 3D Réaliste — vie des animaux, sans affichage : où paissent les troupeaux, de quelles bêtes, et ce que fait chacune.
   La place et l'espèce viennent de la graine du monde (tous les joueurs d'une course voient les mêmes troupeaux) ; les gestes, non. */
import { hash2 } from './build-kit.js';

const TAU = 2 * Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Par espèce : hauteur des pattes (m), pente maximale, nombre, écart entre bêtes (m), taille, robes [robe, seconde couleur, part des taches], tête baissée (rad), allure (m/s), pas (m), rayon (m). */
export const SPECIES = {
  cow: { leg: 0.98, steep: 0.34, n: [6, 13], gap: 4.2, size: [0.95, 1.06], coats: [['#e8e2d6', '#241f20', 0.52], ['#e9e3d8', '#8a3b1c', 0.55], ['#c9a878', '#c9a878', 0], ['#7a4526', '#7a4526', 0], ['#e4dccd', '#a9572c', 0.42]], one: true, down: 1.12, walk: 0.7, step: 0.24, r: 1.6, lie: 0.24 },
  sheep: { leg: 0.52, steep: 0.45, n: [14, 26], gap: 1.7, size: [0.9, 1.08], coats: [['#e9e2d2', '#2b2628', 0], ['#e6dfd0', '#cbb9a0', 0], ['#ded4c0', '#5a4436', 0]], one: true, down: 1.0, walk: 0.6, step: 0.13, r: 1, lie: 0.2 },
  goat: { leg: 0.62, steep: 0.6, n: [6, 12], gap: 2.3, size: [0.92, 1.1], coats: [['#8a5a34', '#2a2220', 0.35], ['#e4ddd0', '#e4ddd0', 0], ['#4a3a30', '#cdbfa8', 0.4], ['#a9784a', '#e2d8c8', 0.4]], one: false, down: 1.15, walk: 0.8, step: 0.15, r: 1, lie: 0.12 },
  horse: { leg: 1.08, steep: 0.3, n: [2, 6], gap: 6, size: [0.94, 1.06], coats: [['#6b3a1e', '#6b3a1e', 0], ['#8c5630', '#8c5630', 0], ['#3a2a22', '#3a2a22', 0], ['#cfc8bc', '#a9a39a', 0.4], ['#b98a56', '#b98a56', 0]], one: false, down: 1.5, walk: 1.1, step: 0.30, r: 2, lie: 0 },
};

/** Espèce d'un troupeau : t (0–1), altitude (m), sud, pente du pré. */
export function herdKind(t, alt, south, slope) {
  if (slope > 0.27) return t < 0.55 ? 'goat' : 'sheep';
  if (south) return t < 0.42 ? 'sheep' : t < 0.68 ? 'goat' : t < 0.88 ? 'horse' : 'cow';
  if (alt > 1100) return t < 0.52 ? 'cow' : t < 0.74 ? 'sheep' : t < 0.92 ? 'goat' : 'horse';
  return t < 0.48 ? 'cow' : t < 0.70 ? 'sheep' : t < 0.90 ? 'horse' : 'goat';
}

// rien du relief entre l'œil d'un coureur, trente mètres avant, et le dos des bêtes
function seen(o, s, q) {
  const e = o.at(s - 30, 0), y0 = o.height(e.x, e.z) + 1.6, y1 = o.height(q.x, q.z) + 0.9;
  for (let k = 1; k < 14; k++) {
    const f = (k / 14) ** 1.6;      // plus serré près de la route, là où sont les talus
    if (o.height(e.x + (q.x - e.x) * f, e.z + (q.z - e.z) * f) > y0 + (y1 - y0) * f) return false;
  }
  return true;
}

/**
 * Troupeaux le long du parcours. o : {s0, s1 (m), seed, half(s), at(s, lat) → {x, z}, height(x, z) (m), meadow(x, z) → pente si une bête peut y paître, sinon −1, alt(s), south, k (part, 0–1)}.
 * Rend [{s, x, z, kind, n, r (rayon du pré, m), seed}] : au plus un par côté tous les 120 m, plus un second rideau de prés lointains.
 */
export function planHerds(o) {
  const out = [], q = 120;
  for (let i = Math.ceil(o.s0 / q); i * q < o.s1; i++) for (const side of [-1, 1]) for (const back of [0, 1]) {
    const h = (k) => hash2(i * 4 + (side > 0 ? 2 : 0) + back, o.seed + 601 + k);
    if (h(0) > (back ? 0.46 : 0.62) * o.k) continue;
    const s = (i + (h(1) - 0.5) * 0.6) * q, half = o.half(s); let p = null, slope = -1;
    // trois places essayées, de la route vers le fond du pré : la première qui convient et que l'on voit de la route
    for (let k = 0; k < 3 && !p; k++) {
      const q = o.at(s, side * (half + (back ? 46 + 30 * (k + h(2)) : 10 + 10 * (k + h(2))))); slope = o.meadow(q.x, q.z);
      if (slope >= 0 && slope < 0.55 && seen(o, s, q)) p = q;
    }
    if (!p) continue;
    // le pré doit s'étendre autour : trois points sur quatre
    let free = 0; for (let k = 0; k < 4; k++) if (o.meadow(p.x + 9 * Math.cos(k * TAU / 4 + 0.4), p.z + 9 * Math.sin(k * TAU / 4 + 0.4)) >= 0) free++;
    if (free < 3) continue;
    const kind = herdKind(h(3), o.alt(s), o.south, slope), S = SPECIES[kind], n = Math.round(S.n[0] + (S.n[1] - S.n[0]) * h(4));
    out.push({ s, x: p.x, z: p.z, kind, n, r: Math.min(26, S.gap * Math.sqrt(n) * 0.75 + 3), seed: Math.floor(h(5) * 1e6) });
  }
  return out;
}

/** Les bêtes d'un troupeau : ok(x, z) : la place est-elle libre ? r : tirage 0–1. */
export function members(herd, ok, r) {
  const S = SPECIES[herd.kind], out = [], one = Math.floor(hash2(herd.seed, 3) * S.coats.length);
  for (let k = 0; k < herd.n * 5 && out.length < herd.n; k++) {
    const a = r() * TAU, d = herd.r * Math.sqrt(r()), x = herd.x + Math.cos(a) * d, z = herd.z + Math.sin(a) * d;
    if (!ok(x, z) || out.some((m) => Math.hypot(m.x - x, m.z - z) < S.gap * 0.62)) continue;
    out.push({ kind: herd.kind, herd, x, z, yaw: r() * TAU, size: S.size[0] + (S.size[1] - S.size[0]) * r(), coat: S.coats[S.one ? one : Math.floor(r() * S.coats.length)], seed: r() * 40, head: S.down * r(), phase: r(), gait: 0, v: 0, lie: r() < S.lie ? 1 : 0, state: r() < 0.7 ? 'graze' : 'look', t: r() * 9, goal: 0 });
    const m = out[out.length - 1]; if (m.lie) { m.state = 'lie'; m.head = 0; }
  }
  return out;
}

const turn = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };

/**
 * Fait vivre une bête pendant dt. race : {d (m, distance à la course), yaw (sens de la course), v (m/s)} ; ok(x, z) : peut-elle aller là ? r : tirage 0–1.
 * États : graze (broute), look (regarde), walk (avance), lie (couchée), run (un cheval accompagne la course).
 */
export function live(m, dt, race, ok, r) {
  const S = SPECIES[m.kind]; m.t -= dt;
  if (m.kind === 'horse' && m.state !== 'run' && race.d < 34 && race.v > 3 && !m.ran) { m.ran = true; if (r() < 0.55) { m.state = 'run'; m.t = 4 + 4 * r(); m.goal = race.yaw; } }
  if (race.d > 90) m.ran = false;
  if (m.state === 'graze' && race.d < 26 && !m.saw) { m.saw = true; if (r() < 0.6) { m.state = 'look'; m.t = 3 + 5 * r(); } }
  if (race.d > 60) m.saw = false;
  if (m.t <= 0) {
    const q = r();
    if (m.state === 'lie') m.t = 20 + 40 * r();
    else if (m.state === 'graze' && q < 0.45) { m.state = 'walk'; m.t = 2 + 4 * r(); const out = Math.hypot(m.x - m.herd.x, m.z - m.herd.z) > m.herd.r * 0.8; m.goal = out ? Math.atan2(m.herd.x - m.x, m.herd.z - m.z) : m.yaw + (r() - 0.5) * 2.2; }
    else if (m.state === 'graze' && q < 0.65) { m.state = 'look'; m.t = 2 + 5 * r(); }
    else { m.state = 'graze'; m.t = 6 + 14 * r(); }
  }
  const run = m.state === 'run', go = run ? 6.2 : m.state === 'walk' ? S.walk : 0;
  m.v += clamp(go - m.v, -3 * dt, (run ? 3.5 : 0.8) * dt);
  if (go) m.yaw += clamp(turn(m.goal - m.yaw), -1.3 * dt, 1.3 * dt);
  if (m.v > 0.01) {
    const x = m.x + Math.sin(m.yaw) * m.v * dt, z = m.z + Math.cos(m.yaw) * m.v * dt;
    if (ok(x + Math.sin(m.yaw) * S.r, z + Math.cos(m.yaw) * S.r)) { m.x = x; m.z = z; m.moved = true; } else { m.v = 0; m.state = 'look'; m.t = 1.5 + 3 * r(); }
  }
  const amp = S.step * clamp(m.v / S.walk, 0, run ? 2 : 1);
  m.gait += (amp - m.gait) * Math.min(1, dt * 5);
  m.phase = (m.phase + dt * m.v / Math.max(0.2, 4 * S.step * (run ? 2 : 1))) % 1;
  const want = m.state === 'graze' ? S.down : m.state === 'walk' ? S.down * 0.3 : m.state === 'run' ? 0.1 : -0.06;
  m.head += (want - m.head) * Math.min(1, dt * 1.8);
  return m;
}

/** Hauteur (m) et tour (rad) d'un écureuil t secondes après son arrivée au pied du tronc : par à-coups, en spirale ; up : hauteur où il disparaît. */
export function climb(t, up) {
  const k = Math.floor(t / 1.25), f = t / 1.25 - k, q = k + Math.min(1, f * 1.7), y = q * 0.95;      // un élan, un arrêt
  return { y: Math.min(y, up), turn: 0.42 * q + 0.35 * Math.sin(q * 1.3), move: f < 0.59 && y < up ? 1 : 0, done: y >= up };
}

/** Oiseau qui accompagne la course : t (s) sur la durée T ; rend {ds, lat, up} : avance sur le coureur, écart et hauteur (m). */
export function escort(t, T, side) {
  const a = clamp(t / 3.5, 0, 1), b = clamp((t - (T - 4)) / 4, 0, 1), e = a * a * (3 - 2 * a), g = b * b;
  return { ds: -26 + 35 * e + 3 * Math.sin(t * 0.7) + 30 * g, lat: side * (2.7 + 9 * (1 - e) + 0.7 * Math.sin(t * 0.9) + 26 * g), up: 2.5 + 5 * (1 - e) + 0.5 * Math.sin(t * 1.3) + 16 * g };
}
