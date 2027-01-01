/* Virtual Ride 3D Réaliste — choix de la qualité. « mobile » et « portable » (champ `lite` : 1 ou 2) passent par le moteur léger
   (js/lite.js), les autres par le moteur complet (js/engine.js). Module sans dépendance (hors js/style.js) : tous les systèmes y lisent leurs réglages.
   Au premier lancement la qualité suit l'appareil ; ensuite, celle que le joueur a choisie est gardée.
   Le style « animé » (js/style.js) passe toujours par le moteur léger : voir settings. */
import { trad } from './langue.js';
import { ANIME } from './style.js';

export const QUALITY = {
  // paliers légers (js/lite.js) : maxPx plafonne les pixels calculés, vrPx ceux d'un œil dans un casque (js/vr.js), msaa les échantillons par pixel, fps la cadence visée
  mobile: { level: 0, lite: 1, label: 'Mobile', renderScale: 1, shadowFar: 90, ao: false, maxDpr: 3, maxPx: 0.92e6, vrPx: 1.6e6, msaa: 2, fps: 45, terrain: [150, 700, 3200] },
  portable: { level: 0, lite: 2, label: trad('Portable'), renderScale: 1, shadowFar: 200, ao: false, maxDpr: 2, maxPx: 1.08e6, vrPx: 2.6e6, msaa: 2, fps: 60, terrain: [260, 1000, 4200] },
  moyenne: { level: 0, label: trad('Moyenne'), renderScale: 0.77, shadowFar: 450, ao: true, maxDpr: 1, terrain: [300, 1200, 5000] },
  haute: { level: 1, label: trad('Haute'), renderScale: 1, shadowFar: 800, ao: true, maxDpr: 1.25, terrain: [420, 1700, 7500] },
  ultra: { level: 2, label: 'Ultra', renderScale: 1, shadowFar: 1300, ao: true, maxDpr: 2, terrain: [520, 2200, 10000] },
};

/** Vélodrome (adresse : piste=) : une salle n'a ni ciel ni lointains ; le moteur léger la dessine à toutes les qualités, et dans un casque. */
export const HALL = /[?&]piste=/.test((globalThis.location && globalThis.location.search) || '');

/** Réglages d'une qualité dans le style choisi. Animé sur PC : le moteur léger, avec ce que la carte graphique peut faire de plus. `paint` : 0 en Moyenne
 *  (le détail du palier Portable), 1 en Haute, 2 en Ultra (leurs propres réglages, voir tier). */
export function settings(name, anime = ANIME, hall = HALL) {
  const q = QUALITY[name];
  if (!(anime || hall) || !q || q.lite) return q;
  return Object.assign({}, q, { level: 0, lite: 2, detail: 2, paint: q.level, ao: false, renderScale: 1, fps: 60, msaa: 4, maxPx: [1.6e6, 2.6e6, 5e6][q.level], vrPx: [2.6e6, 3.4e6, 5e6][q.level], maxDpr: [1, 1.5, 2][q.level], shadowFar: [200, 260, 320][q.level], terrain: [[260, 1000, 4200], [320, 1300, 5500], [420, 1700, 7500]][q.level] });
}

/** Réglages d'un système : `light` = [mobile, portable] pour les paliers légers, `normal` = [moyenne, haute, ultra] sinon ; `painted` = [haute, ultra]
 *  du style animé, pour les systèmes qui en ont (à défaut, ceux de Portable). */
export const tier = (Q, normal, light, painted) => (Q.lite ? (painted && Q.paint ? painted[Q.paint - 1] : light[Q.lite - 1]) : normal[Q.level]);

/** Puces graphiques des consoles portables (Steam Deck, ROG Ally, Legion Go…). */
const HANDHELD = /van ?gogh|sephiroth|custom gpu (0405|0932)|radeon\s*(\(tm\))?\s*(740m|760m|780m|880m|890m)|ryzen z[12]/i;

/** Navigateurs des casques autonomes (Meta Quest, Pico…) : la puce d'un téléphone, et deux images à dessiner. */
const HEADSET = /OculusBrowser|\bQuest\b|PicoBrowser|\bVR\b/i;

/** Navigateur d'une console de salon : la machine est puissante, mais une application n'y a qu'environ 1 Go de mémoire, quelques cœurs partagés et
 *  une part de la carte graphique (Microsoft, « System resources for UWP apps and games on Xbox »). La qualité Haute en demande davantage : le
 *  monde mettait très longtemps à se construire, puis la vue s'arrêtait. */
const CONSOLE = /\bXbox\b|PlayStation/i;

/** Qualité conseillée. d : { ua (navigateur), touch (points de contact), gpu (nom de la carte graphique, s'il est donné) }. */
export function autoQuality(d = {}) {
  const ua = d.ua || '', touch = d.touch || 0;
  if (HEADSET.test(ua) || CONSOLE.test(ua)) return 'mobile';
  if (/iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua)) || /Windows Phone|Nintendo/.test(ua)) return 'mobile';
  // un iPad se présente comme un Mac, mais aucun Mac n'a d'écran tactile
  if (/iPad|Android/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'portable';
  if (touch > 1 && HANDHELD.test(d.gpu || '')) return 'portable';
  return 'haute';
}

/** Qualité à prendre : celle de l'adresse (q=), sinon celle déjà choisie, sinon celle de l'appareil. */
export function chooseQuality(asked, saved, device) {
  for (const q of [asked, saved]) if (q && Object.hasOwn(QUALITY, q)) return q;
  return autoQuality(device);
}

/* Filet de sécurité : un appareil trop juste peut perdre la carte graphique, ou voir sa page tuée, pendant que le monde se construit. Le
   chargement en cours est noté (TRY_KEY) et effacé quand il aboutit ou que la page se ferme normalement ; s'il en reste un, la qualité est
   plafonnée un cran plus bas (LIMIT_KEY), jusqu'à ce que le joueur en choisisse une. */
export const TRY_KEY = 'pyr.realiste.essai', LIMIT_KEY = 'pyr.realiste.plafond';
const RANK = Object.keys(QUALITY);

/** La qualité à essayer après l'échec de celle-ci : les paliers légers, puis plus rien. */
export const lower = (name) => (RANK.indexOf(name) > 1 ? 'portable' : name === 'portable' ? 'mobile' : null);

/** Qualité ramenée au plafond, s'il y en a un. */
export const capped = (name, limit) => (RANK.includes(limit) && RANK.indexOf(name) > RANK.indexOf(limit) ? limit : name);

/** Suivi du chargement dans `box` (localStorage, ou null). died : la qualité du chargement précédent, s'il est mort en route ; lost() : la carte graphique
 *  est perdue ; vrai s'il faut recharger, un cran plus bas. */
export function openTry(box) {
  const on = (fn) => { try { return box ? fn() : null; } catch (e) { return null; } };
  const limit = (name) => { const to = lower(name); if (to) on(() => box.setItem(LIMIT_KEY, to)); return to; };
  const died = on(() => box.getItem(TRY_KEY));
  let now = null;
  const clear = () => on(() => box.removeItem(TRY_KEY)), done = () => { if (now) clear(); now = null; };
  if (died) { clear(); limit(died); }
  return { died, done, start(name) { now = box ? name : null; on(() => box.setItem(TRY_KEY, name)); }, lost() { const name = now; if (!name || !lower(name)) { done(); return false; } now = null; return !!limit(name); } };   // la note reste : la page rechargée dira pourquoi elle est plus légère
}

/** Partie jouée au casque : seul le moteur léger en a un ; en style réaliste, une qualité du moteur complet devient « portable ». */
export const headsetQuality = (name, anime = ANIME, hall = HALL) => (settings(name, anime, hall).lite ? name : 'portable');

/** Description de l'appareil pour autoQuality ; gl : un contexte WebGL déjà ouvert. */
export function readDevice(gl) {
  let gpu = '';
  try {
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch (e) { /* nom masqué par le navigateur */ }
  return { ua: navigator.userAgent || '', touch: navigator.maxTouchPoints || 0, gpu };
}
