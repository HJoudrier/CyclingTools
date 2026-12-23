/* author : Hugo Joudrier-Faure */
/* Tests de l'outil d'audit du rendu réaliste (VirtualRide3DRealiste/monde/tools/audit-rendu.js) : budgets, verdicts, mémoire des
 * textures, paliers de qualité lus dans le moteur. Pas de navigateur : seulement la logique pure de l'outil. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const TOOLS = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'tools');
const A = require(path.join(TOOLS, 'audit-rendu.js'));
const B = JSON.parse(fs.readFileSync(path.join(TOOLS, 'budgets-rendu.json'), 'utf8'));

const gl = (o) => Object.assign({
  drawsPerFrame: 100, trisPerFrame: 200000, passesPerFrame: 5, readPixelsPerFrame: 0, memoryMB: 100, maxTexDim: 1024,
  msaaMax: 0, msaa: [], programs: 40, extensions: [],
}, o || {});

test('audit rendu : les budgets décrivent les trois cibles, de la plus stricte à la plus large', () => {
  const noms = ['telephone', 'portable', 'pc'];
  const cles = Object.keys(B.cibles.telephone.limites);
  for (const n of noms) {
    assert.ok(B.cibles[n].libelle, n);
    assert.deepEqual(Object.keys(B.cibles[n].limites), cles, n + ' : mêmes mesures que le téléphone');
  }
  for (const k of cles) {
    assert.ok(B.cibles.telephone.limites[k].max <= B.cibles.portable.limites[k].max, k + ' : téléphone ≤ portable');
    assert.ok(B.cibles.portable.limites[k].max <= B.cibles.pc.limites[k].max, k + ' : portable ≤ pc');
  }
  assert.equal(B.cibles.telephone.limites.lectures_gpu_par_image.max, 0, 'aucune lecture GPU par image');
});

test('audit rendu : le verdict sépare ce qui tient du budget de ce qui le dépasse', () => {
  const tel = B.cibles.telephone;
  const ok = A.evaluate({ gl: gl(), nativeMpx: 0.9 }, tel);
  assert.ok(ok.every((v) => v.statut === 'ok'), JSON.stringify(ok.filter((v) => v.statut !== 'ok')));
  const mal = A.evaluate({ gl: gl({ drawsPerFrame: 378, trisPerFrame: 6.5e6, readPixelsPerFrame: 1, memoryMB: 326 }), nativeMpx: 0.9 }, tel);
  const de = (c) => mal.find((v) => v.cle === c).statut;
  for (const c of ['appels_de_dessin_par_image', 'triangles_par_image', 'lectures_gpu_par_image', 'memoire_textures_et_tampons_mo']) assert.equal(de(c), 'depasse', c);
  assert.equal(de('programmes_shader'), 'ok');
  // la même scène passe sur PC
  const pc = A.evaluate({ gl: gl({ drawsPerFrame: 378, trisPerFrame: 6.5e6, memoryMB: 326 }), nativeMpx: 0.9 }, B.cibles.pc);
  assert.ok(pc.every((v) => v.statut === 'ok'));
});

test('audit rendu : un tampon couleur flottant multi-échantillonné et les extensions à risque sont signalés sur téléphone seulement', () => {
  const m = { gl: gl({ msaaMax: 2, msaa: [{ samples: 2, float: true }], extensions: ['EXT_color_buffer_float', 'OES_texture_float_linear'] }), nativeMpx: 0.5 };
  const tel = A.evaluate(m, B.cibles.telephone);
  assert.equal(tel.find((v) => v.cle === 'tampon_couleur_flottant_multi_echantillonne').statut, 'depasse');
  assert.equal(tel.find((v) => v.cle === 'extensions_a_risque').statut, 'depasse');
  const pc = A.evaluate(m, B.cibles.pc);
  assert.ok(!pc.some((v) => v.cle === 'extensions_a_risque'), 'pas de liste d\'extensions à risque sur PC');
});

test('audit rendu : mémoire des textures (formats, mips générés, niveaux explicites)', () => {
  assert.equal(A.bytesPerPixel(0x8058), 4, 'RGBA8');
  assert.equal(A.bytesPerPixel(0x881A), 8, 'RGBA16F');
  assert.equal(A.bytesPerPixel(0x8814), 16, 'RGBA32F');
  assert.equal(A.bytesPerPixel(0x8CAC), 4, 'DEPTH_COMPONENT32F');
  const base = [{ level: 0, w: 1024, h: 1024, d: 1, fmt: 0x8058 }];
  assert.equal(A.textureBytes(base, false), 1024 * 1024 * 4);
  assert.equal(A.textureBytes(base, true), Math.round(1024 * 1024 * 4 * 4 / 3), 'mips générés : un tiers de plus');
  const tableau = [{ level: 0, w: 512, h: 512, d: 8, fmt: 0x8058 }];
  assert.equal(A.textureBytes(tableau, false), 512 * 512 * 8 * 4, 'tableau de textures : profondeur comptée');
  const explicites = [0, 1, 2].map((l) => ({ level: l, w: 256 >> l, h: 256 >> l, d: 1, fmt: 0x8058 }));
  assert.equal(A.textureBytes(explicites, true), 4 * (256 * 256 + 128 * 128 + 64 * 64), 'niveaux déjà donnés : pas de surcomptage');
  // un cube : six faces au niveau 0, mips générés
  const cube = Array.from({ length: 6 }, () => ({ level: 0, w: 128, h: 128, d: 1, fmt: 0x8058 }));
  assert.equal(A.textureBytes(cube, true), Math.round(6 * 128 * 128 * 4 * 4 / 3));
});

test('audit rendu : les paliers de qualité sont lus dans le moteur, pas supposés', () => {
  assert.deepEqual(A.listQualities(), ['mobile', 'portable', 'moyenne', 'haute', 'ultra']);
  assert.deepEqual(A.listQualities('export const QUALITY = {\n  leger: { label: \'L\' },\n  moyenne: { label: \'M\' },\n};'), ['leger', 'moyenne']);
  assert.deepEqual(A.listQualities('rien'), []);
});

test('audit rendu : alertes d\'image (nuit tolérée sombre, brûlés, flou)', () => {
  const img = { lumaMean: 0.05, clipped: 0, crushed: 0.5, sharp: 30 };
  assert.ok(A.evaluateImage(img, 'jour', B).length >= 2, 'jour sombre et écrasé');
  assert.deepEqual(A.evaluateImage(img, 'nuit', B), [], 'la nuit peut être sombre');
  assert.deepEqual(A.evaluateImage({ lumaMean: 0.01, clipped: 0, crushed: 0.9, sharp: 2 }, 'nuit', B), [], 'et peu contrastée : pas de faux « flou »');
  assert.match(A.evaluateImage({ lumaMean: 0.4, clipped: 0.1, crushed: 0, sharp: 30 }, 'jour', B).join(), /brûlés/);
  assert.match(A.evaluateImage({ lumaMean: 0.4, clipped: 0, crushed: 0, sharp: 1 }, 'jour', B).join(), /flou/);
});

test('audit rendu : les scènes et les appareils sont définis', () => {
  for (const s of Object.values(A.SCENES)) assert.match(s.params, /hour=\d/);
  for (const p of Object.values(A.PROFILS)) assert.ok(p.viewport.width > 0 && p.viewport.height > 0);
  assert.ok(A.PROFILS['telephone-paysage'].isMobile && !A.PROFILS.pc.isMobile);
});

/* ---------- audit des modèles (vélos et cyclistes) ---------- */

const M = require(path.join(TOOLS, 'audit-modeles.js'));
const REF = JSON.parse(fs.readFileSync(path.join(TOOLS, 'references-modelisation.json'), 'utf8'));

test('audit modèles : le fichier de références est complet et cohérent', () => {
  const classes = new Set(Object.values(REF.classe_de_cadre));
  for (const c of classes) assert.ok(REF.velo[c], 'plages du vélo : ' + c);
  for (const [k, plages] of Object.entries(REF.velo)) {
    for (const [m, r] of Object.entries(plages)) assert.ok(r.min < r.max, `${k}.${m} : min < max`);
  }
  for (const c of classes) assert.ok(REF.positions_plausibles[c].length > 0, 'positions plausibles : ' + c);
  for (const [m, r] of Object.entries(REF.cycliste.commun)) assert.ok(r.min < r.max, m);
  for (const [p, r] of Object.entries(REF.cycliste.angle_dos_par_position)) assert.ok(r.min < r.max, p);
  assert.ok(REF.proportions_ecart_max > 0 && REF.proportions_ecart_max < 0.3);
});

test('audit modèles : plages, angle intérieur et taille déduite', () => {
  const r = { min: 10, max: 20 };
  assert.equal(M.jugerPlage(15, r, 0.5), 'ok');
  assert.equal(M.jugerPlage(22, r, 0.5), 'ecart', 'dans la marge de 50 % de la largeur de plage');
  assert.equal(M.jugerPlage(40, r, 0.5), 'hors');
  assert.equal(M.jugerPlage(NaN, r), 'absent');
  assert.equal(+M.tailleDeduite(0.45, 0.25).toFixed(6), 1.8);
});

test('audit modèles : l\'audit tourne sur le code réel et ne ment pas sur ce qui est mesurable', async () => {
  const { res } = await M.audit({ cadres: ['aero', 'tt'], sexe: 'm' });
  assert.ok(res.velos.aero && res.velos.tt, 'les deux cadres');
  const v = (nom, cle) => res.velos[nom].verdict.find((x) => x.cle === cle);
  // valeurs de construction connues de js/bike.js : roues de 0,68 m, chute de boîtier de 0,06 m, empattement de 1,07 m
  assert.ok(Math.abs(v('aero', 'diametre_roue_m').valeur - 0.68) < 0.01);
  assert.ok(Math.abs(v('aero', 'chute_boitier_m').valeur - 0.06) < 1e-9);
  assert.ok(Math.abs(v('aero', 'empattement_m').valeur - 1.07) < 1e-9);
  // la largeur de pneu est celle du pneu, pas celle du moyeu et de l'axe (qui font environ 100 mm)
  const lp = v('aero', 'largeur_pneu_mm').valeur;
  assert.ok(lp > 20 && lp < 45, 'largeur du pneu : ' + lp);
  // un cycliste n'a jamais les segments de longueur différente d'un pas à l'autre
  const ks = Object.keys(res.cyclistes);
  assert.ok(ks.length > 0 && ks.every((k) => /^(aero|tt)\//.test(k)), 'seulement les cadres demandés');
  assert.match(M.resume({ ref: REF, res }), /Proportions du corps/);
});

test('audit rendu : la vitrine se pilote par glisser, et la vue de départ ne bouge pas la caméra', () => {
  const g0 = A.geste(A.VITRINE_VUES['trois-quarts']);
  assert.ok(Math.abs(g0.dx) < 1e-9 && Math.abs(g0.dy) < 1e-9, 'vue de départ : aucun glissement');
  const p = A.geste(A.VITRINE_VUES.profil);
  // yaw de la vitrine : yaw = départ − dx × 0,008 ; de profil = π/2
  assert.ok(Math.abs(-1.08 - p.dx * 0.008 - Math.PI / 2) < 1e-9);
  assert.equal(Object.keys(A.VITRINE_VUES).length, 6);
  for (const c of Object.values(A.VITRINE_CONFIGS)) assert.match(c.q, /frame=\w+&wheels=\w+/);
});
