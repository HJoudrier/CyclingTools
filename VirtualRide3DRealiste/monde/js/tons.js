/* Virtual Ride 3D Réaliste — la couleur d'une épreuve : chaque course du World Tour a la sienne, comme elle a ses paysages à la télévision. Roubaix est
   froide et terreuse, le Giro doré, la Vuelta brûlée de soleil. Elle se pose par-dessus l'heure et le temps qu'il fait, sans les remplacer, et se
   réchauffe dans le final, jusqu'à la ligne. Rien de plus à calculer par la carte graphique :
     - réaliste : la table de couleurs (post/grade.js) est refaite avec ces réglages ;
     - animé : la palette (anime.js) est multipliée, et l'image finale prend la saturation.
   Un parcours personnel garde l'image d'origine. Module pur (testé sous Node). */

/** Par épreuve : k (balance des blancs, kelvins ajoutés : positif, plus chaud), sat et con (saturation et contraste, facteurs), sh et li (teintes des ombres et
 *  des lumières). */
const T = (k, sat, con, sh, li) => ({ k, sat, con, sh, li });
const FLANDRES = T(-220, 0.92, 1.03, [0.95, 1.0, 1.05], [1.0, 1.0, 0.95]), ARDENNES = T(-140, 0.98, 1.03, [0.94, 1.01, 1.05], [0.99, 1.01, 0.97]), ALPES = T(-120, 1.05, 1.04, [0.94, 0.99, 1.08], [1.02, 1.01, 0.99]);
const NORD = T(-60, 1.0, 1.0, [0.97, 1.0, 1.04], [1.01, 1.0, 0.98]), ERABLE = T(180, 1.04, 1.02, [0.97, 0.99, 1.04], [1.05, 0.99, 0.93]);
export const TONS = {
  pr: T(-260, 0.80, 1.05, [0.94, 0.98, 1.06], [1.04, 0.98, 0.86]),           // Roubaix : ciel froid, terre et poussière
  strade: T(160, 0.90, 1.0, [1.0, 0.98, 0.97], [1.06, 1.0, 0.88]),           // Strade Bianche : craie et terre de Sienne
  giro: T(380, 1.05, 1.0, [1.01, 0.97, 1.02], [1.09, 1.0, 0.85]),            // Giro : or, un peu de rose dans l'ombre
  tdf: T(120, 1.08, 1.03, [0.96, 1.0, 1.06], [1.05, 1.01, 0.92]),            // Tour de France : plein été, blés et ciel franc
  vuelta: T(330, 0.97, 1.06, [1.02, 0.98, 0.97], [1.08, 1.0, 0.87]),         // Vuelta : pierre sèche, lumière dure
  rvv: FLANDRES, e3: FLANDRES, ddv: FLANDRES, gw: FLANDRES, omloop: T(-300, 0.86, 1.03, [0.94, 1.0, 1.07], [0.99, 1.0, 0.97]), bruges: FLANDRES,
  lbl: ARDENNES, fw: ARDENNES, amstel: T(-40, 1.03, 1.0, [0.97, 1.01, 1.02], [1.01, 1.02, 0.95]),
  msr: T(140, 1.05, 1.02, [0.95, 1.0, 1.07], [1.05, 1.0, 0.94]), ta: T(200, 1.02, 1.0, [0.98, 0.99, 1.03], [1.06, 1.0, 0.91]),
  lomb: T(300, 0.98, 1.03, [0.98, 0.98, 1.03], [1.09, 0.98, 0.84]),          // Lombardie : la course des feuilles mortes
  uae: T(420, 0.90, 0.97, [1.03, 0.99, 0.94], [1.08, 1.0, 0.86]),            // Émirats : sable et brume de chaleur
  tdu: T(280, 1.05, 1.05, [1.01, 0.98, 0.98], [1.08, 0.99, 0.88]), cadel: T(120, 1.05, 1.03, [0.96, 1.0, 1.06], [1.04, 1.0, 0.94]),
  pn: T(-80, 0.95, 1.0, [0.97, 0.99, 1.05], [1.03, 1.0, 0.95]), cat: T(160, 1.02, 1.02, [0.98, 0.99, 1.03], [1.05, 1.0, 0.92]),
  itz: T(-120, 1.04, 1.02, [0.95, 1.02, 1.03], [0.99, 1.02, 0.96]), css: T(40, 1.05, 1.02, [0.95, 1.01, 1.05], [1.02, 1.01, 0.95]),
  dauph: ALPES, rom: ALPES, suisse: ALPES, plouay: T(-60, 1.0, 1.02, [0.95, 1.01, 1.05], [1.02, 1.0, 0.95]),
  frankfurt: NORD, copenhague: NORD, hambourg: NORD, renewi: NORD, pologne: T(80, 1.02, 1.0, [0.98, 1.0, 1.02], [1.04, 1.0, 0.94]),
  binda: T(60, 1.02, 1.0, [0.97, 1.0, 1.04], [1.03, 1.0, 0.95]), burgos: T(260, 0.98, 1.04, [1.01, 0.99, 0.98], [1.06, 1.0, 0.9]), brit: NORD, simac: NORD, chongming: T(-20, 0.96, 0.98, [0.97, 1.01, 1.03], [1.01, 1.01, 0.96]),      // épreuves féminines sans équivalent masculin
  quebec: ERABLE, montreal: ERABLE, guangxi: T(-40, 0.96, 0.97, [0.96, 1.02, 1.03], [1.01, 1.02, 0.95]),
};

/** Ce que le final ajoute à toute épreuve, à pleine force sur la ligne. */
const FINAL = T(320, 1.05, 1.02, [1.01, 0.99, 0.98], [1.05, 1.0, 0.93]);
const NEUTRE = T(0, 1, 1, [1, 1, 1], [1, 1, 1]);

const clamp01 = (x) => Math.max(0, Math.min(1, x));
/** Part du final (0 à 1) à `left` m de l'arrivée d'une course de `length` m : il commence dans le dernier huitième, entre 2 et 10 km. Après la ligne, il reste. */
export function finalPart(left, length) { const d = Math.max(2000, Math.min(10000, length / 8)), t = clamp01(1 - left / d); return t * t * (3 - 2 * t); }

/** Ton d'une épreuve ; celui de la course des hommes pour la même course des femmes (« tdff » : « tdf »). */
export const tonOf = (id) => [id || '', String(id || '').replace(/f$/, '')].map((k) => (Object.hasOwn(TONS, k) ? TONS[k] : null)).find(Boolean) || null;

/** Réglages du moment : ceux de l'épreuve id, puis la part f du final ; épreuve inconnue ou absente : null. */
export function tonFor(id, f = 0) {
  const e = tonOf(id); if (!e) return null;
  const F = FINAL, up = (a, b) => a * (1 + (b - 1) * f);
  return { k: e.k + F.k * f, sat: up(e.sat, F.sat), con: up(e.con, F.con), sh: e.sh.map((v, i) => up(v, F.sh[i])), li: e.li.map((v, i) => up(v, F.li[i])) };
}

let now = null, rev = 0;
/** Le ton de l'image (js/world.js, à chaque image) ; rev change quand il a bougé de façon visible (post/grade.js refait alors sa table). */
export function setTon(id, f) { const q = Math.round((f || 0) * 50) / 50, key = (id || '') + q; if (setTon.key === key) return; setTon.key = key; now = tonFor(id, q); rev++; }
export const ton = () => now || NEUTRE;
export const tonRev = () => rev;

/** Palette de l'animé (js/anime.js) sous ce ton : lumière et lueurs prennent la teinte des lumières, l'ambiance celle des ombres, le ciel et la brume un peu des deux. */
export function tint(p, t = ton()) {
  if (t === NEUTRE) return p;
  const w = [1 + t.k * 1.1e-4, 1 + t.k * 1e-5, 1 - t.k * 1.7e-4], mul = (c, a, b, m) => c.map((v, i) => v * (a[i] * (1 - m) + b[i] * m) * (1 + (w[i] - 1) * (0.35 + 0.65 * m))), at = (c, m) => mul(c, t.sh, t.li, m);
  return Object.assign({}, p, { sun: at(p.sun, 1), rim: at(p.rim, 1), glow: at(p.glow, 1), amb: at(p.amb, 0), haze: at(p.haze, 0.45), top: at(p.top, 0.15), low: at(p.low, 0.6), gap: at(p.gap, 0.8), cl: p.cl.map((c, i) => at(c, i / 3)) });
}
