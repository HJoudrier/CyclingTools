# Paysages réels

Fabrique `Commun/donnees/paysages/<étape>.json` : les bâtiments, les sols, les rues, les eaux, les arbres et le relief qui bordent vraiment un parcours. Virtual Ride 3D Réaliste s'en sert à la place de son paysage tiré au sort. Premier essai : Paris – Roubaix, 2025 et 2026.

```sh
D=/un/dossier/de/travail                       # hors du dépôt : ≈ 300 Mo de fichiers Parquet
pip install duckdb pyarrow shapely numpy pillow
python3 telecharger.py $D pr-2026 pr-2025      # Overture Maps autour du tracé (quelques minutes)
python3 fabriquer.py $D pr-2026                # ≈ 1 min par étape
python3 fabriquer.py $D pr-2025
```

Pour une autre épreuve : les mêmes commandes avec sa clé (celle de `Commun/donnees/world-tour/`), puis l'ajouter à `DISPO` dans `Commun/js/monde/reel.js`. Les façades et les cultures sont pour l'instant celles du Nord : une course de montagne ou du Midi demanderait d'abord d'autres styles dans `village-real.js`.

## Sources

| Donnée | Source |
|---|---|
| Bâtiments, sols, eaux, rues, arbres, communes, commerces | [Overture Maps](https://overturemaps.org/), version 2026-12-16.0 : pour l'essentiel © les contributeurs d'[OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL) |
| Relief | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (AWS) |

Les fichiers de `Commun/donnees/paysages/` sont une base dérivée d'OpenStreetMap : ils restent sous licence ODbL.

## Ce qui est relevé, ce qui est estimé

- **Relevé** : l'emplacement, l'emprise et l'orientation des bâtiments, les bois, prés, jardins et champs, les rues, les cours d'eau et les étangs, les arbres isolés notés sur la carte, le relief, le nom des villages traversés.
- **Estimé** : la hauteur, connue pour 14 % des bâtiments seulement (sinon d'après la surface et la densité autour). La façade tournée vers la rue.
- **Inventé** (toujours pareil pour un même bâtiment) : matières, toits, fenêtres, volets, enseignes, clôtures, cultures. Les monuments n'ont pas leur silhouette propre.
- **Vélodrome de Roubaix** (`piste`) : relevés, le tracé et la largeur de la piste, la rue d'accès qui passe par son bord haut, la tribune et la ligne d'arrivée. Estimés : le relevé, 31° dans les virages (une seule source, [Rouleur](https://rouleur.cc/blogs/the-rouleur-journal/a-roubaix-romance-why-this-is-sports-greatest-stadium)) et 10° dans les lignes droites, la terrasse du public et son talus. Inventés : le dessin de la tribune, les lignes peintes, les panneaux.
- Seuls les bâtiments qu'on peut voir de la route sont gardés (420 m au plus) : 43 000 sur 100 000. Un mur qui toucherait la chaussée du jeu, large de 6 m, recule de 3 m au plus ; au-delà, le bâtiment est retiré.

## Format

Un objet JSON : `v` (1), `id`, `source`, `lat0`, `lon0`, `kx`, `kz` (mètres par degré ; plan local, x vers l'est, z vers le sud), puis les couches. Les suites de nombres sont écrites comme les tracés World Tour : entiers signés, cinq bits par caractère ; les coordonnées sont des écarts au point précédent, d'un bout à l'autre de la couche.

| Couche | Contenu |
|---|---|
| `lieux` | `[nom, x, z, x, z, x, z]` : entrée, milieu et sortie de chaque traversée |
| `bati.rects` | huit nombres : dx, dz (dm, centre), angle de la façade (1/1024 de tour), largeur, profondeur (dm), `sorte + 8 × (étages + 8 × mitoyens)`, hauteur × 2 (0 : inconnue), enseigne + 1 |
| `bati.blocs` | formes irrégulières : nombre de points, `sorte + 8 × étages`, hauteur × 2, puis les points (dm) |
| `sols` | nature, nombre d'anneaux, puis pour chacun son nombre de points et les points (demi-mètres) ; du plus petit au plus grand |
| `rues`, `rivieres` | largeur (dm ; impaire : chemin de terre), nombre de points, points (demi-mètres) |
| `lacs` | `[x, z, rayon]` |
| `arbres` | points (demi-mètres) |
| `relief` | carrés de `cote` m, un nœud tous les `pas` m : `cases` (indices des carrés), `alt` (demi-mètres) |
| `piste` | vélodrome où finit la course, s'il y en a un (en mètres) : `corde` (x, z… du bas de la piste, dans le sens de la course), `large`, `releve` (degrés : lignes droites, virages), `acces` (x, z de la rue, jusqu'au bord haut), `tribune` (centre, direction de la façade, largeur, profondeur, hauteur), `arrivee` |

Lecture : `Commun/js/monde/reel.js` (vélodrome : `anneau.js`). Essai dans la vue seule : `VirtualRide3DRealiste/monde/index.html?demo=pr-2026@20&at=8800` (`&reel=0` : le paysage tiré au sort, pour comparer).
