# Textes des commentateurs

Tout ce que disent les commentateurs de la Course 3D est ici, et le jeu lit ces fichiers directement.

La version anglaise est dans [`en/`](en/README.md) : mêmes fichiers, mêmes sections, mêmes voix, même nombre de phrases. **Une phrase ajoutée, retirée ou changée ici l'est aussi là-bas** (`npm test` compare les deux langues).

| Fichier | Contenu |
|---|---|
| [`course.md`](course.md) | la course : attaques, écarts, sprints, météo, chutes, arrivée et film de l'arrivée, animaux, moments calmes |
| [`piste.md`](piste.md) | le vélodrome : règles, cloches, sprints, éliminations, victoires et pays |
| [`parcours.md`](parcours.md) | la route qui vient : programme du jour, annonces, longueurs, pentes, profils, descentes |
| [`lieux-paves-et-monts.md`](lieux-paves-et-monts.md) | Paris – Roubaix, Tour des Flandres et courses flandriennes, Strade Bianche |
| [`lieux-classiques.md`](lieux-classiques.md) | côtes des autres classiques |
| [`lieux-grands-tours.md`](lieux-grands-tours.md) | cols et côtes du Tour, du Giro et de la Vuelta |
| [`lieux-courses-par-etapes.md`](lieux-courses-par-etapes.md) | cols et côtes des courses par étapes d'une semaine |
| [`lieux-recits.md`](lieux-recits.md) | ce que l'on raconte des lieux célèbres |
| [`culture/`](culture/) | ce que raconte le savant des villes et des régions traversées (un fichier par région) |
| [`feminin.md`](feminin.md) | les répliques à dire autrement quand ce sont des femmes qui courent |
| [`coureurs.md`](coureurs.md) | les coureurs du World Tour par leur nom : à l'avant, vainqueurs, et une histoire sur chacun |
| [`entrainement.md`](entrainement.md) | les encouragements pendant une séance d'entraînement, par deux autres voix (quand elles parlent : `Commun/js/jeu/coach-voix.js`) |

Dans `course.md`, l'écart entre l'échappée et le peloton a ses propres situations :
- `ecart.plus`, `ecart.moins`, `ecart.stable` : l'écart monte, baisse, ne bouge plus ; `ecart.chasse` : l'écart d'un groupe intercalé ;
- `ecart.mot.13` : une remarque sur cet écart précis. Elle doit rester vraie qu'il monte ou qu'il baisse, et à tout moment de la course ;
- `ecart.zone.fin.13` : ce que vaut un écart de 13 secondes au plus (`loin` : plus de 50 km à parcourir ; `milieu` : de 50 à 10 ; `fin` : moins de 10). Avec `.groupe` à la fin : seulement s'ils sont plusieurs devant.

## Écrire une réplique

```
## attaque.loin
- C Une réplique : un échange possible.
- M! Première réplique d'un autre échange.
  C La suite du même échange, sur une ligne décalée de deux espaces.
```

- Le titre `##` dit quand la phrase sert. Le jeu choisit un des échanges de la section, celui qui a été entendu il y a le plus longtemps : **en ajouter suffit pour varier**.
- `M` le meneur, `C` la consultante, `R` le reporter à moto (au centre de la piste, au vélodrome), `S` le savant (seulement dans `culture/`). Un `!` après la lettre : ton de l'action, débit plus rapide.
- Une phrase finit par un point, et ses nombres sont écrits en toutes lettres. Pas de nom de coureur, sauf dans `coureurs.md` : les phrases sont enregistrées d'avance.

## Réservée à une course

Une anecdote sur une course précise (son histoire, ses maillots, ses vainqueurs) ne se raconte que pendant cette course. Son identifiant se met entre crochets devant l'échange ; il peut y en avoir plusieurs, séparés par une espace :

```
- [tdf] M Pourquoi un maillot jaune ? Parce que le journal qui organisait le Tour était imprimé sur du papier jaune.
```

Les identifiants sont ceux du calendrier (`Commun/donnees/world-tour/index.js`) : `tdf` Tour de France, `giro` Tour d'Italie, `vuelta` Tour d'Espagne, `pr` Paris – Roubaix, `rvv` Tour des Flandres, `lbl` Liège – Bastogne – Liège, `msr` Milan – San Remo, `lomb` Tour de Lombardie… Sur un autre parcours, un fichier GPX par exemple, ces échanges ne se disent jamais. La marque ne change pas la voix : rien à réenregistrer.

## Au féminin

Dans une course de femmes, une réplique qui parle « des coureurs » est remplacée par celle de `feminin.md`. Chaque paire donne la phrase d'origine, **mot pour mot**, puis sa version au féminin sur une ligne décalée :

```
- M! Le drapeau s'abaisse, c'est parti ! Les coureurs s'élancent !
  M! Le drapeau s'abaisse, c'est parti ! Les coureuses s'élancent !
```

Une phrase sans paire est la même pour tous. `npm test` signale celles qui parlent encore des coureurs au masculin.

## Phrases à nombres

`## longueur.{n} — n = 1000 1500 2000` crée une section par valeur. Dans la phrase : `{n:nombre}` (douze), `{n:km}` (deux kilomètres et demi), `{n:m}` (six cents mètres), `{n:long}` (un kilomètre trois cents), `{n:pct}` (sept virgule cinq pour cent), `{n:duree}` (une minute trente). Avec une majuscule (`{n:Km}`), la phrase commence par ce nombre. Le jeu prend la valeur la plus proche du vrai chiffre, et se tait si aucune ne l'est assez.

## Ajouter un lieu

Une ligne dans un des tableaux `lieux-*.md` :

- **Lieu** : le nom avec son article, comme on le dit (« le col d'Aspin »).
- **Genre** : `montée`, `montée pavée`, `pavés` ou `chemin`.
- **Pente maximale**, **étoiles** : vides si elles ne sont pas connues ; elles ne sont alors pas annoncées.
- **Pied** et **sommet ou sortie** : latitude et longitude. Le lieu est reconnu sur n'importe quel parcours qui passe par les deux points, dans cet ordre.

Pour le raconter, ajouter une section `## <nom du lieu>` dans `lieux-recits.md`.

Noms, longueurs, pentes et étoiles viennent des fiches d'étape de [cyclingstage.com](https://www.cyclingstage.com) (saisons 2025 et 2026) ; les coordonnées, des tracés du jeu. Quelques pentes maximales de monts célèbres sont des valeurs couramment citées, ajoutées à la main.

## Ajouter une histoire du savant

Dans un fichier de `culture/` :

```
## Roquemaure
> 44.0525 4.7792 · 3 km · [source](https://fr.wikipedia.org/wiki/Roquemaure_%28Gard%29)

- S Roquemaure. En mille huit cent soixante-six, un minuscule insecte…
```

- La ligne `>` donne la latitude et la longitude, puis le rayon où l'histoire peut être dite (3 km s'il manque ; au-delà de 8 km, c'est une région, racontée quand aucun lieu n'est proche), puis `grave ·` pour un drame (ton sobre, pas de plaisanterie autour), puis les sources.
- Une histoire tient en une seule réplique `S` de dix à vingt-cinq secondes, avec un fait fort, vérifié dans la source citée. Une légende est dite comme telle.
- Elle vaut pour toutes les courses et toutes les saisons : ni coureurs, ni peloton, ni étape, ni « cette année ». Pas de « regardez » : le décor du jeu ne montre pas toujours le lieu.
- Le savant ne parle que si la course est calme, jamais dans les dix derniers kilomètres, et s'il a le temps de finir avant de quitter le lieu.

Depuis `monde/` : `node tools/culture.mjs --etape tdf-2025-16` liste ce qu'il y a le long d'un parcours, `--article "Titre"` donne un texte à lire, `--verifier` contrôle que les nombres dits sont dans la source, et sans option l'index des fichiers est refait (à lancer après chaque ajout).

## Ajouter un coureur

Dans `coureurs.md`, ses quatre sections (`## Nom`, `.tete`, `.avec`, `.victoire`), avec son nom écrit comme dans `Commun/js/engine/pros.js`. Jusqu'à trois coureurs à l'avant, chacun est nommé ; au-delà, les deux plus connus, c'est-à-dire ceux qui ont le plus d'histoires. L'histoire se raconte dans un moment calme, une fois par course. Un coureur créé ou renommé par le joueur reste anonyme.

## Après un changement

Une phrase nouvelle ou modifiée n'a pas encore de voix : le jeu la passe. Pour l'enregistrer (et retirer les enregistrements devenus inutiles) :

```bash
python3 tools/voix.py --projet <projet Google Cloud>
python3 tools/voix.py --projet <projet Google Cloud> --langue en   # les voix anglaises
```

Les voix sont faites par Gemini, un service payant de Google (moins d'un centime pour une réplique) ; le mode d'emploi est en tête de `tools/voix.py`. Une situation nouvelle (`## …`) peut y recevoir son ton, dans `TONS`. La voix avale parfois un mot ou dit la phrase deux fois : `tools/ecouter.py` retranscrit les enregistrements et montre ceux qui ne correspondent pas au texte.

`npm test` vérifie que chaque phrase a son enregistrement, en français et en anglais. `sons/voix/langues.json`, tenu à jour par `tools/voix.py`, dit quelles langues ont des voix ; dans une langue qui n'en a pas, les commentateurs se taisent.
