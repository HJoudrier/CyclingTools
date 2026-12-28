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
