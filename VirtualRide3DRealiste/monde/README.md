# Virtual Ride 3D Réaliste — le monde réaliste 🏔️

La course de PaceYourRide dans un **monde 3D réaliste**, rendu dans le navigateur avec [three.js](https://threejs.org) (r185, WebGL 2), du **téléphone** au **PC**. Deux moteurs dessinent le même monde : le **complet** pour PC et consoles de salon (ombres en cascade, illumination globale, post-traitement HDR, herbe en géométrie, forêts jusqu'à l'horizon) et le **léger** pour téléphones, tablettes et consoles portables (qualités Mobile et Portable, voir [Qualités](#qualités)). C'est la vue de l'écran de course **Course 3D** (`VirtualRide3DRealiste/`), en style **Animé** ou **Réaliste** : PaceYourRide simule, ce monde montre.

**Un paysage partagé.** Le tracé (`B3D.Route`) et le paysage (`B3D.Landscape` : relief, rivières et ponts, lacs et mares, villages, champs, forêts, alpages, biomes) viennent de `Commun/js/monde/` (les fichiers de Bike3D, l'ancien univers cartoon, aujourd'hui retiré), avec **la même graine** : tous les joueurs d'une course en direct roulent dans le même monde.

Le détail technique par technique (fait, équivalent, impossible en WebGL 2, non fait) et les coûts relevés sont dans [TECHNIQUES.md](TECHNIQUES.md). Il n'y a ni ray tracing matériel ni DLSS. Le rendu a été vérifié sans carte graphique (rendu logiciel) : **aucun temps de carte graphique n'a été mesuré**, et aucune fluidité n'est garantie.

## Ouvrir

- Dans le site : accueil → **Jouer** → choisir le parcours, le coureur, le style, puis **C'est parti** : l'écran de course `VirtualRide3DRealiste/course.html` montre ce monde (`monde/index.html?pyr`), avec le HUD, la jauge, les tactiques et les classements de PaceYourRide. Le bouton ⧉ ouvre la vue dans une autre fenêtre (téléviseur, second écran), avec son compteur.
- Le vélodrome : `VirtualRide3DRealiste/piste.html` ouvre `monde/index.html?pyr&piste=1` ; la salle remplace la route (`velodrome.js` et `velodrome-*.js`), le pont est `bridge-piste.js`.
- Seul, en démonstration : `VirtualRide3DRealiste/monde/index.html` (servir la racine du dépôt : `python3 -m http.server 8000`, puis `http://localhost:8000/VirtualRide3DRealiste/monde/`). Un parcours d'exemple de Bike3D et un peloton qui roule tout seul ; ↑ ↓ la puissance, ← → la place sur la route, C la caméra.
- Page d'essai du pont (développement, non publiée) : `monde/tools/essai-pont.html` joue le rôle de PaceYourRide (parcours d'exemple, peloton, météo et heure réglables, revêtements).

Il faut un navigateur récent avec **WebGL 2** (Chrome, Edge, Firefox, Safari ; le navigateur de la Xbox, Edge, convient : il n'a qu'environ 1 Go de mémoire, d'où la qualité `mobile`) ; sur PC, une vraie carte graphique pour Moyenne, Haute et Ultra. Les pages sont des **modules ES** : elles doivent être servies (pas d'ouverture par double-clic).

### Paramètres de l'adresse

| Paramètre | Effet |
| --- | --- |
| `q=mobile`, `portable`, `moyenne`, `haute`, `ultra` | qualité graphique (celle choisie dans le menu ⚙️ est gardée ; sinon, d'après l'appareil : téléphone, casque et console de salon (Xbox) → `mobile`, tablette et console portable → `portable`, le reste → `haute`) |
| `style=realiste`, `anime` | style du rendu (celui choisi dans le menu ⚙️ est gardé ; sinon réaliste) |
| `scale=0.6` | résolution fixe (de 0,3 à 1) ; sans lui, résolution adaptative visant 60 images par seconde (30 en `mobile`) |
| `stats=1` | images par seconde, résolution, appels de dessin, triangles, et le détail de chaque passe (temps de la carte graphique sous Chrome et Edge, sinon du processeur) |
| `hud=1` | compteur de la vue |
| `cam=chase`, `tv`, `heli`, `rider`, `roadside`, `drone`, `auto` | caméra de départ |
| `demo=marmottes`, `hc`, `campagne`, ou une étape World Tour : `demo=pr-2026`, `demo=pr-2026@20` (vingt derniers km ; `reel=0` : sans le paysage réel) ; `seed=1234` ; `at=600` ; `n=24` | démonstration : parcours, graine, départ (m), nombre de coureurs |
| `hour=18.5`, `doy=196`, `wx=pluie` (`nuageux`, `couvert`, `orage`, `neige`) | démonstration : heure, jour de l'année, temps |
| `frame=tt&wheels=disc&position=tt_pro&sex=f…` | démonstration et vitrine : l'équipement |
| `capture=1` | outils de développement : pas de boucle d'affichage, les images sont demandées une à une |

## Commandes

Dans la course, la manette a les mêmes commandes que le casque : voir « Manette Xbox » dans le [README principal](../../README.md). La colonne « Manette » ci-dessous est celle de la démonstration.

| Clavier | Manette (API Gamepad, disposition standard) | Action |
| --- | --- | --- |
| ↑ ↓ (Maj : ±50 W) | gâchettes droite / gauche (plus on appuie, plus ça monte vite) ; croix ↑ ↓ (LB : ±50 W) | puissance demandée |
| ← → | croix ← → | changer de place sur la route |
| 1 … 9, S | RB (tactique suivante), A (sprint) | tactiques |
| 0 | B | roue libre |
| M, B, R | X, L3, R3 | manger, boire, ravitaillement |
| A | Vue (Back) | pilote automatique |
| Espace | Menu (Start) | pause |
| C | Y | caméra suivante : poursuite, moto TV, hélicoptère, vue cycliste, bord de route, drone, réalisation automatique |
| glisser sur la vue (un doigt, souris) | | angle de la caméra, sauf s'il est verrouillé (bouton caméra) |
| deux doigts, molette | | distance de la caméra |
| F | | plein écran |

Dans la course, les touches pressées dans la vue et l'état de la manette sont renvoyés à l'écran de course.

Le menu ⚙️ règle le **style** (Réaliste ou Animé), la qualité, la résolution adaptative, l'affichage des mesures, les « Secousses et vibrations » et les **commentateurs** (allumés par défaut, avec le son). Il n'y a pas de musique.

Le **son est allumé d'office** dans une partie. Le navigateur ne le laisse sortir qu'après un geste : « C'est parti » suffit, sauf sur Safari, où il démarre au premier toucher pendant la course (`wakeSound`, `js/bridge.js`). Le couper dans le menu ☰ est retenu sur l'appareil (`pyr.view3d.muet`). Si la vue est aussi ouverte dans une fenêtre à part, le son ne sort que d'un côté.

Pendant la construction, un **petit vélo gris** (`Commun/js/ui/velo.js`) roule sur la barre d'avancement. Ses roues sont des couches à part, animées par des transformations CSS seules : elles tournent même quand la page est occupée.

## Ce qu'on voit

- **Ciel et météo** : ciel physique calculé en tables (Rayleigh, Mie, ozone), soleil, lune et étoiles à leur place (lieu, jour, heure), nuages volumétriques et leurs ombres, brouillard de hauteur, brume volumétrique et rayons de lumière (haute, ultra), pluie, neige, orage, chaussée qui se mouille puis sèche. Avec PaceYourRide, le temps vient de la météo de la course.
- **Lumière** : ombres en cascade, ombre longue du relief, illumination globale par sondes, lumières locales (lampadaires, fenêtres, phare, feux), occlusion ambiante, lumière indirecte et reflets en espace écran, exposition automatique, courbe de tons AgX, étalonnage selon l'heure et le temps.
- **Terrain et route** : tuiles en trois niveaux de détail calculées dans des Web Workers, 9 sols mélangés selon la hauteur, chaussées aux **revêtements de PaceYourRide**, marquages, décalcomanies (reprises, fissures, inscriptions), flaques, neige. Toutes les textures sont calculées par la carte graphique (aucun fichier image).
- **Circuits et carrefours** : les passages sur une même route (tours, aller-retour, rond-point pris dans plusieurs sens) sont réunis sur un seul axe et à la même altitude (`Commun/js/monde/route.js`), malgré la dérive du GPS et de l'altimètre ; les chaussées se rejoignent sans trou ni marche (`Junctions`, `js/road.js`), et le décor n'est posé ni sur la route d'un autre passage, ni une fois par tour. Un croisement à plus de 4 m de dénivelé reste sur deux niveaux.
- **Végétation** : arbres et arbustes ramifiés aux couleurs de la saison, puis imposteurs et bosquets au loin, plantes, pierres et bois mort, herbe en vraie géométrie courbée par le vent et au passage des coureurs.
- **Eau** : vagues, réfraction, reflets, écume, courant des rivières, caustiques (haute, ultra), lacs gelés l'hiver.
- **Villages et bord de route** : maisons et église par style (montagne, Sud, Nord), mobilier, panneaux, glissières, ponts, arches et barrières de course, public.
- **Coureurs** : corps d'une seule surface rattaché à un squelette, à la **posture d'un coureur professionnel**, mains et visage modelés (ceux du **World Tour** ont chacun leur visage : proportions, teint, cheveux, yeux et barbe ; et la **tenue de leur équipe** : maillot, cuissard, casque et vélo), animation entièrement calculée (**position en course** qui change avec l'allure : relevé, cocottes, bras fléchis à 90°, mains en bas du cintre, recroquevillé, danseuse, sprint ; boisson, victoire), tissu et queue de cheval qui bougent ; **vélos** aux cotes de ceux de Bike3D ; dessin instancié et trois niveaux de détail.
- **Sons et sensations** : sur ton vélo, le vent, la roue libre, les freins, les pavés et le gravier, et ton cœur qui bat à haute intensité (sous 40 % de réserve anaérobie, ou bien au-dessus de la puissance critique) ; peloton et météo calculés ; public et animaux **enregistrés** (banques libres, voir `sons/CREDITS.md`) ; le tout placé dans l'espace, avec réverbération selon le lieu ; secousses de caméra et vibrations de la manette. Une boucle ne tourne que quand on l'entend, et le son s'allège de lui-même si l'appareil ne suit pas.

## Commentateurs

Quatre voix racontent la course : le meneur, une consultante, un reporter à moto et un savant, qui raconte les lieux traversés quand la course est calme (`commentaires/culture/`). Elles suivent ce qui se passe vraiment (`js/commentary-core.js`) : départ, attaques et nombre d'attaquants, écart de l'échappée, jonctions, cassures, sprints, météo, chutes, kilomètres restants, arrivée, place du joueur ; et meublent quand il ne se passe rien. Sous six coureurs, il n'est question ni de peloton ni d'échappée.

Elles décrivent aussi la route qui vient (`js/commentary-course.js`) : programme du jour au départ, puis chaque montée et chaque secteur, annoncés 1 à 3 km avant, abordés et quittés, avec longueur, pente moyenne et maximale, dénivelé, étoiles des pavés, profil (régulière, irrégulière, mur, fin raide…), descente qui suit (technique, rapide, raide) et distance restante. Les nombres sont arrondis à la phrase enregistrée la plus proche. Une attaque ou une chute coupe la description.

Environ 620 cols, côtes, monts, secteurs pavés et chemins des courses du World Tour sont connus par leur nom. Ils sont reconnus à leurs coordonnées (pied, puis sommet, dans ce sens) : une sortie personnelle qui passe par l'Alpe d'Huez l'entend donc nommée aussi. Les autres montées sont décrites sans nom, d'après le tracé.

**Tous les textes sont dans [`commentaires/`](commentaires/LISEZMOI.md)**, en fichiers Markdown lus par le jeu : la course, le parcours, les tableaux de lieux et leurs récits. Les phrases sont enregistrées d'avance (`sons/voix/`) et chargées au moment où elles servent ; elles ne citent donc pas les noms des coureurs. Après un changement de texte, lancer `tools/voix.py` (voix de synthèse Gemini 3.8 Flash TTS, service payant), qui enregistre ce qui manque, avec un ton propre à chaque situation.

## Ordre des passes

Une image du moteur complet (`js/engine.js`) :

1. ombres en cascade ;
2. passe opaque : couleur HDR et G-buffer (normale, rugosité, vitesse, couleur de base), sans multi-échantillonnage ;
3. profondeur linéaire ;
4. éclairage en espace écran, en demi-résolution (occlusion, lumière indirecte, reflets) ;
5. composition : cet éclairage remonté en pleine résolution, les ombres de contact, l'ombre des nuages, puis le brouillard ;
6. passe transparente (eau, pluie, particules) ;
7. accumulation temporelle et changement d'échelle, exposition ;
8. objectif et étalonnage (flou de mouvement, profondeur de champ, halo, courbe de tons, couleurs), puis l'écran.

Avant la passe opaque, les systèmes font leurs propres calculs sur la carte graphique (sondes, brouillard volumétrique, simulations).

Une image du **moteur léger** (`js/lite.js`), faite pour les cartes graphiques à tuiles des téléphones, qui paient cher chaque changement de cible :

1. ombres en cascade, petites et bornées au proche (les lointaines ne sont pas refaites à chaque image) ;
2. toute la scène en une passe multi-échantillonnée, dans une cible entière de 4 octets par pixel : chaque matériau calcule sa brume, l'ombre des nuages et son exposition ;
3. halo (une image sur deux) et mesure de la lumière (une sur six) ;
4. image finale : halo, vignettage, étalonnage, netteté, tramage, puis l'écran.

## Casque de réalité virtuelle

`js/vr.js` (WebXR, `immersive-vr`), dans les deux styles, avec le moteur léger seulement : tout le style Animé, et les qualités Mobile et Portable du style Réaliste. Avec `vr=1` dans l'adresse (partie lancée « Avec casque VR »), une qualité du moteur complet devient Portable ; le navigateur d'un casque autonome (Quest, Pico) reçoit Mobile.

- **Image** : ombres, exposition et systèmes une seule fois, avec une caméra qui voit ce que voient les deux yeux (`unionTan`) ; puis la scène, le halo et l'image finale pour chaque œil (`LiteEngine._stereo`). Les crochets d'image marqués `perEye` (lumières de la nuit) sont refaits pour chaque œil. Avec `mv=1`, la scène des deux yeux tient en une seule passe (ci-dessous). La résolution adaptative ne baisse que sous 43 images par seconde environ, et jamais sous 77 % : un Quest 3 en tient 55 à 65 sur 72 quelle que soit la résolution, et viser 72 rendait l'image floue sans rien gagner. Elle reste sous le plafond `vrPx` de `js/quality.js` par œil.
- **Deux yeux en une passe, à l'essai** (`mv=1` dans l'adresse ; `js/multiview.js`, extensions `OVR_multiview2` et `OCULUS_multiview`, navigateur des Quest et Pico). Éteinte par défaut tant qu'elle n'a pas tourné sur un vrai casque : elle compile une trentaine de programmes de plus à l'entrée, pendant que le casque attend sa première image. La scène est envoyée une fois et dessinée dans deux couches, 40 % d'appels et 45 % de triangles en moins par image. L'éclairage se calcule dans le repère de la tête et seule la place à l'écran dépend de l'œil : dans les shaders de cette passe, `projectionMatrix` devient la matrice de l'œil. **Toute place à l'écran doit donc passer par `projectionMatrix`**, et une direction (ciel, étoiles) s'écrire avec w = 0. Les programmes se compilent pendant que deux passes servent encore ; au moindre refus du pilote, les deux passes restent. Sans l'extension d'antialiasage, l'image est en escalier.
- **Journal et mode prudent** (`js/vr-journal.js`) : chaque étape du passage en VR est notée dans le navigateur, puis se lit sur `monde/casque.html`, même après un onglet figé ; cette page a aussi deux essais (une couleur sans le moteur, puis le monde sans les cadres du jeu). Les premières images du casque sont d'un bleu uni : du bleu puis du noir désigne le dessin du monde, du noir tout de suite désigne le casque ou le navigateur. Un passage qui a commencé à dessiner sans tenir 150 images met le suivant en mode prudent, sans antialiasage, qui est gardé s'il marche.
- **Tampon du casque** : demandé avec les réglages par défaut (`LAYERS`, `js/vr.js`). Sans alpha ni profondeur, un Quest 3 refusait tout dessin (erreur WebGL 1286, image noire) alors que le jeu tournait. À l'entrée, un bleu y est posé puis relu ; s'il n'y est pas, le tampon suivant est essayé, et après le dernier on ressort avec la raison.
- **Pas de mesure de temps au casque** : le navigateur du Quest a un blocage signalé à Meta quand s'ajoutent antialiasage, ombres refaites à chaque image et relectures asynchrones de la carte graphique. La résolution adaptative se règle donc sur la cadence (`dynres.blind`).
- **Pas d'écran noir** : le casque ne montre que ce que la vue dessine, donc du noir si elle s'arrête. Avec `vr=1`, le contexte graphique est créé pour le casque (`xrCompatible`, `js/engine.js`) : sur un PC à deux cartes graphiques, le navigateur le refait sinon au passage en VR, vide. Si cela arrive quand même (partie lancée sans `vr=1`), la vue se recharge une fois (`againUrl`, `casque=1`) et propose de nouveau le casque ; une carte graphique perdue en route, ou vingt images de suite en erreur, font sortir du casque avec la raison.
- **Vues** : cycliste (les yeux à la place de ceux du coureur, dont on voit les bras, les jambes et le vélo ; la tête est repliée sur le cou par `js/rider-shading.js`) ou poursuite. La nacelle avance avec le vélo sans retard, l'horizon reste droit, et un effet tunnel assombrit les bords dans les virages serrés et à grande vitesse.
- **Affichage** : compteur (puissance, vitesse, pente, distance restante, réserve, temps, place) et annonces, dessinés après l'image finale.
- **Commandes** : contrôleurs relayés à la page (`bridge.vrPad`), qui leur donne leur rôle (`Commun/js/jeu/steer-input.js`, `PAD_ACTIONS` et `held`), le même qu'à la manette : grips, consigne ; gâchette droite, puissance ; stick gauche, tourner ; B maintenu, dans la roue ; A à répétition, sprint ; gâchette gauche, frein ; X, manger ; Y, trajectoire auto. L'aide s'affiche douze secondes en entrant, et la consigne sur le compteur (`frame.note`). Stick droit appuyé, ou pincement des doigts sans contrôleur : changer de vue.
- **Tests** : `tests/realiste-vr.test.js`. Le rendu a été vérifié avec un casque simulé dans Chromium (deux yeux décentrés) ; sa fluidité n'a pas été mesurée sur un vrai casque. La passe unique a été comparée aux deux passes sans antialiasage (seule forme disponible dans Chromium sur ordinateur) : écart moyen de 0,003 à 0,05 sur 255 de jour, de nuit et au vélodrome, un peu plus sous la pluie, dont les gouttes tombent entre deux images ; sa forme antialiasée n'a jamais tourné sur un vrai casque.

## Qualités

### Mobile et Portable (moteur léger)

| | Mobile | Portable |
| --- | --- | --- |
| Pour | téléphone | tablette, console portable (Steam Deck, ROG Ally, Legion Go) |
| Cadence visée par la résolution adaptative | 45 images par seconde | 60 |
| Pixels calculés, au plus | 0,92 million | 1,08 million |
| Anticrénelage | multi-échantillonnage × 2 | multi-échantillonnage × 2 |
| Ombres portées | jusqu'à 90 m | jusqu'à 200 m |
| Terrain (trois niveaux) | 150 m / 700 m / 3,2 km | 260 m / 1 km / 4,2 km |
| Herbe | 46 m | 58 m |
| Lampes locales par bloc, au plus | 3 | 5 |
| Gouttes ou flocons, au plus | 3 500 | 7 000 |
| Public | jusqu'à 95 m, un sur deux au-delà de 25 m | jusqu'à 200 m |

En Mobile, ce qui change peu d'une image à l'autre n'est pas refait à chaque image :

- **pose des coureurs** : à chaque image jusqu'à 9 m, puis une sur deux, trois, quatre et cinq au-delà de 9, 22, 40 et 70 m (`paceOf`, `riders.js`) ; leur position, elle, suit toujours l'image ;
- **listes des arbres, des plantes et du public** : une seule refaite par image, les autres attendent leur tour, trois images au plus (`World.turn`) ; un changement de plan les refait toutes ;
- **pose du public** : un tiers par image ;
- **coureurs à plus de 13 m et ombres du peloton** : une silhouette de 1 300 triangles (`silhouette`, `js/figures.js` : casque, cheveux et bords de la nuque y restent entiers ; dans tous les corps allégés, un sommet posé sur un ourlet ne glisse que le long de lui), dès 5 m dans un casque, dont l'angle est très large, sur un vélo dont seuls les roues et les moyeux sont allégés (`speckBike`) ;
- **arbres photographiés** : le relief et l'ombre ne sont lus que là où il reste de l'arbre ; au-delà de 180 m, l'ombre des rameaux est un ton moyen ;
- **page de course** : la vue 3D reçoit la course trente fois par seconde et prolonge elle-même le mouvement ; la carte, le profil et les tableaux qu'elle cache ne sont plus tenus à jour, sauf dans le menu.

Ce que le moteur léger n'a pas : illumination globale par sondes, occlusion, reflets et lumière indirecte en espace écran, brouillard volumétrique, accumulation temporelle, profondeur de champ et flou de mouvement, traces dans l'herbe. L'eau y reflète le ciel seul. Il n'utilise ni filtrage des textures flottantes ni mélange dans des cibles flottantes, que beaucoup de téléphones n'ont pas.

### Moyenne, Haute et Ultra (moteur complet)

| | Moyenne | Haute (défaut) | Ultra |
| --- | --- | --- | --- |
| Résolution de rendu (avant adaptation) | 77 % | 100 % | 100 % |
| Densité de pixels de l'écran, au plus | 1 | 1,25 | 2 |
| Ombres | 3 cascades de 1536², 450 m | 4 de 2048², 800 m, pénombre variable | 4 de 2048², 1 300 m, plus de prises |
| Occlusion ambiante | oui | oui | oui, plus fine |
| Lumière indirecte, reflets et ombres de contact à l'écran | non | oui | oui |
| Sondes d'illumination par image × rayons | 2 304 × 20 | 4 096 × 32 | 6 400 × 48 |
| Lumières locales par bloc, au plus | 6 | 12 | 16 |
| Brouillard volumétrique, caustiques, parallaxe du sol | non | oui | oui |
| Reflets de l'eau | ciel seul | à l'écran, 24 pas | à l'écran, 40 pas |
| Herbe | 62 m | 135 m | 170 m |
| Arbres modélisés / début des bosquets | 92 m / vers 1 km | 160 m / vers 1,4 km | 230 m / vers 1,8 km |
| Terrain (trois niveaux) | 300 m / 1,2 km / 5 km | 420 m / 1,7 km / 7,5 km | 520 m / 2,2 km / 10 km |
| Gouttes ou flocons, au plus | 9 000 | 22 000 | 42 000 |
| Profondeur de champ, flou de mouvement, exposition locale | non | oui | oui, plus de lectures |

Les textures du sol et de la route font 1024² dans les trois qualités. Changer de qualité recharge le monde.

Si le monde n'arrive pas au bout de son chargement (carte graphique reprise par l'appareil, page tuée faute de mémoire), la **qualité baisse toute seule** : `portable`, puis `mobile` (`openTry`, `js/quality.js`). Choisir une qualité dans les réglages lève cette limite.

### Réglages détaillés

Le joueur peut changer un réglage à la fois (Réglages, Affichage, « Réglages graphiques détaillés ») ; les cinq qualités sont alors des préréglages. Le **catalogue** est `Commun/js/jeu/graphismes.js`, lu par les menus et par le monde : choix possibles, valeur de chaque préréglage, moteur nécessaire. Seuls les écarts sont gardés (`pyr.realiste.details`). Dans le monde, `settings(nom, …, own)` applique ce qui touche le moteur (pixels, échantillons, cadence, ombres, relief) et `tier(Q, …, picks)` prend, système par système, les champs du palier choisi : `{ herbe: ['R', 'd0'] }` dit quels champs de la table de l'herbe suivent le réglage « herbe ». Un nouveau réglage : une ligne dans `ITEMS`, sa lecture dans le système, sa traduction dans `en.js` (`tests/graphismes.test.js` vérifie qu'il est lu).

Une adresse avec `q=` ignore ces réglages. Un chargement mort avec des réglages détaillés les met de côté et repart d'un préréglage plus léger ; changer une valeur ou choisir « Personnalisée » les reprend.

La **résolution adaptative** (case du menu ⚙️) vise 60 images par seconde en choisissant parmi six paliers, de 100 à 50 % de la résolution de la qualité, d'après le temps de la carte graphique (Chrome, Edge) ou, à défaut, l'intervalle entre les images. C'est une cible, pas une garantie.

## Chargement

**Hors du champ, on ne dessine pas.** Terrain, plantes, objets, public, animaux et coureurs qui sortent de l'image ne sont pas envoyés à la carte graphique, à toutes les qualités ; leur ombre l'est si elle peut s'y voir. Un coureur caché garde sa pose, prête pour l'image où il revient, et il est dessiné si son reflet se voit dans un lac miroir (`inView`, `riders.js`). À 176 coureurs en Haute : de 18 à 32 % de triangles en moins selon la caméra, pour la même image. `VR3R.riders.onlySeen = false` coupe ce tri pour les coureurs, le temps d'une mesure.

Le terrain se calcule dans plusieurs fils (`js/terrain-worker.js`). Les figures longues à fabriquer (corps des coureurs, public, arbres) le sont dans un autre (`js/figure-worker.js`), pendant que la page prépare le terrain et les textures. Elles sont gardées dans le navigateur (IndexedDB, base `pyr.realiste.figures`, environ 16 Mo en qualité Mobile, 40 figures au plus) : au lancement suivant, elles ne sont pas refaites. Sans fil ou sans stockage, la page les fabrique elle-même.

Après une retouche du code de ces figures, `node VirtualRide3DRealiste/monde/tools/figure-version.mjs` change leur version ; sinon les joueurs garderaient les anciennes. `tests/realiste-figures.test.js` échoue tant que ce n'est pas fait.

## Protocole avec PaceYourRide

Version 1, détaillée en tête de `js/bridge.js` : `course` (tracé, revêtements, points de passage, joueur et son équipement), `frame` à chaque image (position, vitesse, puissance, abri de chaque coureur ; météo à la position et à l'heure du joueur, avec le jour de l'année quand la météo est datée), `gear` (achat au magasin), `cmd` (caméra, son, autre paysage, compteur) ; en retour `hello`, `status` et `key`. Côté PaceYourRide, `Commun/js/jeu/view3d.js` ouvre ce monde ; une autre adresse peut être donnée par `localStorage.setItem('pyr.view3d.realiste', 'https://…/index.html')`.

La **vitrine** (`vitrine.html`, `js/vitrine.js`) sert au magasin de Plan et aux réglages de la partie : on y règle le matériel (cadre, roues, pneus, position, casque, lunettes, tenue, chaussettes, chaussures) sur le vélo et le cycliste réalistes, dans un studio photo.

## Organisation du code

Les fichiers sont dans `js/`, sauf mention contraire.

| Fichiers | Rôle |
| --- | --- |
| `index.html`, `css/monde.css` | la vue : chargement, annonces, compteur de la fenêtre à part, boutons, réglages |
| `main.js`, `world.js` | démarrage et boucle ; le monde d'un parcours (tracé et paysage de Bike3D) et ses systèmes |
| `engine.js`, `gbuffer.js`, `surface.js` | passes et qualités ; G-buffer ; extensions communes aux matériaux éclairés |
| `style.js`, `anime.js`, `anime-sky.js`, `rider-facets.js` | style « animé » : choix du style ; palette et éclairages peints ; ciel peint ; coureurs à facettes |
| `mirror.js` | miroir des lacs calmes (Ultra, réaliste) |
| `quality.js`, `lite.js` | qualités, choix d'après l'appareil et réglages par palier ; moteur léger (Mobile, Portable) |
| `shadows.js`, `shadow-relief.js` | ombres en cascade ; ombre longue du relief |
| `gi.js`, `gi-glsl.js`, `heightfield.js` | illumination globale par sondes et le monde simplifié qu'elle parcourt |
| `lights.js`, `lights-units.js`, `lights-cluster.js`, `lights-sources.js` | lumières locales : unités, répartition par blocs, lampes du monde |
| `atmosphere.js`, `astro.js`, `sky-lut.js`, `sky-dome.js`, `sky-stars.js`, `sky-air.js` | ciel, astres et saisons, poussières et air chaud |
| `clouds.js`, `froxels.js` | nuages volumétriques ; brouillard volumétrique |
| `weather.js` | pluie, neige, sol mouillé ou enneigé |
| `contact.js` | ombre de contact peinte du moteur léger : sous les pneus, au pied des arbres et des murs |
| `glsl.js`, `textures.js`, `mat-ground.js`, `mat-road.js`, `mat-lite.js`, `decals.js` | bruits ; textures procédurales ; matière du sol et de la route ; leurs versions pour téléphone et console portable ; décalcomanies |
| `slopes.js` | versants et accotements : la hauteur du sol près de la route, commune au terrain et à tout ce qui s'y pose (clôtures, murets, glissières, maisons, piles de pont) |
| `terrain.js`, `terrain-worker.js`, `road.js` | tuiles de terrain et leur calcul ; axe lissé et chaussée |
| `foliage.js`, `vegetation.js`, `grass.js`, `scatter.js`, `impostor.js` | modèles d'arbres ; instances ; herbe ; couverture du sol ; imposteurs |
| `veg-atlas.js`, `veg-ground.js`, `veg-material.js`, `veg-rocks.js`, `veg-rules.js` | feuillages ; ce que l'herbe sait du sol ; matériau ; rochers ; règles de répartition |
| `roadside.js`, `village-plan.js`, `village-build.js` | bord de route ; plan et construction des villages |
| `roadside-crowd.js` | où se tient le public : rangs derrière les barrières, sommets, campagne ; part demandée dans les réglages |
| `anneau.js` | vélodrome en plein air de l'arrivée de Paris – Roubaix : piste, tribune, public (forme : `Commun/js/monde/anneau.js`) |
| `village-real.js` | villes et rues d'un paysage réel (Paris – Roubaix ; `Commun/js/monde/reel.js`) |
| `build-kit.js`, `build-house.js`, `build-church.js`, `build-lines.js`, `build-material.js`, `build-textures.js`, `build-stream.js` | décor construit : pièces, maisons, église, ouvrages en ligne, matériau, textures, chargement par îlots |
| `props.js`, `props-kit.js`, `props-batch.js`, `props-signs.js` | mobilier, accessoires et panneaux |
| `riders.js`, `attitude.js`, `rider-anim.js`, `rider-crowd.js`, `rider-shading.js`, `rider-bike.js`, `simplify.js` | coureurs, animation, public, matières du corps et du vélo ; corps allégés par fusion d'arêtes |
| `figures.js`, `figure-store.js`, `figure-worker.js`, `figure-version.js`, `geo-pack.js` | corps, public et arbres : recettes, fil de calcul, copies gardées dans le navigateur |
| `body.js`, `rider-sdf.js`, `rider-head.js`, `rider-arm.js`, `rider-hands.js`, `bike.js`, `cloth.js`, `hair.js` | modelage du corps, de la tête et des mains ; vélos ; tissus ; cheveux |
| `pro-faces.js` | visages des coureurs du World Tour, rangés par équipe : 16 traits, peau, cheveux, iris, barbe et sourcils par nom |
| `team-kits.js` | tenues des 36 équipes du World Tour (20 d'hommes, 16 de femmes) : couleurs et motifs, planches dessinées dans une texture en couches |
| `team-kits-retro.js` | maillots de 40 équipes d'hier, au choix du joueur (liste : `Commun/js/engine/maillots.js` ; images : `tools/images-maillots.js`) |
| `water.js`, `water-shader.js`, `water-waves.js` | lacs, mares, rivières |
| `vfx.js`, `vfx-presets.js`, `vfx-shader.js`, `vfx-fluid.js`, `vfx-debris.js`, `vfx-cover.js` | particules, fumée, bidons |
| `feel.js`, `feel-core.js`, `input.js` | sensations (secousses, vibrations) ; manette |
| `sound.js`, `audio-core.js`, `audio-bank.js`, `audio-files.js`, `audio-scape.js`, `audio-dsp.js` | sons calculés et enregistrés, mixage |
| `audio-crowd.js` | public : nappes sans boucle, et chaque supporter que l'on distingue (mains, cris, sifflets, cloches, cornes de brume) |
| `commentary.js`, `commentary-core.js`, `commentary-course.js`, `commentary-lines.js`, `commentary-places.js` | commentateurs : jeu des voix, lecture de la course, lecture du parcours, chargement des textes, lieux du savant |
| `commentaires/` | textes des commentateurs et tableaux des lieux connus |
| `sons/` | enregistrements : public, animaux, commentateurs (`voix/`) ; origine et licences dans `CREDITS.md` |
| `cameras.js`, `camkit.js` | caméras de la course |
| `perf.js` | budget par image, compilation des shaders au chargement, mesures par passe |
| `post/screenlight.js`, `post/sl-*.js` | éclairage en espace écran et son débruitage |
| `post/temporal.js`, `post/taa.js`, `post/dynres.js` | accumulation temporelle, changement d'échelle, résolution adaptative |
| `post/exposure.js`, `post/local.js`, `post/grade.js` | exposition et étalonnage |
| `post/lens.js`, `post/bloom.js`, `post/dof.js`, `post/motion.js`, `post/flare.js`, `post/photo.js`, `post/planche.js` | objectif et appareil de prise de vue ; petites images rangées dans une même cible |
| `bridge.js`, `demo.js` | pilotes : PaceYourRide, démonstration |
| `post/peint.js` | rayons de lumière peints et flou du fond du style animé (Haute, Ultra) |
| `multiview.js` | casque : les deux yeux en une seule passe |
| `vr-journal.js` | casque : journal du passage en VR, lu par `casque.html` |
| `tons.js` | couleurs de chaque épreuve du World Tour, et de son final, dans les deux styles |
| `vr.js` | casque de réalité virtuelle : nacelle, yeux, compteur, commandes |
| `vitrine.html`, `js/vitrine.js` | vitrine du matériel |
| `tools/` | outils de développement (voir ci-dessous) |
| `vendor/three/` | three.js r185 (module et extensions) |

## Outils de développement

Non publiés, dans `tools/`. Les captures passent par un rendu logiciel : leurs durées ne disent rien de la vitesse sur une carte graphique.

- `images-materiel.js` (demande Playwright) : photographie chaque article du catalogue sur fond transparent, dans les deux styles et pour les deux morphologies, dans `Commun/img/materiel/`. À relancer après un changement du catalogue, du vélo ou de la tenue ; `--seul wheels,tires` limite aux rubriques citées, `--style` et `--sexe` au reste.
- `photo.js` (demande Playwright) : charge le monde une fois, puis prend plusieurs photos en changeant de caméra, d'heure, de temps ou de lieu. Il s'arrête en erreur si la console signale une erreur de shader ou de WebGL.

  ```sh
  node VirtualRide3DRealiste/monde/tools/photo.js --out <dossier> --url "q=haute&demo=marmottes&at=600&n=8" \
    --taille 640x360 --prises "jour:cam=chase,hour=10;nuit:cam=rider,hour=21"
  ```

  Une prise accepte aussi `wx`, `at`, `frames`, `js` et `debug` (1 à 9 : profondeur, occlusion, normales, rugosité, vitesse, couleur de base, illumination globale, reflets, contact). `--vitrine "frame=aero"` photographie la vitrine.
- `audit-rendu.js` : captures, appels, triangles, passes et mémoire, comparés aux budgets de `budgets-rendu.json`.
- `audit-modeles.js` : cotes des vélos et des cyclistes comparées à `references-modelisation.json` (sous Node, sans navigateur).
- `essai-pont.html` : page d'essai du protocole.
- `culture.mjs` : lieux du savant le long d'un parcours, contrôle des textes, index (mode d'emploi en tête du fichier).
- `voix.py` : enregistre les répliques des commentateurs (mode d'emploi en tête du fichier).

## Tests

`npm test` lance, pour le monde réaliste : `tests/realiste.test.js` (application dans le site, soleil et lune, saisons, pont, cotes des vélos, corps et posture, route lissée), les tests par domaine `tests/realiste-*.test.js` (ciel, circuits et carrefours, coureurs, décor, effets, image, lumière, matières, ombres, performances, végétation) et `tests/audit-rendu.test.js`.

## Licences

Code sous licence GPL v3 (voir `LICENSE` à la racine). three.js est distribué sous licence MIT (`vendor/three/LICENSE`).
