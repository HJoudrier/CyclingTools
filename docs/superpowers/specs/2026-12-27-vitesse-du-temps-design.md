# Vitesse du temps en course : un bouton, des ralentis et des pauses automatiques

Validé par Hugo le 27/12/2026, avec des **pauses minutées** (la course repart seule).

**Pourquoi** : passer vite les moments calmes sans rater ceux où il faut agir. Avant, la vitesse ne se réglait qu'avant le départ, et le retour à ×1 était désactivé par défaut et peu visible.

**Ce qu'on fait**
- Un bouton de vitesse toujours visible en course (en haut à droite) : `×5`. Il ouvre la liste Pause, ×1, ×2, ×5, ×10, ×20, ×50. Clavier : `+` et `-`.
- Pendant un ralenti, il affiche `×1 · attaque` ; pendant une pause, les secondes qui restent. Un appui reprend tout de suite la vitesse choisie. Sinon elle revient seule.
- Par évènement, un choix : Rien, ×1 ou Pause, dans les réglages de la partie et dans la liste du bouton. « Pause » fige la course quelques secondes, puis laisse un moment à ×1. Durées et distances se règlent dans les réglages de la partie.
- Deux évènements en plus : effort court (W′) presque vide, endurance basse. Et l'incident d'un autre coureur est séparé du tien.
- Actif d'office en Arcade, désactivé d'office en Simulation (un interrupteur par niveau).

| Évènement | Par défaut | ×1 pendant | Pause |
|---|---|---|---|
| Attaque proche (250 m) | ×1 | 60 s | 5 s |
| Ta chute, ta crevaison | Pause | 60 s | 5 s |
| Incident d'un autre coureur proche | Rien | 60 s | 5 s |
| Effort court sous 20 % | Pause | 30 s | 5 s |
| Endurance sous 20 % | Pause | 30 s | 5 s |
| Sprint, sommet classé, arrivée | ×1 | 1 000 derniers m | 5 s |

**Règles**
- Rien ne se déclenche quand la vitesse choisie est déjà ×1.
- Attaque et incident d'un autre : au moins 5 minutes de course entre deux ralentis du même type (mesuré : 16 attaques proches en 2 h avec 40 coureurs).
- Réserves : l'alerte ne revient qu'après une vraie recharge (50 % pour l'effort court, 35 % pour l'endurance), et jamais dans les derniers mètres d'une ligne : on ne fige pas un sprint.
- Espace pendant une pause minutée : la course reste en pause jusqu'à la reprise.
- Toujours à ×1 : course en direct et home-trainer. Séance d'entraînement : ni ralenti ni pause automatique. Le pilotage manuel repasse à ×1 quand on l'active, comme avant.
- Anciens réglages : si le retour à ×1 était activé, il le reste avec les mêmes choix.

**Approches**
- Tout refaire dans l'écran de course : écarté, le moteur du ralenti existe et marche.
- Seulement afficher l'ancien réglage : écarté, il manque le choix par évènement et les réserves.
- Étendre `slowdown.js` (règles sans affichage, testables) et ajouter le bouton au HUD : retenu.
