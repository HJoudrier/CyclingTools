# L'éditeur de parcours et d'athlètes

Demandé le 28/12/2026. Choix de Hugo : le parcours se **trace sur la carte**. D'abord posé dans l'écran de jeu, puis sorti du jeu le même jour : « ça doit etre accessible depuis un éditeur extérieur dans le menu principal, pas depuis le menu du jeu en appuyant sur un bouton modifier ».

**Pourquoi** : pour ajouter un parcours ou un athlète, il fallait quitter le jeu, passer par Préparer et revenir.

**Ce qu'on fait**
- Accès : une page à part, **Éditeur**, cinquième porte de l'accueil et entrée du menu du site. Deux onglets (Parcours, Athlètes) ; la liste à gauche, l'aperçu et « Modifier », « Dupliquer », « Supprimer » à droite. « Modèles » : le jeu, le World Tour, la piste. Le jeu ne fait plus que choisir.
- Parcours : on touche la carte, la route suit les rues (vélo de route, peu de trafic, gravel) ou file droit, avec la vraie altitude. Points à déplacer, à insérer en touchant la route, à supprimer ; annuler, rétablir, fermer la boucle, inverser, chercher un lieu, ouvrir un GPX.
- Un parcours existant garde son tracé : seuls les tronçons autour du point déplacé sont recalculés. Sous la carte, un curseur sur le profil : départ ou arrivée ici, sprint, sommet de côte, secteur pavé ou de terre.
- Athlète : nom, photo, sexe, âge, taille, poids, puis un profil et un niveau ; la toile d'araignée bouge en direct. Seuil, réserve (W′) et puissance maximale se règlent aussi à la main.
- Étape World Tour, parcours du jeu, coureur professionnel : on modifie une copie, l'original reste.
- Tout va dans la bibliothèque commune : Préparer, le compteur et Dropbox le retrouvent.

**Approches écartées** : construire par morceaux (plat, montée, lacets : lieu inventé) ; renvoyer vers les pages de Préparer (faites pour la souris, et pour le calcul d'une stratégie) ; un lien vers l'éditeur dans l'écran de jeu (ce que la demande écarte).

**Découpage** : `Editeur/editeur.js` (la page), `Editeur/editeur-trace.js` (le tracé, sans DOM), `Editeur/editeur-carte.js` (page d'un parcours), `Commun/js/engine/forge.js` (profil + niveau → puissances, sans DOM), `Editeur/editeur-athlete.js` (pages posées par-dessus, enregistrement, page d'un athlète), `lib-cache.js` (`put`, `remove`, `freeName`), `Editeur/editeur.css`, `Commun/css/pieces.css` (ce que le jeu et l'éditeur ont en commun).
