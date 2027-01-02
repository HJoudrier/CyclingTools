# Réglages graphiques détaillés — plan

**But** : régler chaque paramètre graphique, les cinq qualités servant de préréglages.
**Conception** : `docs/superpowers/specs/2027-01-02-reglages-graphiques-design.md`. Réalisation directe, dans la session.

**Contraintes** : rendu des préréglages inchangé ; textes par `trad`, traduits dans `en.js` ; documentation dans les deux langues ; rien sur main sans accord.

**À surveiller** (chacun a son test)
- valeurs enregistrées illisibles, inconnues ou d'un autre style → ignorées ;
- détails proches plus loin que les moyens → les suivants reculent d'autant ;
- qualité « Selon l'appareil » + un réglage → la qualité de l'appareil reste le départ ;
- chargement mort en personnalisé, même à partir de Mobile → repart sans les réglages détaillés ;
- plusieurs réglages changés en course → un seul rechargement.

- [x] **1. Catalogue** — `Commun/js/jeu/graphismes.js` (`PYR.graphismes` : `KEY`, `GROUPS`, `ITEMS`, `autoQuality(d)`, `context({ quality, style, piste, vr })`, `preset(item, ctx)`, `choices(item, ctx)`, `why(item, ctx)`, `read(raw)`, `clean(own, ctx)`). Test : `tests/graphismes.test.js`.
- [x] **2. Monde 3D** — `quality.js` : `settings(name, anime, hall, own)`, `tier(…, picks)`, `mine(Q, base, rows, picks)`, `openTry().start(name, custom)` ; `main.js` lit les réglages ; chaque système nomme les champs qu'il cède. Tests : préréglages identiques, chaque réglage change ce qu'il dit.
- [x] **3. Menus** — `reglages.js`, `reglages-vue.js`, `menu-course.js`, `roue.js`, `boot.js`. Tests : Personnalisée, préréglage, lignes grisées, un seul rechargement.
- [x] **4. Vérification dans le navigateur** — les deux styles, moteur léger et complet, tout au maximum puis tout au minimum : aucune erreur, mémoire mesurée, captures du menu (ordinateur et téléphone).
- [x] **5. Documentation** — README, `documentation.html`, `documentation.en.html`, README du monde.
