/* Virtual Ride 3D Réaliste — effets, décrits par des tables (à la manière d'un éditeur d'effets : chaque nature de particule est une ligne
   de comportement, chaque effet une recette de naissance). Sans affichage : testé sous Node.
   Nature (KINDS), lue par la carte graphique :
     k traînée de l'air (1/s), g pesanteur (m/s²), vent part du vent suivie, turb agitation (m), in/out apparition et disparition (part de
     la vie), doux épaisseur du fondu avec le décor (m ; 0 : bord net), forme 0 bouffée (planche simulée) · 1 goutte étirée · 2 lamelle
     qui tournoie (confetti, feuille) · 3 grain qui rebondit · 4 étincelle · 5 insecte
   Recette (EFFECTS) : nature, n (nombre), v vitesse de base, disp dispersion (m/s, par axe), pos dispersion de position (m), vie [min, max],
     t0/t1 taille de départ et d'arrivée (m), a opacité, col couleur (albédo linéaire) ou liste de couleurs. */

export const KINDS = {
  fumee: { k: 0.9, g: -0.35, vent: 1, turb: 0.35, in: 0.06, out: 0.55, doux: 1.2, forme: 0 },
  poussiere: { k: 1.9, g: -0.05, vent: 0.9, turb: 0.18, in: 0.05, out: 0.6, doux: 0.45, forme: 0 },
  embrun: { k: 3.2, g: 1.6, vent: 0.8, turb: 0.05, in: 0.04, out: 0.5, doux: 0.35, forme: 0 },
  souffle: { k: 2.6, g: -0.12, vent: 0.9, turb: 0.05, in: 0.12, out: 0.6, doux: 0.2, forme: 0 },
  goutte: { k: 1.1, g: 9.81, vent: 0.25, turb: 0, in: 0.0, out: 0.15, doux: 0, forme: 1 },
  boue: { k: 0.7, g: 9.81, vent: 0.1, turb: 0, in: 0.0, out: 0.1, doux: 0, forme: 3 },
  gravillon: { k: 0.05, g: 9.81, vent: 0, turb: 0, in: 0.0, out: 0.1, doux: 0, forme: 3 },
  confetti: { k: 2.6, g: 3.4, vent: 0.9, turb: 0.35, in: 0.0, out: 0.12, doux: 0, forme: 2 },
  feuille: { k: 2.2, g: 2.4, vent: 1, turb: 0.7, in: 0.05, out: 0.1, doux: 0, forme: 2 },
  etincelle: { k: 1.4, g: 9.81, vent: 0, turb: 0, in: 0.0, out: 0.4, doux: 0, forme: 4 },
  insecte: { k: 0.05, g: 0, vent: 0, turb: 0.9, in: 0.15, out: 0.2, doux: 0, forme: 5 },
};
export const KIND_IDS = Object.keys(KINDS);

export const EFFECTS = {
  // roues
  gerbe: { nature: 'goutte', n: 5, v: [0, 0, 0], disp: [0.35, 0.5, 0.35], pos: 0.05, vie: [0.25, 0.6], t0: 0.0032, t1: 0.0024, a: 0.55, col: [0.9, 0.95, 1] },
  brouillard: { nature: 'embrun', n: 1, v: [0, 0.3, 0], disp: [0.25, 0.2, 0.25], pos: 0.07, vie: [0.3, 0.65], t0: 0.08, t1: 0.6, a: 0.05, col: [0.85, 0.9, 1] },
  poussiere: { nature: 'poussiere', n: 1, v: [0, 0.35, 0], disp: [0.4, 0.25, 0.4], pos: 0.08, vie: [1.0, 2.4], t0: 0.18, t1: 1.7, a: 0.2, col: [0.62, 0.55, 0.43] },
  gravillons: { nature: 'gravillon', n: 1, v: [0, 1.4, 0], disp: [0.7, 0.8, 0.7], pos: 0.04, vie: [0.8, 1.6], t0: 0.006, t1: 0.006, a: 1, col: [0.45, 0.41, 0.34] },
  boue: { nature: 'boue', n: 2, v: [0, 1.1, 0], disp: [0.5, 0.7, 0.5], pos: 0.05, vie: [0.35, 0.8], t0: 0.007, t1: 0.007, a: 1, col: [0.085, 0.055, 0.032] },
  flaque: { nature: 'goutte', n: 80, v: [0, 1.6, 0], disp: [1.3, 1.0, 1.3], pos: 0.16, vie: [0.3, 0.75], t0: 0.0075, t1: 0.004, a: 0.75, col: [0.9, 0.95, 1] },
  // coureurs et public
  souffle: { nature: 'souffle', n: 2, v: [0, 0, 0], disp: [0.1, 0.08, 0.1], pos: 0.02, vie: [0.7, 1.3], t0: 0.05, t1: 0.42, a: 0.13, col: [0.95, 0.97, 1] },
  confettis: { nature: 'confetti', n: 320, v: [0, 8.5, 0], disp: [2.6, 2.4, 2.6], pos: 0.25, vie: [3.5, 6.5], t0: 0.022, t1: 0.022, a: 1, col: [[0.72, 0.03, 0.04], [0.85, 0.55, 0.03], [0.04, 0.17, 0.62], [0.85, 0.85, 0.82], [0.05, 0.42, 0.13], [0.7, 0.18, 0.45]] },
  fumigene: { nature: 'fumee', n: 1, v: [0, 0.9, 0], disp: [0.3, 0.25, 0.3], pos: 0.05, vie: [3.5, 6.0], t0: 0.22, t1: 4.2, a: 0.34, col: [0.75, 0.12, 0.05] },
  // paysage
  cheminee: { nature: 'fumee', n: 1, v: [0, 1.0, 0], disp: [0.12, 0.2, 0.12], pos: 0.06, vie: [6, 10], t0: 0.35, t1: 4.2, a: 0.2, col: [0.52, 0.53, 0.56] },
  feuilles: { nature: 'feuille', n: 1, v: [0, -0.3, 0], disp: [0.6, 0.3, 0.6], pos: 1.5, vie: [5, 9], t0: 0.035, t1: 0.035, a: 1, col: [[0.42, 0.16, 0.02], [0.5, 0.27, 0.03], [0.3, 0.09, 0.02], [0.33, 0.28, 0.05]] },
  insectes: { nature: 'insecte', n: 1, v: [0, 0, 0], disp: [0.2, 0.08, 0.2], pos: 0.4, vie: [5, 9], t0: 0.006, t1: 0.006, a: 0.9, col: [0.35, 0.3, 0.22] },
  // chocs
  etincelles: { nature: 'etincelle', n: 16, v: [0, 0.9, 0], disp: [1.3, 0.8, 1.3], pos: 0.02, vie: [0.15, 0.5], t0: 0.0028, t1: 0.0012, a: 1, col: [1, 0.55, 0.18] },
  choc: { nature: 'poussiere', n: 5, v: [0, 0.3, 0], disp: [0.6, 0.3, 0.6], pos: 0.06, vie: [0.4, 0.9], t0: 0.05, t1: 0.35, a: 0.2, col: [0.55, 0.5, 0.42] },
  eclaboussure: { nature: 'goutte', n: 14, v: [0, 1.1, 0], disp: [0.6, 0.5, 0.6], pos: 0.03, vie: [0.2, 0.5], t0: 0.003, t1: 0.002, a: 0.5, col: [0.9, 0.95, 1] },
};

/** Couleurs des chemins (albédo) : poussière selon le revêtement. */
export const DUST = { gravel_hard: [0.66, 0.60, 0.48], gravel_loose: [0.60, 0.53, 0.40], dirt: [0.42, 0.30, 0.19], grass: [0.45, 0.38, 0.24] };

/**
 * Ce que soulèvent les roues, par seconde, selon le revêtement, la vitesse v (m/s) et l'eau au sol (0–1) :
 * {gerbe, brouillard, poussiere, gravillons, boue}. Écrit dans out (pas d'allocation).
 */
export function wheelRates(surf, v, wet, out) {
  out.gerbe = out.brouillard = out.poussiere = out.gravillons = out.boue = 0;
  if (v < 2) return out;
  const f = Math.min(1, (v - 2) / 12), loose = surf === 'gravel_loose' || surf === 'gravel_hard' || surf === 'dirt', soft = loose || surf === 'grass';
  const w = surf === 'wet' ? Math.max(0.7, wet) : wet;
  if (w > 0.3) {
    const k = (w - 0.3) / 0.7;
    if (soft) out.boue = 16 * k * f * (surf === 'grass' ? 0.5 : 1);
    out.gerbe = (soft ? 7 : 26) * k * (0.25 + f) * (v > 3 ? 1 : 0);
    out.brouillard = 44 * k * f * f;
  } else if (loose) {
    const sec = 1 - w / 0.3;
    out.poussiere = (surf === 'gravel_hard' ? 13 : 9) * sec * (0.25 + 0.75 * f);
    out.gravillons = (surf === 'dirt' ? 2 : surf === 'gravel_loose' ? 9 : 4) * (0.3 + 0.7 * f);
  } else if (surf === 'grass') out.poussiere = 1.5 * f;
  return out;
}

/** Souffle visible (0–1) : la buée se forme par temps froid, d'autant plus que l'air est humide. */
export function breathVisible(T, rh) {
  if (!Number.isFinite(T)) return 0;
  const t = Math.max(0, Math.min(1, (9 - T) / 9));
  return t * (Number.isFinite(rh) ? 0.6 + 0.4 * Math.min(1, rh / 90) : 1);
}

/** Durée d'un cycle de respiration (s) selon l'effort (part de la puissance critique). */
export function breathPeriod(effort) { return 3.4 - 2.2 * Math.max(0, Math.min(1.15, effort || 0)); }
