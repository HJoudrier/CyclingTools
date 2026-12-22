/* Virtual Ride 3D Réaliste — règles de répartition de la végétation (logique pure, sans three.js ni WebGL, testée à part) :
   tirages déterministes par cellule, essences selon l'altitude, l'exposition et l'humidité, strates du sous-bois et des lisières,
   fleurs des prés, pierres et bois mort. Tout dépend de la graine du monde et de la position : tous les joueurs voient les mêmes plantes. */

/** Générateur pseudo-aléatoire (mulberry32). */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Graine d'une cellule (i, j) d'une grille du monde. */
export function cellSeed(i, j, seed, salt) { return (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul((seed | 0) + (salt | 0) * 7919, 83492791)) >>> 0; }

/** Hachage stable (0–1) d'une position du monde (au centimètre). */
export function hash2(x, z) { let h = Math.imul(Math.round(x * 100), 374761393) ^ Math.imul(Math.round(z * 100), 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Bruit de valeur lent (taches de quelques mètres à quelques dizaines de mètres). */
export function patch(x, z, size, seed) {
  const fx = x / size, fz = z / size, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const h = (i, j) => { let v = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed | 0, 1274126177); v = Math.imul(v ^ (v >>> 13), 1103515245); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  const u = tx * tx * (3 - 2 * tx), v = tz * tz * (3 - 2 * tz);
  return (h(ix, iz) * (1 - u) + h(ix + 1, iz) * u) * (1 - v) + (h(ix, iz + 1) * (1 - u) + h(ix + 1, iz + 1) * u) * v;
}

/** Colonie (0–1) : taches de tailles variées aux contours nets, propres à chaque espèce (sel différent). */
export function colony(x, z, seed) { return sm(0.50, 0.70, 0.52 * patch(x, z, 31, seed) + 0.32 * patch(x, z, 12, seed + 1) + 0.16 * patch(x, z, 4.5, seed + 2)); }

/** Part de bruyère (0–1) d'un point de lande : par plaques, entre l'étage montagnard et le haut des alpages. */
export function ling(x, z, alt, seed) { return sm(0.55, 0.68, 0.7 * patch(x, z, 44, seed + 61) + 0.3 * patch(x, z, 13, seed + 62)) * sm(300, 750, alt) * (1 - sm(2050, 2350, alt)); }

/** La callune fleurit de la mi-juillet à septembre. doy : jour de l'année. */
export function bloom(doy) { return doy >= 196 && doy <= 275; }

/** Espèces posées par le fil du terrain (terrain-worker.js, SP). */
export const SPECIES = ['broadleaf', 'spruce', 'pine', 'poplar', 'birch', 'cypress', 'olive', 'fruit', 'willow', 'bush', 'rock', 'hay', 'vine'];

/**
 * Essence d'un arbre : le fil du terrain ne connaît que des familles (feuillu, résineux…) ; l'altitude, l'exposition et un tirage
 * stable choisissent l'essence. h : tirage 0–1 ; c : {alt (m), south (versant ou pays du Sud), north (0–1 : versant à l'ombre)}.
 */
export function treeKind(sp, h, c) {
  const alt = c.alt, h2 = (h * 57.31) % 1;
  if (sp === 'broadleaf' || sp === 'spruce' || sp === 'pine') if (h2 < 0.014) return 'snag';
  if (sp === 'broadleaf') {
    const beech = 0.35 + 0.5 * sm(400, 1000, alt) + 0.15 * (c.north || 0);
    return h < beech ? 'beech' : 'oak';
  }
  if (sp === 'spruce') {
    const larch = 0.05 + 0.45 * sm(1350, 1900, alt), fir = (0.30 + 0.15 * (c.north || 0)) * (1 - sm(1500, 1900, alt));
    return h < larch ? 'larch' : h < larch + fir ? 'fir' : 'spruce';
  }
  if (sp === 'pine') return c.south && alt < 500 && h < 0.35 ? 'parasol' : 'pine';
  return sp;
}

/**
 * Strate basse d'un point : liste de tirages {kind, p (probabilité par m²), …} selon le milieu.
 * c : {cover (nom), alt, slope, roadD, half, north, wet (0–1), green, flowers, dry, bare, shade (0–1 : couvert des arbres)}.
 * Rend un objet {plante: densité par m²} réutilisé (out).
 */
export const PLANT_KEYS = ['fern', 'myrtle', 'herb', 'ivy', 'sapling', 'bush', 'bushlow', 'heath', 'juniper', 'rhodo', 'tussock', 'log', 'stump', 'branch', 'stone', 'boulder', 'straw', 'graminee', 'daisy', 'buttercup', 'dandelion', 'bell', 'poppy', 'umbel', 'spike', 'rosette', 'heather', 'reed'];
export function understory(c, out) {
  for (const k of PLANT_KEYS) out[k] = 0;
  const road = c.roadD - c.half, off = sm(0.9, 2.2, road);         // rien sur l'accotement même
  if (off <= 0) return out;
  const g = c.green, fl = c.flowers * g * off, low = 1 - sm(900, 1500, c.alt), high = sm(900, 1500, c.alt), steep = 1 - sm(0.9, 1.3, c.slope);
  const edge = Math.max(0, 1 - Math.abs(road - 3.2) / 2.2);         // talus : herbes folles, ombelles, coquelicots
  switch (c.cover) {
    case 'FOREST':
      out.fern = (0.16 + 0.22 * (c.north || 0) + 0.15 * c.wet) * (0.35 + 0.65 * low) * steep;
      out.myrtle = 0.34 * high * steep; out.herb = 0.07 * steep; out.ivy = 0.10 * low; out.sapling = 0.018; out.bush = 0.020;
      out.log = 0.0035; out.stump = 0.0045; out.branch = 0.05; out.stone = 0.05; out.boulder = 0.004 + 0.012 * high; out.straw = 0.05;
      break;
    case 'MEADOW': case 'ORCHARD':
      out.graminee = 0.34 * off; out.daisy = 0.20 * fl; out.buttercup = 0.16 * fl; out.dandelion = 0.10 * fl; out.bell = 0.10 * fl * (0.4 + high); out.poppy = 0.05 * fl * low; out.umbel = 0.05 * fl + 0.05 * edge * g; out.spike = 0.035 * fl * high;
      out.rosette = 0.06; out.tussock = 0.004; out.stone = 0.012; out.boulder = 0.0012; out.bush = 0.0012;
      break;
    case 'HEDGE': out.herb = 0.30; out.umbel = 0.08 * g; out.bush = 0.10; out.ivy = 0.10; out.graminee = 0.2; out.fern = 0.04; break;
    case 'FIELD': out.poppy = 0.03 * fl * low; out.stone = 0.03; break;
    case 'ALPINE': out.graminee = 0.22; out.bell = 0.14 * fl; out.buttercup = 0.08 * fl; out.rosette = 0.10; out.heather = 0.07 * (c.ling || 0); out.juniper = 0.007; out.rhodo = 0.012 * (0.4 + (c.north || 0)); out.tussock = 0.022; out.stone = 0.14; out.boulder = 0.010; break;
    case 'HEATH': {
      const l = c.ling || 0, o = 1 - l;    // la bruyère par plaques ; ailleurs graminées, myrtilles, genévriers
      out.heath = 0.13 * l; out.heather = 0.75 * l; out.juniper = 0.020 * o; out.rhodo = (0.020 + 0.05 * (c.north || 0)) * o; out.tussock = 0.05 * o; out.bush = 0.0016;
      out.myrtle = 0.10 + 0.22 * o * (0.4 + (c.north || 0)); out.graminee = 0.20 + 0.45 * o; out.straw = 0.08 + 0.10 * o; out.rosette = 0.03 * o; out.bell = 0.04 * fl * o; out.stone = 0.05; out.boulder = 0.004; out.sapling = 0.002;
      break;
    }
    case 'GARRIGUE': out.bushlow = 0.060; out.bush = 0.004; out.straw = 0.22; out.spike = 0.05 * fl; out.juniper = 0.006; out.tussock = 0.012; out.stone = 0.16; out.boulder = 0.006; break;
    case 'WETLAND': out.reed = 0.55; out.herb = 0.12; out.buttercup = 0.1 * fl; break;
    case 'ROCK': out.stone = 0.22; out.boulder = 0.022; out.rosette = 0.02 * steep; break;
    case 'SAND': out.stone = 0.25; out.boulder = 0.008; out.reed = 0.04; break;
    case 'BED': out.stone = 0.20; out.boulder = 0.012; break;
    case 'VILLAGE': out.daisy = 0.05 * fl; out.dandelion = 0.05 * fl; break;
    case 'VINEYARD': out.dandelion = 0.05 * fl; out.stone = 0.05; break;
    default: break;
  }
  if (road < 6 && c.cover !== 'VILLAGE') { out.graminee += 0.30 * edge * (1 - c.wet * 0.5); out.umbel += 0.05 * edge * g; out.herb += 0.05 * edge; }
  // lisière et talus : ronces et arbustes près des arbres
  if (c.cover === 'FOREST' && road < 14) { out.bush += 0.045 * off; out.herb += 0.12 * off; out.graminee += 0.12 * off; out.sapling += 0.015 * off; }
  const cold = 1 - 0.75 * c.bare;
  out.fern *= cold; out.herb *= cold; out.rosette *= cold; out.ivy *= 1;
  return out;
}

/** Hauteur de l'herbe (m) : coupée au bord de la route, haute sur les talus, rase en alpage et sous les arbres. */
export function grassHeight(cover, road, alt) {
  const base = cover === 'MEADOW' ? 0.36 : cover === 'ALPINE' ? 0.15 : cover === 'FOREST' ? 0.16 : cover === 'WETLAND' ? 0.62 : cover === 'HEATH' ? 0.24 : cover === 'VILLAGE' ? 0.07 : cover === 'FIELD' ? 0.42 : cover === 'GARRIGUE' ? 0.26 : cover === 'HEDGE' ? 0.45 : 0.28;
  const mown = sm(0.6, 2.2, road);
  return 0.11 + (base * (1 - 0.35 * sm(1000, 2000, alt)) - 0.11) * mown;
}
