# Plan : qualités « Mobile » et « Portable »

**But :** le monde réaliste sur téléphone (`mobile`) et console portable (`portable`), même course, moteur simplifié.
**Conception :** `doc/conception/2026-12-23-realiste-mobile.md` (contraintes et budgets : à lire d'abord).
**Architecture :** `LiteEngine` (js/lite.js) spécialise `Engine` : mêmes méthodes publiques, un autre `render`. Les systèmes gardent leur code et lisent leurs réglages par `tier(Q, normaux, légers)`.
**Exécution :** dans la session, tâche après tâche, une vérification à chaque fois.

## Décisions
- `QUALITY.mobile = { level: 0, lite: 1, … }`, `QUALITY.portable = { level: 0, lite: 2, … }` ; les autres n'ont pas `lite`. Ce qui n'est pas adapté se comporte donc comme en moyenne.
- Une passe principale (opaque puis transparent) dans une cible RGB10_A2 ×2. Chaque matériau applique brume et exposition, puis code sa luminance : `e = sqrt(c / (1 + c))`. La passe finale décode, ajoute le halo, étalonne avec la table de grade.js et affine.
- Exposition calculée par le processeur à partir du soleil, du ciel et de la nuit, calée sur l'exposition automatique.
- Pas de GI, screenlight, TAA, froxels, dof, motion, local. Panorama de nuages gardé, rafraîchi lentement.
- Matériaux transparents : variante `LITE`, sans lecture de `tOpaque` ni de `tLinZ`.

## Tâches
1. **Paliers et choix automatique** — `js/quality.js` (nouveau : `QUALITY`, `tier(Q, normal, lite)`, `autoQuality({ua, touch, w, h, dpr, uaMobile, gpu})`), `js/main.js`, `monde/index.html`, `VirtualRide3DRealiste/index.html`. Test `tests/realiste-mobile.test.js` : iPhone, Pixel → `mobile` ; iPad, Steam Deck, ROG Ally → `portable` ; PC, PC tactile, Mac → `haute` ; `?q=` puis choix enregistré prioritaires, valeur enregistrée inconnue ignorée.
2. **Moteur** — `js/lite.js` : `LiteEngine extends Engine`, `ENCODE_GLSL`, `sceneExposure(atmo)`. Tests : aller-retour du codage, exposition croissante du jour vers la nuit et bornée, toutes les méthodes publiques d'`Engine` présentes.
3. **Ombres et ciel** — `shadows.js`, `clouds.js`, `atmosphere.js`, `world.js` (sans GI), `lights.js`.
4. **Transparents** — `water*.js`, `vfx*.js`, `weather.js`, `sky-air.js`.
5. **Densité et matières** — `terrain.js`, `mat-*.js`, `textures.js`, `vegetation.js`, `grass.js`, `scatter.js`, `riders.js`, `rider-*.js`, `props-batch.js`, `roadside.js`, `build-stream.js` jusqu'aux budgets. Le relief près de la route ne change pas.
6. **Tactile et HUD** — boutons, encoches, orientation, retour d'arrière-plan.
7. **Vérification** — `audit-rendu.js` sur `telephone` et `portable` ; captures jour, contre-jour, pluie, nuit, village, forêt, arrivée ; moyenne/haute/ultra identiques avant et après ; suite complète ; documentation ; envoi.

## Points à surveiller
- Contexte WebGL perdu (iOS en arrière-plan) → message et bouton « Recharger », pas un écran noir.
- Téléphone tourné pendant la course → vue recadrée, pas d'étirement.
- Appareil sans `EXT_color_buffer_float` ni `half_float` → message clair avec lien vers le cartoon.
- Choix « ultra » enregistré auparavant sur un téléphone → respecté, menu accessible pour revenir.
- Vingt coureurs et un village à l'arrivée → budget encore tenu.
