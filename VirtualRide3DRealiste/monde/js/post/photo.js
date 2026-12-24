/* Virtual Ride 3D Réaliste — l'appareil de prise de vue : une caméra physique (capteur, focale, ouverture, obturation, mise au point) que
   le réalisateur (cameras.js) règle plan par plan et que l'image finale respecte partout :
     focale      → champ de vision (cameras.js), assombrissement naturel des bords (lens.js) ;
     ouverture   → profondeur de champ (dof.js) ;
     obturation  → flou de mouvement (motion.js), indépendant du nombre d'images par seconde ;
     sensibilité → déduite de la lumière (EV100, exposure.js), de l'ouverture et de l'obturation : elle règle le grain (lens.js).
   Module pur (testé sous Node). */

/** Plein format 16/9 : 36 × 20,25 mm. */
export const SENSOR_W = 36, SENSOR_H = 20.25;

/** Luminance (cd/m²) d'une unité de luminance de scène : le soleil de midi (intensité 7,5) y vaut 100 000 lux. */
export const NITS = 100000 / 7.5;

/** Champ vertical (°) d'une focale (mm), et l'inverse. */
export const fovOf = (mm) => 2 * Math.atan(SENSOR_H / (2 * mm)) * 180 / Math.PI;
export const focalOf = (fov) => SENSOR_H / (2 * Math.tan(fov * Math.PI / 360));

/** EV100 d'une luminance moyenne de scène (posemètre réfléchi, K = 12,5). */
export const ev100 = (lum) => Math.log2(lum * NITS * 100 / 12.5);

export class PhotoCamera {
  constructor() {
    this.focal = 24;          // mm
    this.aperture = 8;        // nombre f
    this.shutter = 1 / 120;   // s
    this.focus = 6;           // m
    this.distort = 0;         // distorsion en barillet (caméra embarquée) : part du décalage dans les coins
  }

  /** Diamètre signé du cercle de confusion d'un point à z mètres, en part de la hauteur de l'image (négatif : devant la mise au point). */
  coc(z) {
    const [a, b] = this.cocTerms();
    return a - b / z;
  }

  /** Cercle de confusion = a − b / z (lentille mince) : les deux termes, en part de la hauteur de l'image. */
  cocTerms() {
    const f = this.focal / 1000, F = Math.max(this.focus, f * 4);
    const a = f * f / (this.aperture * (F - f)) / (SENSOR_H / 1000);
    return [a, a * F];
  }

  /** Sensibilité (ISO) nécessaire pour un EV100 donné ; sous 100, un filtre gris fait la différence. */
  iso(ev) { return 100 * this.aperture * this.aperture / (this.shutter * Math.pow(2, ev)); }
}
