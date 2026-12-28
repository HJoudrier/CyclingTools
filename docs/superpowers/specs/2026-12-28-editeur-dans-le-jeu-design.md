# Créer et modifier parcours et athlètes dans le jeu

Demandé le 28/12/2026. Choix de Hugo : le parcours se **trace sur la carte**.

**Pourquoi** : pour ajouter un parcours ou un athlète, il fallait quitter le jeu, passer par Préparer et revenir.

**Ce qu'on fait**
- Accès : une carte « Nouveau » en tête de « Mes parcours » et des coureurs ; « Modifier », « Dupliquer », « Supprimer » sur l'élément choisi. Ce qui est enregistré est choisi aussitôt.
- Parcours : on touche la carte, la route suit les rues (vélo de route, peu de trafic, gravel) ou file droit, avec la vraie altitude. Points à déplacer, à insérer en touchant la route, à supprimer ; annuler, rétablir, fermer la boucle, inverser, chercher un lieu, ouvrir un GPX.
- Un parcours existant garde son tracé : seuls les tronçons autour du point déplacé sont recalculés. Sous la carte, un curseur sur le profil : départ ou arrivée ici, sprint, sommet de côte, secteur pavé ou de terre.
- Athlète : nom, photo, sexe, âge, taille, poids, puis un profil et un niveau ; la toile d'araignée bouge en direct. Seuil, réserve (W′) et puissance maximale se règlent aussi à la main.
- Étape World Tour, parcours du jeu, coureur professionnel : on modifie une copie, l'original reste.
- Tout va dans la bibliothèque commune : Préparer, le compteur et Dropbox le retrouvent.

**Approches écartées** : construire par morceaux (plat, montée, lacets : lieu inventé) ; ouvrir la page de Préparer dans le jeu (faite pour la souris, elle perdrait le plein écran et demande tout le moteur de calcul).

**Découpage** : `Jouer/jouer-trace.js` (le tracé, sans DOM), `Jouer/jouer-carte.js` (éditeur de parcours), `Commun/js/engine/forge.js` (profil + niveau → puissances, sans DOM), `Jouer/jouer-editeur.js` (pages, manette, éditeur d'athlète), `lib-cache.js` (`put`, `remove`, `freeName`), `Jouer/editeur.css`.
