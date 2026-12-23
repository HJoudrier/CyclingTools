# Course 3D réaliste : qualités « Mobile » et « Portable »

Conception validée le 23 décembre 2026.

## Pourquoi
Courir la même course, dans le même monde réaliste, sur un téléphone ou une console portable, sans devoir se rabattre sur l'univers cartoon. L'image doit rester belle : c'est une mise en scène différente, pas une version abîmée.

## Référence étudiée
Ridgeline MTB (jeu web), mesuré ici au format téléphone : 390 appels, 3,3 M triangles, 13 changements de cible, 126 Mo de textures, 44 programmes. Notre « moyenne » : 384, 3,5 M, 33, 512 Mo, 129. Le nombre d'objets n'est donc pas l'écart : ce sont les passes, la mémoire et les programmes. Principes retenus (ni code ni images repris) :
- un rendu direct en une passe, dans une cible multi-échantillonnée ×2, puis une passe d'objectif ;
- soleil bas, brume colorée qui sépare les plans, matières contrastées ;
- une ombre très nette près du sujet, le reste calculé une fois pour toutes ;
- un nombre de pixels plafonné, avec résolution dynamique.

## Approches
1. **Deux qualités de plus dans le même monde, avec un moteur simplifié** (retenue) : mêmes parcours, villages, coureurs et règles ; une seule base à maintenir.
2. Baisser encore la qualité moyenne : les 33 passes et les 512 Mo tiennent à l'architecture, pas aux réglages.
3. Un jeu séparé : liberté totale, mais tout en double.

## Ce que voit le joueur
- Au premier lancement, téléphone → « Mobile », console portable ou tablette → « Portable », PC → « Haute » comme avant. Le menu permet d'en changer ; un choix déjà enregistré est respecté.
- Gardé, en plus simple : ciel, brume, météo, nuit, eau, public, villages, toutes les caméras, son.
- Ombres nettes près du coureur, simplifiées au loin.
- Retiré : éclairage indirect en direct, reflets et occlusion en espace écran, nuages et brouillard en volume, profondeur de champ, flou de mouvement, accumulation temporelle.
- « Portable » : mêmes principes, avec plus de densité, de distance et de définition.

## Contraintes
- Budgets de `tools/budgets-rendu.json`, inchangés. Téléphone : 250 appels, 600 000 triangles, 8 passes, 256 Mo, textures ≤ 2 048, MSAA ≤ 2, 1 Mpx, 80 programmes. Portable : 500, 2 M, 14, 768 Mo, 4 096, MSAA ≤ 4, 1,1 Mpx, 120.
- Interdits sur téléphone : cible flottante multi-échantillonnée (on rend donc déjà étalonné, en RGBA8), `EXT_float_blend`, `OES_texture_float_linear`.
- WebGL 2, sans étape de construction, tout procédural (aucun fichier image, son ou modèle).
- Moyenne, haute et ultra : même image et mêmes coûts. `VirtualRide3D/`, `Commun/` : aucun changement de comportement.
- Relief près de la route, tracé, villages et repères identiques pour tous les joueurs d'une course.

## Échec si
L'image ressemble à une « moyenne » dégradée ; le PC perd en qualité ; deux mondes divergent.

## Laissé au constructeur
Réglages de densité, découpage des ombres, textures compressées ou non, calcul du ciel au chargement.

## Non vérifiable ici
Images par seconde, chauffe et batterie : à essayer sur appareil (`stats=1`).
