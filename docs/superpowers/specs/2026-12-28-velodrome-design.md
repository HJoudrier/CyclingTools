# Vélodrome : la piste, les pistards, le keirin, l’omnium et ses quatre courses

État : validé le 28 décembre 2026, avec les ajouts ci-dessous.

## Demande

« Génère un mode de jeu dans un vélodrome, avec les différentes épreuves de la piste, l'omnium, la course aux point, keirin. Il faut donc aussi
ajouter les athlètes de cyclisme sur piste. » Pilotage choisi : **l'effort et la hauteur** dans le virage.

**Ajouts demandés après la validation** :
- les étapes 1 et 2 se font d’affilée ; l’étape 3 ne se fait pas (vitesse, poursuites individuelle et par équipes, américaine) ;
- « Le mode VR doit être intégré dans ce mode également » : vue cycliste au casque, manettes, comme sur la route ;
- « Je veux un vélodrome avec du public dans les gradins et une grosse ambiance » : tribunes pleines tout autour, clameur qui monte avec la course.

| Étape | Contenu |
| --- | --- |
| **1** (fait) | vélodrome, pistards, keirin, course aux points |
| **2** (fait) | scratch, tempo, élimination ; enchaînement de plusieurs courses : omnium complet, keirin en tournoi |
| 3 (écartée) | vitesse, vitesse par équipes, kilomètre, poursuites, américaine |

**But** : ressentir ce que la route ne donne pas. Monter, attendre, plonger ; choisir sa roue derrière le derny ; prendre un tour.
**Raté si** : le keirin se gagne en appuyant seulement plus fort, ou si la course aux points n'est qu'une course en ligne avec des sprints.

## Ce que l'on voit et ce que l'on fait

### Choisir

Écran « Jouer », tuile **Parcours** : une entrée **Vélodrome**, puis l'épreuve et sa longueur. Les autres tuiles suivent :
- **Coureur** : toi, ou un pistard (femmes, hommes ; sprint, endurance), rangé par pays. Un pistard de sprint est proposé d'abord pour le keirin.
- **Adversaires** : « à ton niveau » (peloton ramené à tes puissances) ou « championnat du monde » (leurs puissances estimées). Femmes ou hommes, pas de mixte.
- **Matériel** : le vélo et la tenue de piste sont donnés par l'épreuve ; seules les couleurs se choisissent.
- Équipe, météo et ravitaillement disparaissent. Les styles Animé et Réaliste et le casque VR restent.

### Piloter

| Geste | Effet |
| --- | --- |
| jauge, haut / bas, tactiques, sprint | l'effort, comme sur la route |
| droite (ou glisser à droite) | monter vers la balustrade |
| gauche | descendre vers la corde |
| rien | le coureur tient sa hauteur |
| Freiner (F) | retenir les pédales : on ralentit doucement, pas de frein |

- **Ligne automatique** (aide, activée d'office sur home trainer et pour qui ne touche pas à la direction) : le coureur suit la roue choisie, double par
  l'extérieur et redescend. Toucher à la direction reprend la main ; un bouton rend la ligne au coureur.
- La trajectoire n'est jamais à surveiller au centimètre : on ne tombe pas et on ne sort pas de la piste.

### À l'écran

```
 3e / 24   Tu : 12 pts   +1 tour                      ⏩ ×2   Dans les roues   ☰
 ┌────────────────────────┐
 │  TOUR  27 / 40         │        (piste en 3D)
 │  Sprint dans 3 tours   │
 └────────────────────────┘
   1 ESP Torres   +1   23         ovale : la piste vue de dessus,
   2 JPN Kuboki        18         un point par coureur, le tien en couleur
   3 TOI          +1   12
```

- **Cloche** et bandeau au dernier tour, et avant chaque sprint.
- Résultat d'un sprint en une ligne (« Sprint 3 : Torres 5, Kuboki 3, toi 2, Tarling 1 »).
- **Keirin** : vitesse du derny, tours avant sa sortie, puis tours restants. Pas de tableau de points.
- Arrivée : comme sur la route, on reste sur le coureur suivi, célébration, tours de décélération, puis le résultat.
- La **vitesse du temps** existe déjà ; elle revient à ×1 deux tours avant un sprint, à la sortie du derny et quand un coureur suivi attaque pour un tour.

## Règles des épreuves

### Keirin

- 6 coureurs, 6 tours. Ordre derrière le derny tiré au sort.
- Le derny part à 30 km/h, monte régulièrement à 50 km/h et sort après 3 tours. Avant sa sortie, personne ne le dépasse : le jeu retient les coureurs.
- 3 tours libres ; le premier sur la ligne gagne.
- Une course seule, ou le **tournoi** : 18 coureurs, trois séries de 6 (les deux premiers en demi-finale ; les autres courent les trois repêchages, dont
  les deux premiers rejoignent la demi-finale), deux demi-finales (les trois premiers en finale), finale. Si tu es éliminé, le tournoi se termine sans toi.

### Course aux points

- 24 coureurs au plus (12 à 24 au choix, 20 par défaut), départ lancé après un tour neutralisé.
- Longueur : **courte** 40 tours (environ 12 min, par défaut), **omnium** 100 tours hommes ou 80 femmes, **championnat** 160 tours hommes ou 100 femmes.
- Sprint tous les 10 tours : 5, 3, 2, 1 point ; **double au dernier**.
- Prendre un tour au peloton : **+20**. Perdre un tour : **−20**.
- Le peloton est le groupe le plus nombreux (à égalité, le plus avancé). Un tour est pris quand l'échappé revient à moins de 5 m du dernier du peloton ;
  il est perdu quand le peloton revient ainsi sur un attardé. Un même tour ne compte qu'une fois tant que le coureur reste dans ce groupe.
- Le compte des tours est celui de la tête de course, tours pris déduits : un coureur qui a pris un tour repart avec le peloton, et ne finit donc pas
  un tour plus tôt.
- À égalité de points, l'ordre du sprint final départage.
- Trois tours perdus : le coureur quitte la course (classé après les autres).

### Scratch

- 20 tours (court), 40 tours femmes ou 60 hommes (championnat ; 30 et 40 dans l’omnium). Au premier sur la ligne ; un tour pris passe avant tout.

### Course tempo

- 20 tours (court), 30 femmes ou 40 hommes. À partir de la fin du 5e tour, un point au premier de chaque tour ; ±20 par tour pris ou perdu.

### Élimination

- Tous les deux tours, le dernier sur la ligne (roue arrière) quitte la course ; les deux derniers se départagent au sprint.

### Omnium

- Scratch, tempo, élimination, course aux points, dans cet ordre, avec les mêmes coureurs. Les trois premières donnent 40, 38, 36… points (−2 par place, 1
  après la 20e) ; la course aux points y ajoute ses points et ses tours. À égalité, la place au sprint final départage.
- Deux longueurs : **court** (20 tours, 20 tours, élimination, 40 tours) ou **championnat**. Le classement s’affiche entre deux courses ; on récupère entre elles,
  pas entièrement.

### Communes

- La bande bleu clair sous la corde est interdite : on ne descend pas en dessous de la corde.
- Dans les 200 derniers mètres, celui qui mène dans le couloir des sprinteurs (sous la ligne rouge) y reste, et personne ne le double par l'intérieur. Le jeu
  empêche la faute au lieu de déclasser.

## La piste et la physique

- Piste intérieure en bois de **250 m**, mesurée à la corde (ligne noire). 7 m de large, 42° dans les virages, 12° dans les lignes droites, raccords
  progressifs. Ligne rouge à 0,85 m de la corde, ligne bleue à 2,45 m. On tourne à gauche. Air calme, 27 °C.
- Position d'un coureur : distance `s` à la corde (cumulée depuis le départ) et hauteur `h` (m le long de la pente, 0 à la corde).
- **Monter et plonger** : la pesanteur agit sur la hauteur gagnée ou perdue, `Δz = sin(relevé) · Δh`. 5 m de pente en virage font 3,3 m de haut : plonger à
  54 km/h donne environ 61 km/h, avant l'air. Monter coûte autant.
- **Passer au large** allonge le chemin, seulement dans les virages : un tour à la ligne bleue fait environ 12 m de plus qu'à la corde.
- Dans les virages, la force centrifuge appuie sur les pneus : le roulement augmente d'autant.
- Au-dessous de 25 km/h, on ne tient plus dans le virage : le coureur redescend de lui-même vers la corde.
- **Vélo de piste** : pignon fixe, un braquet par épreuve (keirin plus long). La cadence suit la vitesse et la puissance baisse au-delà de la cadence
  maximale. On ne peut pas s'arrêter de tourner les jambes ; retenir les pédales ralentit d'environ 1 m/s².
- **L'abri et les doublages se jouent sur la place réelle** : un coureur à un tour de toi roule à tes côtés, t'abrite et te gêne. Le jeu actuel compare
  les distances parcourues et le croirait 250 m plus loin.
- W′, courbe record, fatigue : le modèle de la route, sans changement.

Repères de réglage (mes ordres de grandeur, vérifiés par les tests) : keirin hommes, derniers 200 m entre 9,8 et 10,8 s ; course aux points hommes, 48 à 53 km/h
de moyenne ; femmes, 7 à 12 % moins vite.

## Les adversaires

- **Keirin** : chacun a un style (partir de loin, attendre dans la roue, contrer par le haut), choisi selon sa puissance et sa place derrière le derny. Il
  tient la roue, monte pour prendre de la hauteur, plonge pour lancer.
- **Course aux points** : rester à l'abri, remonter avant les sprints selon ses chances, attaquer pour un tour après un sprint quand le peloton souffle,
  s'entendre à plusieurs échappés, chasser si l'échappée menace sa place.
- Chaque coureur a ses forces : un sprinteur vise les sprints, un rouleur les tours.
- Preuve attendue sur 200 courses simulées : sans avantage de puissance, aucun style de keirin ne gagne plus de 45 % des courses ; en course aux points, on
  gagne aussi bien par les tours que par les sprints ; entre 0 et 3 coureurs ou groupes prennent un tour dans une course courte.

## Les pistards

- Environ 120 : les engagés du keirin et des courses d'endurance (points, omnium) des **championnats du monde 2025**, femmes et hommes, d'après
  Wikipédia. Nom, pays, spécialité, année de naissance.
- Taille et poids quand ils sont publiés, sinon une valeur typique. **Les puissances sont des estimations**, dites comme telles à l'écran, comme pour les routiers.
- Deux profils : **sprint** (lourd, très grosse Pmax, PC basse) et **endurance** (proche des routiers de classiques, bonne Pmax).
- Un pistard qui est déjà un coureur World Tour (Joshua Tarling, par exemple) reste une seule personne, avec son profil de route.
- Maillot aux couleurs du pays ; les athlètes neutres en blanc. Photos par la recherche existante. Modifiables dans la bibliothèque, comme les routiers.

## Le vélodrome en 3D

- Salle couverte : piste en bois avec ses lignes, balustrade, tribunes et public, quartier des coureurs au centre, charpente et projecteurs. Tableau
  des tours. Derny et son pilote.
- Pas de ciel, de terrain, d'eau, de végétation ni de faune : le monde se charge plus vite que sur la route.
- Les coureurs penchent avec la piste. Caméras : derrière, face, vue de côté depuis le centre, vue de la tribune. Aucune ne traverse la piste ou le toit.
- Vélo de piste : cadre sans freins ni dérailleur, roues pleines ou à bâtons, guidon de piste ou prolongateur selon l'épreuve.
- Sons : roulement sur le bois, public qui monte aux sprints, cloche. Pas de commentaires parlés de la piste à cette étape.
- Animé et Réaliste, téléphone et ordinateur, à la même fluidité que la route ou mieux.

## Façons de le construire

1. **Le vélodrome comme un parcours en boucle**, avec un relevé ajouté. Rapide, mais le placement de la route (peloton étalé, virages freinés, distances
   cumulées) donnerait de faux abris et de faux doublages, et le monde fabriquerait des collines autour.
2. **Une piste à part, dans le jeu existant** *(retenue)*. Neufs : la géométrie, le placement en hauteur, les règles, les adversaires, la salle. Repris :
   l'effort et la fatigue, l'aspiration entre deux coureurs, les commandes, l'écran de course, la vitesse du temps, les coureurs 3D, l'après-arrivée.
3. **Un jeu séparé.** Le plus libre, mais il faudrait refaire et entretenir deux fois l'écran, les commandes, le home trainer et les coureurs 3D.

Tu as choisi le pilotage ; cette façon de construire est mon choix. Le contrôleur de la route (`tab-game.js`) suppose partout un tracé, une carte et des
kilomètres : la piste a donc son propre contrôleur et sa propre page, plus courts, qui reprennent les modules communs. La route ne peut ainsi pas changer.

### Découpage

| Partie | Rôle | Fichier |
| --- | --- | --- |
| Géométrie | relevé, courbure, longueur à une hauteur, place réelle entre deux coureurs | `Commun/js/engine/velodrome.js` |
| Course | une seconde de course : hauteur, abri, doublages, vitesse | `Commun/js/engine/piste-course.js` |
| Règles | tours, sprints, points, tours pris, derny, fin, classement | `Commun/js/engine/piste-regles.js` |
| Adversaires | décisions du keirin et de la course aux points | `Commun/js/engine/piste-tactique.js` |
| Pistards | liste et profils | `Commun/js/engine/pistards.js` |
| Concours | omnium, tournoi de keirin : enchaînement et classement général | `Commun/js/engine/piste-concours.js` |
| Contrôleur | boucle de jeu, commandes, vue 3D, home trainer | `Commun/js/jeu/piste-jeu.js`, page `VirtualRide3DRealiste/piste.html` |
| Écran | compteur de tours, points, ovale | `Commun/js/jeu/hud-piste.js` |
| Salle 3D | même contrat que le monde de la route (position, hauteur du sol, lumière) | `VirtualRide3DRealiste/monde/js/velodrome.js` |

Les modules du moteur n'ont pas de DOM et se testent seuls. Une course sur route ne doit rien changer : à graine égale, mêmes temps qu'avant.

## Hors du projet

Épreuves de l’étape 3, plusieurs vélodromes, course en direct entre joueurs et défis, chutes, choix du braquet,
mode équipe, commentaires parlés.

## Vérifications

- Moteur : énergie conservée en montant et plongeant sans air ni roulement ; tour plus long au large ; abri d'un coureur à un tour ; route inchangée.
- Règles : dernier sprint double, égalité, tour pris une seule fois, tour perdu, groupe qui prend un tour ensemble, peloton coupé en deux, fin de course avec des
  coureurs à +1 et −1 tour, abandon à trois tours.
- Keirin : personne devant le derny avant sa sortie, même à fond ; couloir des sprinteurs respecté.
- Jeu : course entière des deux épreuves sur ordinateur et téléphone, avec et sans ligne automatique, pause, vitesse du temps, abandon, recommencer.
- Images de la salle dans les deux styles, et mesure de fluidité.

## Laissé au constructeur

Forme exacte des raccords de virage, réglages fins des adversaires, dessin des tribunes, sons, textes courts de l'écran.
