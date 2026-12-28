# Vélodrome : plan de construction

Conception : `docs/superpowers/specs/2026-12-28-velodrome-design.md` (étapes 1 et 2, VR et ambiance comprises). Exécution dans cette session, test d'abord.

**Contraintes** : pas de build ; moteur sans DOM (`globalThis.PYR`) ; la route ne change pas ; textes en français ; ni logo ni donnée mesurée inventée
(puissances dites « estimées ») ; aucune étape 3.

| # | Lot | Fichiers | Preuve |
| --- | --- | --- | --- |
| 1 | Géométrie et physique | `engine/velodrome.js`, `engine/piste-course.js` | énergie conservée ; tour au large plus long ; abri malgré un tour d'écart |
| 2 | Règles | `engine/piste-regles.js`, `engine/piste-concours.js` | sprints, tours, éliminations, égalités, barème de l'omnium |
| 3 | Adversaires et pistards | `engine/piste-tactique.js`, `engine/pistards.js` | 200 courses simulées dans les plages de la conception |
| 4 | Salle 3D | `monde/js/velodrome.js`, `velodrome-salle.js`, `derny.js` ; `main.js`, `bridge.js`, `riders.js`, `cameras.js`, `sound.js` | images des deux styles, VR, fluidité |
| 5 | Jeu | `jeu/piste-jeu.js`, `jeu/hud-piste.js`, `VirtualRide3DRealiste/piste.html`, `Jouer/jouer.js`, `partie.js`, `boot.js` | courses entières au navigateur, PC et téléphone |
| 6 | Documentation et suite complète | `README.md`, `package.json` | `npm test` |

**À surveiller** : coureur qui passe la ligne au moment où il prend un tour ; peloton coupé en deux moitiés égales ; joueur qui ne pédale pas ;
joueur éliminé (la course continue, on regarde) ; amateur de 200 W derrière un derny réglé pour des sprinteurs.
