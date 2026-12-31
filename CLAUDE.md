# Mémoire du projet

Relu par Claude au début de chaque session.

## Règles

- **Commentateurs de la Course 3D : jamais de commentaire sur une autre course que celle qui est disputée.** L'anecdote du maillot jaune, par exemple, ne se raconte que pendant le Tour de France. Une phrase liée à une course précise, même par allusion, porte son identifiant : `- [tdf] M …` (format : `VirtualRide3DRealiste/monde/commentaires/LISEZMOI.md`).

## Réenregistrer une phrase des commentateurs

Une phrase modifiée dans `VirtualRide3DRealiste/monde/commentaires/` n'a plus de voix : le jeu la passe et `npm test` échoue. Depuis `VirtualRide3DRealiste/monde` : `python3 tools/voix.py --projet <identifiant du projet Google Cloud>` (n'enregistre que ce qui manque ; moins d'un centime la phrase).

Le token Google dure environ une heure. S'il a expiré (401, `ACCESS_TOKEN_EXPIRED`), l'utilisateur en crée un dans Google Cloud Shell (`gcloud auth print-access-token`) et remplace celui de `aiplatform.googleapis.com` dans les réglages de l'environnement Claude (Network secrets), jamais dans la conversation ni dans le dépôt.
