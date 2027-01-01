/* Virtual Ride 3D Réaliste — journal du passage en VR (js/vr.js). Dans un casque, un défaut ne montre que du noir : ce journal garde, dans le navigateur,
   chaque étape franchie, au moment où elle l'est ; il se lit ensuite sur casque.html, même si l'onglet s'est figé. Rien n'est envoyé. */
import { trad } from './langue.js';
export const KEY = 'pyr.casque.journal.2';      // 2 : depuis le contrôle du tampon ; les échecs d'avant ne comptent plus
const store = () => { try { return globalThis.localStorage || null; } catch (e) { return null; } };

export function readJournal() { try { return JSON.parse(store().getItem(KEY)); } catch (e) { return null; } }

/** Le passage précédent a-t-il commencé à dessiner sans jamais tenir ? Le suivant se fait en mode prudent ; et on y reste s'il a marché ainsi. */
export const needSafe = (j) => !!j && (!!j.safe || ((j.drawn || 0) > 0 && (!j.ok || !!j.gl)));

export class Journal {
  constructor(info) { this.t0 = performance.now(); this.data = Object.assign({ date: new Date().toISOString(), steps: [], frames: 0, noPose: 0, drawn: 0, ok: false }, info); }
  step(name) { this.data.steps.push([name, Math.round(performance.now() - this.t0)]); this.save(); }
  save() { try { store().setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* stockage indisponible */ } }
}

/** Le journal, pour le joueur. */
export function journalText(j) {
  if (!j) return trad('Aucun passage en VR enregistré dans ce navigateur.');
  const L = [trad`Essai du ${j.date || '?'}`, trad`Navigateur : ${j.ua || '?'}`, trad`Carte graphique : ${j.gpu || '?'}`, trad`Vue : ${j.where || '?'} · qualité ${j.q || '?'} · style ${j.style || '?'} · mode ${j.safe ? trad('prudent') : 'normal'}`, ''];
  for (const [n, t] of j.steps || []) L.push(`${(t / 1000).toFixed(1).replace('.', ',').padStart(6)} s  ${n}`);
  // l'étape d'abord, son heure ensuite : plus facile à recopier
  for (let i = 5; i < L.length; i++) L[i] = L[i].replace(/^\s*(\S+ s) {2}(.*)$/, '$2 : $1');
  L.push('', trad`Images demandées par le casque : ${j.frames || 0} (dont ${j.noPose || 0} sans position de la tête)`, trad`Images du monde dessinées : ${j.drawn || 0}${j.ok ? trad(' (tient)') : ''}`);
  if (j.size) L.push(trad`Taille : ${j.size}`);
  if (j.pixel) L.push(trad`Couleur moyenne lue au centre : ${j.pixel}`);
  if (j.gl) L.push(trad`Erreurs WebGL : ${j.gl}`);
  if (j.bad) L.push(trad`Passes refusées : ${j.bad}`);
  if (j.err) L.push(trad`Erreur : ${j.err}`);
  return L.join('\n');
}
