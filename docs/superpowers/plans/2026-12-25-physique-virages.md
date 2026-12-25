# Physique des virages — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (réalisation dans la session).

**Goal:** remplacer le déplacement latéral « en rail » par un vélo à une trace, incliné, avec un budget d'adhérence.

**Architecture:** `Commun/js/engine/handling.js` (sans DOM) porte l'adhérence, la dynamique et la ligne de course. `peloton.steer` choisit la place, `handling` y conduit le vélo en 20 sous-pas par seconde ; `race.stepRider` applique vitesses, erreurs et chutes. Les vues reçoivent cap, inclinaison et chute, et les affichent.

**Tech Stack:** JavaScript sans build, `node --test`, three.js.

**Spec:** docs/superpowers/specs/2026-12-25-physique-virages-design.md

## Global Constraints
- Règle `rules.grip`, fausse par défaut dans `normRules` : sans elle, le moteur donne exactement les mêmes résultats qu'avant (défis et directs déjà créés).
- Tirages dans un flux à part (`race.gripRnd`) ; deux parties identiques donnent le même résultat.
- `y` et cap `psi` : + à droite ; inclinaison `phi` : + à droite.

## Review Focus
- Départ arrêté : aucun décalage de côté à vitesse nulle.
- Temps à ×50 et trame espacée : le cap affiché reste celui du mouvement.
- Joueur en direct d'une ancienne version (ni cap ni inclinaison reçus) : pas de travers non plus.
- Gravier meuble mouillé ou gel : le pilote automatique ralentit au lieu de faire tomber tout le monde.
- Chute près de la ligne d'arrivée ou hors de la route : la glissade ne franchit pas la ligne, on repart sur la chaussée.

### Task 1: Vues — le vélo pointe où il va (`riders.js`, `peloton.js`, `game.js`, les deux `bridge.js`)
Règle commune `crab(latV, v)` ; vitesse latérale affichée ≤ 0,35 × v ; signe corrigé dans Réaliste, `latV` en secondes de course. Test : `tests/handling-vues.test.js`.
### Task 2: Moteur `handling.js`
`mu(course, i, cond, setup)`, `create()`, `step(B, h, {v, kappa, phiCmd, mu, brake, skill})`, `follow(B, o)`, `line(course)`, `speedLimit(course)`, `hermite(p0, v0, p1, v1, f)`. Test : `tests/handling.test.js`.
### Task 3: Course (règle `grip`)
`peloton.steer`, `race.stepRider`, `sim.step` (`cond.vLimArr`), erreurs, glissade, chute, reprise. Tests : aucun décalage impossible, pas de chevauchement, chutes sur mouillé, règle absente = résultats d'avant.
### Task 4: Pilotage manuel et aide (`steer-input` inchangé, `tab-game.js`, `hud3d.js`, `store.js`)
`game.steerAid` : `none | light | full` ; vide = `none` sur ordinateur, `light` sur téléphone.
### Task 5: Trame et vues (`view3d.js`, deux `bridge.js`) : `h`, `b`, `fall`, `free` ; chute dessinée.
### Task 6: Vérification à l'écran, documentation (README, documentation.html), suite complète.
