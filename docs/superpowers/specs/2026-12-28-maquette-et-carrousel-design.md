# Le parcours en maquette 3D, les coureurs en carrousel

Validé par Hugo le 28/12/2026, avec l'option **maquette en relief**.

**Pourquoi** : dans l'écran de jeu, un parcours était une photo et une ligne, un coureur un nom dans une liste : on ne voyait ni la montagne, ni les qualités de l'athlète.

**Ce qu'on fait**
- Parcours : la liste reste à gauche (téléphone debout : dessous). À la place de la photo, le parcours choisi en maquette : le terrain, la route colorée selon la pente, le départ, l'arrivée, les côtes et leur altitude. Elle tourne doucement ; un doigt la tourne, deux doigts ou la molette la rapprochent. Toucher la maquette ne choisit rien.
- Relief : le vrai (Terrain Tiles, déjà utilisé dans Préparer) pour les parcours réels ; inventé à partir des altitudes de la route pour ceux du jeu, et sans réseau.
- Sans WebGL : la photo reste. Quitter ce choix ou partir rend la carte graphique. Le vélodrome et les séances gardent leur image.
- Coureurs : un carrousel de fiches (photo, nom, équipe, catégorie, toile d'araignée des sept spécialités, chiffres). La fiche du milieu est en avant ; toucher une fiche choisit le coureur et reste dans le carrousel. Pour les coureurs de la bibliothèque, les stars du World Tour et les pistards.
- La toile note chacun dans sa catégorie, comme dans Préparer ; les équipes restent une liste.

**Approches écartées** : un survol dans le monde du jeu (monde entier à charger pour chaque parcours, jamais vu en entier) ; reprendre la vignette de la bibliothèque (ruban sur une carte à plat : pas de montagne) ; reprendre la vue 3D de la page Parcours (liée à l'éditeur, trop de tuiles pour un téléphone).

**Découpage** : `Commun/js/ui/route-relief.js` (calcul du relief, testé sous Node, et vue), `Jouer/jouer-fiches.js` (fiches du carrousel), `Jouer/jouer.js` et `jouer-piste.js` (branchement).

## Précision demandée ensuite

Tous les coureurs sont au même niveau, dans un seul carrousel (les siens, World Tour, pistards), avec des filtres : sexe, discipline, catégorie, profil. Cela remplace les onglets « Mes coureurs / World Tour / Pistards » décrits plus haut. Les équipes gardent leur liste, ouverte par un bouton. La toile note les femmes parmi les femmes.

Les fiches se trient aussi, par un ou deux critères, chacun croissant ou décroissant.

La barre ne garde que « Filtres », le tri, la recherche et les équipes. Les filtres se règlent dans une page posée par-dessus : cases à cocher (sexe, discipline, catégorie, profil), notes minimales de la toile, puissances minimales, poids et âge.

## Les parcours aussi en carrousel

Demandé le 28/12/2026. Cela remplace la liste des parcours décrite plus haut ; la maquette reste.

- Une bande de cartes au pied de l'écran, la maquette au-dessus, à droite des réglages. Chaque carte montre le profil entier.
- Une course s'affiche toujours en entier. Avec « 50 derniers km » ou « 20 derniers km », la partie non courue est grise, sur les cartes et sur la maquette.
- Course par étapes : sa carte montre toutes ses étapes. La choisir ouvre son propre carrousel, étape par étape, sur la première (ou sur celle déjà choisie) ; un bouton ramène à la saison.
- La distance choisie reste d'une étape à l'autre ; une étape trop courte se court entière.
- Longueur, météo et « Garder dans mes parcours » deviennent des boutons sous le titre. Les séances d'entraînement gardent leur liste.

`Jouer/jouer-parcours.js` (cartes et choix), `PYR.carrousel` dans `jouer-fiches.js` (défilement, commun aux coureurs et aux parcours), `route-relief.js` (`from` : le début de ce qui se court).
