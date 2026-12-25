# Virages : des vélos qui se penchent et des pneus qui accrochent

Validé par Hugo le 25/12/2026.

**Pourquoi** : que les coureurs tournent vraiment, comme sur une route, au lieu de coulisser le long d'une ligne ; qu'on puisse glisser et tomber dans un virage mouillé ; que plus aucun vélo n'avance en travers.

**Ce qu'on fait**
- Chaque vélo a une position, un cap et une inclinaison. Il avance dans l'axe de ses roues ; le rayon du virage dépend de la vitesse et de l'inclinaison. À l'arrêt, il ne se décale pas.
- Adhérence selon le revêtement, l'eau, le gel et le pneu, partagée entre tourner et freiner. Au-delà, le vélo élargit ; s'il insiste, il glisse et tombe, et la chute se voit.
- Tous les coureurs : la tactique choisit où aller, puis le coureur y va en pilotant (entrée large, corde, sortie). Les virtuels gardent une marge, avec parfois une erreur.
- Manuel : la direction penche le vélo ; lâchée, le vélo file tout droit. Aide réglable (aucune, légère, complète), activée par défaut sur téléphone.
- Chutes en virage : toujours possibles en manuel ; en automatique et pour les virtuels, avec l'option « Incidents » ; jamais pendant une séance d'entraînement.
- Vues Animé et Réaliste. Le sens inversé du vélo qui se décale (Réaliste) est corrigé en premier.

**Ce qu'on ne fait pas** : pas de changement du Plan (l'allure optimale garde ses réglages de virage) ; les défis et les courses en direct déjà créés gardent leurs anciennes règles ; ni la carte 2D vue de dessus, ni la version Unity, ni le mode libre de l'univers Animé ne sont refaits.

**Approches**
- Corriger seulement l'affichage : écarté, les coureurs restent sur des rails.
- Moteur physique complet (forces à chaque roue, équilibre) : écarté, coûteux pour 90 coureurs à ×50 et difficile à piloter.
- Vélo à une trace, incliné, avec un budget d'adhérence : retenu ; il donne les vraies trajectoires et reste calculable pour tous.

**Valeurs** : ordres de grandeur, pas des mesures. Asphalte sec 0,8, mouillé −30 %. Repères publiés : 0,7 sur sec dans les manuels et 0,5 à 0,7 sur mouillé (NBSIR 77-1416), l'eau enlève 20 à 30 % au caoutchouc (Persson et coll.), les cyclistes ordinaires tournent entre 0,17 et 0,3 g (Cyclists Choice of Speed…, J.S. Held). Les autres revêtements et les pneus sont estimés autour de ces repères.
