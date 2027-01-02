# Réglages graphiques détaillés

Demandé le 02/01/2027 : « on pourrait détailler dans les réglages de qualité les différents paramétrages possibles […] avec des presets si on clique sur mobile, moyen, élevé, ultra ». Conception approuvée le même jour (« Construire ces réglages »).

**Pourquoi** : un appareil comme la Xbox manque de mémoire plus que de puissance. Aucune des cinq qualités ne lui va ; il faut pouvoir monter la résolution sans alourdir les textures.

**Ce qu'on fait**
- Réglages, Affichage : sous « Qualité graphique », « Réglages graphiques détaillés » ouvre la liste, à la place des autres lignes. Groupes : image, textures, distances, densité, ombres, lumière, effets avancés. Chaque ligne dit ce qu'elle coûte surtout : mémoire, carte graphique ou processeur.
- Les cinq qualités sont des préréglages : en choisir une remet toutes les lignes à ses valeurs. Changer une ligne fait passer la qualité à « Personnalisée », à partir de la qualité en cours. Revenir à un préréglage garde la personnalisation : « Personnalisée » la reprend.
- Pendant la course : tout s'applique en un seul rechargement du monde, à « Valider et reprendre la course ».
- Un chargement mort avec des réglages personnels : ils sont mis de côté, et le monde repart avec un préréglage plus léger. Ils restent affichés ; changer une valeur ou choisir « Personnalisée » les reprend.
- Le rendu des préréglages ne change pas.
- Une ligne sans effet avec le moteur en cours est grisée et dit pourquoi : les effets avancés demandent le style Réaliste et au moins Moyenne (Haute pour les flous) ; le lissage ×2 à ×8 n'existe que dans le moteur léger.

**Approches**
1. *Un seul catalogue, lu par les menus et par le monde 3D* (retenue) : `Commun/js/jeu/graphismes.js` dit ce qui se règle, les choix et la valeur de chaque préréglage ; le monde prend, dans ses propres tables, les champs du palier demandé.
2. Des curseurs libres (mètres, pixels) : plus fin, mais chaque combinaison serait inédite et impossible à vérifier.
3. Changer de palier système par système en entier : simple, mais les lignes du moteur complet n'ont pas les champs du moteur léger.

**Limites** : lumière indirecte, ombres de contact et reflets sont un même calcul, donc une seule ligne. La résolution ne dépasse jamais celle de l'écran. Une adresse avec `q=` ignore les réglages détaillés (essais et captures).
