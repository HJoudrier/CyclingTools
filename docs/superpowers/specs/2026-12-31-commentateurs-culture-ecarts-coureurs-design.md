# Commentateurs : écarts à la seconde, une 4ᵉ voix pour les lieux, les coureurs de tête par leur nom

État : validé le 1ᵉʳ janvier 2027, avec deux demandes : les écarts à la seconde jusqu'à 13 s, et la voix du savant à choisir avant tout le reste.

## Demande

Hugo veut plus de commentaires sur la course, l'arrivée, les coureurs à l'avant et les monuments ; une 4ᵉ voix qui raconte l'histoire et la géographie des lieux traversés, comme « Paulo la science » sur le Tour de France ; et des commentaires différents pour chaque écart entre échappés, poursuivants et peloton. Budget : une dizaine d'anecdotes par étape, sur toutes les courses.

**But** (tel que compris) : que chaque étape ait son identité, que l'on apprenne quelque chose en roulant, et que l'on suive une poursuite presque à la seconde.

**Raté si**
- un fait inventé ou approximatif passe pour vrai ;
- on entend parler d'une autre course que celle qui est disputée (règle de `CLAUDE.md`) ;
- une anecdote couvre une attaque ou le final ;
- les voix ne s'arrêtent plus de parler.

**Hors sujet** : un réglage pour couper la 4ᵉ voix seule, la visite guidée « à droite, à gauche », d'autres langues, le vélodrome.

## Approches

1. **Phrases enregistrées d'avance, accrochées à des coordonnées** (choisie). Comme les cols aujourd'hui : un lieu est reconnu sur tout parcours qui passe à côté, y compris un GPX personnel. Il se paie une fois.
2. Phrases accrochées au kilomètre d'une étape. Plus simple, mais un lieu traversé par trois courses serait écrit et payé trois fois, et un GPX n'en aurait aucun.
3. Voix fabriquée pendant la course. Elle dirait n'importe quel nom, mais il faudrait une clé Google dans le navigateur, payer à chaque écoute et être en ligne.

## Lot 1 : écarts, course et arrivée

### Écarts annoncés

47 valeurs au lieu de 15 : 2 à 13 s une par une, 15 à 60 s de 5 en 5, 1 min 15 à 3 min de 15 en 15, 3 min 30 à 10 min de 30 en 30, puis 12, 15 et 20 min.

Pour chacune :
- l'écart monte (3 formules), il baisse (3), il ne bouge plus (1) ;
- le même écart pour un groupe de poursuivants intercalé (2) ;
- **une remarque de la consultante propre à cette valeur**. Exemple à dix secondes : « Dix secondes, à cette vitesse, c'est un peu plus de cent mètres. Ils se voient. »

S'y ajoutent des avis selon l'écart (8 tranches : 2–5 s, 6–13 s, 15–30 s, 35–60 s, 1 min 15–2 min, 2 min 15–5 min, 5 min 30–10 min, au-delà) et la distance restante (plus de 50 km, de 50 à 10, moins de 10). Dix secondes à un kilomètre ou à quatre-vingts, ce n'est pas la même course. Une case sans avis pertinent reste vide.

### Lire les petits écarts

Aujourd'hui, deux groupes ne sont séparés qu'à partir de 5 s.
- Une échappée **déjà partie** le reste jusqu'à ce qu'elle ait moins de 1,5 s d'avance. La jonction est donc dite quand elle a vraiment lieu.
- Dans les **10 derniers kilomètres**, une attaque compte dès 2 s, tenues 4 s.
- Partout ailleurs, le seuil reste 5 s : un peloton étiré n'est pas une série d'attaques.
- Les poursuivants : le premier groupe entre la tête et le peloton.

### Ne pas saturer

Délai minimal entre deux annonces, en secondes réelles : 90 s à plus de 50 km de l'arrivée, 40 s entre 50 et 10 km, 20 s sous 10 km, 12 s sous 3 km. Loin de l'arrivée, un changement de plus d'un quart de l'écart n'attend que 40 s. Des valeurs sont donc sautées : c'est voulu. L'écart est vérifié une dernière fois au moment de parler ; s'il n'est plus vrai, la phrase est abandonnée.

### Course et arrivée

Environ 150 échanges de plus sur la course (relais, entente, poursuite, favoris qui se regardent, équipiers, moments calmes) et 80 sur l'arrivée (sprint, victoire en solitaire, photo, écarts de 2 à 9 s, déception, film). Environ 900 phrases en tout, féminin compris.

## Lot 2 : la 4ᵉ voix

### Le personnage

« Le savant » (lettre `S` dans les textes) : un conteur érudit, gourmand et un peu malicieux, qui étale sa culture et le sait. Voix originale : ni le nom, ni le timbre, ni les tics de Jean-Paul Ollivier. **Voix choisie par Hugo le 1ᵉʳ janvier 2027, parmi dix : Achird**, avec ces consignes exactes pour `tools/voix.py` :
- rôle : `French scholar in his seventies, a beloved character of a live cycling broadcast. Mature, slightly husky voice, relishes every detail of his stories, twinkle in the eye, a bit theatrical, never solemn for long.`
- ton ordinaire : `Storyteller savouring the anecdote, smiling, mischievous on the last sentence.` ; ton sobre : `Storyteller, calm and respectful, sober on the last sentences.`
- débit : `lively but unhurried storyteller, short natural pauses` ; mêmes filtres que le meneur (`CLAIR`).

Une fois sur quatre environ, le meneur le lance (« Notre savant a encore ouvert un livre. ») ou la consultante le taquine après coup. Une trentaine de ces phrases suffisent ; elles ne nomment aucun lieu.

### Ce qu'il raconte

Châteaux, lieux de culte, batailles, personnages, géologie, fleuves, villes, vignobles, fromages, métiers, étymologie. De 10 à 20 s, un seul fait fort par anecdote, une chute si elle vient seule.

- **Jamais d'histoire d'une course** sans sa marque (`[tdf]`, `[pr]`…), comme le reste.
- Ni « coureurs », ni « peloton », ni « étape » : la phrase vaut pour une course de femmes, d'hommes, ou une sortie en solitaire. Aucune version au féminin à enregistrer.
- Ni « regardez » : le paysage du jeu ne montre pas le monument. On dit « tout près d'ici », « à quelques kilomètres ».
- Ni « cette année », ni « récemment » : la phrase est enregistrée pour longtemps.
- Guerres, massacres, catastrophes : ton sobre, sans plaisanterie, ni lancement ni taquinerie.

Exemple, pour le ton (le fait sera vérifié comme les autres) :

> S Châteauneuf-du-Pape. Le pape en question, c'est Jean vingt-deux, qui fit bâtir ici sa résidence d'été, au quatorzième siècle. Avignon, l'été, c'est étouffant. Et comme il avait du goût, on lui planta de la vigne.

### Combien

Dix par étape en moyenne : environ sept accrochées à un lieu et trois à une région (rayon de 10 à 40 km), qui comblent les vides. Un contre-la-montre court en a trois ou quatre, une très longue étape une douzaine. Un lieu commun à plusieurs parcours n'est écrit qu'une fois, avec deux anecdotes s'il revient souvent. Total : environ 2 600.

### Quand il parle

Toutes ces conditions à la fois :
- la tête de course est à portée du lieu (rayon de la fiche, 3 km par défaut) et l'y sera encore à la fin de la phrase, à la vitesse de défilement choisie ;
- aucune attaque, chute ou jonction depuis 30 s, et rien d'autre à dire ;
- il reste plus de 10 km (3 km sur un parcours de moins de 40 km), et l'on n'est pas dans le dernier kilomètre d'une montée ;
- il s'est tu depuis au moins 75 s.

Une attaque, une chute ou un pointage important (priorité 60 et plus) lui coupe la parole. Une anecdote coupée n'est pas comptée comme entendue. À choisir, il prend celle qui n'a jamais été entendue, puis le lieu avant la région. En accéléré, un lieu passé trop vite est simplement sauté.

### Où sont les textes

`commentaires/culture/`, un fichier par grande zone (`france-occitanie.md`, `belgique.md`…) :

```
## Châteauneuf-du-Pape
> 44.0567 4.8319 · 3 km · [source](https://fr.wikipedia.org/wiki/Ch%C3%A2teauneuf-du-Pape)

- S Châteauneuf-du-Pape. Le pape en question…
```

La ligne `>` porte le point, le rayon, une ou plusieurs sources et, au besoin, `grave` (ton sobre).

Les textes actuels sont tous lus au démarrage. Ceux-ci pèseraient trop (environ 600 Ko) : `culture/index.json`, fabriqué par `tools/culture.mjs`, donne le cadre géographique de chaque fichier, et le jeu ne lit que ceux que le parcours touche. Un test vérifie que l'index est à jour.

### Vérifier les faits

1. Chercher : `tools/culture.mjs --etape tdf-2025-16` parcourt le tracé et liste les articles Wikipédia proches. Une demande à la fois, espacées : Wikipédia bloque vite (constaté le 31 décembre). Aucune donnée personnelle dans les demandes.
2. Écrire à partir de l'article ouvert, jamais de mémoire, avec ses propres mots (textes sous licence CC BY-SA).
3. Relire dans un second temps, phrase par phrase, face à l'article. Une date ou un chiffre absent de l'article retire la phrase. Une légende est dite comme telle.
4. `tools/culture.mjs --verifier` contrôle que les années et les nombres dits figurent dans la source. Outil lancé à la main : `npm test` reste sans réseau et vérifie seulement la forme (source présente, coordonnées, mots interdits, longueur).

Dans le doute, on n'écrit pas : neuf anecdotes sûres valent mieux que dix.

## Lot 3 : les coureurs de tête par leur nom

429 coureurs du World Tour du jeu (`Commun/js/engine/pros.js`). Le nom arrive déjà à la vue avec chaque coureur. Textes dans `commentaires/coureurs.md`, une section par nom :
- en tête : « À l'avant, on retrouve Marianne Vos. » ;
- avec d'autres : « Marianne Vos est là aussi. » ;
- la victoire : « Victoire de Marianne Vos ! » ;
- une anecdote ou un profil d'une dizaine de secondes (la consultante ou le reporter).

**Quand** : jusqu'à trois en tête, chacun est nommé, 10 à 20 s après l'attaque ; au-delà, deux noms au plus, les plus forts. L'anecdote vient dans un moment calme, une fois par coureur et par course. À l'arrivée, le nom remplace la formule anonyme. Un coureur créé par le joueur, ou renommé, reste anonyme.

**Ce qu'on dit** : origine, qualités, parcours sportif, surnom public. Rien sur la santé, la vie privée, l'argent ou le dopage, même public. Même vérification que pour les lieux.

**Règle de la course** : un palmarès qui cite une autre course porte sa marque. « Vainqueur de Paris – Roubaix » ne se dit donc que pendant Paris – Roubaix. Chaque coureur a au moins une anecdote sans marque.

L'équipe n'est dite que dans l'anecdote, et seulement telle que le jeu l'affiche : après un transfert, une seule phrase est à refaire.

**Textes écrits le 1ᵉʳ janvier 2027** : 429 coureurs, 563 histoires, dont 134 réservées à une course. Trois choix : l'équipe n'est jamais dite, même dans l'histoire (rien à refaire après un transfert) ; les titres sur route, mondiaux, nationaux ou olympiques, sont évités ou à peine effleurés, puisque ce sont d'autres courses ; l'histoire commence par le nom, dit par le meneur, et se suffit donc à elle-même.

## Lot 4 : les encouragements à l'entraînement (proposé, à valider)

Demandé le 1ᵉʳ janvier 2027. Textes dans `commentaires/entrainement.md`.

**Ce que l'on entend.** Pendant une séance (`Commun/js/jeu/coach.js`), le jeu affiche une consigne et joue des bips. Deux voix nouvelles parlent au joueur, en le tutoyant : `D` le directeur sportif, calme, qui annonce, compte et corrige ; `E` l'équipière, chaleureuse, qui encourage quand c'est dur. Les commentateurs et le savant se taisent : la course d'une séance est mise en scène, et la consigne mène.

**Quand** :
- début de séance, selon son objectif (les onze de `seance.js`) ; échauffement ; dix à quinze secondes avant un effort ;
- pendant l'effort : une phrase au départ, une au milieu s'il dure plus de deux minutes, le temps restant (dix, cinq, trois, deux, une minute, puis trente, vingt et dix secondes), jamais deux phrases en moins de vingt secondes, sauf dans la dernière minute ;
- l'allure : au-dessus ou au-dessous de la cible de plus de 7 % pendant dix secondes ; une remarque par minute au plus. Retrouver la cible est salué ;
- après l'effort : réussi, manqué de peu, plusieurs réussis ou manqués de suite, réponse après un échec ;
- récupération, conseils de position, de respiration, de boisson, et le bilan à la fin.

**Règles** : jamais de reproche ni de conseil médical ; après deux efforts manqués, on propose de baisser l'intensité ; rien ne suppose que le joueur est un homme ou une femme. Un réglage « Voix de l'entraînement » les coupe, comme pour les commentateurs.

**Décidé par Hugo** : deux voix. Lesquelles : il choisit après avoir écouté des essais, comme pour le savant ; rien n'est enregistré avant. Environ 300 phrases, moins de 1 $.

## Enregistrer

- `tools/voix.py` apprend la voix `S` et ses tons (`lieu`, `lieu.grave`), et lit une table de prononciation pour les noms que le modèle dit mal. Le texte affiché ne change pas.
- Chaque enregistrement est retranscrit et comparé au texte ; un écart net est refait, deux fois au plus. Les noms propres étrangers trompent la transcription : ils vont dans une liste à écouter, remise à Hugo.
- Le token Google dure une heure ; le script reprend où il s'est arrêté.

| Lot | Phrases | Son | Coût, avec 40 % de reprises | Place |
|---|---|---|---|---|
| 1. Écarts, course, arrivée | 900 | 45 min | 2 $ | 14 Mo |
| 2. Lieux | 2 600 | 11 h | 25 $ | 200 Mo |
| 3. Coureurs | 1 700 | 2 h 20 | 5 à 6 $ | 43 Mo |
| Retranscription | | | 2 $ | |
| **Total** | **5 200** | **14 h** | **35 $** | **260 Mo** |

Tarif de 2027 : 18 $ par million de jetons audio, 25 jetons par seconde. **Plafond : 50 $ en tout** ; la dépense de chaque lot est notée ici, et l'on s'arrête pour en parler si la moyenne dépasse l'estimation de moitié. Le site passerait de 139 à 400 Mo environ (limite de GitHub Pages : 1 Go). Une phrase refaite alourdit l'historique du dépôt : on n'enregistre que des textes relus.

## Ordre

1. **La voix du savant** : choisie (Achird).
2. **Lot 1** en entier. Fait le 1ᵉʳ janvier 2027. Dépensé jusqu'ici, essais de voix compris : environ 2,20 $ sur 50.
3. **Pilote de la 4ᵉ voix** : étape 16 du Tour 2025 (Montpellier – Mont Ventoux), dix anecdotes, en jeu. Moins de 1 $. Fait le 1ᵉʳ janvier 2027 : treize histoires sur onze lieux, vingt phrases d'accompagnement, 0,14 $ ; dépensé jusqu'ici, environ 2,35 $ sur 50. **Hugo écoute et décide** avant la suite.
4. Tour de France (42 parcours).
5. Giro (42), puis Vuelta (42).
6. Paris – Nice, Dauphiné, Paris – Roubaix ; classiques belges, néerlandaises et italiennes.
7. Le reste : Catalogne, Pays basque, Tirreno, Suisse, Romandie, Renewi, Australie, Émirats, Canada.
8. **Lot 3**, qui peut passer avant les points 5 à 7 si Hugo le préfère.
9. **Lot 4**, les encouragements à l'entraînement : choisir les voix, enregistrer, puis brancher sur la séance.

**État au 1ᵉʳ janvier 2027** : tous les textes sont écrits (points 4 à 9 ; 1 362 histoires du savant). Le lot 3 est branché dans le jeu ; « les plus forts » y sont ceux qui ont le plus d'histoires. Le lot 4 aussi : voix Schedar (directeur sportif) et Sulafat (équipière), choisies à l'écoute ; `Commun/js/jeu/coach-voix.js` décide quand parler, la vue 3D choisit la phrase. Dépensé pour le savant, les coureurs et l'entraînement : environ 18,5 $ (environ 21 $ depuis le début, sans compter la réécoute). Sans capteur de cadence en course, les conseils de cadence ne sont dits que si la séance en prescrit une.

Chaque étape de cet ordre est livrée seule, enregistrée et testée : on peut s'arrêter après n'importe laquelle.

## Tests

- Écarts : chaque valeur a ses phrases ; une échappée ramenée de 20 s à 0 est suivie jusqu'à moins de 2 s, puis une seule jonction ; un peloton étiré ne crée pas d'attaque ; délais respectés ; poursuivants distingués du peloton.
- Lieux : reconnus au passage, sur un GPX comme sur une étape ; jamais dans le final ni après une attaque ; coupés par une attaque ; sautés en accéléré ; rien sur une autre course.
- Coureurs : trois noms au plus ; un inconnu reste anonyme ; un palmarès marqué ne sort que dans sa course.
- Durée de parole : sur une étape simulée en entier, les voix occupent moins de la moitié du temps réel, à ×1 comme à ×10.
- Comme aujourd'hui, chaque réplique a son enregistrement et `npm test` le vérifie.

## Choix faits sans demander

À corriger si besoin : le surnom « le savant » et son caractère ; les délais entre deux annonces ; 12, 15 et 20 min gardés au-delà de 10 min ; pas de réglage séparé pour la 4ᵉ voix ; les coureurs nommés par leur nom complet.
