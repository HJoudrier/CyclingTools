# World Tour : passages réels, plan

> Exécuté dans la session (superpowers:executing-plans). Spec : `docs/superpowers/specs/2026-12-29-world-tour-passages-design.md`

**Goal:** sprints, grimpeurs, points et primes réels sur les étapes World Tour, le reste estimé et signalé.

**Architecture:** un outil Python relève les sources et complète les fichiers d'étape livrés, sans refaire tracés ni météo. `world-tour.js` en tire des points de
passage ; `classif.js` porte nom, « estimé », barème, primes et gains ; les vues les affichent.

## Global Constraints

- Aucune somme sans source confirmée. Aucune position estimée sans mention.
- Un parcours ordinaire, un défi ou une course en direct sans primes : rien ne change.
- Textes en français simple.

## Format

- Fichier d'étape : `cotes: [[nom, pied, sommet, cat, est (0|1), points?, primes?]]` ; `sprints: [km | [km, nom, est, genre?]]` (genre `'rb'` : hors classement par points) ;
  `bar: { s, rb, f, hc, 1, 2, 3, 4 : { p: [points], e: [euros] } }` ; `cotes: []` : aucune côte classée ce jour-là ; champ absent : à estimer.
- Point de passage : `name`, `est`, `pts`, `eur`, `hors` ; un élément `{ type: 'finish', km, pts, eur }` règle l'arrivée.

## Review Focus

- étape raccourcie le jour même : positions comptées depuis l'arrivée, jamais au mauvais endroit ;
- final de 20 ou 50 km : lignes déjà passées retirées, arrivée et barème gardés ;
- défi ou sauvegarde faits avant : sans primes ni noms, lus comme avant ;
- étape gardée sur l'appareil dans l'ancien format (`sprints: [112.11]`) ;
- deux coureurs à égalité de gains, coureur hors primes : pas de ligne à 0 €.

## Tâches

- [x] 1. `Commun/js/engine/classif.js`, `Commun/js/core/store.js` : nouveaux champs, `purseFor(cp, rang)`, `standings().gains`, libellés. Tests : `tests/classif.test.js`.
- [x] 2. `Commun/js/jeu/world-tour.js` : lecture du format, estimation signalée. Tests : `tests/world-tour.test.js`.
- [x] 3. `PaceYourRide/tools/world-tour/passages.py` et données livrées. Contrôle : positions sur le tracé, sommets près d'un sommet, étapes repères.
- [x] 4. Vues : `classif-view.js`, `tab-game.js`, `course.html`, fiche d'étape de Jouer. Vérification dans le navigateur.
- [x] 5. Documentation (`README.md` de l'outil, `documentation.html`), suite de tests complète, publication sur la branche.
