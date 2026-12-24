# Épreuves World Tour 2025 et 2026

Fabrique `Commun/donnees/world-tour/` : le calendrier des deux saisons (`index.js`) et un fichier par étape (tracé, côtes, sprints, secteurs, météo du jour), lus par `Commun/js/jeu/world-tour.js`.

```sh
D=/un/dossier/de/travail          # hors du dépôt : pages et fichiers GPX d'origine n'y entrent pas
python3 -I recolter.py $D         # fiches des courses et tracés (≈ 170 Mo)
python3 -I lire.py $D             # etapes.json : dates, villes, départs, côtes, secteurs
python3 altitudes.py $D           # tracés simplifiés, altitudes relues sur le relief public
python3 meteo.py $D               # météo du jour de course (≈ 25 min : service gratuit, quatre demandes à la fois)
python3 ecrire.py $D ../../../Commun/donnees/world-tour
```

Il faut Python 3 avec numpy et Pillow. Chaque étape reprend où elle s'était arrêtée ; `altitudes.py $D '^tdf-2025-16$' --refaire` n'en refait qu'une.

## Sources

| Donnée | Source |
|---|---|
| Calendrier, vainqueurs | Wikipédia, « 2025 » et « 2026 UCI World Tour » (CC BY-SA) |
| Dates, villes, côtes, sprints, secteurs, horaires et tracés | [cyclingstage.com](https://www.cyclingstage.com/) (GPX en libre téléchargement) |
| Altitudes | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (AWS) |
| Météo | [Open-Meteo, archives](https://open-meteo.com/en/docs/historical-weather-api) (CC BY 4.0) |

Les fichiers GPX d'origine ne sont pas recopiés : on en garde un tracé simplifié (3 à 8 m d'écart), les altitudes sont les nôtres. Celles d'origine ne servent qu'à contrôler et à repérer les tunnels et les ponts, où le relief n'est pas la route.

## Ce qui n'est pas exact

- **Sans tracé trouvé** : Émirats 2025 (sauf le contre-la-montre), Romandie 2026, Saint-Sébastien, Québec 2026, et les épreuves que la source ne suit pas (Cadel Evans, Bruges – La Panne, Francfort, Copenhague, Pologne, Hambourg, Bretagne Classic, Guangxi). Elles restent au calendrier, sans être jouables.
- **Montréal 2026** est fait de seize tours du circuit des Mondiaux, le même. **Le contre-la-montre des Émirats 2025** prend le tracé de 2026, le même.
- **Étapes raccourcies le jour même** : le tracé est celui qui était prévu ; la fiche le dit.
- **Heure de départ** : celle du tableau de marche quand il existe (une étape sur quatre), sinon calculée pour arriver vers 17 h.
- **Paris – Roubaix 2026** et **Strade Bianche 2026** : les secteurs de 2025 retrouvés sur le nouveau tracé ; ceux qui sont nouveaux manquent.
- **Côtes** : celles des organisateurs quand elles sont publiées avec leur catégorie, sinon les huit plus dures d'après le profil.
