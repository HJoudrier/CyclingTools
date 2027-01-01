# Mémoire du projet

Relu par Claude au début de chaque session.

## Règles

- **Commentateurs de la Course 3D : jamais de commentaire sur une autre course que celle qui est disputée.** L'anecdote du maillot jaune, par exemple, ne se raconte que pendant le Tour de France. Une phrase liée à une course précise, même par allusion, porte son identifiant : `- [tdf] M …` (format : `VirtualRide3DRealiste/monde/commentaires/LISEZMOI.md`).
- **L'application existe en français et en anglais.** Le français est écrit dans le code ; tout texte visible passe par `trad` (`trad('Prêt')`, `` trad`Encore ${n} tours` ``) et sa traduction va dans `Commun/langues/en.js`. Une phrase des commentateurs change dans `commentaires/` **et** `commentaires/en/` ; une page de documentation, dans sa version `.html` **et** `.en.html`. `tests/langues.test.js` signale ce qui manque.

## Réenregistrer une phrase des commentateurs

Une phrase modifiée dans `VirtualRide3DRealiste/monde/commentaires/` n'a plus de voix : le jeu la passe et `npm test` échoue. Depuis `VirtualRide3DRealiste/monde` : `python3 tools/voix.py --projet <identifiant du projet Google Cloud>` (n'enregistre que ce qui manque ; moins d'un centime la phrase).

Voix anglaises : la même commande avec `--langue en` (dossier `sons/voix/en/`). Tant qu'aucune n'est enregistrée, les commentateurs anglais se taisent et `npm test` ne les réclame pas.

Le token Google dure environ une heure. S'il a expiré (401, `ACCESS_TOKEN_EXPIRED`), l'utilisateur en crée un dans Google Cloud Shell (`gcloud auth print-access-token`) et remplace celui de `aiplatform.googleapis.com` dans les réglages de l'environnement Claude (Network secrets), jamais dans la conversation ni dans le dépôt.
