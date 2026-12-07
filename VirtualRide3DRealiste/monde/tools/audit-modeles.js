#!/usr/bin/env node
/* author : Hugo Joudrier-Faure */
/* Audit de la modélisation des vélos et des cyclistes du monde réaliste (js/bike.js, js/body.js), outil de développement non publié.
 *
 * Sans navigateur : charge les modules de VirtualRide3DRealiste/monde/js sous Node (three.js résolu comme dans tests/three-loader.mjs),
 * construit chaque cadre et chaque position, et compare les cotes mesurées à des plages réelles (tools/references-modelisation.json) :
 *   - le vélo : empattement, diamètre et largeur des roues, chute de boîtier, bases, angles de direction et de selle, hauteur de
 *     selle, largeur du cintre, longueur de manivelle, écartement des pédales ;
 *   - le cycliste : longueur des segments rapportée à une taille déduite (proportions de Drillis et Contini), puis, à chaque
 *     position et sur un tour de pédalier, extension maximale du genou (jamais jambe tendue), angle du dos, angle du coude, bras
 *     qui atteint le cintre, pied sur la pédale.
 * Une valeur hors plage se vérifie ensuite sur les captures de la vitrine (audit-rendu.js --vitrine) : ce sont des indices, pas des verdicts.
 *
 * Usage : node audit-modeles.js [--json] [--cadres aero,tt] [--sexe m|f] [--toutes]
 *   (--toutes : croise aussi les positions peu réalistes pour un cadre, ex. position droite sur un vélo de chrono) */
'use strict';
const fs = require('fs');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const JS = path.join(ROOT, 'VirtualRide3DRealiste', 'monde', 'js');
const REF_FILE = path.join(__dirname, 'references-modelisation.json');

const DEG = 180 / Math.PI;

/** Statut d'une valeur contre une plage { min, max } : ok, ecart (dans une marge de `tol` de la plage), hors. */
function jugerPlage(v, r, tol) {
  if (v == null || Number.isNaN(v)) return 'absent';
  const lo = r.min, hi = r.max;
  if ((lo == null || v >= lo) && (hi == null || v <= hi)) return 'ok';
  const w = (hi != null && lo != null ? hi - lo : Math.abs(hi != null ? hi : lo)) * (tol == null ? 0.5 : tol);
  if ((lo == null || v >= lo - w) && (hi == null || v <= hi + w)) return 'ecart';
  return 'hors';
}

/** Taille déduite d'un segment : longueur / proportion de la taille. */
const tailleDeduite = (longueur, proportion) => longueur / proportion;

/** Angle intérieur en degrés en b, entre les segments b→a et b→c. */
function angleInterieur(a, b, c) {
  const u = a.clone().sub(b).normalize(), v = c.clone().sub(b).normalize();
  return Math.acos(Math.max(-1, Math.min(1, u.dot(v)))) * DEG;
}

async function charger() {
  register(pathToFileURL(path.join(ROOT, 'tests', 'three-loader.mjs')));
  const imp = (f) => import(pathToFileURL(path.join(JS, f)).href);
  return { K: await imp('bike.js'), B: await imp('body.js'), THREE: await import('three') };
}

/* ---------- le vélo ---------- */

/** Largeur du pneu : demi-largeur maximale des sommets proches de la bande de roulement (le moyeu et l'axe, plus larges, sont écartés). */
function largeurPneu(geo) {
  const P = geo.attributes.position;
  let ext = 0;
  for (let i = 0; i < P.count; i++) ext = Math.max(ext, Math.hypot(P.getY(i), P.getZ(i)));
  let w = 0;
  for (let i = 0; i < P.count; i++) if (Math.hypot(P.getY(i), P.getZ(i)) >= ext - 0.045) w = Math.max(w, Math.abs(P.getX(i)));
  return w * 2;
}

function mesurerVelo(K, THREE, cadre, roues) {
  const L = K.frameLayout(cadre);
  const bike = K.buildBike({ frame: cadre, wheels: roues, tire: 'road' });
  const boite = (g) => { g.computeBoundingBox(); return g.boundingBox.getSize(new THREE.Vector3()); };
  const roue = boite(bike.front);
  const m = {};
  m.empattement_m = L.frontAxle.z - L.rearAxle.z;
  m.diametre_roue_m = roue.y;
  m.largeur_pneu_mm = largeurPneu(bike.front) * 1000;
  m.chute_boitier_m = L.rearAxle.y - L.BB.y;
  m.base_arriere_m = Math.hypot(L.BB.z - L.rearAxle.z, L.BB.y - L.rearAxle.y);
  m.centre_avant_m = L.frontAxle.z - L.BB.z;
  m.angle_selle_deg = 90 - Math.atan(L.F.seat) * DEG;
  m.angle_direction_deg = 90 - Math.atan(Math.abs(L.htTop.z - L.htBot.z) / Math.abs(L.htTop.y - L.htBot.y)) * DEG;
  m.stack_m = L.htTop.y - L.BB.y;
  m.reach_m = L.htTop.z - L.BB.z;
  m.hauteur_selle_m = L.saddle.y - L.BB.y;
  m.largeur_cintre_m = (L.cockpit.w || (L.cockpit.hoods ? L.cockpit.hoods[0] : 0.2)) * 2;
  m.longueur_totale_m = m.empattement_m + m.diametre_roue_m;   // de l'arrière de la roue arrière à l'avant de la roue avant
  return m;
}

/* ---------- le cycliste ---------- */

function mesurerCycliste(K, B, THREE, cadre, position, sexe) {
  const M = B.morphology(sexe);
  const L = K.frameLayout(cadre);
  const plan = K.plan(L, position, false, M);
  const r = {};
  const torse = plan.shoulder.clone().sub(plan.pelvis);
  r.angle_dos_deg = Math.atan2(torse.y, torse.z) * DEG;
  let kneeMin = 999, kneeMax = 0, ext = 0, hanche = 999, toe = 0, bras = 0, coude = 999, coudeMax = 0, pedalePied = 0;
  for (let c = 0; c < Math.PI * 2; c += Math.PI / 12) {
    const J = B.joints(plan, c, L.BB, M);
    for (const s of ['L', 'R']) {
      const k = angleInterieur(J['hip' + s], J['kn' + s], J['an' + s]);
      kneeMin = Math.min(kneeMin, k); kneeMax = Math.max(kneeMax, k);
      ext = Math.max(ext, J['hip' + s].distanceTo(J['an' + s]) / (M.thigh + M.shin));
      hanche = Math.min(hanche, angleInterieur(J.chest, J['hip' + s], J['kn' + s]));
      pedalePied = Math.max(pedalePied, J['toe' + s].distanceTo(J['pedal' + s]));
    }
  }
  const J0 = B.joints(plan, 0, L.BB, M);
  for (const s of ['L', 'R']) {
    const e = angleInterieur(J0['sh' + s], J0['el' + s], J0['wr' + s]);
    coude = Math.min(coude, e); coudeMax = Math.max(coudeMax, e);
    bras = Math.max(bras, J0['sh' + s].distanceTo(plan.hands[s === 'L' ? 0 : 1]) / (M.upperArm + M.foreArm));
  }
  r.genou_flexion_min_deg = kneeMin;
  r.genou_extension_max_deg = kneeMax;
  r.extension_jambe_max = ext;
  r.angle_hanche_min_deg = hanche;
  r.angle_coude_deg = coudeMax;
  r.bras_tendu_ratio = bras;
  r.pied_pedale_max_m = pedalePied;
  // en danseuse : la jambe sans ajustement du bassin (la cinématique inverse la plafonne et masque l'excès), puis avec
  const stand = K.plan(L, position, true, M);
  let brute = 0, chute = 0;
  for (let c = 0; c < Math.PI * 2; c += Math.PI / 12) {
    for (const sx of [-1, 1]) {
      const sgn = -sx;
      const ank = new THREE.Vector3(sx * 0.12, L.BB.y + sgn * Math.cos(c) * 0.17 + 0.075, L.BB.z + sgn * Math.sin(c) * 0.17 - 0.06);
      const hip = new THREE.Vector3(sx * M.hipX + stand.pelvis.x, stand.pelvis.y - 0.03, stand.pelvis.z + 0.02);
      brute = Math.max(brute, hip.distanceTo(ank) / (M.thigh + M.shin));
    }
    const P2 = { pelvis: stand.pelvis.clone(), shoulder: stand.shoulder.clone() };
    chute = Math.max(chute, B.fitPelvisToLegs(P2, c, L.BB, M));
  }
  r.extension_jambe_danseuse_sans_ajustement = brute;
  r.descente_bassin_danseuse_m = chute;
  r.ecartement_pedales_m = Math.abs(J0.pedalL.x - J0.pedalR.x);
  r.ecartement_hanches_m = Math.abs(J0.hipL.x - J0.hipR.x);
  r.ecartement_epaules_m = Math.abs(J0.shL.x - J0.shR.x);
  return r;
}

function mesurerProportions(B, sexe, ref) {
  const M = B.morphology(sexe);
  const P = ref.proportions_de_la_taille;
  const t = {
    cuisse: tailleDeduite(M.thigh, P.cuisse), jambe: tailleDeduite(M.shin, P.jambe),
    bras: tailleDeduite(M.upperArm, P.bras), avant_bras: tailleDeduite(M.foreArm - P.main_jusqu_a_la_prise_m, P.avant_bras),
  };
  const v = Object.values(t);
  const moy = v.reduce((a, b) => a + b, 0) / v.length;
  return { tailles: t, moyenne: moy, ecartMax: Math.max(...v.map((x) => Math.abs(x - moy) / moy)) };
}

/* ---------- rapport ---------- */

function evaluer(mesures, refs, tol) {
  const out = [];
  for (const [k, v] of Object.entries(mesures)) {
    const r = refs[k];
    if (!r) { out.push({ cle: k, valeur: v, statut: 'info' }); continue; }
    out.push({ cle: k, valeur: v, plage: [r.min, r.max], unite: r.unite || '', statut: jugerPlage(v, r, tol), critique: !!r.critique && r.max != null && v > r.max && jugerPlage(v, r, tol) === 'hors', pourquoi: r.pourquoi || '' });
  }
  return out;
}

async function audit(opts) {
  opts = opts || {};
  const { K, B, THREE } = await charger();
  const ref = JSON.parse(fs.readFileSync(REF_FILE, 'utf8'));
  const cadres = opts.cadres || ['classic', 'alu', 'endurance', 'climber', 'aero', 'tt', 'gravel', 'mtb', 'city'];
  const sexes = opts.sexe ? [opts.sexe] : ['m', 'f'];
  const res = { velos: {}, cyclistes: {}, proportions: {} };
  for (const c of cadres) {
    const classe = ref.classe_de_cadre[c] || 'route';
    const roues = c === 'tt' ? 'disc' : c === 'gravel' ? 'gravel' : 'c45';
    res.velos[c] = { classe, verdict: evaluer(mesurerVelo(K, THREE, c, roues), ref.velo[classe], ref.tolerance) };
  }
  for (const s of sexes) {
    res.proportions[s] = mesurerProportions(B, s, ref);
    for (const c of cadres) for (const p of (opts.toutes ? Object.keys(K.POSITIONS) : ref.positions_plausibles[ref.classe_de_cadre[c] || 'route'])) {
      const refs = Object.assign({}, ref.cycliste.commun, { angle_dos_deg: ref.cycliste.angle_dos_par_position[p] });
      res.cyclistes[`${c}/${p}/${s}`] = { verdict: evaluer(mesurerCycliste(K, B, THREE, c, p, s), refs, ref.tolerance) };
    }
  }
  return { ref, res };
}

function resume({ ref, res }) {
  const lignes = [];
  const sym = { ok: '✔', ecart: '⚠', hors: '✘', info: '·', absent: '?' };
  lignes.push('## Vélos (cotes mesurées sur le modèle construit)');
  for (const [c, r] of Object.entries(res.velos)) {
    lignes.push(`- ${c} (${r.classe}) : ` + r.verdict.map((v) => `${sym[v.statut]} ${v.cle} ${+v.valeur.toFixed(3)}${v.plage ? ' [' + v.plage.join('–') + ']' : ''}`).join(' · '));
  }
  lignes.push('', '## Proportions du corps (taille déduite de chaque segment ; un écart > ' + Math.round(ref.proportions_ecart_max * 100) + ' % entre segments signale un corps mal proportionné)');
  for (const [s, p] of Object.entries(res.proportions)) {
    lignes.push(`- ${s} : ` + Object.entries(p.tailles).map(([k, v]) => `${k} ${v.toFixed(2)} m`).join(', ') + ` · moyenne ${p.moyenne.toFixed(2)} m · écart max ${(p.ecartMax * 100).toFixed(0)} % ${p.ecartMax > ref.proportions_ecart_max ? '⚠' : '✔'}`);
  }
  lignes.push('', '## Cyclistes en position (valeurs hors plage, regroupées par mesure sur ' + Object.keys(res.cyclistes).length + ' combinaisons cadre / position / sexe plausibles)');
  const parCle = {};
  for (const [k, r] of Object.entries(res.cyclistes)) for (const v of r.verdict) {
    if (v.statut !== 'hors' && v.statut !== 'ecart') continue;
    (parCle[v.cle] = parCle[v.cle] || { v: [], hors: 0, critique: 0, plage: v.plage, unite: v.unite, pourquoi: v.pourquoi, pire: null }).v.push(v.valeur);
    const g = parCle[v.cle];
    if (v.statut === 'hors') g.hors++;
    if (v.critique) g.critique++;
    const ecart = (x) => Math.max(v.plage[0] - x, x - v.plage[1]);
    if (!g.pire || ecart(v.valeur) > ecart(g.pire.valeur)) g.pire = { valeur: v.valeur, ou: k };
  }
  const cles = Object.keys(parCle);
  if (!cles.length) lignes.push('- aucune');
  for (const c of cles) {
    const g = parCle[c];
    lignes.push(`- ${c} : ${g.v.length} combinaisons hors plage [${g.plage.join('–')}] ${g.unite}, de ${+Math.min(...g.v).toFixed(2)} à ${+Math.max(...g.v).toFixed(2)} (le plus loin : ${g.pire.ou}) ${g.critique ? '— TENDU / IMPOSSIBLE dans ' + g.critique + ' cas ' : ''}· ${g.pourquoi}`);
  }
  return lignes.join('\n');
}

module.exports = { jugerPlage, tailleDeduite, angleInterieur, evaluer, audit, resume };

if (require.main === module) {
  const A = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) A[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  audit({ cadres: A.cadres ? String(A.cadres).split(',') : null, sexe: A.sexe, toutes: !!A.toutes }).then((r) => {
    if (A.json) console.log(JSON.stringify(r.res, null, 2)); else console.log(resume(r));
  }).catch((e) => { console.error(e); process.exit(1); });
}
