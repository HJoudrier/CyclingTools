/* author : Hugo Joudrier-Faure */
/* Wattlas — la piste d'un vélodrome de 250 m : sa forme, ses lignes, et ce que coûte de rouler plus haut dans le virage.
 *
 * Repère : s, distance le long de la ligne noire (la ligne de mesure), 0 à la ligne d'arrivée, dans le sens de la course (on tourne à gauche) ;
 * h, mètres de planches remontés depuis la corde (0 : le bas de la piste, 7 : la balustrade ; négatif : côte d'azur puis plat du centre).
 * Une demi-piste = une ligne droite, un raccord, un virage, un raccord ; la courbure et le relevé y passent sans à-coup de l'un à l'autre.
 *   - relevé : 12° dans les lignes droites, 42° dans les virages ;
 *   - rouler plus haut allonge le chemin dans les virages seulement (11 à 12 m par tour à la ligne bleue) et fait gagner de la hauteur, que l'on rend en
 *     vitesse en plongeant.
 * Sans DOM. Le monde 3D (VirtualRide3DRealiste/monde/js/velodrome.js) dessine exactement cette piste. */
(function (PYR) {
  'use strict';

  const L = 250, HALF = L / 2;
  const WIDTH = 7;                                              // m de planches, de la corde à la balustrade
  const BLACK = 0.2, RED = 0.9, BLUE = 2.45, STAYER = 4.2;      // m depuis la corde : ligne de mesure, couloir des sprinteurs, ligne des stayers
  const AZUR = 0.75;                                            // largeur de la côte d'azur, sous la corde (interdite en course)
  const BANK0 = 12 * Math.PI / 180, BANK1 = 42 * Math.PI / 180;
  const FLAT = 36, EASE = 22;                                   // ligne droite, raccord (m) ; le reste de la demi-piste est le virage
  const LINE = 24;                                              // la ligne d'arrivée est à 24 m de l'entrée de la ligne droite
  const N = 1000, STEP = L / N;                                 // table tous les 25 cm

  const smooth = (x) => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * t * (t * (6 * t - 15) + 10); };
  const mod = (x, m) => ((x % m) + m) % m;

  /** Part du virage (0 ligne droite, 1 plein virage) à u mètres de l'entrée de la ligne droite, sur une demi-piste. */
  const part = (u) => { const x = mod(u, HALF); return smooth((x - FLAT) / EASE) - smooth((x - HALF + EASE) / EASE); };

  const kap = new Float64Array(N + 1), bank = new Float64Array(N + 1), ang = new Float64Array(N + 1), X = new Float64Array(N + 1), Z = new Float64Array(N + 1);
  (function build() {
    let sum = 0;
    for (let i = 0; i < N; i++) { kap[i] = part(i * STEP + LINE); sum += kap[i] * STEP; }
    const k = 2 * Math.PI / sum;                                // un tour complet, exactement
    for (let i = 0; i < N; i++) {
      kap[i] *= k;
      const u = mod(i * STEP + LINE, HALF);
      // le relevé commence à monter 6 m avant le virage et finit de descendre 6 m après
      const b = u < 6 ? 1 - smooth((u + EASE) / (EASE + 6)) : u < FLAT - 6 ? 0 : u < HALF - EASE ? smooth((u - FLAT + 6) / (EASE + 6)) : 1 - smooth((u - HALF + EASE) / (EASE + 6));
      bank[i] = BANK0 + (BANK1 - BANK0) * b;
    }
    kap[N] = kap[0]; bank[N] = bank[0];
    for (let i = 0; i < N; i++) {
      ang[i + 1] = ang[i] - 0.5 * (kap[i] + kap[i + 1]) * STEP;  // on tourne à gauche : l'angle (x vers z) diminue
      const a = 0.5 * (ang[i] + ang[i + 1]);
      X[i + 1] = X[i] + Math.cos(a) * STEP; Z[i + 1] = Z[i] + Math.sin(a) * STEP;
    }
    // centre de la piste à l'origine
    let cx = 0, cz = 0;
    for (let i = 0; i < N; i++) { cx += X[i] / N; cz += Z[i] / N; }
    for (let i = 0; i <= N; i++) { X[i] -= cx; Z[i] -= cz; }
  })();
  const KMAX = Math.max.apply(null, Array.from(kap));

  const lerp = (a, s) => { const x = mod(s, L) / STEP, i = Math.floor(x), f = x - i; return a[i] + (a[i + 1] - a[i]) * f; };
  /** Courbure de la ligne noire (1/m, > 0 : virage à gauche) et relevé (rad) à l'abscisse s. */
  const curv = (s) => lerp(kap, s);
  const slope = (s) => lerp(bank, s);

  /** Hauteur (m) des roues au-dessus du centre de la piste. */
  const height = (s, h) => (h > 0 ? h * Math.sin(slope(s)) : 0);
  /** Écart horizontal (m, vers l'extérieur) entre la ligne noire et la hauteur h. */
  const offset = (s, h) => (h > 0 ? h * Math.cos(slope(s)) : h) - BLACK * Math.cos(slope(s));
  /** Chemin roulé à la hauteur h pour un mètre de ligne noire. */
  const ratio = (s, h) => 1 + curv(s) * offset(s, h);

  /** Point de la piste : {x, y, z, tx, tz, rx, rz, bank, curv}. t : sens de la course ; r : vers l'extérieur (à droite du coureur). */
  function at(s, h, out) {
    const o = out || {}, x = mod(s, L) / STEP, i = Math.floor(x), f = x - i;
    const a = ang[i] + (ang[i + 1] - ang[i]) * f;
    o.tx = Math.cos(a); o.tz = Math.sin(a); o.rx = -o.tz; o.rz = o.tx;
    o.bank = bank[i] + (bank[i + 1] - bank[i]) * f;
    o.curv = kap[i] + (kap[i + 1] - kap[i]) * f;
    const d = (h > 0 ? h * Math.cos(o.bank) : h) - BLACK * Math.cos(o.bank);
    o.x = X[i] + (X[i + 1] - X[i]) * f + o.rx * d;
    o.z = Z[i] + (Z[i + 1] - Z[i]) * f + o.rz * d;
    o.y = h > 0 ? h * Math.sin(o.bank) : 0;
    return o;
  }

  /** Longueur (m) d'un tour entier à la hauteur h. */
  function lap(h) { let d = 0; for (let i = 0; i < N; i++) d += ratio((i + 0.5) * STEP, h) * STEP; return d; }

  /** De combien (m, 0 à 250) b est devant a sur la piste, sans compter les tours. */
  const ahead = (a, b) => mod(b - a, L);

  PYR.velodrome = { L, WIDTH, BLACK, RED, BLUE, STAYER, AZUR, BANK0, BANK1, KMAX, FLAT, LINE, mod, curv, slope, height, offset, ratio, at, lap, ahead };
})(globalThis.PYR = globalThis.PYR || {});
