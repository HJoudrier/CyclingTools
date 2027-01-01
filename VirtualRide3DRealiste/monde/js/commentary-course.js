/* Virtual Ride 3D Réaliste — le parcours lu d'avance pour les commentateurs (calcul pur, testé sous Node) : montées, descentes et secteurs, avec leur
   nom quand ils sont connus (commentaires/lieux-*.md, reconnus à leurs coordonnées : le pied, puis le sommet, dans ce sens), leur longueur, leur
   pente, leur dénivelé et leur profil ; puis les phrases qui les annoncent. RaceReader (js/commentary-core.js) les dit au passage de la course. */
import { trad } from './langue.js';
import { SCENES, PLACES, near, scenesFor } from './commentary-lines.js';
import { passages } from './commentary-places.js';

const STEP = 25;           // m : pas du profil
const RAD = Math.PI / 180, R = 6371008.8;
const CELL = 0.004;        // degrés : case de recherche des lieux
const SHORT = 2500;        // m : en dessous, une côte ; un mur si elle est raide

/** Profil régulier : {n, lat, lon, ele (ou null), len}. pts : [{lat, lon, ele}] ; length : longueur du jeu (m). */
export function profile(pts, length) {
  const d = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) d[i] = d[i - 1] + R * Math.hypot((pts[i].lat - pts[i - 1].lat) * RAD, (pts[i].lon - pts[i - 1].lon) * RAD * Math.cos(pts[i].lat * RAD));
  const total = d[pts.length - 1], len = length > 0 ? length : total, k = total / len, n = Math.floor(len / STEP) + 1;
  const flat = pts.some((p) => !Number.isFinite(p.ele) || p.ele === null);
  const P = { n, len, lat: new Float64Array(n), lon: new Float64Array(n), ele: flat ? null : new Float64Array(n) };
  for (let i = 0, j = 0; i < n; i++) {
    const x = i * STEP * k;
    while (j < pts.length - 2 && d[j + 1] < x) j++;
    const a = pts[j], b = pts[j + 1] || a, t = d[j + 1] > d[j] ? Math.min(1, (x - d[j]) / (d[j + 1] - d[j])) : 0;
    P.lat[i] = a.lat + (b.lat - a.lat) * t; P.lon[i] = a.lon + (b.lon - a.lon) * t;
    if (P.ele) P.ele[i] = a.ele + (b.ele - a.ele) * t;
  }
  return P;
}

/** Passages du parcours par les lieux connus, dans l'ordre : [{place, i0, i1}] (indices du profil). */
export function findPlaces(P, places = PLACES) {
  const grid = new Map(), key = (la, lo) => Math.floor(la / CELL) + ':' + Math.floor(lo / CELL);
  for (let i = 0; i < P.n; i++) { const k = key(P.lat[i], P.lon[i]); const g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); }
  const dist = (i, q) => R * RAD * Math.hypot(P.lat[i] - q[0], (P.lon[i] - q[1]) * Math.cos(q[0] * RAD));
  const found = [];
  for (const place of places) {
    const near1 = [], span = place.len / STEP;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of grid.get(key(place.b[0] + a * CELL, place.b[1] + b * CELL)) || []) { const e = dist(i, place.b); if (e < 180) near1.push([i, e]); }
    near1.sort((x, y) => x[0] - y[0]);
    // un passage : une suite d'indices voisins ; on garde le point le plus proche
    for (let q = 0; q < near1.length;) {
      let best = near1[q], z = q + 1;
      while (z < near1.length && near1[z][0] - near1[z - 1][0] < 12) { if (near1[z][1] < best[1]) best = near1[z]; z++; }
      q = z;
      const i1 = best[0], slack = Math.max(8, 0.25 * span);
      let i0 = -1, e0 = 220;
      for (let i = Math.max(0, Math.round(i1 - span - slack)); i <= i1 - span + slack && i < i1; i++) { const e = dist(i, place.a) + Math.abs(i1 - i - span) * 2; if (e < e0) { e0 = e; i0 = i; } }
      if (i0 >= 0) found.push({ place, i0, i1, e: e0 + best[1] });
    }
  }
  // deux lieux au même endroit : le mieux placé
  found.sort((a, b) => a.e - b.e);
  const out = [], climb = (f) => f.place.kind === 'montee';
  for (const f of found) if (!out.some((g) => climb(g) === climb(f) && Math.min(f.i1, g.i1) - Math.max(f.i0, g.i0) > 0.5 * Math.min(f.i1 - f.i0, g.i1 - g.i0))) out.push(f);
  return out.sort((a, b) => a.i0 - b.i0);
}

/** Montée mesurée sur le profil : {len, gain, avg, km (% du kilomètre le plus raide), shape}. */
export function measure(P, i0, i1) {
  const E = P.ele, len = (i1 - i0) * STEP, g = (a, b) => 100 * (E[b] - E[a]) / ((b - a) * STEP), avg = g(i0, i1);
  // sur 1 km : sur une distance plus courte, le relief du tracé n'est pas assez précis pour annoncer un chiffre
  let km = 0; for (let i = i0; i + 40 <= i1; i++) km = Math.max(km, g(i, i + 40));
  const seg = Math.max(8, Math.min(40, Math.floor((i1 - i0) / 5))), G = [];
  for (let i = i0; i + seg <= i1; i += seg) G.push(g(i, i + seg));
  const sd = Math.sqrt(G.reduce((s, x) => s + (x - avg) ** 2, 0) / Math.max(1, G.length)), third = Math.floor((i1 - i0) / 3);
  const first = third > 3 ? g(i0, i0 + third) : avg, last = third > 3 ? g(i1 - third, i1) : avg;
  const shape = len < SHORT && avg >= 8 ? 'mur' : avg < 4 && len > 1500 && sd < 2.5 ? 'roulante' : last > avg + 1.8 ? 'finit.raide' : first > avg + 1.8 ? 'commence.raide'
    : len < 1500 ? null : sd > 2.2 ? 'irreguliere' : len >= 15000 ? 'longue' : sd < 1.4 ? 'reguliere' : null;
  return { len, gain: E[i1] - E[i0], avg, km, shape };
}

/** Descente qui suit le sommet i : {i0, i1, len, shape} ou null (moins de 2,5 km, ou trop douce). */
export function descent(P, i) {
  const E = P.ele, j0 = i; let j = i, low = i;
  // on descend tant que la route ne remonte pas de plus de 25 m, et ne reste pas plate plus de 1,5 km
  while (j < P.n - 1 && E[j] - E[low] < 25 && (j - low) * STEP < 1500) { j++; if (E[j] < E[low] - 0.5) low = j; }
  const len = (low - j0) * STEP, avg = len ? 100 * (E[j0] - E[low]) / len : 0;
  if (len < 2500 || avg < 3.5) return null;
  // virages : changement de cap sur 50 m, au-delà de 35 degrés
  const cap = (a) => Math.atan2((P.lon[a + 1] - P.lon[a]) * Math.cos(P.lat[a] * RAD), P.lat[a + 1] - P.lat[a]);
  let turns = 0;
  for (let a = j0 + 1; a < low - 2; a++) { let t = Math.abs(cap(a + 2) - cap(a - 1)); if (t > Math.PI) t = 2 * Math.PI - t; if (t > 0.6) { turns++; a += 3; } }
  const perKm = turns / (len / 1000);
  return { i0: j0, i1: low, len, avg, shape: perKm > 2.4 ? 'technique' : avg > 8 ? 'raide' : perKm < 1.2 ? 'rapide' : null };
}

/** Passages du parcours à portée des lieux du savant (js/commentary-places.js) ; o : comme pour roadbook. */
export function spotsOn(o, spots) { const P = profile(o.pts, o.length); return passages(P, spots, (i) => o.toS(Math.min(P.len, i * STEP))); }

/**
 * Le livre de route : {items, total (dénivelé, m), koms, secs}. Chaque élément : {type: 'montee' | 'secteur', s0, s1 (abscisses du monde), name, place, cat, len,
 * gain, avg, max (pente maximale officielle), km, stars, shape, paved, kind, down (descente qui suit), left (m du sommet à l'arrivée), last, finish, again (déjà passé ici)}.
 * o : {pts, length, toS (m du jeu → abscisse du monde), koms: [{s0, s1, cat}], sectors: [{s0, s1, title}]}
 */
export function roadbook(o, places = PLACES) {
  const P = profile(o.pts, o.length), S = (i) => o.toS(Math.min(P.len, i * STEP)), items = [];
  // abscisse du monde → indice du profil (toS est croissante)
  const idx = (s) => { let a = 0, b = P.n - 1; while (a < b) { const m = (a + b) >> 1; if (S(m) < s) a = m + 1; else b = m; } return a; };
  const got = findPlaces(P, places), climbs = got.filter((f) => f.place.kind === 'montee' && P.ele && P.ele[f.i1] - P.ele[f.i0] > 0.45 * f.place.len * (f.place.avg || 2) / 100);
  const koms = (o.koms || []).map((k) => ({ i0: idx(k.s0), i1: idx(k.s1), cat: k.cat })).filter((k) => k.i1 - k.i0 >= 8);
  for (const c of climbs) {
    const p = c.place, m = measure(P, c.i0, c.i1), k = koms.find((q) => !q.used && (Math.abs(q.i1 - c.i1) * STEP < Math.max(400, 0.15 * p.len) || Math.min(q.i1, c.i1) - Math.max(q.i0, c.i0) > 0.6 * (q.i1 - q.i0)));
    if (k) k.used = true;
    const avg = p.avg || m.avg;
    items.push({ type: 'montee', i0: c.i0, i1: c.i1, name: p.name, place: p, cat: k ? k.cat : null, len: p.len, gain: p.len * avg / 100, avg, max: p.max, km: m.km, shape: m.shape, paved: p.paved });
  }
  for (const k of koms) if (!k.used) {
    const m = P.ele ? measure(P, k.i0, k.i1) : { len: (k.i1 - k.i0) * STEP, gain: 0, avg: 0, km: 0, shape: null };
    items.push(Object.assign({ type: 'montee', i0: k.i0, i1: k.i1, name: null, place: null, cat: k.cat, max: null, paved: false }, m));
  }
  const top = items.filter((x) => x.type === 'montee').sort((a, b) => a.i1 - b.i1);
  top.forEach((x, j) => { if (P.ele) x.down = descent(P, x.i1); x.last = j === top.length - 1; x.finish = (P.n - 1 - x.i1) * STEP < 700; if (x.down && x.down.i1 > (top[j + 1] ? top[j + 1].i0 + 8 : Infinity)) x.down = null; });
  const zones = got.filter((f) => f.place.kind !== 'montee'), secs = [];
  for (const z of o.sectors || []) {
    const i0 = idx(z.s0), i1 = Math.max(i0 + 1, idx(z.s1)), kind = z.title.startsWith('SECTEUR') || z.title === trad('SECTEUR PAVÉ') ? 'paves' : 'chemin';
    // une côte pavée se raconte comme une côte ; le tracé place parfois ses pavés un peu après
    const hill = top.find((c) => c.paved && i0 < c.i1 + 40 && i1 > c.i0 && i1 - i0 < 1.6 * (c.i1 - c.i0) + 8);
    if (hill) { hill.paved = true; continue; }
    const f = zones.find((q) => (q.place.kind === kind) && (Math.min(q.i1, i1) - Math.max(q.i0, i0) > 0.4 * Math.max(q.i1 - q.i0, i1 - i0) || Math.abs(q.i0 + q.i1 - i0 - i1) < 14)), p = f && f.place;
    const x = { type: 'secteur', i0, i1, kind, name: p ? p.name : null, place: p || null, stars: p ? p.stars : 0, len: p ? p.len : (i1 - i0) * STEP };
    secs.push(x); items.push(x);
  }
  if (secs.length > 1) secs[secs.length - 1].last = true;
  items.sort((a, b) => a.i0 - b.i0);
  const seen = new Set();
  for (const x of items) { x.s0 = S(x.i0); x.s1 = S(x.i1); x.left = (P.n - 1 - x.i1) * STEP; if (x.down) { x.down.s0 = S(x.down.i0); x.down.s1 = S(x.down.i1); } x.again = !!x.name && seen.has(x.name); if (x.name) seen.add(x.name); }
  let total = 0; if (P.ele) for (let i = 8, ref = P.ele[0]; i < P.n; i += 8) { const d = P.ele[i] - ref; if (d > 3) { total += d; ref = P.ele[i]; } else if (d < 0) ref = P.ele[i]; }
  return { items, total, koms: top.length, secs: secs.length, chemins: secs.length > 0 && secs.every((x) => x.kind === 'chemin'), len: P.len };
}

/* ---------- phrases ---------- */
const by = (key, voice) => (key ? key + '@' + voice : null);
const has = (key) => (SCENES[key] ? key : null);

/** Chiffres d'une montée ou d'un secteur, dits par une même voix : clés (« clé@voix »). */
export function facts(x, voice = 'meneur') {
  if (x.type === 'secteur') return [near('secteur.longueur', x.len, 0.1), x.stars ? 'secteur.etoiles.' + x.stars : null].filter(Boolean);
  const K = [by(near('longueur', x.len), voice)];
  if (x.avg >= 1.8) K.push(by(near('pente.moyenne', x.avg, 0.06), voice));
  if (x.gain >= 90) K.push(by(near('denivele', x.gain), voice));
  if (x.max) K.push(by(near('pente.max', x.max, 0.04), voice)); else if (x.len > 2500 && x.km >= x.avg + 1) K.push(by(near('pente.km', x.km, 0.06), voice));
  return K.filter(Boolean);
}
const looks = (x) => (x.type === 'montee' ? [x.paved ? 'montee.pavee' : null, x.shape && !(x.paved && x.shape === 'mur') ? 'montee.' + x.shape : null].filter(Boolean) : []);

/** Une difficulté qui compte : annoncée de plus loin, et commentée plus longuement. */
export const big = (x) => !!(x.place && x.place.major) || x.stars >= 4 || (x.type === 'montee' && x.gain >= 400);

/** Annonce avant d'y arriver ; dist : distance restante (m). */
export function announce(x, dist, voice) {
  const first = x.name && has('annonce|' + x.name), K = [big(x) ? near('annonce', Math.round(dist / 1000), 0.2) : null];
  K.push(first || (x.type === 'montee' ? 'annonce.montee' : x.kind === 'chemin' ? 'annonce.chemin' : 'annonce.paves'));
  if (x.again) return [...K.slice(1), 'annonce.encore', x.last && x.type === 'montee' && !x.finish ? near('reste', x.left / 1000, 0.12) : null].filter(Boolean);
  K.push(...facts(x, voice), ...looks(x));
  if (x.type === 'montee' && x.finish) K.push('annonce.arrivee');
  else if (x.type === 'montee' && x.last) K.push('annonce.dernier', near('reste', x.left / 1000, 0.12));
  else if (x.down && big(x)) K.push('apres.descente');
  else if (x.stars >= 5) K.push('annonce.cle');
  else if (x.type === 'secteur' && x.last) K.push('secteur.final');
  return K.filter(Boolean);
}

/** À l'entrée ; told : l'annonce a été faite ; race : l'épreuve disputée (un récit peut être réservé à une autre). */
export function enter(x, told, voice, race) {
  const tale = x.name && scenesFor('recit|' + x.name, race).length ? 'recit|' + x.name : null, foot = x.name && has('pied|' + x.name);
  const K = [foot || (x.type === 'montee' ? (x.cat === null ? (x.name && !told ? has('annonce|' + x.name) : null) : 'col.pied.' + Math.max(0, Math.min(4, x.cat))) : x.kind === 'chemin' ? 'gravier' : 'paves')];
  if (!told && !x.again) K.push(...(foot || x.type === 'secteur' || x.cat !== null || x.name ? facts(x, voice) : []));
  if (tale) K.push(tale); else if (x.type === 'montee' && K[0]) K.push(told || !looks(x).length ? ((x.cat === null ? x.gain >= 350 : x.cat <= 2) ? 'col.dur.avis' : 'col.facile.avis') : looks(x)[0]);
  return K.filter(Boolean);
}

/** Au sommet : la descente qui suit. */
export function over(x) { return x.down ? [near('descente', x.down.len / 1000, 0.15), x.down.shape ? 'descente.' + x.down.shape : null].filter(Boolean) : []; }

/** Le programme du jour, peu après le départ. */
export function programme(B) {
  if (!B.items.length || B.len < 15000) return [];
  const perKm = B.total / (B.len / 1000), S = B.secs, K = [];
  K.push(S >= 4 ? (B.chemins ? 'programme.chemins' : 'programme.paves') : perKm > 20 ? 'programme.montagne' : perKm > 9 ? 'programme.vallonne' : 'programme.plat');
  if (S >= 2) K.push(near('programme.secteurs', S, 0.001)); else if (B.koms >= 2) K.push(near('programme.montees', B.koms, 0.001));
  if (S < 4) K.push(near('programme.denivele', B.total, 0.12));
  const star = B.items.filter((x) => x.name && has('phare|' + x.name)).sort((a, b) => (b.stars || 0) - (a.stars || 0) || (b.gain || 0) * (b.avg || 0) - (a.gain || 0) * (a.avg || 0) || b.len - a.len)[0];
  if (star) K.push('phare|' + star.name);
  return K.filter(Boolean);
}
