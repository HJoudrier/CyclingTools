# Épreuves World Tour 2025 et 2026

Fabrique `Commun/donnees/world-tour/` : le calendrier des deux saisons (`index.js`) et un fichier par étape (tracé, côtes, sprints, secteurs, météo du jour), lus par `Commun/js/jeu/world-tour.js`.

```sh
D=/un/dossier/de/travail          # hors du dépôt : pages et fichiers GPX d'origine n'y entrent pas
python3 -I recolter.py $D         # fiches des courses et tracés (≈ 170 Mo)
python3 -I lire.py $D             # etapes.json : dates, villes, départs, côtes, secteurs
python3 altitudes.py $D           # tracés simplifiés, altitudes relues sur le relief public
python3 meteo.py $D               # météo du jour de course (≈ 25 min : service gratuit, quatre demandes à la fois)
python3 ecrire.py $D ../../../Commun/donnees/world-tour
PYTHONDONTWRITEBYTECODE=1 python3 passages.py $D ../../../Commun/donnees/world-tour   # sprints, côtes, points et primes
node reperes.js                   # les mêmes sprints et côtes dans index.js (champ q), pour les cartes de l'écran de jeu
```

## Épreuves féminines

Un calendrier à part (`femmes.js`) et des fichiers d'étape à elles ; rien ne change chez les hommes. Identifiant : celui de la course des hommes suivi de « f » (`tdff-2026-7`), pour que les anecdotes d'une course ne se racontent pas dans l'autre.

```sh
D=/un/autre/dossier               # pas celui des hommes
python3 -I femmes.py $D           # fiches, tracés et etapes.json
python3 altitudes.py $D && python3 meteo.py $D
python3 femmes.py $D ../../../Commun/donnees/world-tour          # femmes.js et un fichier par étape
python3 passages.py $D ../../../Commun/donnees/world-tour femmes # Tour de France Femmes : vraies côtes, vrais sprints
node reperes.js
```

- **Jouables** : Tour de France Femmes et Giro 2025 et 2026, Vuelta 2025, Strade Bianche, Tour des Flandres, Paris – Roubaix, Amstel, Flèche et Liège 2025 et 2026, Gand – Wevelgem 2025. **Sans tracé trouvé** : toutes les autres, dont Milan – San Remo et la Vuelta 2026.
- **Annulées en 2026**, donc absentes : Romandie et Guangxi.
- **Côtes et sprints réels** : Tour de France Femmes seulement (fiches de Wikipédia en français). Giro et Vuelta : placés par le jeu, qui le dit.
- **Secteurs** : ceux de la fiche ; sinon ceux de 2025 et de la course des hommes, sur les mêmes routes, retrouvés sur le tracé. Paris – Roubaix 2026 : trois nouveaux secteurs avant Hornaing peuvent manquer.
- **Giro 2025** : distances des tracés ; Wikipédia en donne d'autres, jusqu'à 13 km d'écart.

## Conseils

Il faut Python 3 avec numpy et Pillow. Chaque étape reprend où elle s'était arrêtée ; `altitudes.py $D '^tdf-2025-16$' --refaire` n'en refait qu'une. `passages.py` complète les fichiers d'étape sur place : il se relance seul, sans les tracés d'origine. Il écrit ce qui lui paraît douteux (pente loin de celle annoncée) et le bilan par course. Relancer `reperes.js` après chaque `ecrire.py` ou `passages.py` : un test vérifie que les cartes et les étapes disent la même chose.

## Sources

| Donnée | Source |
|---|---|
| Calendrier, vainqueurs | Wikipédia, « 2025 » et « 2026 UCI World Tour » (CC BY-SA) |
| Sprints et côtes du Tour, du Giro et de la Vuelta 2025 | fiches d'étape de Wikipédia en français (CC BY-SA) |
| Autres sprints et côtes | profils et horaires officiels publiés par cyclingstage.com, et lavuelta.es ; relevés à la main dans `releves.py` |
| Points et primes | règlements et presse, course par course : `BAREMES` dans `releves.py` |
| Dates, villes, secteurs, horaires et tracés | [cyclingstage.com](https://www.cyclingstage.com/) (GPX en libre téléchargement) |
| Altitudes | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (AWS) |
| Météo | [Open-Meteo, archives](https://open-meteo.com/en/docs/historical-weather-api) (CC BY 4.0) |

Les fichiers GPX d'origine ne sont pas recopiés : on en garde un tracé simplifié (3 à 8 m d'écart), les altitudes sont les nôtres. Celles d'origine ne servent qu'à contrôler et à repérer les tunnels et les ponts, où le relief n'est pas la route.

## Ce qui n'est pas exact

- **Sans tracé trouvé** : Émirats 2025 (sauf le contre-la-montre), Romandie 2026, Saint-Sébastien, Québec 2026, et les épreuves que la source ne suit pas (Cadel Evans, Bruges – La Panne, Francfort, Copenhague, Pologne, Hambourg, Bretagne Classic, Guangxi). Elles restent au calendrier, sans être jouables.
- **Montréal 2026** est fait de seize tours du circuit des Mondiaux, le même. **Le contre-la-montre des Émirats 2025** prend le tracé de 2026, le même.
- **Étapes raccourcies le jour même** : le tracé est celui qui était prévu ; la fiche le dit.
- **Heure de départ** : celle du tableau de marche quand il existe (une étape sur quatre), sinon calculée pour arriver vers 17 h.
- **Paris – Roubaix 2026** et **Strade Bianche 2026** : les secteurs de 2025 retrouvés sur le nouveau tracé ; ceux qui sont nouveaux manquent. Le dernier secteur de Paris – Roubaix (espace Charles-Crupelandt) est placé d'après OpenStreetMap, la fiche le mettant sur le vélodrome (`CRUPELANDT`, `ecrire.py`).
- **Sprints et côtes** : ceux de la vraie course, ramenés sur notre tracé (son sommet le plus proche du kilomètre annoncé, puisque les longueurs diffèrent un peu). Trois étapes seulement ont une position estimée, et le jeu le dit : Giro 2025, 21ᵉ (sprint et côtes) ; Giro 2026, 4ᵉ (Cozzo Tunno) ; Tour Down Under 2025, 6ᵉ (côte et sprints). Dauphiné 2026, 2ᵉ : deux côtes manquent, le tracé n'y passe pas.
- **Points** : ceux de la course pour le Tour, le Giro, la Vuelta et Paris – Nice. Ailleurs, le barème du jeu.
- **Primes** : complètes pour le Tour 2025 et 2026, la Vuelta 2025 et Paris – Nice 2025 ; l'arrivée seule pour Paris – Nice 2026 et le Dauphiné 2025 ; l'arrivée et le Red Bull KM pour le Giro 2025 ; les côtes seules pour la Vuelta 2026 (liste publiée en 2026, qui cite le règlement de 2025). Un montant introuvable n'est jamais affiché.
- **Lignes à part** (Red Bull KM, Sprint Chicco d'Oro, Sprint Flandrien) : montrées, sans points pour le maillot vert.
- **Classiques d'un jour** : ni sprint ni côte classée, comme dans la réalité.
