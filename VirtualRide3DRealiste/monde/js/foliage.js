/* Virtual Ride 3D Réaliste — modèles d'arbres et d'arbustes, générés au chargement par ramification : tronc, charpentières, branches
   secondaires, puis rameaux (cartes de l'atlas, js/veg-atlas.js) posés sur les branches. Une description par essence (port, houppier,
   angles, retombée). De chaque squelette sortent trois niveaux de détail : complet, simplifié (moins de rameaux, plus grands :
   même surface de feuilles, même silhouette) et léger.
   Attributs d'un sommet, en plus de position, normale (gonflée vers l'extérieur du houppier) et uv :
     aMat = couche de l'atlas (ou −1 − couche d'écorce), occlusion dans le houppier, souplesse du rameau (0–1), phase du rameau ;
     aPiv = pivot de la branche (façon Pivot Painter) et poids de sa flexion.
   Les espèces du fil du terrain (familles) deviennent des essences dans js/veg-rules.js. */
import * as THREE from '../vendor/three/three.module.min.js';
import { LAYER } from './veg-atlas.js';
import { BARK } from './textures.js';
import { rng, SPECIES } from './veg-rules.js';

export { SPECIES };

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);

/* ---------------------------------------------------------------- essences */

/** Essences : variantes, imposteur (0 : modèle proche seulement), persistant, générateur et ses paramètres. */
export const KINDS = {
  oak: { n: 2, gen: 'broad', layer: LAYER.OAK, bark: BARK.OAK, tone: [1, 1, 1], h: 15.5, wide: 0.40, base: 0.24, limbs: 10, sec: 7, per: 9, size: 1.25, lift: 0.55, apical: 0.35, lobes: 0.22, crook: 0.5 },
  beech: { n: 2, gen: 'broad', layer: LAYER.BEECH, bark: BARK.OAK, tone: [1.25, 1.25, 1.3], h: 18, wide: 0.30, base: 0.26, limbs: 16, sec: 6, per: 9, size: 1.15, lift: 0.75, apical: 0.65, lobes: 0.15, crook: 0.25 },
  spruce: { n: 3, gen: 'conifer', evergreen: true, layer: LAYER.SPRUCE, bark: BARK.PINE, tone: [0.75, 0.75, 0.8], h: 23, wide: 0.150, base: 0.08, whorl: 0.62, per: 6, size: 1.35, pend: 0.75, sag: 0.45 },
  fir: { n: 2, gen: 'conifer', evergreen: true, layer: LAYER.FIR, bark: BARK.PINE, tone: [0.9, 0.95, 1.05], h: 21, wide: 0.165, base: 0.10, whorl: 0.66, per: 6, size: 1.35, pend: 0.25, sag: 0.10, blunt: 0.7 },
  larch: { n: 2, gen: 'conifer', larch: true, layer: LAYER.LARCH, bark: BARK.PINE, tone: [0.95, 0.9, 0.9], h: 20, wide: 0.155, base: 0.18, whorl: 0.80, per: 5, size: 1.30, pend: 0.55, sag: 0.20 },
  pine: { n: 2, gen: 'broad', evergreen: true, layer: LAYER.PINE, bark: BARK.PINE, tone: [1.35, 1.1, 0.95], h: 17, wide: 0.24, base: 0.45, limbs: 12, sec: 5, per: 6, size: 1.25, lift: 0.35, apical: 0.7, lobes: 0.35, crook: 0.6, upward: 0.75, flat: 0.8 },
  parasol: { n: 1, gen: 'broad', evergreen: true, layer: LAYER.PINE, bark: BARK.PINE, tone: [1.35, 1.1, 0.95], h: 13, wide: 0.46, base: 0.62, limbs: 12, sec: 7, per: 6, size: 1.25, lift: 0.7, apical: 0.05, lobes: 0.12, crook: 0.35, upward: 0.8, flat: 0.42 },
  poplar: { n: 2, gen: 'broad', layer: LAYER.POPLAR, bark: BARK.OAK, tone: [1.2, 1.2, 1.15], h: 23, wide: 0.085, base: 0.07, limbs: 28, sec: 4, per: 5, size: 0.98, lift: 1.15, apical: 1, lobes: 0.10, crook: 0.15, upward: 0.7, spindle: 1 },
  birch: { n: 2, gen: 'broad', layer: LAYER.BIRCH, bark: BARK.BIRCH, tone: [1, 1, 1], h: 14.5, wide: 0.21, base: 0.26, limbs: 17, sec: 4, per: 6, size: 1.15, lift: 0.85, apical: 0.95, lobes: 0.25, crook: 0.3, hang: 0.75 },
  cypress: { n: 1, gen: 'broad', evergreen: true, layer: LAYER.CYPRESS, bark: BARK.PINE, tone: [0.9, 0.9, 0.9], h: 13, wide: 0.075, base: 0.03, limbs: 44, sec: 2, per: 6, size: 0.95, lift: 1.25, apical: 1, lobes: 0.04, crook: 0.1, upward: 0.9, spindle: 1 },
  olive: { n: 1, gen: 'broad', evergreen: true, layer: LAYER.OLIVE, bark: BARK.OAK, tone: [1.3, 1.3, 1.25], h: 6, wide: 0.52, base: 0.26, limbs: 8, sec: 6, per: 6, size: 0.90, lift: 0.6, apical: 0.1, lobes: 0.3, crook: 0.9, stout: 2.2 },
  fruit: { n: 1, gen: 'broad', layer: LAYER.FRUIT, bark: BARK.OAK, tone: [0.95, 0.9, 0.9], h: 6, wide: 0.48, base: 0.24, limbs: 8, sec: 6, per: 6, size: 0.90, lift: 0.65, apical: 0.15, lobes: 0.18, crook: 0.4, stout: 1.3 },
  willow: { n: 1, gen: 'willow', layer: LAYER.WILLOW, bark: BARK.OAK, tone: [1.1, 1.05, 0.95], h: 11.5, wide: 0.46, base: 0.24, limbs: 13, size: 2.3 },
  snag: { n: 1, gen: 'snag', dead: true, evergreen: true, layer: LAYER.TWIGS, bark: BARK.WOOD, tone: [0.75, 0.80, 0.85], h: 13 },
  bush: { n: 2, gen: 'bush', layer: LAYER.BUSH, bark: BARK.OAK, tone: [0.9, 0.9, 0.9], h: 1.9, wide: 0.75, stems: 11, per: 8, size: 0.78 },
  sapling: { n: 2, near: true, gen: 'bush', layer: LAYER.BEECH, bark: BARK.OAK, tone: [1, 1, 1], h: 2.3, wide: 0.34, stems: 4, per: 9, size: 0.72 },
  bushlow: { n: 1, gen: 'bush', evergreen: true, layer: LAYER.OLIVE, bark: BARK.OAK, tone: [1, 1, 1], h: 0.75, wide: 0.85, stems: 9, per: 5, size: 0.48 },
  // coussin de bruyère et de callune : les landes en sont tapissées
  heath: { n: 1, gen: 'bush', evergreen: true, layer: LAYER.HEATHER, bark: BARK.OAK, tone: [1, 1, 1], h: 0.50, wide: 1.5, stems: 9, per: 3, size: 0.62 },
  // genévrier nain, myrtilles et rhododendrons, touffes de graminées : le tapis inégal des alpages et des landes
  juniper: { n: 1, gen: 'bush', evergreen: true, layer: LAYER.FIR, bark: BARK.OAK, tone: [1.25, 1.25, 1.1], h: 0.62, wide: 1.7, stems: 11, per: 4, size: 0.60 },
  rhodo: { n: 1, gen: 'bush', evergreen: true, layer: LAYER.MYRTLE, bark: BARK.OAK, tone: [1, 1, 1], h: 0.55, wide: 1.6, stems: 10, per: 3, size: 0.62 },
  tussock: { n: 1, gen: 'tuft', evergreen: true, layer: LAYER.GRAMINEE, second: LAYER.STRAW, bark: BARK.OAK, tone: [1, 1, 1], h: 0.75 },
  vine: { n: 2, near: true, gen: 'vine', layer: LAYER.VINE, bark: BARK.OAK, tone: [0.9, 0.85, 0.8], h: 1.55 },
};

/* ---------------------------------------------------------------- squelette */

class Skeleton {
  constructor(H, center, radii) { this.H = H; this.c = center; this.rad = radii; this.limbs = []; this.sprays = []; }
  /** Branche : points, rayons, niveau (0 tronc, 1 charpentière, 2 secondaire), pivot de flexion et poids (début, fin). */
  limb(pts, r0, r1, level, piv, w0, w1, ph) { const l = { pts, r0, r1, level, piv, w0, w1, ph }; this.limbs.push(l); return l; }
  /** Rameau : base p, direction de pousse d, normale n, largeur, longueur, couche, pivot, poids de flexion, souplesse, phase. */
  spray(p, d, n, w, h, layer, piv, wt, ph, o) { this.sprays.push(Object.assign({ p: p.clone(), d: d.clone().normalize(), n: n.clone(), w, h, layer, piv, wt, ph, keep: this.sprays.length }, o)); }
}

function bend(p, d, L, segs, droop, crook, rnd) {
  const pts = [p.clone()], q = p.clone(), dir = d.clone().normalize();
  for (let k = 0; k < segs; k++) {
    dir.y -= droop / segs;
    dir.x += (rnd() - 0.5) * crook; dir.y += (rnd() - 0.5) * crook * 0.7; dir.z += (rnd() - 0.5) * crook;
    dir.normalize();
    q.addScaledVector(dir, L / segs);
    pts.push(q.clone());
  }
  return pts;
}
function along(pts, f, out, dir) {
  const q = Math.max(0, Math.min(0.9999, f)) * (pts.length - 1), i = Math.floor(q);
  out.lerpVectors(pts[i], pts[i + 1], q - i);
  if (dir) dir.subVectors(pts[i + 1], pts[i]).normalize();
  return out;
}
const sphere = (rnd) => { const a = rnd() * Math.PI * 2, y = rnd() * 2 - 1, r = Math.sqrt(1 - y * y); return new V3(r * Math.cos(a), y, r * Math.sin(a)); };

const GEN = {
  /** Feuillus, pins, peupliers, cyprès : charpentières étagées sur le tronc, jusqu'à l'enveloppe du houppier. */
  broad(o, rnd) {
    const H = o.h * (0.88 + rnd() * 0.24), y0 = H * o.base, R = H * o.wide;
    const yc = (H + y0) * 0.5, ry = (H - y0) * 0.5;
    const S = new Skeleton(H, new V3(0, yc, 0), new V3(R, ry, R));
    const r0 = H * 0.0155 * (o.stout || 1) + 0.03;
    // le tronc monte jusqu'à la cime (port élancé) ou se divise au bas du houppier (port étalé)
    const top = y0 + (H - y0) * (0.25 + 0.68 * o.apical), segs = 8, lean = [(rnd() - 0.5) * 0.06 * H * o.crook, (rnd() - 0.5) * 0.06 * H * o.crook];
    const tr = [];
    for (let k = 0; k <= segs; k++) { const t = k / segs; tr.push(new V3(lean[0] * t * t + Math.sin(t * 7 + rnd()) * 0.012 * H * o.crook * t, -0.35 + (top + 0.35) * t, lean[1] * t * t + Math.cos(t * 6 + rnd()) * 0.012 * H * o.crook * t)); }
    S.limb(tr, r0, r0 * (0.55 - 0.42 * o.apical), 0, new V3(), 0, 0, 0);
    // rayon du houppier dans une direction : ellipsoïde bosselé
    const lob = [rnd() * 6, rnd() * 6, rnd() * 6];
    const env = (a, y) => {
      const u = (y - yc) / ry, e = o.spindle ? Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0.02, (y - y0) / (H - y0)) * 0.88 + 0.10)), 0.7) : Math.sqrt(Math.max(0.02, 1 - u * u * (u < 0 ? 0.75 : 1)));
      return R * e * (1 + o.lobes * (Math.sin(a * 2 + lob[0]) * 0.5 + Math.sin(a * 3 + lob[1] + u * 2) * 0.5));
    };
    const p = new V3(), d = new V3(), q = new V3(), e = new V3();
    const n = o.limbs, phase0 = rnd() * 6.28;
    for (let b = 0; b < n; b++) {
      const t = (b + 0.3 + rnd() * 0.4) / n, a = phase0 + b * 2.39996 + (rnd() - 0.5) * 0.5;
      // départ sur le tronc, arrivée sur l'enveloppe
      const f0 = o.apical > 0.5 ? (y0 * 0.85 + (top - y0 * 0.85) * Math.pow(t, 0.9)) / top : 0.72 + 0.27 * t;
      along(tr, (f0 * top + 0.35) / (top + 0.35), p);
      const yEnd = o.apical > 0.5 ? Math.min(H * 0.99, p.y + (H - y0) * (0.06 + 0.24 * o.lift * (1 - t * 0.5))) : y0 + (H - y0) * (o.flat && o.flat < 0.6 ? 0.55 + 0.4 * rnd() : 0.12 + 0.83 * Math.pow(t, 0.85));
      const rr = env(a, yEnd) * (0.86 + rnd() * 0.2) * (o.apical <= 0.5 && t > 0.85 ? 0.5 : 1);
      const end = new V3(Math.cos(a) * rr, yEnd, Math.sin(a) * rr);
      d.subVectors(end, p); const L = d.length(); d.normalize();
      d.y += o.lift * 0.35; const pts = bend(p, d, L, 6, o.lift * 0.62 + (o.hang || 0) * 0.35, 0.12 * o.crook, rnd);
      const rl = r0 * (o.apical > 0.5 ? 0.30 : 0.46) * Math.pow(L / Math.max(R, 1), 0.6) * (1 - 0.35 * t), piv = p.clone(), ph = rnd();
      S.limb(pts, Math.max(0.02, rl), Math.max(0.008, rl * 0.22), 1, piv, 0, 1, ph);
      const carry = (P, D, w) => {   // rameaux au bout ou le long d'une branche
        const out = q.copy(P).sub(S.c).divide(S.rad).normalize();
        const dir = D.clone().multiplyScalar(0.9).addScaledVector(out, 0.55).addScaledVector(sphere(rnd), 0.75);
        if (o.upward) dir.lerp(UP, o.upward * 0.75);
        if (o.hang) dir.y -= o.hang * 1.3;
        const nn = sphere(rnd).addScaledVector(out, 0.9).addScaledVector(UP, 0.35), sz = o.size * (0.78 + rnd() * 0.5);
        S.spray(P, dir, nn, sz, sz, o.layer, piv, w, rnd());
      };
      const m = o.sec;
      for (let s = 0; s < m; s++) {
        const f = 0.28 + 0.70 * (s + rnd() * 0.7) / m;
        along(pts, f, p, d);
        const side = s % 2 ? 1 : -1;
        e.crossVectors(d, UP).normalize().multiplyScalar(side * (0.8 + rnd() * 0.5)).addScaledVector(d, 0.75).addScaledVector(UP, (rnd() - 0.25) * 0.8 + (o.upward || 0) * 0.5);
        const Ls = L * (0.46 - 0.22 * f) * (0.8 + rnd() * 0.5) + o.size * 0.25;
        const sp = bend(p, e, Ls, 4, 0.18 + (o.hang || 0), 0.16 * o.crook, rnd);
        S.limb(sp, Math.max(0.012, rl * 0.34), 0.006, 2, piv, f, Math.min(1.25, f + 0.25), ph);
        for (let k = 0; k < o.per; k++) { const g = 0.18 + 0.82 * (k + 0.5) / o.per; along(sp, g, e, d); carry(e, d, f + 0.25 * g); }
        if (!o.evergreen) { along(sp, 0.75, e, d); S.spray(e, d, sphere(rnd), o.size * 1.05, o.size * 1.15, LAYER.TWIGS, piv, f + 0.2, rnd(), { twig: true }); }
      }
      for (let k = 0; k < 3; k++) { along(pts, 0.86 + k * 0.066, p, d); carry(p.clone(), d.clone(), 0.95); }
    }
    // cœur du houppier : quelques rameaux près des charpentières (pas de vide derrière la surface)
    for (let k = 0; k < n * 6; k++) {
      const a = rnd() * 6.283, y = y0 + (H - y0) * (0.18 + rnd() * 0.75), r = env(a, y) * (0.25 + rnd() * 0.4);
      p.set(Math.cos(a) * r, y, Math.sin(a) * r);
      S.spray(p, sphere(rnd).addScaledVector(UP, 0.4), sphere(rnd), o.size * 1.15, o.size * 1.15, o.layer, new V3(0, y, 0), 0.4, rnd());
    }
    return S;
  },

  /** Résineux : verticilles de branches garnies de rameaux de part et d'autre, retombants chez l'épicéa. */
  conifer(o, rnd) {
    const H = o.h * (0.86 + rnd() * 0.28), y0 = H * o.base * (0.7 + rnd() * 0.6), R = H * o.wide * (0.9 + rnd() * 0.2);
    const S = new Skeleton(H, new V3(0, y0 + (H - y0) * 0.40, 0), new V3(R * 1.05, (H - y0) * 0.55, R * 1.05));
    S.flatCards = true;
    const r0 = H * 0.0125 + 0.04, tr = [];
    const lx = (rnd() - 0.5) * 0.25, lz = (rnd() - 0.5) * 0.25;
    for (let k = 0; k <= 9; k++) { const t = k / 9; tr.push(new V3(Math.sin(t * 3 + lx * 9) * lx, -0.35 + (H + 0.35) * t, Math.cos(t * 3 + lz * 9) * lz)); }
    S.limb(tr, r0, 0.012, 0, new V3(), 0, 0, 0);
    const n = Math.round((H - y0) / o.whorl), p = new V3(), d = new V3(), side = new V3(), nn = new V3();
    const jag = [rnd() * 6, rnd() * 6];
    for (let w = 0; w < n; w++) {
      const y = y0 + (H - y0 - 0.55) * Math.pow((w + 0.5) / n, 0.94), t = (y - y0) / (H - y0);
      const m = o.per + (rnd() < 0.4 ? 1 : 0), a0 = w * 1.17 + rnd() * 0.5;
      const prof = o.blunt ? Math.pow(1 - t, o.blunt) * (0.85 + 0.15 * Math.min(1, t * 6)) : Math.pow(1 - t, 0.86) * (0.72 + 0.28 * Math.min(1, t * 7));
      for (let b = 0; b < m; b++) {
        const a = a0 + (b / m) * Math.PI * 2 + (rnd() - 0.5) * 0.55, yy = y + (rnd() - 0.5) * o.whorl * 0.9;
        const L = Math.max(0.32, R * prof * (0.74 + rnd() * 0.42) * (1 + 0.14 * Math.sin(a * 2 + jag[0] + t * 9) + 0.08 * Math.sin(a * 5 + jag[1])));
        along(tr, (yy + 0.35) / (H + 0.35), p);
        // branches basses retombantes au bout relevé, branches hautes dressées
        d.set(Math.cos(a), 0.55 * t - 0.12 + (rnd() - 0.5) * 0.22, Math.sin(a)).normalize();
        const pts = bend(p, d, L, 4, o.sag * (1.1 - t) * 0.9, 0.05, rnd);
        if (o.sag > 0.3 && t < 0.8) pts[4].y += L * 0.07;
        const piv = p.clone(), ph = rnd();
        S.limb(pts, 0.012 + L * 0.0105, 0.006, 1, piv, 0, 1, ph);
        // rameaux : une flèche au bout, des paires le long
        const sz = o.size * (0.62 + 0.38 * Math.min(1, L / 2.2)), bough = S.sprays.length;
        const pend = o.pend * (1 - 0.6 * t);
        along(pts, 0.98, p, d);
        const back = Math.min(L * 0.5, sz * 0.62);
        p.addScaledVector(d, -back);
        nn.set(0, 1, 0).addScaledVector(sphere(rnd), 0.35);
        S.spray(p, d, nn, sz * 0.8, back + sz * 0.42, o.layer, piv, 0.85, rnd(), { bough, tip: true });
        const pairs = Math.max(1, Math.round((L - 0.25) / (sz * 0.52)));
        for (let k = 0; k < pairs; k++) for (const s of [-1, 1]) {
          const f = (0.10 + 0.80 * (k + 0.25 + rnd() * 0.5) / pairs);
          along(pts, f, p, d);
          side.crossVectors(d, UP).normalize().multiplyScalar(s);
          const dir = d.clone().multiplyScalar(0.72).addScaledVector(side, 0.80 + rnd() * 0.25);
          dir.y -= pend * (0.55 + rnd() * 0.6);
          const l = sz * (0.74 + 0.46 * Math.sin(Math.PI * (0.2 + 0.7 * f))) * (0.85 + rnd() * 0.3);
          nn.set(0, 1, 0).addScaledVector(side, 0.35 + pend * 0.6).addScaledVector(sphere(rnd), 0.45);
          S.spray(p, dir, nn, l * 0.86, l, o.layer, piv, f, rnd(), { bough });
        }
      }
    }
    // rameaux morts sous le houppier
    for (let k = 0; k < 9; k++) { const a = rnd() * 6.28, y = y0 * (0.35 + rnd() * 0.75) + rnd() * 0.8; p.set(0, y, 0); d.set(Math.cos(a), -0.12, Math.sin(a)); S.spray(p, d, sphere(rnd), 0.8, 0.9 + rnd(), LAYER.TWIGS, p.clone(), 0.4, rnd(), { twig: true }); }
    // flèche
    for (let k = 0; k < 3; k++) S.spray(new V3(0, H - 0.9 + k * 0.2, 0), new V3((rnd() - 0.5) * 0.1, 1, (rnd() - 0.5) * 0.1), new V3(Math.cos(k * 1.05), 0, Math.sin(k * 1.05)), 0.42, 1.05, o.layer, new V3(0, H - 1, 0), 0.5, rnd(), { tip: true });
    return S;
  },

  /** Saule pleureur : charpentières arquées, rideaux de rameaux qui pendent. */
  willow(o, rnd) {
    const H = o.h * (0.9 + rnd() * 0.2), y0 = H * o.base, R = H * o.wide, r0 = H * 0.034;
    const S = new Skeleton(H, new V3(0, H * 0.58, 0), new V3(R, H * 0.44, R));
    const tr = bend(new V3(0, -0.35, 0), new V3(0.05, 1, 0.03), y0 + 0.6, 4, 0, 0.12, rnd);
    S.limb(tr, r0, r0 * 0.72, 0, new V3(), 0, 0, 0);
    const p = new V3(), d = new V3();
    for (let b = 0; b < o.limbs; b++) {
      const a = b * 2.4 + rnd() * 0.5, up = 0.75 + 0.9 * (b / o.limbs);
      const pts = bend(tr[4], new V3(Math.cos(a), up * 1.5, Math.sin(a)), H * (0.50 + 0.18 * rnd()), 8, 1.75, 0.08, rnd), piv = tr[4].clone(), ph = rnd();
      S.limb(pts, r0 * 0.40, 0.02, 1, piv, 0, 1, ph);
      for (let k = 0; k < 20; k++) {
        const f = 0.22 + 0.78 * (k + rnd()) / 20;
        along(pts, f, p, d);
        p.x += (rnd() - 0.5) * 1.6; p.z += (rnd() - 0.5) * 1.6; p.y += (rnd() - 0.3) * 0.5;
        const out = new V3(p.x, 0, p.z).normalize();
        for (let q = 0, y = p.y; q < 3 && y > 1.6 + rnd(); q++, y -= o.size * 0.62) S.spray(new V3(p.x + out.x * q * 0.14, y, p.z + out.z * q * 0.14), new V3(out.x * 0.10, -1, out.z * 0.10), out.clone().addScaledVector(sphere(rnd), 0.9), o.size * 0.62, o.size * (0.8 + rnd() * 0.3), o.layer, piv, f + 0.25 * q, rnd(), { strand: true });
      }
    }
    return S;
  },

  /** Arbre mort : fût cassé, moignons et ramure sèche. */
  snag(o, rnd) {
    const H = o.h * (0.85 + rnd() * 0.3), r0 = H * 0.016 + 0.05, S = new Skeleton(H, new V3(0, H * 0.6, 0), new V3(2.2, H * 0.45, 2.2));
    const tr = bend(new V3(0, -0.35, 0), new V3(0.06, 1, -0.04), H + 0.35, 9, 0, 0.05, rnd);
    S.limb(tr, r0, r0 * 0.28, 0, new V3(), 0, 0, 0);
    const p = new V3(), d = new V3(), q = new V3();
    for (let b = 0; b < 19; b++) {
      const f = 0.25 + 0.72 * b / 19, a = b * 2.4 + rnd();
      along(tr, f, p);
      const L = (2.6 - 1.9 * f) * (0.35 + rnd() * 0.9), pts = bend(p, d.set(Math.cos(a), 0.2 - rnd() * 0.5, Math.sin(a)), L, 4, 0.25, 0.2, rnd), piv = p.clone();
      S.limb(pts, 0.022 + 0.03 * (1 - f), 0.008, 1, piv, 0, 1, rnd());
      for (let k = 0; k < 2; k++) { along(pts, 0.35 + 0.45 * k, q, d); S.spray(q, d.clone().addScaledVector(sphere(rnd), 0.35), sphere(rnd), 0.9, 1.15, LAYER.TWIGS, piv, 0.6, rnd(), { twig: true }); }
    }
    return S;
  },

  /** Arbustes, jeunes arbres, touffes ligneuses basses : plusieurs tiges depuis la souche. */
  bush(o, rnd) {
    const H = o.h * (0.85 + rnd() * 0.3), R = H * o.wide, S = new Skeleton(H, new V3(0, H * 0.42, 0), new V3(R, H * 0.62, R));
    const p = new V3(), d = new V3();
    for (let b = 0; b < o.stems; b++) {
      const a = b * 2.4 + rnd() * 0.6, sp = Math.sqrt((b + 0.4) / o.stems), piv = new V3(Math.cos(a) * 0.08 * R, -0.05, Math.sin(a) * 0.08 * R);
      const L = H * (1.02 - 0.28 * sp) * (0.8 + rnd() * 0.3), pts = bend(piv, d.set(Math.cos(a) * sp * o.wide * 1.7, 1, Math.sin(a) * sp * o.wide * 1.7), L, 5, 0.35, 0.10, rnd), ph = rnd();
      S.limb(pts, 0.010 * H + 0.006, 0.005, 1, piv, 0, 1, ph);
      for (let k = 0; k < o.per; k++) {
        const f = 0.16 + 0.82 * (k + rnd() * 0.6) / o.per;
        along(pts, f, p, d);
        const out = new V3(p.x, 0.25 * R, p.z).normalize(), sz = o.size * (0.75 + rnd() * 0.5);
        S.spray(p, d.clone().addScaledVector(out, 0.8).addScaledVector(sphere(rnd), 0.7), sphere(rnd).addScaledVector(out, 0.8).addScaledVector(UP, 0.3), sz, sz, o.layer, piv, f, rnd());
      }
      if (!o.evergreen) { along(pts, 0.35, p, d); S.spray(p, d, sphere(rnd), o.size * 1.1, o.size * 1.25, LAYER.TWIGS, piv, 0.4, rnd(), { twig: true }); }
    }
    return S;
  },

  /** Touffe de graminées : cartes en gerbe depuis la souche. */
  tuft(o, rnd) {
    const H = o.h * (0.85 + rnd() * 0.3), S = new Skeleton(H, new V3(0, H * 0.3, 0), new V3(H, H * 0.8, H)), piv = new V3();
    for (let k = 0; k < 14; k++) {
      const a = k * 2.4, l = 0.25 + 0.75 * (k / 13), d = new V3(Math.cos(a) * l, 1, Math.sin(a) * l), p = new V3(Math.cos(a) * 0.16 * l, -0.03, Math.sin(a) * 0.16 * l);
      S.spray(p, d, new V3(Math.cos(a), 0.4, Math.sin(a)).addScaledVector(sphere(rnd), 0.6), H * 1.05, H * (0.85 + rnd() * 0.35), k % 3 ? o.layer : o.second, piv, 0.6, rnd());
    }
    return S;
  },

  /** Cep de vigne palissé : souche tordue, feuillage en haie étroite le long du rang (axe z). */
  vine(o, rnd) {
    const H = o.h * (0.92 + rnd() * 0.16), S = new Skeleton(H, new V3(0, H * 0.72, 0), new V3(0.45, H * 0.5, 1.2));
    S.limb(bend(new V3(0, -0.08, 0), new V3(0.15, 1, 0.1), H * 0.48, 5, 0, 0.35, rnd), 0.045, 0.026, 0, new V3(), 0, 0, 0);
    const piv = new V3(0, H * 0.4, 0);
    for (let k = 0; k < 20; k++) {
      const p = new V3((rnd() - 0.5) * 0.24, H * (0.42 + rnd() * 0.42), (rnd() - 0.5) * 1.15), s = k % 2 ? 1 : -1;
      S.spray(p, new V3(s * (0.25 + rnd() * 0.5), 0.7 - rnd() * 0.9, (rnd() - 0.5) * 0.9), new V3(s, 0.5, (rnd() - 0.5) * 0.8), 0.52, 0.56, o.layer, piv, 0.5, rnd());
    }
    return S;
  },
};

/* ---------------------------------------------------------------- occlusion dans le houppier */

/** Grille de densité de feuillage : l'occlusion d'un point est ce que les rameaux cachent du ciel (12 directions). */
class Density {
  constructor(S) {
    this.c = Math.max(0.35, Math.max(S.rad.x, S.H * 0.35) / 9);
    this.m = new Map();
    for (const s of S.sprays) if (!s.twig) for (const f of [0.2, 0.55, 0.9]) { const k = this.key(s.p.x + s.d.x * s.h * f, s.p.y + s.d.y * s.h * f, s.p.z + s.d.z * s.h * f); this.m.set(k, (this.m.get(k) || 0) + s.w * s.h * 0.55 / 3 / (this.c * this.c)); }
    this.k = 0.5; this.dirs = [];
    for (let k = 0; k < 12; k++) { const y = 0.05 + 0.92 * (k + 0.5) / 12, a = k * 2.39996, r = Math.sqrt(1 - y * y); this.dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
    // extinction réglée pour une occlusion moyenne de 0,58 : même lumière d'ensemble pour un houppier clair ou serré
    const pick = S.sprays.filter((s, i) => !s.twig && i % Math.ceil(S.sprays.length / 90) === 0);
    if (pick.length > 4) for (let q = 0, a = 0.01, b = 2; q < 9; q++) { this.k = (a + b) / 2; let m = 0; for (const s of pick) m += this.ao(s.p.x, s.p.y, s.p.z); if (m / pick.length > 0.58) a = this.k; else b = this.k; }
  }
  key(x, y, z) { const c = this.c; return ((Math.floor(x / c) + 512) * 1024 + Math.floor(y / c) + 512) * 1024 + Math.floor(z / c) + 512; }
  ao(x, y, z) {
    let s = 0;
    for (const [dx, dy, dz] of this.dirs) {
      let t = 0;
      for (let k = 1; k <= 6; k++) { const l = this.c * k * 1.05; t += this.m.get(this.key(x + dx * l, y + dy * l, z + dz * l)) || 0; }
      s += Math.exp(-t * this.k);
    }
    return s / this.dirs.length;
  }
}

/* ---------------------------------------------------------------- maillage d'un niveau de détail */

class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.m = []; this.v = []; this.i = []; }
  vert(x, y, z, nx, ny, nz, u, v, layer, ao, sway, ph, piv, w) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.m.push(layer, ao, sway, ph); this.v.push(piv.x, piv.y, piv.z, w);
    return this.p.length / 3 - 1;
  }
  geometry() {
    const g = new THREE.BufferGeometry(), F = (a, k) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('uv', F(this.uv, 2));
    g.setAttribute('aMat', F(this.m, 4)); g.setAttribute('aPiv', F(this.v, 4));
    g.setIndex(this.i);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

function tube(B, l, sides, bark, ao, flare, step) {
  const pts = step > 1 ? l.pts.filter((_, k) => k % step === 0 || k === l.pts.length - 1) : l.pts;
  const n = pts.length, dir = new V3(), u = new V3(), w = new V3();
  let ref = new V3(1, 0, 0), len = 0, prev = -1;
  const reps = Math.max(1, Math.round(l.r0 * 6.283 / 1.1));
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1), p = pts[k];
    dir.subVectors(pts[Math.min(n - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize();
    if (Math.abs(dir.dot(ref)) > 0.92) ref = new V3(0, 0, 1);
    u.crossVectors(dir, ref).normalize(); w.crossVectors(dir, u).normalize();
    if (k) len += p.distanceTo(pts[k - 1]);
    const r = l.r0 + (l.r1 - l.r0) * Math.pow(t, 0.85), fl = flare ? Math.max(0, 1 - (p.y + 0.35) / (l.r0 * 3.5 + 0.35)) : 0;
    const a0 = ao ? ao.ao(p.x, p.y, p.z) : 1, base = B.p.length / 3;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const nx = u.x * ca + w.x * sa, ny = u.y * ca + w.y * sa, nz = u.z * ca + w.z * sa;
      const rr = r * (1 + fl * fl * (0.42 + 0.30 * Math.cos(a * 5)));
      B.vert(p.x + nx * rr, p.y + ny * rr, p.z + nz * rr, nx, ny, nz, (s / sides) * reps * 0.7, len / 1.6, -1 - bark, a0, 0, l.ph, l.piv, l.w0 + (l.w1 - l.w0) * t);
    }
    if (prev >= 0) for (let s = 0; s < sides; s++) { const a = prev + s, b = base + s; B.i.push(a, b, a + 1, a + 1, b, b + 1); }
    prev = base;
  }
}

/** Carte de rameau : base en p, pousse le long de d ; pliée le long de l'axe (fold) pour garder de l'épaisseur vue par la tranche. */
function card(B, S, s, k, fold, ao) {
  const w = s.w * k, h = s.h * (1 + (k - 1) * 0.85), right = new V3().crossVectors(s.d, s.n).normalize(), nf = new V3().crossVectors(right, s.d).normalize();
  if (!Number.isFinite(right.x) || right.lengthSq() < 0.5) { right.set(1, 0, 0); nf.set(0, 0, 1); }
  const cols = fold && !S.flatCards ? 3 : 2, base = B.p.length / 3, q = new V3(), out = new V3(), nn = new V3();
  // le rameau agrandi recule vers l'intérieur : la silhouette ne grossit pas
  const back = -0.04 - (k - 1) * 0.30;
  for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
    const x = c / (cols - 1) - 0.5, v = r;
    q.copy(s.p).addScaledVector(right, x * w).addScaledVector(s.d, (v + back) * h);
    if (cols === 3 && c === 1) q.addScaledVector(nf, w * 0.16);
    if (r === 1) q.y -= s.strand ? 0 : h * 0.05;
    out.copy(q).sub(S.c).divide(S.rad); const depth = Math.min(1, out.length());
    out.divide(S.rad).normalize();
    // normale gonflée : celle du volume du houppier, teintée de l'orientation de la carte
    nn.copy(nf); if (nn.dot(out) < 0) nn.negate();
    nn.multiplyScalar(0.42).addScaledVector(out, 0.85 + 0.5 * depth).normalize();
    const a = ao.ao(q.x, q.y, q.z);
    B.vert(q.x, q.y, q.z, nn.x, nn.y, nn.z, x + 0.5, v, s.layer, a, (r ? 1 : 0.12) * (s.strand ? 1.6 : 1), s.ph, s.piv, s.wt * (r ? 1.1 : 1));
  }
  for (let c = 0; c < cols - 1; c++) { const a = base + c, b = a + cols; B.i.push(a, a + 1, b, a + 1, b + 1, b); }
}

/** Part des rameaux gardée et finesse des branches, par niveau de détail. */
const LOD = [
  { keep: 1, sides: [11, 6, 4], step: [1, 1, 1], levels: 3, fold: true },
  { keep: 0.42, keepC: 0.26, sides: [7, 3, 0], step: [1, 4, 1], levels: 2, fold: false },
  { keep: 0.15, keepC: 0.115, sides: [4, 0, 0], step: [3, 1, 1], levels: 1, fold: false },
];

function mesh(S, o, lod, density) {
  const L = LOD[lod], B = new Builder(), rnd = rng(77);
  for (const l of S.limbs) {
    if (l.level >= L.levels) continue;
    if (l.level === 2 && l.r0 < 0.008) continue;
    if (S.flatCards && l.level === 1) { if (lod === 0 && l.r0 > 0.02) tube(B, l, 3, o.bark, density, false, 2); continue; }   // cachées par les rameaux
    tube(B, l, L.sides[l.level], o.bark, density, l.level === 0 && lod < 2 && S.H > 4, L.step[l.level]);
  }
  // simplification du feuillage : un tirage stable garde une part des rameaux, agrandis pour couvrir la même surface
  const leaves = S.sprays.filter((s) => !s.twig), twigs = S.sprays.filter((s) => s.twig);
  const order = leaves.map((s) => ({ s, r: rnd() - (s.tip ? (lod === 2 ? 0.25 : 0.4) : 0) })).sort((a, b) => a.r - b.r);
  const small = S.sprays.length < 160 ? 1.9 : 1, n = Math.max(12, Math.round(leaves.length * Math.min(1, (S.flatCards && L.keepC || L.keep) * small)));
  const k = Math.pow(Math.max(1, leaves.length / n), lod === 2 ? 0.40 : 0.44);
  for (const { s } of order.slice(0, n)) card(B, S, s, k, L.fold, density);
  if (lod < 2 || o.dead) for (const s of twigs) if (o.dead || lod === 0 || rnd() < 0.45) card(B, S, s, lod && !o.dead ? 1.3 : 1, false, density);
  return B.geometry();
}

// les trois niveaux de détail d'une variante ; le premier porte la hauteur du squelette
function kindLods(kind, v) {
  const o = KINDS[kind], S = GEN[o.gen](o, rng(9000 + kind.length * 131 + kind.charCodeAt(0) * 17 + kind.charCodeAt(1) * 7 + v * 1009));
  const D = new Density(S), lods = [0, 1, 2].map((l) => mesh(S, o, l, D));
  lods[0].userData.height = S.H;
  return lods;
}

function model(kind, v, lods) {
  const o = KINDS[kind];
  let radius = 0;
  const p = lods[0].attributes.position;
  for (let i = 0; i < p.count; i++) radius = Math.max(radius, Math.hypot(p.getX(i), p.getZ(i)));
  return { kind, v, o, lods, height: Math.max(lods[0].userData.height, lods[0].boundingBox.max.y), radius, tone: o.tone };
}

/** Construit une essence : {kind, lods : [géométries], height, radius, tone}. */
export const buildKind = (kind, v) => model(kind, v, kindLods(kind, v));

/** Géométries de tous les modèles, à la suite : essence, variante, niveau de détail (recette « arbres » de js/figures.js). */
export const buildTrees = () => Object.keys(KINDS).flatMap((kind) => Array.from({ length: KINDS[kind].n }, (_, v) => kindLods(kind, v)).flat());

/** Tous les modèles : essence → variantes ; geos : les géométries de buildTrees, déjà faites. */
export function buildModels(geos = buildTrees()) {
  const out = {};
  let at = 0;
  for (const kind of Object.keys(KINDS)) out[kind] = Array.from({ length: KINDS[kind].n }, (_, v) => model(kind, v, geos.slice(at, at += 3)));
  return out;
}
