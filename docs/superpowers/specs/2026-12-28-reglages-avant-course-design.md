# Les réglages de la course, aussi avant la course

Demandé le 28/12/2026 : « il y a possibilité de choisir VR ou non, ce réglage doit être dans les paramètres d'affichage, dans le menu réglage. Le menu réglage en course doit aussi être réglable dans le menu réglage d'avant course. »

**Ce qu'on fait**
- Le casque VR quitte les choix du bas : il est le premier réglage de « Réglages », « Affichage ». Il reste six choix.
- « Réglages » a cinq vues : Affichage, Pilotage, Temps, Son, Partie (l'ancien contenu). Chaque réglage des menus de la course y est, sur route comme au vélodrome.
- Une seule valeur par réglage, là où la course la lisait déjà. La course qui se ferme rend ses derniers changements à l'écran de jeu (`reglages.adopt`).
- Ce qui n'était pas retenu l'est maintenant : résolution adaptative, images par seconde, inclinaison du téléphone, vitesse du temps au vélodrome.

**Approche écartée** : copier ces réglages dans la partie (`partie.js`) et les recopier au départ. Deux exemplaires finissent par se contredire.

**Reste dans la course** : ce qui est une action et non un réglage (passer dans le casque, recentrer la caméra, mesurer la carte graphique, vue dans une autre fenêtre).
