# Vitesse du temps en course — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** changer la vitesse du temps en course, avec ralentis et pauses minutées par évènement.
**Architecture:** les règles vivent dans `engine/slowdown.js` (sans DOM) ; `tab-game.js` les applique à la boucle de course ; `hud3d.js` affiche le bouton et sa liste.
**Tech Stack:** HTML/CSS/JS sans build, `node --test`, Playwright pour voir l'écran.
**Spec:** `docs/superpowers/specs/2026-12-27-vitesse-du-temps-design.md`

## Global Constraints
Valeurs du tableau et règles de la fiche. Textes en français. Pas de dépendance ajoutée.

## Review Focus
1. Sauvegarde d'avant (pauses à 0) : « Pause » dure 5 s, pas 0 → tâche 1.
2. W′ qui oscille autour de 20 % : une seule alerte → tâche 1.
3. Reprise pendant la zone d'une ligne : ne ralentit pas de nouveau avant la ligne → tâche 2.
4. Changement de coureur en équipe vers un coureur déjà épuisé : pas de pause → tâche 1 (mémoire neuve).
5. Écran de téléphone en paysage : la liste tient et défile → tâche 3.

### Task 1: règles et réglages
**Files:** `Commun/js/engine/slowdown.js`, `Commun/js/core/store.js`, `tests/slowdown.test.js`
**Produces:** `SPEEDS`, `CASES` ({id, key, label, unit, why}), `ACTS` ({id: 'off'|'x1'|'pause', label}), `enabled(game, arcade)`, `setting(game, id)` → {act, value, pause}, `eventSpec(game, id)` → {dur, pause}|null, `caseOf(type, mine)` → id|null, `zoneFor(...)` (inchangée, pause 0 si ×1, null si Rien), `low(memo, {wf, energy})` → ids, `mayFire(last, t)`, `nextSpeed(cur, dir)`, `upgrade(game)`.
- [ ] Tests, échec, code, réussite, commit.

### Task 2: boucle de course
**Files:** `Commun/js/jeu/tab-game.js`, `tests/vitesse-temps.test.js`
**Produces:** `T.setSpeed(n)`, `T.stepSpeed(dir)`, `T.resumeSpeed()`, `T.speedState()` → {base, eff, fixed, why, hold, paused, slowed}.
- [ ] Tests, échec, code, réussite, commit.

### Task 3: écran de course et réglages de la partie
**Files:** `hud3d.js`, `hud3d.css`, `VirtualRide3DRealiste/index.html`, `game-setup.js`, `style.css`, `tests/hud3d.test.js`, `README.md`, `documentation.html`
- [ ] Bouton, liste, touches, tableau, documentation ; vérification dans Chromium (grand écran et téléphone), suite complète, commit.
