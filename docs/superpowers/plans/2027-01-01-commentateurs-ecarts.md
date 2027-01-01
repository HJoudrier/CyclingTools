# Commentateurs, lot 1 : écarts, course et arrivée, plan

> Exécuté dans la session (superpowers:executing-plans). Spec : `docs/superpowers/specs/2026-12-31-commentateurs-culture-ecarts-coureurs-design.md`

**Goal:** suivre une poursuite presque à la seconde, avec une remarque propre à chaque écart, et plus de phrases sur la course et l'arrivée.

**Architecture:** `RaceReader` (`commentary-core.js`) lit les petits écarts et les poursuivants et produit les événements ; `Booth` sait choisir entre plusieurs situations
la moins entendue ; les textes restent dans `commentaires/course.md`, enregistrés par `tools/voix.py`.

## Global Constraints

- 47 écarts : 2 à 13 s une par une, 15 à 60 par 5, 75 à 180 par 15, 210 à 600 par 30, 720, 900, 1200.
- Délai entre deux annonces (s réelles) : 90 à plus de 50 km, 40 jusqu'à 10 km, 20 jusqu'à 3 km, 12 ensuite ; 40 au plus si l'écart a changé de plus d'un quart.
- Seuil entre groupes : 5 s ; 1,5 s pour une échappée déjà partie ; 2 s à l'avant dans les 10 derniers kilomètres.
- Jamais de phrase sur une autre course. Phrases neutres (ni « il », ni « coureur ») chaque fois que possible : pas de version au féminin à payer.
- Une remarque attachée à un écart reste vraie qu'il monte ou qu'il baisse, en plaine ou en montée.

## Review Focus

- peloton étiré dans le final : pas d'attaques en série ;
- échappé repris puis ressorti : une jonction, une attaque ;
- contre-attaque derrière l'échappée : « contre », pas « du renfort en tête » ;
- course accélérée ×10 : l'écart dit est encore vrai au moment de parler ;
- écart figé pendant une heure : dit une fois, puis silence.

## Tâches

- [x] 1. `commentary-core.js` : `groupsOf(riders, split)`, `sit.chase {n, gap}`, seuils, délais, `ecart.stable`, `ecart.chasse`, `contre` ; `Booth` : une clé peut être une liste de situations au choix. Tests : `tests/realiste-commentaires.test.js`.
- [x] 2. `commentaires/course.md` et `feminin.md` : écarts, remarques, avis par distance, course, arrivée. Tests : chaque écart a ses phrases, forme, féminin.
- [x] 3. `tools/voix.py` : tons ; enregistrement, retranscription, reprises.
- [x] 4. Course simulée : ce qui est dit, et le temps de parole. Documentation, suite complète, branche.
