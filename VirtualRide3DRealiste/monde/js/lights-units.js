/* Virtual Ride 3D Réaliste — photométrie des lumières locales (fonctions pures) : unités, couleur en kelvins, profils IES, masques.

   Unités. Les lumières sont décrites en unités physiques : flux en lumens (lm), intensité en candelas (cd = lm/sr), éclairement en lux
   (lx = lm/m²). La scène, elle, est en unités relatives : le plein soleil y vaut 7,5 pour ≈ 100 000 lx, soit 13 300 lx par unité ; mais la
   nuit y est volontairement bien plus claire que la vraie (lune : 0,035 unité pour ≈ 0,25 lx, soit 7 lx par unité), comme au cinéma. Une
   échelle fixe rendrait les lampes invisibles la nuit ou aveuglantes le jour. `luxPerUnit` donne donc, d'après la hauteur du soleil et
   l'éclairement ambiant de la scène, combien de lux réels vaut une unité à cet instant : le contraste entre une lampe et la lumière
   naturelle reste celui de la réalité, jusqu'à un plancher (LUX_NIGHT) qui évite de brûler l'image. intensité de scène = candelas / luxPerUnit. */

/** Nuit noire : lux réels d'une unité de scène. */
export const LUX_NIGHT = 41;
const LUX_DAY = 13333;

/** Éclairement naturel (lx, ciel clair, sans la lune) selon la hauteur du soleil (degrés), d'après les courbes de crépuscule usuelles. */
const TWILIGHT = [[-18, -3.0], [-12, -2.1], [-6, 0.53], [-4, 1.4], [-2, 2.15], [0, 2.7], [5, 3.6], [10, 4.0], [30, 4.75], [60, 5.05], [90, 5.1]];
export function daylightLux(elDeg) {
  const T = TWILIGHT;
  if (elDeg <= T[0][0]) return Math.pow(10, T[0][1]);
  for (let i = 1; i < T.length; i++) if (elDeg <= T[i][0]) {
    const [a, u] = T[i - 1], [b, v] = T[i];
    return Math.pow(10, u + (v - u) * (elDeg - a) / (b - a));
  }
  return Math.pow(10, T[T.length - 1][1]);
}

/** Lux réels par unité de scène. ambient : éclairement naturel de la scène (unités) ; cloud : part du soleil arrêtée par les nuages. */
export function luxPerUnit(elDeg, ambient, cloud = 0) {
  const lux = daylightLux(elDeg) * (1 - 0.75 * cloud);
  return Math.max(LUX_NIGHT, Math.min(LUX_DAY, lux / Math.max(ambient, 1e-3)));
}

/** Couleur d'un corps noir (kelvins, 1 000 à 15 000) en RVB linéaire (primaires sRGB), de luminance 1. */
export function kelvin(T) {
  T = Math.max(1000, Math.min(15000, T));
  // lieu de Planck en CIE 1960 (Krystek), puis xy et XYZ
  const u = (0.860117757 + 1.54118254e-4 * T + 1.28641212e-7 * T * T) / (1 + 8.42420235e-4 * T + 7.08145163e-7 * T * T);
  const v = (0.317398726 + 4.22806245e-5 * T + 4.20481691e-8 * T * T) / (1 - 2.89741816e-5 * T + 1.61456053e-7 * T * T);
  const d = 2 * u - 8 * v + 4, x = 3 * u / d, y = 2 * v / d, X = x / y, Z = (1 - x - y) / y;
  const c = [3.2404542 * X - 1.5371385 - 0.4985314 * Z, -0.969266 * X + 1.8760108 + 0.041556 * Z, 0.0556434 * X - 0.2040259 + 1.0572252 * Z].map((q) => Math.max(0, q));
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((q) => q / l);
}

/* ---------------------------------------------------------------- profils IES */

const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const D = 180 / Math.PI;
/** Profils : intensité relative selon l'angle (rad) avec l'axe de la lampe, comme dans un fichier IES à symétrie axiale. */
export const IES = {
  // luminaire de rue : creux sous la lampe, maximum vers 60°, coupé avant l'horizon
  route: (a) => (0.42 + 0.58 * Math.pow(sm(5, 62, a * D), 1.3)) * (1 - sm(58, 88, a * D)),
  // lanterne de village : large, un peu de lumière au-dessus
  lanterne: (a) => (0.55 + 0.45 * sm(0, 50, a * D)) * (1 - 0.93 * sm(72, 105, a * D)),
  // projecteur : faisceau à cœur serré et couronne douce
  projecteur: (a) => 0.8 * Math.exp(-Math.pow(a * D / 13, 2)) + 0.2 * (1 - sm(20, 38, a * D)),
  // feu arrière : large et doux, nul à 90° (aucun bord sur la route)
  feu: (a) => Math.pow(Math.max(0, Math.cos(Math.min(a, Math.PI / 2))), 2.5),
};
export const IES_N = 64, IES_NAMES = Object.keys(IES);

/** Table des profils : IES_N texels RGBA de 0 à π (un profil par canal). */
export function iesTable() {
  const T = new Float32Array(IES_N * 4);
  IES_NAMES.forEach((k, c) => { for (let i = 0; i < IES_N; i++) T[i * 4 + c] = IES[k](i / (IES_N - 1) * Math.PI); });
  return T;
}

/** Angle solide équivalent (sr) d'un profil, coupé à l'angle `cut` : ∫ I(θ)/Imax dω ; le flux divisé par lui donne l'intensité maximale. */
export function solidAngle(name, cut = Math.PI) {
  const f = IES[name], n = 512;
  let s = 0;
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * cut; s += (f ? f(a) : 1) * Math.sin(a); }
  return s * cut / n * 2 * Math.PI;
}

/* ---------------------------------------------------------------- masques (gobos) */

export const GOBO_N = 32;
/** Masques : transmission en (x, y) de −1 à 1 dans le faisceau (y vers le haut). */
export const GOBOS = {
  // phare de vélo à coupure : rien au-dessus de l'horizon ; sous la coupure, d'autant moins d'intensité que la route est proche, pour
  // une nappe à peu près égale du pied de la roue au lointain ; bords fondus
  phare: (x, y) => (1 - sm(0.0, 0.16, y)) / (1 + Math.pow(Math.max(0, -y) / 0.16, 2.8)) * (1 - sm(0.15, 0.95, Math.abs(x))) * (1 - sm(0.2, 1, -y)),
  // lanterne à quatre montants : ombres des montants
  montants: (x, y) => 1 - 0.5 * (1 - sm(0.015, 0.07, Math.min(Math.abs(x), Math.abs(y)))) * sm(0.08, 0.25, Math.hypot(x, y)),
  // volets de cadrage d'un projecteur : bord net en rectangle
  volets: (x, y) => (1 - sm(0.62, 0.72, Math.abs(x))) * (1 - sm(0.42, 0.52, Math.abs(y))),
};
export const GOBO_NAMES = Object.keys(GOBOS);

/** Table des masques : GOBO_N × GOBO_N texels RGBA (un masque par canal), chaque case moyennée sur 9 points. */
export function goboTable() {
  const T = new Float32Array(GOBO_N * GOBO_N * 4);
  GOBO_NAMES.forEach((k, c) => {
    for (let j = 0; j < GOBO_N; j++) for (let i = 0; i < GOBO_N; i++) {
      let s = 0;
      for (let q = 0; q < 9; q++) s += GOBOS[k]((i + (q % 3 + 0.5) / 3) / GOBO_N * 2 - 1, (j + (Math.floor(q / 3) + 0.5) / 3) / GOBO_N * 2 - 1);
      T[(j * GOBO_N + i) * 4 + c] = s / 9;
    }
  });
  return T;
}
