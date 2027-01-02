/* Virtual Ride 3D Réaliste — choix de la qualité. « mobile » et « portable » (champ `lite` : 1 ou 2) passent par le moteur léger
   (js/lite.js), les autres par le moteur complet (js/engine.js). Module sans dépendance (hors js/style.js et ce catalogue) : tous les systèmes y lisent leurs réglages.
   Les réglages détaillés du joueur (Commun/js/jeu/graphismes.js) s'ajoutent à la qualité : `own`, { identifiant: valeur }, voir settings et tier.
   Au premier lancement la qualité suit l'appareil ; ensuite, celle que le joueur a choisie est gardée.
   Le style « animé » (js/style.js) passe toujours par le moteur léger : voir settings. */
import { trad } from './langue.js';
import { ANIME } from './style.js';
import '../../../Commun/js/jeu/graphismes.js';

const G = globalThis.PYR.graphismes;

export const QUALITY = {
  // paliers légers (js/lite.js) : maxPx plafonne les pixels calculés, vrPx ceux d'un œil dans un casque (js/vr.js), msaa les échantillons par pixel, fps la cadence visée
  mobile: { level: 0, lite: 1, label: 'Mobile', renderScale: 1, shadowFar: 90, ao: false, maxDpr: 3, maxPx: 0.92e6, vrPx: 1.6e6, msaa: 2, fps: 45, terrain: [150, 700, 3200] },
  portable: { level: 0, lite: 2, label: trad('Portable'), renderScale: 1, shadowFar: 200, ao: false, maxDpr: 2, maxPx: 1.08e6, vrPx: 2.6e6, msaa: 2, fps: 60, terrain: [260, 1000, 4200] },
  moyenne: { level: 0, label: trad('Moyenne'), renderScale: 0.77, shadowFar: 450, ao: true, maxDpr: 1, terrain: [300, 1200, 5000] },
  haute: { level: 1, label: trad('Haute'), renderScale: 1, shadowFar: 800, ao: true, maxDpr: 1.25, terrain: [420, 1700, 7500] },
  ultra: { level: 2, label: 'Ultra', renderScale: 1, shadowFar: 1300, ao: true, maxDpr: 2, terrain: [520, 2200, 10000] },
};

const RANK = Object.keys(QUALITY);

/** Vélodrome (adresse : piste=) : une salle n'a ni ciel ni lointains ; le moteur léger la dessine à toutes les qualités, et dans un casque. */
export const HALL = /[?&]piste=/.test((globalThis.location && globalThis.location.search) || '');

/** Réglages d'une qualité dans le style choisi. Animé sur PC : le moteur léger, avec ce que la carte graphique peut faire de plus. `paint` : 0 en Moyenne
 *  (le détail du palier Portable), 1 en Haute, 2 en Ultra (leurs propres réglages, voir tier). */
function preset(name, anime, hall) {
  const q = QUALITY[name];
  if (!(anime || hall) || !q || q.lite) return q;
  return Object.assign({}, q, { level: 0, lite: 2, detail: 2, paint: q.level, ao: false, renderScale: 1, fps: 60, msaa: 4, maxPx: [1.6e6, 2.6e6, 5e6][q.level], vrPx: [2.6e6, 3.4e6, 5e6][q.level], maxDpr: [1, 1.5, 2][q.level], shadowFar: [200, 260, 320][q.level], terrain: [[260, 1000, 4200], [320, 1300, 5500], [420, 1700, 7500]][q.level] });
}

/** Pixels calculés d'une résolution donnée par sa hauteur (16/9). */
const PIXELS = (h) => h * h * 16 / 9;

/** Réglages d'une qualité, avec les réglages détaillés du joueur (own, ou rien). Ceux d'un système sont pris par tier, d'après Q.own. */
export function settings(name, anime = ANIME, hall = HALL, own = null) {
  const q = preset(name, anime, hall);
  if (!q || !own) return q;
  const Q = Object.assign({}, q, { own, peint: anime || hall });
  if (own.resolution) Object.assign(Q, { maxPx: PIXELS(own.resolution), maxDpr: 4, renderScale: 1 });
  if (own.lissage) Q.msaa = own.lissage;
  if (own.cadence) Q.fps = own.cadence;
  if (own.ombreLoin) Q.shadowFar = own.ombreLoin;
  if (own.relief !== undefined) Q.terrain = preset(RANK[own.relief], anime, hall).terrain;
  if (own.ecran !== undefined) Q.ao = own.ecran > 0;
  return Q;
}

/** Réglages d'un système : `light` = [mobile, portable] pour les paliers légers, `normal` = [moyenne, haute, ultra] sinon ; `painted` = [haute, ultra]
 *  du style animé, pour les systèmes qui en ont (à défaut, ceux de Portable). `picks` : ce que chaque réglage détaillé y change, { identifiant: [champs] },
 *  ou true quand le réglage du système est un simple nombre ; les champs sont pris au palier choisi par le joueur. */
export function tier(Q, normal, light, painted, picks) {
  const base = Q.lite ? (painted && Q.paint ? painted[Q.paint - 1] : light[Q.lite - 1]) : normal[Q.level];
  // style animé : Moyenne a le détail de Portable ; un système sans réglages peints prend ceux du réaliste
  return mine(Q, base, Q.peint && painted ? [light[0], light[1], light[1], painted[0], painted[1]] : [light[0], light[1], ...normal], picks);
}

/** `base`, avec les champs des paliers choisis un à un par le joueur ; rows : les réglages des cinq qualités. Une valeur absente d'un palier le reste. */
export function mine(Q, base, rows, picks) {
  const own = Q.own, ids = own && picks ? Object.keys(picks).filter((id) => own[id] !== undefined) : [];
  if (!ids.length) return base;
  let out = Array.isArray(base) ? base.slice() : typeof base === 'object' ? Object.assign({}, base) : base;
  for (const id of ids) {
    const row = rows[own[id]];
    if (picks[id] === true) out = row;
    else for (const f of picks[id]) { if (row[f] === undefined) delete out[f]; else out[f] = row[f]; }
  }
  return out;
}

/** Distances croissantes : un détail proche poussé plus loin que le suivant repousse celui-ci. */
export const rising = (l) => { const out = l.slice(); for (let i = 1; i < out.length; i++) if (out[i] <= out[i - 1]) out[i] = out[i - 1] * 1.5; return out; };

/** Qualité conseillée à un appareil : la même pour les menus. */
export const autoQuality = G.autoQuality;

/** Qualité à prendre : celle de l'adresse (q=), sinon celle déjà choisie, sinon celle de l'appareil. */
export function chooseQuality(asked, saved, device) {
  for (const q of [asked, saved]) if (q && Object.hasOwn(QUALITY, q)) return q;
  return autoQuality(device);
}

/* Filet de sécurité : un appareil trop juste peut perdre la carte graphique, ou voir sa page tuée, pendant que le monde se construit. Le
   chargement en cours est noté (TRY_KEY) et effacé quand il aboutit ou que la page se ferme normalement ; s'il en reste un, la qualité est
   plafonnée un cran plus bas (LIMIT_KEY), jusqu'à ce que le joueur en choisisse une ; ses réglages détaillés (« + » dans la note), eux, sont mis de côté. */
export const TRY_KEY = 'pyr.realiste.essai', LIMIT_KEY = 'pyr.realiste.plafond';

/** La qualité à essayer après l'échec de celle-ci : les paliers légers, puis plus rien. */
export const lower = (name) => (RANK.indexOf(name) > 1 ? 'portable' : name === 'portable' ? 'mobile' : null);

/** Qualité ramenée au plafond, s'il y en a un. */
export const capped = (name, limit) => (RANK.includes(limit) && RANK.indexOf(name) > RANK.indexOf(limit) ? limit : name);

/** Suivi du chargement dans `box` (localStorage, ou null). died : la qualité du chargement précédent, s'il est mort en route (custom : avec des réglages détaillés) ; lost() : la carte graphique
 *  est perdue ; vrai s'il faut recharger, un cran plus bas. */
export function openTry(box) {
  const on = (fn) => { try { return box ? fn() : null; } catch (e) { return null; } };
  const split = (v) => (v ? [v.replace('+', ''), v.endsWith('+')] : [null, false]);
  const down = (v) => { const [name, custom] = split(v); return lower(name) || (custom ? name : null); };
  const limit = (v) => { const to = down(v); if (to) on(() => box.setItem(LIMIT_KEY, to)); return to; };
  const note = on(() => box.getItem(TRY_KEY)), [died, custom] = split(note);
  let now = null;
  const clear = () => on(() => box.removeItem(TRY_KEY)), done = () => { if (now) clear(); now = null; };
  if (note) { clear(); limit(note); }
  return { died, custom, done, start(name, mine) { const v = name + (mine ? '+' : ''); now = box ? v : null; on(() => box.setItem(TRY_KEY, v)); }, lost() { const name = now; if (!name || !down(name)) { done(); return false; } now = null; return !!limit(name); } };   // la note reste : la page rechargée dira pourquoi elle est plus légère
}

/** Partie jouée au casque : seul le moteur léger en a un ; en style réaliste, une qualité du moteur complet devient « portable ». */
export const headsetQuality = (name, anime = ANIME, hall = HALL) => (settings(name, anime, hall).lite ? name : 'portable');

/** Réglages détaillés à appliquer à cette qualité, d'après ce qui est enregistré (raw) : aucun après un chargement mort (limit). */
export const ownSettings = (raw, limit, name, vr = false) => { const d = G.read(raw); return d.on && !limit ? G.clean(d.own, G.context({ quality: name, style: ANIME ? 'anime' : '', piste: HALL, vr })) : null; };

/** Description de l'appareil pour autoQuality ; gl : un contexte WebGL déjà ouvert. */
export function readDevice(gl) {
  let gpu = '';
  try {
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
  } catch (e) { /* nom masqué par le navigateur */ }
  return { ua: navigator.userAgent || '', touch: navigator.maxTouchPoints || 0, gpu };
}
