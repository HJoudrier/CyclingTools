/* Virtual Ride 3D Réaliste — où se tient le public (js/roadside.js ; dessiné par js/rider-crowd.js). Tout est tiré de la graine : la même course a toujours
   les mêmes gens aux mêmes endroits.
   - derrière les barrières de l'arrivée et des sprints : des rangs serrés, cinq près de la ligne, puis de moins en moins ;
   - dans les cols classés : des grappes qui s'épaississent jusqu'à former un mur des deux côtés vers le sommet ;
   - au départ ; et sur tout le reste du parcours, des groupes d'autant plus gros que l'endroit est bon : virage, côte, abords d'un village, fin de course. */
import { hash2 } from './build-kit.js';

const ROWS = [0.95, 0.85, 0.7, 0.5, 0.35];      // part de chaque rang occupée, du premier contre la barrière au dernier
export const APART = 0.42;                       // m : deux personnes ne sont jamais plus proches que cela

const facing = (p, turn) => Math.atan2(p.nx, p.nz) + turn;

/** Rangs derrière une barrière posée en s, côté side ; d : distance à la ligne (m) ; k : numéro de la barrière ; len : sa longueur. */
export function barrierRows(road, s, side, d, k, len, seed) {
  const W = road.world, S = road.decor.site, rows = d < 160 ? 5 : d < 420 ? 4 : 3;
  for (let j = 0; j < rows; j++) for (let i = 0; i < 3; i++) {
    const r = (q) => hash2(k * 16 + j * 3 + i, seed + side * 7 + q); if (r(0) > ROWS[j]) continue;
    const c = S.at(s + len * (i + 0.15 + 0.7 * r(1)) / 3, side * (W.halfAt(s) + 1.12 + j * 0.62 + 0.16 * r(2)));
    if (road._stand(c)) road.crowd.push({ x: c.x, y: c.y, z: c.z, yaw: facing(c, (r(3) - 0.5) * 0.6), up: r(4) < (d < 160 ? 0.5 : 0.36) });
  }
}

/** Montée classée k ({s0, s1, cat}) : la foule part du pied du dernier tiers et touche la route en haut. */
export function climbCrowd(road, k, seed) {
  const W = road.world, S = road.decor.site, big = k.cat <= 1, len = big ? 5000 : 1400, from = Math.max(k.s0, k.s1 - len);
  for (let s = from, j = 0; s < k.s1 + 40; s += 0.9, j++) {
    const near = Math.min(1, 1 - (k.s1 - s) / (k.s1 - from + 1)), q = near * near;
    for (const side of [-1, 1]) {
      // par grappes de 12 m : clairsemées en bas, presque continues au sommet
      if (hash2(Math.floor(s / 12), seed + 31 + side) > 0.28 + 0.72 * near || !road._open(s, side)) continue;
      const deep = (big ? 3.4 : 2.2) * (0.25 + 0.75 * q);
      for (let n = 0; n < 4; n++) {
        const r = (i) => hash2(j * 8 + n, seed + 40 + i + (side > 0 ? 9 : 0)); if (r(0) * 4 + n > deep) continue;
        const p = S.at(s + 0.5 * r(1), side * (W.halfAt(s) + 0.5 + n * 0.62 + 0.4 * r(2)));
        if (road._stand(p)) road.crowd.push({ x: p.x, y: p.y, z: p.z, yaw: facing(p, (r(3) - 0.5) * 0.8), up: r(4) < 0.3 + 0.25 * near });
      }
    }
  }
}

/** Ferveur d'un lieu (0–1) : bend, virage (rad sur 44 m) ; climb, pente ; v, village proche (0–1) ; left, mètres jusqu'à la ligne. */
export const zeal = (bend, climb, v, left) => Math.min(1, Math.min(0.35, bend * 0.4) + Math.min(0.45, climb * 5) + (v > 0 ? 0.3 : 0) + 0.45 * Math.max(0, 1 - left / 7000));

/** Groupes le long de tout le parcours, des deux côtés ; rend [{x, y, z, yaw, up}]. */
export function fans(road) {
  const W = road.world, R = road.route, L = road.L, S = road.decor.site, sp = R.spacing, line = W.toS(W.pyrLen), end = line - 1000, start = W.toS(0), out = [], h = (i, k) => hash2(i, W.seed + 733 + k);
  const y = (s) => R.y[Math.max(0, Math.min(R.n - 1, Math.round(s / sp)))], a0 = {}, a1 = {};
  for (let i = 0, s = start + 12; s < end; i++, s += 26) {
    const v = L.villageW ? L.villageW[Math.min(R.n - 1, Math.round(s / sp))] : 0; if (v > 0.6 || S.again(s)) continue;      // le village a déjà le sien
    W.path.sample(s - 22, a0); W.path.sample(s + 22, a1);
    const bend = Math.acos(Math.max(-1, Math.min(1, a0.tx * a1.tx + a0.tz * a1.tz))), z = Math.min(1, zeal(bend, Math.max(0, (y(s + 60) - y(s - 60)) / 120), v, line - s) + 0.6 * Math.max(0, 1 - (s - start) / 350));
    // l'extérieur du virage d'abord, quand il y en a un ; l'autre côté, moins souvent
    const cross = a0.tx * a1.tz - a0.tz * a1.tx, first = bend > 0.25 ? (cross > 0 ? -1 : 1) : h(i, 1) < 0.5 ? -1 : 1;
    for (const [side, part] of [[first, 1], [-first, 0.65]]) {
      const g = side > 0 ? 1 : 0; if (h(i, 4 + g) > part * (0.55 + 0.45 * z)) continue;
      const n = 2 + Math.floor((8 + 24 * z) * h(i, 2 + 6 * g) ** 1.5), deep = Math.min(4, 1 + Math.floor(n / 7));
      for (let k = 0; k < n; k++) {
        const r = (j) => hash2(i * 64 + k + 32 * g, W.seed + 751 + j), u = s + (Math.floor(k / deep) - (n / deep - 1) / 2) * 0.8 + 0.4 * (r(0) - 0.5); if (!road._open(u, side)) continue;
        const c = S.at(u, side * (W.halfAt(u) + 0.95 + (k % deep) * 0.66 + (deep > 1 ? 0.35 * r(1) : 1.4 * r(1) ** 2)));
        if (road._stand(c)) out.push({ x: c.x, y: c.y, z: c.z, yaw: facing(c, (r(2) - 0.5) * 0.9), up: r(3) < 0.34 + 0.2 * z });
      }
    }
  }
  return out;
}

/** Part du public demandée dans les réglages (share : 0 à 1) ; toujours les mêmes, pour une course donnée. */
export const thin = (list, share, seed) => (share >= 1 ? list : list.filter((c, i) => hash2(i, seed + 977) < share));

/** list, sans ceux qui se marcheraient dessus : chacun garde APART mètres autour de lui ; le premier arrivé reste. */
export function apart(list, d = APART) {
  const cells = new Map(), key = (i, j) => i * 73856093 ^ j * 19349663, out = [];
  for (const c of list) {
    const i = Math.floor(c.x / d), j = Math.floor(c.z / d); let ok = true;
    for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) for (const q of cells.get(key(i + a, j + b)) || []) if ((q.x - c.x) ** 2 + (q.z - c.z) ** 2 < d * d) { ok = false; break; }
    if (!ok) continue;
    const k = key(i, j), l = cells.get(k); if (l) l.push(c); else cells.set(k, [c]);
    out.push(c);
  }
  return out;
}
