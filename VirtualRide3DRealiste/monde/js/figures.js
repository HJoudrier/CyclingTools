/* Virtual Ride 3D Réaliste — figures : les géométries longues à fabriquer, corps des coureurs (body.js), public et arbres (foliage.js), décrites
   par une recette, un petit objet simple. La même recette donne toujours les mêmes géométries : elles se fabriquent dans un fil à part
   (figure-worker.js) et se gardent dans le navigateur d'un lancement à l'autre (figure-store.js).
   Module sans DOM. Le fil n'a pas la carte d'import de la page : tout ce qui est importé d'ici, de proche en proche, nomme three.js par son
   chemin, et le contenu de ces fichiers fait la version des figures gardées (figure-version.js ; tests/realiste-figures.test.js le vérifie). */
import * as THREE from '../vendor/three/three.module.min.js';
import { FACETS, facets } from './rider-facets.js';
import { REGION, BONES, restJoints, buildBody, morphology } from './body.js';
import { frameLayout, plan } from './bike.js';
import { ponytailGeometry } from './hair.js';
import { simplify } from './simplify.js';
import { V } from './rider-sdf.js';
import { buildTrees } from './foliage.js';
import { joinGeometries, packGeometry } from './geo-pack.js';

/* ---------------------------------------------------------------- coureurs */

// allègement du corps : le casque a déjà le nombre de facettes voulu, le retoucher le cabosserait
const isHelmet = (g, i) => g.attributes.aRef.getW(i) === REGION.HELMET || !!(g.userData.keep && g.userData.keep[i]);
/** Sommets du bord d'un morceau de surface (arête d'une seule facette) : ils restent en place, sinon le raccord d'un morceau à l'autre s'effile en pointes. */
const borders = (g) => {
  const I = g.index.array, n = g.attributes.position.count, seen = new Map(), open = new Uint8Array(n);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3], e = a < b ? a * n + b : b * n + a; seen.set(e, (seen.get(e) || 0) + 1); }
  for (const [e, c] of seen) if (c === 1) { open[e % n] = 1; open[Math.floor(e / n)] = 1; }
  return open;
};
const zoneOf = (g, i) => Math.round(g.attributes.aRef.getW(i));      // peau, maillot, cuissard…
/** Allège le corps à n triangles, sans compter le visage, les lunettes et les cheveux, laissés tels quels. */
const slim = (g, n) => { const K = g.userData.keep, I = g.index; let k = 0; if (K) for (let t = 0; t < I.count; t += 3) if (K[I.getX(t)]) k++; const open = borders(g); return simplify(g, n + k, (q, i) => open[i] || isHelmet(q, i), zoneOf); };

/** Silhouette d'un coureur éloigné, tirée du corps lointain : g ramené à n triangles. Casque et cheveux restent entiers, comme le bord de la peau et de
 *  la tenue (col, nuque) : sinon la nuque se déchire, et on voit la route au travers de la tête. */
export const silhouette = (g, n) => {
  const open = borders(g), R = g.attributes.aRef;
  return simplify(g, n, (q, i) => { const r = Math.round(R.getW(i)); return r === REGION.HELMET || r === REGION.HAIR || (open[i] && (r === REGION.SKIN || r === REGION.JERSEY)); }, zoneOf);
};

/** Attributs de la peau au nom que lisent les shaders (rider-shading.js). */
function renameSkin(g) {
  g.setAttribute('aSkinI', new THREE.Float32BufferAttribute(Float32Array.from(g.attributes.skinIndex.array), 4));
  g.setAttribute('aSkinW', g.attributes.skinWeight);
  g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight');
  return g;
}

/** Recette des corps d'un équipement (normGear) : me, le joueur ; D, le palier de détail (riders.js). Seul ce qui change le corps y entre. */
export function bodyRecipe(G, me, D) {
  const { frame, position, helmet, clothing, glasses, socks, shoes, sex } = G;
  return { kind: 'corps', me, gear: { frame, position, helmet, clothing, glasses, socks, shoes, sex }, mesh: me ? D.me : D.bot, strands: me ? D.strands : 36, body: D.body || 0, full: D.full ? D.full[me ? 0 : 1] : 0, half: D.half || 0, tris: D.tris || 0 };
}

/** Pas de la grille (m) d'où sort un corps ensuite allégé : assez fin pour un avant-bras ; c'est l'allègement qui compte les triangles. */
const NET = 0.022;

// [corps détaillé, intermédiaire (null pour le joueur), lointain]
function bodies({ me, gear: G, mesh: [h, head, hand], strands, body, full, half, tris }) {
  const lite = !!body, morph = morphology(G.sex), L = frameLayout(G.frame), J = restJoints(plan(L, G.position, false, morph), L.BB, morph);
  // paliers légers, et coureurs éloignés sur PC : casque plein, à la surface lisse, et tête en maille dessinée (js/rider-head.js)
  const away = Object.assign({ solid: true, face: true, mixed: lite && !me }, G), wear = lite ? away : G;
  let fine = FACETS ? facets(buildBody(J, away, FACETS.body), FACETS.tris) : buildBody(J, wear, h, { head, hand }, full ? NET : h);
  if (!FACETS && G.sex === 'f' && G.helmet !== 'none' && G.helmet !== 'tt') {
    const keep = fine.userData.keep;
    fine = joinGeometries([fine, ponytailGeometry(J, morph, BONES.length, strands)]); fine.userData.keep = keep;
  }
  // au loin : une maille plus grosse, ou en mode léger le corps intermédiaire allégé (js/simplify.js) ; pour le joueur, ce modèle ne sert qu'aux ombres
  let mid = me ? null : buildBody(J, away, lite ? body : 0.021, null, lite ? NET : 0.021);
  const coarse = lite ? slim(mid || buildBody(J, wear, body, null, NET), tris) : buildBody(J, away, 0.036);
  if (FACETS) { if (mid) mid = facets(mid, FACETS.mid); }      // style animé
  else {
    if (full) fine = slim(fine, full);
    if (half && mid) mid = slim(mid, half);
  }
  return [fine, mid, coarse].map((g) => g && (lite ? packGeometry(renameSkin(g)) : renameSkin(g)));
}

/* ---------------------------------------------------------------- public */

/** Spectateur debout, face à +z (bras un peu écartés : la pose de référence de la peau). */
export function standing(sh = 0.185) {
  const J = { pelvis: V(0, 0.95, 0), chest: V(0, 1.2, 0), neck: V(0, 1.45, -0.005), head: V(0, 1.6, 0.015) };
  for (const [k, sx] of [['L', -1], ['R', 1]]) {
    J['sh' + k] = V(sx * sh, 1.41, -0.01);
    J['el' + k] = V(sx * (sh + 0.085), 1.145, -0.015); J['wr' + k] = V(sx * (sh + 0.135), 0.9, 0.03); J['hd' + k] = V(sx * (sh + 0.152), 0.812, 0.045);
    J['hip' + k] = V(sx * 0.09, 0.92, 0.01); J['kn' + k] = V(sx * 0.1, 0.5, 0.03); J['an' + k] = V(sx * 0.1, 0.09, -0.01);
    J['toe' + k] = V(sx * 0.11, 0.09, 0.14);   // l'os du pied est parallèle à la semelle : pied à plat
  }
  return J;
}

/** Moteur léger : maille du corps d'origine (m), puis triangles des trois corps qui en sont tirés (js/simplify.js). */
export const LIGHT_BODY = [{ h: 0.036, tris: [3600, 1500, 640] }, { h: 0.03, tris: [5200, 2400, 1100] }];

/** Recettes des quatre silhouettes du public, dans l'ordre des modèles de rider-crowd.js ; lite : rang du moteur léger, 0 pour le complet. */
export const crowdRecipes = (lite) => ['m', 'f'].flatMap((sex) => [false, true].map((trousers) => ({ kind: 'public', sex, trousers, lite: lite || 0 })));

/** Triangles d'un spectateur lointain (quelques pixels de large) : ce qui permet une foule. */
export const DOT_BODY = 210;

// [de près, simplifié, silhouette, au loin]
function crowd({ sex, trousers, lite }) {
  const J = standing(sex === 'f' ? 0.172 : 0.185), gear = { helmet: 'none', glasses: 'none', clothing: 'casual', trousers, socks: 'short', shoes: 'flat', sex, hair: sex === 'f' ? 'long' : 'short' };
  if (!lite) { const L = [0.026, 0.05, 0.085].map((h) => buildBody(J, gear, h)), dot = packGeometry(renameSkin(simplify(L[2], DOT_BODY))); return [...L.map(renameSkin), dot]; }      // renameSkin modifie ce qu'on lui donne
  const { h, tris } = LIGHT_BODY[lite - 1], base = buildBody(J, gear, h);
  return [...tris, DOT_BODY].map((n) => packGeometry(renameSkin(simplify(base, n))));
}

/* ---------------------------------------------------------------- toutes */

export const TREES = { kind: 'arbres' };

const COOKS = { corps: bodies, public: crowd, arbres: buildTrees };

/** Fabrique les géométries d'une recette. */
export const cook = (recipe) => COOKS[recipe.kind](recipe);
