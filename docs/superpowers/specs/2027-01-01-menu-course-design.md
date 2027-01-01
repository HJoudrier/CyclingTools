# Un seul menu dans la course : « Pause et réglages »

Demandé le 01/01/2027 : « En jeu il faut fusionner Tous les réglages dans pause et réglages, et revenir à la course après validation. »

**Ce qu'on fait**
- « Tous les réglages » disparaît des menus de la course : il arrêtait la course. « Pause et réglages » (Échap, ☰, bouton Menu) les a tous, sur la route comme au vélodrome.
- Les lignes et les valeurs sont celles d'avant la course (`reglages-vue.js`, option `course`) ; rien n'est copié. Sur la route, Course, Profil et Classements sont à côté.
- Chaque réglage s'applique aussitôt. « Valider et reprendre la course » ferme et relance ; Échap et la croix aussi, mais laissent la pause que le joueur avait mise lui-même.
- Le style, la qualité et le casque demandent de recharger le monde : une seule fois, à la validation ; la course l'attend.

**Pas dans la course** : « Partie » (météo, départ, règles : fixés au départ) et « Données » (stockage, Dropbox). La langue se choisit, et change une fois la course quittée.

**Approche écartée** : ouvrir la page des réglages par-dessus la course. Il y aurait encore deux menus, et la page ne saurait rien appliquer à la course en cours.
