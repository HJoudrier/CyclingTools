# Film de présentation de Wattlas

Scripts qui fabriquent la vidéo de présentation (2 min 54, 1080p et 720p). Les images viennent du jeu lui-même, en style Animé, et des vrais écrans de l'application.

## Tout refaire

```bash
bash VirtualRide3DRealiste/monde/tools/film/film.sh
```

Il faut Node avec Playwright et son Chromium, `ffmpeg`, et Python 3 avec `numpy` et `scipy`. Tout s'écrit dans `travail/`, qui n'est pas gardé par git (prévoir 5 Go). Le film fini : `travail/wattlas-promo.mp4` et `travail/wattlas-promo-720p.mp4`.

Le rendu est logiciel, donc lent : compter plus d'une heure, presque toute pour les plans 3D. Un plan déjà filmé n'est pas refait ; la commande reprend où elle s'était arrêtée.

## Étape par étape

`bash film.sh <étape>`, dans cet ordre :

| Étape | Ce qu'elle fait | Fichiers |
|---|---|---|
| `ecrans` | photographie les écrans de l'application (la carte demande Internet) | `ecrans.js` |
| `plans` | filme les plans 3D | `tourner.js`, `studio.js`, `page.js`, `plans.js`, `coureurs.js`, `eclat.py` |
| `fonds` | fonds flous derrière les écrans, tirés des plans | `film.sh` |
| `calque` | dessine titres, écrans, curseur et logo, image par image | `film.html`, `carte.js`, `calque.js` |
| `son` | compose la musique, puis mixe commentateurs, foule et vent | `musique.py`, `son.py` |
| `montage` | étalonne, assemble et encode | `montage.py`, `etalonnage.txt` |

## Retoucher

- **Un titre** : `TITRES` et `ECR` dans `film.html` (` | ` va à la ligne). Redessiner les secondes touchées, par exemple `node calque.js 30 3 68-73`, puis `montage`.
- **Un plan** : le modifier dans `plans.js`, l'essayer avec `node tourner.js sprint --images 0.1,0.5,0.95` (photos dans `travail/essai/`), effacer `travail/plans/sprint.ok`, puis `plans` et `montage`.
- **Un commentaire** : `VOIX` dans `son.py` (seconde, identifiant du fichier dans `monde/sons/voix/`), puis `son` et `montage`. Le script signale deux phrases qui se chevauchent.
- **L'ordre ou la durée** : `L` dans `montage.py`. Les temps sont aussi écrits dans `film.html`, `son.py` et `musique.py` : les décaler ensemble.

## Règles du film

- Les voix sont seulement les commentaires déjà enregistrés du jeu. Aucune phrase liée à une autre course que celle qu'on voit.
- Aucun nom de coureur professionnel n'est écrit à l'écran par le film ; `coureurs.js` sert à donner les maillots.
- Regarder **la dernière image** de chaque plan : si un coureur dépasse la caméra, l'image se retourne ou se couvre de taches.
- Le fond de carte est celui d'OpenStreetMap : écrire « © OpenStreetMap » là où la vidéo est publiée.
