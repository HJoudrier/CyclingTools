# Commandes au casque VR

**But.** Piloter son coureur au casque, sans menu ni clavier, sur la route comme au vélodrome.

| Commande | Effet |
| --- | --- |
| Boutons de côté (grips) | consigne de puissance : droite +5 %, gauche −5 %, en continu si on tient |
| Gâchette droite | puissance ajoutée au-dessus de la consigne tant qu'on appuie, jusqu'à 150 % de la PC ; relâchée, la consigne revient |
| Stick gauche | tourner ; le premier mouvement prend la trajectoire en main |
| B maintenu | dans la roue de celui qui précède, puissance et trajectoire automatiques ; relâché, ce qu'on faisait avant reprend |
| A à répétition | attaque ou sprint |
| Gâchette gauche | frein |
| X, Y | manger ; trajectoire automatique ou manuelle |
| Stick gauche appuyé | coureur suivant de l'équipe |
| Stick droit | effort ; appuyé, changer de vue |

**Choix.**
- La gâchette droite s'ajoute à la consigne au lieu de la remplacer : on n'a pas à la tenir enfoncée toute la course.
- B garde une seule roue, même si elle attaque (`tac.glue`), là où « Dans les roues » en change et laisse partir les attaquants.
- La trajectoire prise au casque ne vaut que pour la session : le réglage du joueur ne change pas. L'aide au pilotage y est légère par défaut.
- Les manettes ordinaires gardent leurs boutons.
- Avec un home trainer ou pendant une séance, la puissance ne se règle pas au casque.

**Où.** `Commun/js/jeu/steer-input.js` (`VR_ACTIONS`, `vrRead`), `tab-game.js` et `piste-jeu.js` (`vrFrame`, `vrHold`, `vrNote`), `engine/tactics.js` (`gluePower`), `VirtualRide3DRealiste/monde/js/vr.js` (aide et compteur).

**Limite.** Essayé avec des contrôleurs simulés, pas sur un vrai casque.
