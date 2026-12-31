# Kangourous, dinosaures et nouveaux commentaires

Demandé par Hugo le 28/12/2026 : les kangourous sautaient trop vite ; les dinosaures devaient être plus grands, plus impressionnants et bouger ; des commentaires audio pour les victoires, et d'autres pour la piste et la route.

**Ce qui n'allait pas**
- Kangourous : la hauteur du bond suivait la foulée des pattes, soit 5 à 11 bonds par seconde.
- Dinosaures : à moins de 55 m, chaque bête s'arrête pour regarder la course. Ils se figeaient donc pile à son passage.
- Le film de l'arrivée et le vélodrome étaient muets.

**Ce qu'on fait**
- Kangourous : un bond toutes les 0,95 s à toutes les allures, en chute libre (`hopOf`, `fauna-rules.js`) ; en s'arrêtant, ils finissent leur saut.
- Dinosaures : agrandis de moitié environ (tyrannosaure ×1,55, diplodocus ×1,6), menés par un module sans affichage (`fauna-legends.js`) dans le repère de la route (distance, écart à l'axe, direction).
  - Tyrannosaure : rôde, s'avance, rugit, traverse, se retourne, court avec les coureurs, claque des mâchoires.
  - Diplodocus : le cou en arche au-dessus de la route, un autre se cabre et retombe (le sol tremble), un troisième fait claquer sa queue.
  - Sécurité : une traversée ne commence que si aucun coureur ne peut arriver avant la fin. Les demi-tours passent toujours face à la route : la queue ne la balaie pas.
  - Le shader reçoit la pose (`iPose` : cou tourné, gueule, queue, buste levé), dans les ombres aussi.
- Commentaires : 580 phrases de plus, enregistrées avec les mêmes trois voix, et leur version au féminin.
  - Victoire : `_after` dans `RaceReader`, une phrase au plus de chaque genre. Film : `filmKey`, une phrase par plan.
  - Piste : le jeu envoie des faits, `trackEvents` les traduit, la cabine de la route choisit quand parler. Aux points et au tempo (et au scratch si un autre a pris un tour), le vainqueur n'est annoncé qu'une fois les points comptés.

**Limites** : les commentateurs disent le pays du vainqueur, pas son nom : les phrases sont enregistrées d'avance.

**Changé le 31/12/2026, à la demande de Hugo** : les dinosaures ne viennent plus au bord de la route et ne suivent plus les coureurs. Ils vivent dans le paysage, à 50 m de la route au moins, et `fauna-legends.js` ne reçoit plus la course. Les répliques sur la traversée, la poursuite et le cou au-dessus de la route sont retirées.
