# Une seule page pour tracer les parcours, avec largeurs, revêtements et météo par défaut

Demandé le 28 décembre 2026 : « Pour l'éditeur du parcours, je veux qu'il utilise les mêmes outils que ceux du créateur de parcours dans Préparer/Parcours. D'ailleurs ça va devenir la même page. Il faut aussi pouvoir modifier les revêtements/largeurs de routes, introduire une météo par défaut. »

## Pourquoi

L'Éditeur avait sa propre page de tracé, plus simple, à côté de celle de Préparer. Deux pages pour le même geste, et ni largeur ni météo dans celle de l'Éditeur.

## Ce qu'on fait

- `PaceYourRide/parcours.html` est la seule page. Depuis l'Éditeur, son adresse porte `?editeur=<id>` : `boot.js` charge l'application `trace`, dont l'état est un brouillon à part. `route-draft.js` l'écrit, l'enregistre dans la bibliothèque et garde la sortie.
- Ce que l'ancienne page faisait mieux passe dans la page commune : route existante gardée au mètre, éléments posés qui suivent la route, annulation de tout, zone à garder, position, clavier.
- Route : une largeur partout ; des portions de revêtement, de largeur seule, ou d'un revêtement sur tout le parcours (sous les autres portions).
- Météo par défaut : température, pluie et vent partout, six temps tout prêts, puis des portions. Elle appartient au parcours. Dans Jouer : « Météo du parcours » ou « Météo du jeu ».
- Des prévisions récupérées pour une date ne sont pas une météo par défaut ; le relevé du jour d'une course en est une.

## Approches écartées

- Ajouter largeurs et météo à la page de l'Éditeur : deux pages à tenir à jour, contraire à la demande.
- Ouvrir le parcours dans le projet en cours : modifier un parcours de la bibliothèque aurait remplacé celui qu'on prépare.
- Afficher la page dans un cadre de l'Éditeur : deux barres, deux défilements, et la carte à l'étroit sur téléphone.

## Découpage

1. `engine/trace.js`, `route-model.js` : la route et ce qui est posé dessus.
2. `weather.js`, `library.js`, `store.js`, `game-setup.js` : la météo du parcours.
3. `route-draft.js`, `boot.js`, `app.js`, `parcours.html`, `tab-route.js`, `tab-weather.js` : la page.
4. Éditeur, Jouer, tests, documentation.
