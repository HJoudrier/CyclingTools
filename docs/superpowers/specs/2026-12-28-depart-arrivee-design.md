# Départ groupé, arrivée vécue jusqu'au dernier coureur

Validé par Hugo le 28/12/2026, avec l'option **accélérer les creux**.

**Pourquoi** : au départ, la vue 3D ramenait sur la ligne tous les coureurs placés derrière elle (ils se superposaient) ; à l'arrivée, la course se figeait et le reste du peloton était calculé d'un coup.

**Ce qu'on fait**
- Départ : le peloton est en rangs derrière la ligne, le joueur au premier rang ; personne ne se superpose. En direct aussi (à l'affichage seulement).
- Après la ligne : chacun cesse de pédaler, freine et s'arrête à une place libre, le premier le plus loin (au moins 110 m), les suivants derrière lui. Ni les temps ni le classement ne changent.
- Célébrations : 120, toutes sur le vélo, tirées au hasard sans répétition tant que toutes n'ont pas été vues. Avant la ligne si le gagnant a plus de 4 s d'avance, sinon juste après. 2ᵉ et 3ᵉ : un geste sobre si le gagnant est de leur équipe (au vélodrome, de leur pays), sinon une déception parmi 10, jamais la même pour les deux. Le nom de la célébration s'affiche.
- Une fois le joueur arrêté, **film de l'arrivée** (demandé par Hugo le 28/12/2026, à la place du gagnant qui refaisait son geste au milieu des coureurs arrêtés) : approche, ralenti, photo finish si le deuxième est à 0,2 s ou moins, célébration du vainqueur de face. Même film au vélodrome, avant le résultat. La course attend, sauf en direct ; « Passer le film » le coupe ; pas de film dans un casque.
  - La vue enregistre les places affichées (6 s avant, 9 s après le premier) et les recale pour que chacun passe la ligne à son heure exacte : l'ordre de la photo est toujours celui du classement.
- Caméra : de face pour le gagnant, puis tournée vers la ligne pour les arrivées suivantes. Changer de caméra rend la main au joueur ; dans un casque, elle ne bouge pas.
- Creux accélérés : ×1 tant que le joueur roule, et de 4 s avant à 4 s après chaque arrivée ; sinon jusqu'à ×60, en ralentissant à l'approche du prochain. En direct : jamais accéléré. Home-trainer : seulement une fois sa course finie.
- Les résultats s'ouvrent après le dernier. Un bandeau donne le nombre d'arrivés et le prochain ; « Voir le résultat » n'attend pas.
- Équipe : la main passe au coureur suivant comme avant ; l'attente commence après le dernier de l'équipe.
- Défi, direct, séance : le temps est enregistré ou envoyé dès la ligne, sans attendre.

**Approches écartées** : prolonger la physique de la course après la ligne (changerait tactiques, classement et défis pour un simple mouvement d'affichage) ; animations enregistrées (le monde n'en a aucune, tout est calculé) ; tout en temps réel (jusqu'à 8 min d'attente sur 50 km).

**Limites** : les mains ont une seule forme (à demi fermées) : les célébrations se lisent par les bras, le buste et la tête. Un coureur arrêté reste sur ses pédales.
