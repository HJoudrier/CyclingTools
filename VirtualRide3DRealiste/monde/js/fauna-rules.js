/* Virtual Ride 3D Réaliste — vie des animaux, sans affichage : où paissent les troupeaux, de quelles bêtes, et ce que fait chacune.
   La place et l'espèce viennent de la graine du monde (tous les joueurs d'une course voient les mêmes troupeaux) ; les gestes, non. */
import { hash2 } from './build-kit.js';

const TAU = 2 * Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Milieux où une espèce peut se tenir : pré, sous-bois (lisière), rocher d'altitude ; clear : distance libre au bord de la route (m) ; run : vitesse de fuite ou de course (m/s) ;
    flee : distance de la course (m) à laquelle elle s'enfuit ; follow : elle accompagne la course ; hop : elle avance par bonds (hopOf) ; giant : dinosaure, mené par js/fauna-legends.js ; spread : largeur de la bande où on le place, au-delà de clear (m) ; roam : elle marche plus qu'elle ne broute. */
const WOODS = { woods: true }, COATS = (...c) => c.map(([a, b]) => [a, b || a, 0]);

/** Par espèce : hauteur des pattes (m), pente maximale, nombre, écart entre bêtes (m), taille, robes [robe, seconde couleur, part des taches], tête baissée (rad), allure (m/s), pas (m), rayon (m). */
export const SPECIES = {
  cow: { leg: 0.98, steep: 0.34, n: [6, 13], gap: 4.2, size: [0.95, 1.06], coats: [['#e8e2d6', '#241f20', 0.52], ['#e9e3d8', '#8a3b1c', 0.55], ['#c9a878', '#c9a878', 0], ['#7a4526', '#7a4526', 0], ['#e4dccd', '#a9572c', 0.42]], one: true, down: 1.12, walk: 0.7, step: 0.24, r: 1.6, lie: 0.24 },
  sheep: { leg: 0.52, steep: 0.45, n: [14, 26], gap: 1.7, size: [0.9, 1.08], coats: [['#e9e2d2', '#2b2628', 0], ['#e6dfd0', '#cbb9a0', 0], ['#ded4c0', '#5a4436', 0]], one: true, down: 1.0, walk: 0.6, step: 0.13, r: 1, lie: 0.2 },
  goat: { leg: 0.62, steep: 0.6, n: [6, 12], gap: 2.3, size: [0.92, 1.1], coats: [['#8a5a34', '#2a2220', 0.35], ['#e4ddd0', '#e4ddd0', 0], ['#4a3a30', '#cdbfa8', 0.4], ['#a9784a', '#e2d8c8', 0.4]], one: false, down: 1.15, walk: 0.8, step: 0.15, r: 1, lie: 0.12 },
  horse: { leg: 1.08, steep: 0.3, n: [2, 6], gap: 6, size: [0.94, 1.06], coats: [['#6b3a1e', '#6b3a1e', 0], ['#8c5630', '#8c5630', 0], ['#3a2a22', '#3a2a22', 0], ['#cfc8bc', '#a9a39a', 0.4], ['#b98a56', '#b98a56', 0]], one: false, down: 1.5, walk: 1.1, step: 0.30, r: 2, lie: 0, follow: true },
  // basse-cour
  hen: { leg: 0.32, steep: 0.35, n: [5, 11], gap: 0.9, size: [0.9, 1.1], coats: COATS(['#b5592a', '#c9753a'], ['#efe9dd'], ['#2f2b2c', '#4a2f22'], ['#c79a5c', '#8a5a30']), one: false, down: 1.35, walk: 0.45, step: 0.09, r: 0.5, lie: 0 },
  duck: { leg: 0.32, steep: 0.35, n: [4, 9], gap: 0.9, size: [0.9, 1.1], coats: COATS(['#8d8578', '#1d6b45'], ['#8a6f50', '#7a6044'], ['#f0ece2']), one: false, down: 0.9, walk: 0.4, step: 0.08, r: 0.5, lie: 0.2 },
  goose: { leg: 0.32, steep: 0.35, n: [5, 10], gap: 1.3, size: [0.95, 1.1], coats: COATS(['#ece8de'], ['#ece8de'], ['#9a9288', '#6f665c']), one: false, down: 1.3, walk: 0.5, step: 0.09, r: 0.6, lie: 0.15 },
  // sauvages
  stag: { leg: 0.92, steep: 0.5, n: [1, 2], gap: 5, size: [0.98, 1.08], coats: COATS(['#8a5a34', '#4c3422'], ['#7a4c2a', '#3f2a1c']), one: true, down: 1.25, walk: 0.9, step: 0.24, r: 1.4, lie: 0, run: 7, flee: 15, ...WOODS },
  doe: { leg: 0.92, steep: 0.5, n: [3, 7], gap: 3, size: [0.86, 0.98], coats: COATS(['#a87446'], ['#96643a']), one: true, down: 1.25, walk: 0.9, step: 0.24, r: 1.3, lie: 0.2, run: 7, flee: 19, ...WOODS },
  ibex: { leg: 0.66, steep: 0.75, n: [3, 8], gap: 2.4, size: [0.9, 1.1], coats: COATS(['#8b6f50', '#4a3a2c'], ['#77604a', '#3d3026']), one: false, down: 1.1, walk: 0.8, step: 0.17, r: 1, lie: 0.2, run: 5, flee: 13, rock: true },
  kangaroo: { leg: 0.7, steep: 0.35, n: [3, 7], gap: 3.2, size: [0.9, 1.1], coats: COATS(['#a9744a', '#d9bd98'], ['#8f8073', '#cfc4b4']), one: true, down: 0.5, walk: 1.6, step: 0.2, r: 1.4, lie: 0, run: 7, follow: true, hop: true },
  bear: { leg: 0.7, steep: 0.5, n: [1, 3], gap: 4, size: [0.8, 1.12], coats: COATS(['#5d3f2a', '#4a3122'], ['#3f2c20', '#33241b']), one: true, down: 0.75, walk: 0.8, step: 0.22, r: 1.6, lie: 0, ...WOODS },
  panda: { leg: 0.7, steep: 0.4, n: [2, 4], gap: 3, size: [0.78, 0.95], coats: COATS(['#eeeae2', '#1f1d20']), one: true, down: 0.6, walk: 0.5, step: 0.17, r: 1.5, lie: 0.5, ...WOODS },
  fox: { leg: 0.34, steep: 0.6, n: [1, 2], gap: 3, size: [0.95, 1.1], coats: COATS(['#d2621f', '#f0ebe0'], ['#c4551a', '#f0ebe0']), one: true, down: 0.7, walk: 1.0, step: 0.13, r: 0.8, lie: 0, run: 6, flee: 11, roam: true, ...WOODS },
  wolf: { leg: 0.57, steep: 0.6, n: [2, 5], gap: 3, size: [0.92, 1.08], coats: COATS(['#77736e', '#c9c3b8'], ['#5c5753', '#a49c90'], ['#8f8474', '#d6ccba']), one: false, down: 0.6, walk: 1.2, step: 0.2, r: 1.1, lie: 0.15, run: 6.5, follow: true, roam: true, ...WOODS },
  boar: { leg: 0.42, steep: 0.5, n: [3, 7], gap: 1.8, size: [0.8, 1.1], coats: COATS(['#4b3f36', '#2a2421'], ['#5a4a3c', '#332b26']), one: true, down: 0.45, walk: 0.8, step: 0.14, r: 1, lie: 0.1, run: 6, flee: 14, ...WOODS },
  // disparus et fantastiques
  trex: { giant: true, leg: 4.65, steep: 0.34, n: [1, 1], gap: 14, size: [0.96, 1.08], coats: [['#6f7a3c', '#3c4524', 0.42], ['#7d5a34', '#43301f', 0.42]], one: true, down: 0.32, walk: 2.6, step: 1.5, r: 6, lie: 0, clear: 48, spread: 45, legend: true },
  diplo: { giant: true, leg: 4.64, steep: 0.34, n: [2, 3], gap: 17, size: [0.72, 1.0], coats: [['#7d8f8a', '#4f6663', 0.4], ['#94856c', '#665a48', 0.4]], one: true, down: 0.55, walk: 1.7, step: 1.1, r: 5, lie: 0, clear: 52, spread: 45, legend: true },
  unicorn: { leg: 1.08, steep: 0.35, n: [2, 4], gap: 5, size: [0.95, 1.05], coats: COATS(['#f4f1f7', '#e7d8f2']), one: true, down: 1.5, walk: 1.1, step: 0.3, r: 2, lie: 0, follow: true, legend: true },
};
/** Espèces des troupeaux à cloches (js/audio-scape.js). */
export const BELLS = ['cow', 'sheep', 'goat'];

/** Espèce d'un troupeau : t (0–1), altitude (m), sud, pente du pré. */
export function herdKind(t, alt, south, slope) {
  if (slope > 0.27) return t < 0.55 ? 'goat' : 'sheep';
  if (south) return t < 0.42 ? 'sheep' : t < 0.68 ? 'goat' : t < 0.88 ? 'horse' : 'cow';
  if (alt > 1100) return t < 0.52 ? 'cow' : t < 0.74 ? 'sheep' : t < 0.92 ? 'goat' : 'horse';
  return t < 0.48 ? 'cow' : t < 0.70 ? 'sheep' : t < 0.90 ? 'horse' : 'goat';
}

// rien du relief entre l'œil d'un coureur, back mètres avant, et le dos des bêtes (up : sa hauteur) ; o.hides, s'il est donné : ni forêt ni maison devant un géant
function seen(o, s, q, up = 0.9, back = 30) {
  const e = o.at(s - back, 0); if (up > 2 && !Number.isFinite(e.x)) return false;
  const y0 = o.height(e.x, e.z) + 1.6, y1 = o.height(q.x, q.z) + up;
  if (up > 2 && o.hides) for (let k = 1; k < 16; k++) if (o.hides(e.x + (q.x - e.x) * k / 16, e.z + (q.z - e.z) * k / 16)) return false;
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

/** Animal sauvage d'un lieu. q : tirage 0–1 ; o : {alt (m), slope, woods (sous-bois ou lisière), rock, wet (eau proche), farm (village proche), south}. */
export function wildKind(q, o) {
  const pick = (list) => { let sum = 0, k = 0; for (const e of list) sum += e[1]; for (let t = q * sum; k < list.length - 1 && t >= list[k][1]; k++) t -= list[k][1]; return list[k][0]; };
  if (o.rock || o.slope > 0.5) return 'ibex';
  if (o.farm) return pick([['hen', 5], ['goose', 3], ['duck', o.wet ? 4 : 1.5]]);
  if (o.wet) return pick([['duck', 5], ['goose', 4], ['doe', 2], ['fox', 1]]);
  if (o.woods) return pick([['doe', 3], ['stag', 2.5], ['boar', 3], ['fox', 2], ['wolf', 2], ['bear', 2.4], ['panda', 1.2]]);
  if (o.alt > 1500) return pick([['ibex', 5], ['doe', 1.5], ['wolf', 1.5], ['fox', 1], ['bear', 1]]);
  return pick([['kangaroo', o.south ? 4 : 2.4], ['doe', 2.5], ['fox', 1.6], ['hen', 1.5], ['goose', 1.5], ['stag', 1.2], ['panda', 0.35]]);
}

/**
 * Bêtes sauvages et de basse-cour, entre les troupeaux (herds), puis les créatures (legends), une tous les 2 km environ, chacune à son tour.
 * o : comme planHerds, avec place(x, z) → {alt, slope, woods, dense (en plein bois), rock, wet, farm} ou null, et fits(kind, x, z) : ce lieu lui convient-il ?
 * Rend {wild: [troupeau…], legends: [troupeau ou {kind: 'dragon', s, side, seed}…]}.
 */
export function planWild(o, herds) {
  const wild = [], legends = [], q = 90, far = (x, z, r, L) => L.every((h) => h.x === undefined || Math.hypot(h.x - x, h.z - z) > h.r + r + 6);
  const add = (L, kind, s, p, seed, t) => { const S = SPECIES[kind], n = Math.round(S.n[0] + (S.n[1] - S.n[0]) * t); L.push({ s, x: p.x, z: p.z, kind, n, r: S.legend ? 20 : Math.min(18, S.gap * Math.sqrt(n) * 0.75 + 3), seed }); };
  // les créatures choisissent d'abord : il leur faut de la place
  const CAST = ['trex', 'unicorn', 'dragon', 'diplo'], first = Math.floor(hash2(o.seed, 811) * CAST.length), len = o.s1 - o.s0, m = Math.max(1, Math.round(len / 2000));
  for (let i = 0; i < m; i++) {
    const a = o.s0 + len * (i + 0.12) / m, b = len * 0.76 / m, h = (k) => hash2(i * 64 + k, o.seed + 907);
    // celle dont c'est le tour ; si aucun pré du tronçon ne lui convient, la suivante ; le dragon, lui, a tout le ciel
    for (let c = 0, ok = false; c < CAST.length && !ok; c++) {
      const kind = CAST[(first + i + c) % CAST.length], S = SPECIES[kind];
      if (kind === 'dragon') { legends.push({ kind, s: a + b * h(1), side: h(2) < 0.5 ? -1 : 1, seed: Math.floor(h(3) * 1e6) }); break; }
      for (let k = 0; k < 18 && !ok; k++) {
        const s = a + b * ((k + h(4 + c)) / 18), side = (k + (h(9) < 0.5 ? 0 : 1)) % 2 ? 1 : -1, lat = side * (o.half(s) + (S.clear || 7) + 2.5 + (S.spread || 9) * hash2(i * 64 + k, o.seed + 911 + c)), p = o.at(s, lat);
        if (!o.fits(kind, p.x, p.z) || !far(p.x, p.z, 12, legends) || !(S.giant ? [110, 65, 20].every((d) => seen(o, s, p, 3.5, d)) : seen(o, s, p))) continue;
        add(legends, kind, s, p, Math.floor(h(20 + k) * 1e6), h(40 + k)); ok = true;
      }
    }
  }
  for (let i = Math.ceil(o.s0 / q); i * q < o.s1; i++) for (const side of [-1, 1]) {
    const h = (k) => hash2(i * 2 + (side > 0 ? 1 : 0), o.seed + 701 + k); if (h(0) > 0.6 * o.k) continue;
    for (let k = 0; k < 3; k++) {
      const s = (i + (h(1) - 0.5) * 0.7 + 0.12 * k) * q, p = o.at(s, side * (o.half(s) + 8 + 7 * (k + h(2)))), e = Number.isFinite(p.x) ? o.place(p.x, p.z, s) : null; if (!e) continue;
      if (e.dense) continue;      // en plein bois, les branches cachent tout : les bêtes se tiennent en lisière
      const kind = wildKind(h(3), Object.assign({ south: o.south }, e));
      if (SPECIES[kind].leg < 0.33 && k) continue;      // une poule au fond du pré se perd dans l'herbe
      if (!o.fits(kind, p.x, p.z) || !far(p.x, p.z, 7, herds) || !far(p.x, p.z, 10, legends) || !far(p.x, p.z, 7, wild) || !seen(o, s, p)) continue;
      add(wild, kind, s, p, Math.floor(h(5) * 1e6), h(4)); break;
    }
  }
  return { wild, legends };
}

/** Les bêtes d'un troupeau : ok(x, z) : la place est-elle libre ? r : tirage 0–1. */
export function members(herd, ok, r) {
  const S = SPECIES[herd.kind], out = [], one = Math.floor(hash2(herd.seed, 3) * S.coats.length);
  for (let k = 0; k < herd.n * 5 && out.length < herd.n; k++) {
    const a = r() * TAU, d = herd.r * Math.sqrt(r()), x = herd.x + Math.cos(a) * d, z = herd.z + Math.sin(a) * d;
    if (!ok(x, z) || out.some((m) => Math.hypot(m.x - x, m.z - z) < S.gap * 0.62)) continue;
    out.push({ kind: herd.kind, herd, x, z, yaw: r() * TAU, size: S.size[0] + (S.size[1] - S.size[0]) * r(), coat: S.coats[S.one ? one : Math.floor(r() * S.coats.length)], seed: r() * 40, head: S.down * r(), phase: r(), gait: 0, v: 0, lie: r() < S.lie ? 1 : 0, state: r() < (S.roam ? 0.3 : 0.7) ? 'graze' : 'look', t: r() * 9, goal: 0 });
    const m = out[out.length - 1]; if (m.lie) { m.state = 'lie'; m.head = 0; }
  }
  return out;
}

const turn = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };

/* Un bond : l'appui au milieu de la phase (0,5), le reste en l'air. */
const HOP = 0.95, AIR = 0.62, LAND = (1 - AIR) / 2;     // s par bond ; part passée en l'air
/** Le bond du moment d'une bête qui saute (m.phase, m.v) : up (m), une vraie chute libre ; lean (rad) : le nez monte à l'envol, descend à la réception. */
export function hopOf(m) {
  const k = clamp(m.v / 4, 0, 1) * 0.55 + clamp(m.v / 0.8, 0, 1) * 0.45, q = ((m.phase + 0.5) % 1 - LAND) / AIR;       // k : petits sauts au pas, grands en course
  return q <= 0 || q >= 1 ? { up: 0, lean: 0 } : { up: 9.81 / 8 * (HOP * AIR) ** 2 * 4 * q * (1 - q) * k, lean: 0.16 * (1 - 2 * q) * k };
}
/** Un bond par seconde environ, à toutes les allures : c'est la longueur du bond qui change. En s'arrêtant, elle finit son saut. */
function hopOn(m, dt, go) {
  const d = dt / HOP; if (m.v < 0.05 && !go && Math.abs(m.phase - 0.5) < LAND) return;
  m.phase = (m.phase + d) % 1;
}

/**
 * Fait vivre une bête pendant dt. race : {d (m, distance à la course), yaw (sens de la course), v (m/s)} ; ok(x, z) : peut-elle aller là ? r : tirage 0–1.
 * États : graze (broute), look (regarde), walk (avance), lie (couchée), run (un cheval accompagne la course).
 */
export function live(m, dt, race, ok, r) {
  const S = SPECIES[m.kind]; m.t -= dt;
  // un cheval, une licorne ou un loup accompagne la course ; un cerf ou un sanglier s'en écarte
  if ((S.follow || S.flee) && !m.lie && m.state !== 'run' && race.d < (S.flee || 34) && race.v > 3 && !m.ran) {
    m.ran = true; if (r() < (S.flee ? 0.85 : 0.55)) { m.state = 'run'; m.t = (S.flee ? 2.5 : 4) + 4 * r(); m.goal = S.flee && race.x !== undefined ? Math.atan2(m.x - race.x, m.z - race.z) + (r() - 0.5) * 0.7 : race.yaw; }
  }
  if (race.d > 90) m.ran = false;
  if (m.state !== 'run' && !m.lie && race.d < (S.legend ? 55 : 26) && !m.saw) { m.saw = true; if (r() < (S.legend ? 1 : 0.6)) { m.call = true; m.state = 'look'; m.t = 3 + 5 * r(); } }
  if (race.d > 60) m.saw = false;
  if (m.t <= 0) {
    const q = r();
    if (m.state === 'lie') m.t = 20 + 40 * r();
    else if (m.state !== 'walk' && q < (S.roam ? 0.85 : m.state === 'graze' ? 0.45 : 0)) { m.state = 'walk'; m.t = (S.roam ? 5 : 2) + 4 * r(); const out = Math.hypot(m.x - m.herd.x, m.z - m.herd.z) > m.herd.r * 0.8; m.goal = out ? Math.atan2(m.herd.x - m.x, m.herd.z - m.z) : m.yaw + (r() - 0.5) * 2.2; }
    else if (m.state === 'graze' && q < 0.65) { m.state = 'look'; m.t = 2 + 5 * r(); }
    else { m.state = 'graze'; m.t = 6 + 14 * r(); }
  }
  const run = m.state === 'run', go = run ? S.run || 6.2 : m.state === 'walk' ? S.walk : 0;
  m.v += clamp(go - m.v, -3 * dt, (run ? 3.5 : 0.8) * dt);
  if (go) m.yaw += clamp(turn(m.goal - m.yaw), -1.3 * dt, 1.3 * dt);
  if (m.v > 0.01) {
    const x = m.x + Math.sin(m.yaw) * m.v * dt, z = m.z + Math.cos(m.yaw) * m.v * dt;
    if (ok(x + Math.sin(m.yaw) * S.r, z + Math.cos(m.yaw) * S.r)) { m.x = x; m.z = z; m.moved = true; } else { m.v = 0; m.state = 'look'; m.t = 1.5 + 3 * r(); }
  }
  const amp = S.step * clamp(m.v / S.walk, 0, run ? 2 : 1);
  m.gait += (amp - m.gait) * Math.min(1, dt * 5);
  if (S.hop) hopOn(m, dt, go); else m.phase = (m.phase + dt * m.v / Math.max(0.2, 4 * S.step * (run ? 2 : 1))) % 1;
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

/**
 * Vol d'un dragon autour d'un point qui file devant la course : t (s), near (0 : au loin, 1 : en place) ; rend {x, y, z (m, depuis ce point), fire (0–1 : avancée du jet),
 * out (0–1 : fin du jet), roar (vrai au départ du jet)}. Un grand huit étiré, à une trentaine de mètres du sol ; un jet de flammes toutes les 9 s.
 */
export function dragonFly(t, near) {
  const a = t * 0.26, k = 1 + 3.2 * (1 - near), c = t % 9, on = clamp((c - 4) * 1.5, 0, 1), off = clamp((c - 7) * 1.5, 0, 1);
  return { x: 46 * Math.sin(a) * k, y: 27 + 6 * Math.sin(a * 1.7) + 110 * (1 - near) * (1 - near), z: 30 * Math.sin(2 * a) * k, fire: near > 0.9 ? on : 0, out: off, roar: c > 3.4 && c < 4 };
}
