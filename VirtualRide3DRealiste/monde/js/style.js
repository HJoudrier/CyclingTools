/* Virtual Ride 3D Réaliste — style du rendu : « realiste » (d'origine) ou « anime » (js/anime.js : couleurs peintes, ombres en deux tons,
   ciel au pinceau, coureurs à facettes). Lu une fois, au chargement : les shaders sont écrits pour l'un ou pour l'autre, et en changer
   recharge le monde, comme la qualité. Seule une page qui l'annonce (<html data-styles>) propose les styles ; la vitrine
   ne l'annonce que si son adresse demande un style.
   Module sans dépendance. */
import { trad } from './langue.js';
export const STYLES = { realiste: trad('Réaliste'), anime: trad('Animé') };
export const STYLE_KEY = 'pyr.realiste.style';

/** Style à prendre : celui de l'adresse (style=), sinon celui déjà choisi, sinon le réaliste. */
export function chooseStyle(asked, saved) {
  for (const s of [asked, saved]) if (s && Object.hasOwn(STYLES, s)) return s;
  return 'realiste';
}

function read() {
  const L = globalThis.location, D = globalThis.document;
  if (L && !D) return chooseStyle(new URLSearchParams(L.search).get('style'), null);      // fil de calcul : le style est dans son adresse
  if (!L || !D || !D.documentElement || !('styles' in (D.documentElement.dataset || {}))) return 'realiste';
  let saved = null;
  try { saved = localStorage.getItem(STYLE_KEY); } catch (e) { /* stockage indisponible */ }
  return chooseStyle(new URLSearchParams(L.search).get('style'), saved);
}

export const STYLE = read();
export const ANIME = STYLE === 'anime';
