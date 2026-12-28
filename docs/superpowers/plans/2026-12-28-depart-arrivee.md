# Départ et arrivée : plan

**Fiche** : docs/superpowers/specs/2026-12-28-depart-arrivee-design.md

**Architecture** : `Commun/js/engine/rollout.js` (sans page) déplace les arrivés après la ligne, à côté de la course et sans la toucher, et décide de la vitesse du temps. `tab-game.js` enchaîne arrivée → attente → résultat. Le monde 3D reçoit des distances hors du parcours, la place des trois premiers et le numéro de la célébration ; `celebrations.js` les décrit en données.

- [x] 1. `rollout.js` + `tests/rollout.test.js` : `create(course, n)`, `add(R, {id, v, y, d, prev})`, `step(R)`, `at(R, id, f)`, `parked`, `place(R, id)`, `pace(o)`, `pick(seen, n, rnd)`, `gridBack(list)` (direct). Vérifie : pas de chevauchement (5, 40, 180 coureurs), arrêt avant la fin du prolongement (250 m), ordre, aucun recul.
- [x] 2. `world.js` `toRide(d)`, `bridge.js` (distances négatives et après la ligne, `v` des arrivés, `pl`, `cel`), arche et ligne de départ juste devant le premier rang. Test `realiste-arrivee`.
- [x] 3. `celebrations.js` (120), `rider-anim.js`, `riders.js`, vitrine `&cel=`. Test : 120 noms et 120 mouvements distincts, bras à portée, mains hors du corps.
- [x] 4. `cameras.js` : plans `face` et `line`, choisis par `bridge.js`.
- [x] 5. `tab-game.js` + `hud3d.js` : `arrive`, `afterFrame`, `settle`, bandeau. Test `arrivee`.
- [x] 6. README, documentation.html, suite complète, contrôle visuel (vitrine, monde, écran de course).

**À surveiller** : circuit (le prolongement suit la route) ; quitter ou recommencer pendant l'attente ; course sans adversaire ; coureur qui n'arrive jamais ; menu ouvert pendant l'attente.
