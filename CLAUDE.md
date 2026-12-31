# Mémoire du projet

Relu par Claude au début de chaque session. Retirer un point « à faire » une fois réglé.

## Règles

- **Commentateurs de la Course 3D : jamais de commentaire sur une autre course que celle qui est disputée.** L'anecdote du maillot jaune, par exemple, ne se raconte que pendant le Tour de France. Une phrase liée à une course précise, même par allusion, porte son identifiant : `- [tdf] M …` (format : `VirtualRide3DRealiste/monde/commentaires/LISEZMOI.md`).

## À faire

### Réenregistrer la phrase du maillot rose

- **Où** : `VirtualRide3DRealiste/monde/commentaires/course.md`, section `calme.savoir`, échange `[giro]` « En Italie, le maillot de leader est rose. »
- **Problème** : la consultante répond « Pour la même raison : c'est la couleur du journal qui a créé la course. » « La même raison » renvoie au maillot jaune, qui ne se raconte plus pendant le Giro.
- **Texte proposé** : `C Parce que c'est la couleur du journal qui a créé la course.`
- **Ce qui bloque** : une phrase modifiée doit être réenregistrée (sinon le jeu la passe et `npm test` échoue). Le token Google de l'environnement a expiré (401, `ACCESS_TOKEN_EXPIRED`, le 31 décembre 2026) et l'identifiant du projet Google Cloud n'est pas connu. Ne pas changer le texte avant d'avoir les deux.
- **Pour le faire** :
  1. L'utilisateur crée un token dans Google Cloud Shell (`gcloud auth print-access-token`, valable une heure environ) et remplace celui de `aiplatform.googleapis.com` dans les réglages de l'environnement Claude (Network secrets). Le token ne va ni dans la conversation, ni dans le dépôt.
  2. Il donne l'identifiant du projet (`gcloud config get-value project`).
  3. Changer la phrase, puis, depuis `VirtualRide3DRealiste/monde` : `python3 tools/voix.py --projet <identifiant>` (n'enregistre que ce qui manque, retire l'ancien fichier ; il faut `ffmpeg` et `numpy` ; moins d'un centime).
  4. `npm test`, puis supprimer ce point.
