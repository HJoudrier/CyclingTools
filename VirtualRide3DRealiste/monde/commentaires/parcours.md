# Le parcours

Ce que disent les commentateurs de la route qui arrive : montées, descentes, secteurs. Les nombres viennent du tracé ou des tableaux de lieux ; une annonce enchaîne plusieurs
phrases courtes (le lieu, la longueur, la pente, le dénivelé, le profil). Le format est expliqué dans [LISEZMOI.md](LISEZMOI.md).

## programme.montagne
- M Au programme, une journée de haute montagne.
  C Les grimpeurs ont coché cette date depuis longtemps.
- M C'est une étape de montagne qui attend les coureurs.
  C Il faudra compter ses forces. La route ne pardonnera rien.

## programme.vallonne
- M Un parcours vallonné attend les coureurs.
  C Ça monte, ça descend, on n'est jamais tranquille. Un terrain pour les attaquants.
- M Pas de grand col aujourd'hui, mais des bosses, beaucoup de bosses.
  C Pas de repos pour les jambes, et des pièges partout.

## programme.plat
- M Le parcours est plutôt plat.
  C Les sprinteurs se frottent les mains. Mais il faudra d'abord contrôler les échappées.
- M Peu de relief au menu.
  C Attention, plat ne veut pas dire facile. Le vent peut tout changer.

## programme.paves
- M Au menu du jour, des pavés, encore des pavés.
  C Une course à part. Il faut de la force, de l'adresse, et beaucoup de chance.
- M Une journée sur les pavés attend les coureurs.
  C On ne la gagne pas par hasard, mais on peut la perdre sur une crevaison.

## programme.chemins
- M Les chemins de terre sont au programme aujourd'hui.
  C De la poussière, des cailloux, et des coureurs qui finissent tout blancs. J'adore.

## programme.secteurs.{n} — n = 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 25 30
- M {n:Nombre} secteurs à franchir avant l'arrivée.

## programme.montees.{n} — n = 2 3 4 5 6 7 8 9 10 12 15 20 25 30
- M {n:Nombre} montées sont répertoriées sur le parcours.

## programme.denivele.{n} — n = 500 1000 1500 2000 2500 3000 3500 4000 4500 5000 5500
- C Au total, environ {n:m} de dénivelé positif.

## annonce.{n} — n = 10 5 3 2 1
- M Dans {n:km}, changement de décor.
- M Attention, dans {n:km}, il va se passer quelque chose.
- M Encore {n:km} avant le prochain rendez-vous.

## annonce.montee
- M Une montée se présente bientôt devant les coureurs.
- M La route va bientôt s'élever.
- M Une nouvelle ascension se profile.
- M Regardons ce qui attend les coureurs : une montée.

## annonce.paves
- M Un secteur pavé approche.
- M Les prochains pavés ne sont plus très loin.
- M On se rapproche d'un nouveau secteur pavé.

## annonce.chemin
- M Un secteur de chemin approche.
- M Le bitume va bientôt disparaître sous les roues.

## annonce.encore
- M On y revient ! Les coureurs connaissent déjà cet endroit.
- M Nouveau passage sur ces routes, déjà empruntées un peu plus tôt.
- C On repasse par ici. Et cette fois, les jambes sont plus lourdes.

## annonce.dernier
- C C'est la dernière difficulté de la journée. Après, il sera trop tard.
- C Après ça, plus une seule montée avant l'arrivée. Tout le monde le sait.
- C Dernière occasion de faire la différence en côte.

## annonce.arrivee
- C Et l'arrivée est jugée tout là-haut. Pas de descente pour se refaire.
- C L'arrivée est au sommet. Celui qui craque ici a tout perdu.

## annonce.cle
- C Voilà une zone stratégique. Il faut absolument y entrer dans les vingt premiers.
- C C'est ici que la course peut exploser. La bataille pour le placement a déjà commencé.
- C Tous les directeurs sportifs ont entouré cet endroit en rouge.
- R Ça frotte déjà à l'avant. Tout le monde veut aborder ce passage en tête.

## longueur.{n} — n = 300 350 400 450 500 550 600 650 700 750 800 900
- M {n:M} de montée.
- C {n:M} d'effort.

## longueur.{n} — n = 1000 1100 1200 1300 1400 1500 1600 1700 1800 1900 2000 2200 2400 2500 2700 3000 3300 3500 4000 4500 5000 6000 7000 8000 9000 10000 11000 12000 13000 14000 15000 16000 17000 18000 19000 20000 21000 22000 23000 24000 25000 26000
- M {n:Km} d'ascension.
- C {n:Km} de montée.

## pente.moyenne.{n} — n = 2 2.5 3 3.5 4 4.5 5 5.5 6 6.5 7 7.5 8 8.5 9 9.5 10 11 12 13
- M {n:Pct} de pente moyenne.
- C Une moyenne de {n:pct}.

## pente.max.{n} — n = 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 22 23 24 26
- M Et des passages à {n:pct} !
- C Avec, au plus raide, du {n:pct}.

## pente.km.{n} — n = 5 6 7 8 9 10 11 12 13 14 15
- M Le kilomètre le plus raide est à {n:pct}.
- C Avec un kilomètre à {n:pct}, le plus dur de la montée.

## denivele.{n} — n = 50 100 150 200 250 300 350 400 450 500 600 700 800 900 1000 1100 1200 1300 1400 1500 1600 1700
- M Dénivelé : {n:m}.
- C Au total, {n:m} à gravir.

## montee.reguliere
- C C'est une montée régulière. On trouve son rythme, et on n'en bouge plus.
- C La pente ne change presque pas. C'est le terrain des rouleurs qui savent grimper.
- C Une ascension sans à-coups. Idéale pour ceux qui montent au train.

## montee.irreguliere
- C C'est une montée très irrégulière. Impossible de trouver son rythme.
- C Un replat, une rampe, un replat, une rampe : c'est cassant au possible.
- C Les changements de pente sont permanents. Il faut sans cesse jouer du dérailleur.

## montee.finit.raide
- C Et le plus dur est à la fin. Il faut en garder sous la pédale.
- C Attention, la pente se redresse dans la dernière partie.
- C C'est en haut que ça fait mal. Ceux qui seront partis trop vite vont le regretter.

## montee.commence.raide
- C Le plus raide est tout de suite, au pied. Il faut être placé avant.
- C Ça commence très fort, puis la pente se calme un peu.
- C Dès les premiers mètres, ça pique. Mieux vaut avoir les jambes chaudes.

## montee.mur
- C C'est un mur, tout simplement. Quelques minutes d'effort, à fond du début à la fin.
- C Court, mais terriblement raide. Il faut passer en force.
- C Dans une rampe pareille, c'est chacun pour soi.

## montee.roulante
- C La pente est douce. On peut encore profiter de l'abri des autres.
- C Une montée roulante. Ça va grimper vite, et sans doute en paquet.

## montee.longue
- C C'est interminable. Il faut découper la montée en petits morceaux dans sa tête.
- C Une ascension de cette longueur, c'est presque une course dans la course.

## montee.pavee
- C Et tout ça sur des pavés ! Si on perd l'adhérence, il faut mettre pied à terre.
- C Une montée pavée. On reste assis, et on garde du poids sur la roue arrière.

## montee.mi
- M La tête de la course est à la moitié de cette ascension.
- R On est à mi-pente. Les visages commencent à se creuser.
- C La moitié est faite. C'est maintenant qu'on voit qui a bien géré son effort.

## apres.descente
- C Derrière, il faudra enchaîner tout de suite avec la descente.
- C Et une fois là-haut, pas de répit, la descente commence aussitôt.

## reste.{n} — n = 1 2 3 4 5 6 8 10 12 15 20 25 30 40 50 60 80 100
- M Du sommet, il restera {n:km} jusqu'à l'arrivée.

## descente.{n} — n = 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 20 22 25 28
- M Place à {n:km} de descente.
- R Voici la descente ! {n:Km} à tombeau ouvert.

## descente.technique
- C C'est une descente technique, avec beaucoup de virages. Il faut choisir ses trajectoires.
- C Attention, les lacets s'enchaînent. Une faute de freinage, et c'est le ravin.
- C Une descente pour les équilibristes. On peut y gagner beaucoup de temps, ou tout perdre.
- C Ça tourne sans arrêt. Les bons descendeurs vont se régaler.

## descente.rapide
- C C'est une descente rapide, presque sans virage. Le plus lourd sera le plus heureux.
- C De longues lignes droites. On va dépasser les quatre-vingts à l'heure.
- C Peu de freinages ici. On se met en boule, et on laisse filer.

## descente.raide
- C La pente est très forte. Les freins vont chauffer.
- C C'est raide, très raide. Il faut garder les mains sur les freins.

## secteur.longueur.{n} — n = 200 300 400 500 600 700 800 900 1000 1100 1200 1300 1400 1500 1600 1700 1800 1900 2000 2100 2200 2300 2400 2500 2700 3000 3300 3500 3700 4000 4400 4800 6400 8000 9300 11500 12000
- M {n:Long} de secteur.

## secteur.etoiles.1
- C Une seule étoile. On passe sans y penser, ou presque.

## secteur.etoiles.2
- C Deux étoiles. Ce n'est pas le plus méchant.
- C Classé deux étoiles. On peut souffler un peu.

## secteur.etoiles.3
- C Trois étoiles. Il faut déjà se méfier.
- C Un secteur à trois étoiles, dans la bonne moyenne. Ça secoue.

## secteur.etoiles.4
- C! Quatre étoiles ! Là, les pavés sont vraiment mauvais.
- C! Un secteur à quatre étoiles ! Les écarts vont se creuser.

## secteur.etoiles.5
- C! Cinq étoiles, la note maximale ! C'est ce qu'il y a de plus dur au monde !
- C! Cinq étoiles ! Des pavés disjoints, des trous, et aucune ligne pour se cacher !

## secteur.fin
- M Le secteur est terminé. On retrouve le bitume.
- R C'est la sortie du secteur. Tout le monde se retourne pour voir qui manque à l'appel.
- C Ouf, du bitume. On secoue les mains, et on regarde si les pneus ont tenu.

## secteur.final
- C C'est le dernier secteur. Après, il n'y aura plus que la force pure.

## lieu.phare.montee
- M Le grand rendez-vous du jour : {lieu}.
- M Un nom est sur toutes les lèvres : {lieu}.
- M Le moment que tout le monde attend : {lieu}.

## lieu.phare.secteur
- M Le passage le plus redouté du jour : {lieu}.
- M Un nom fait trembler tout le peloton : {lieu}.

## lieu.annonce.montee
- M Prochaine ascension : {lieu}.
- M Bientôt devant les coureurs : {lieu}.
- M On se rapproche d'un rendez-vous attendu : {lieu}.
- M Au programme, dans un instant : {lieu}.
- M Et la route mène maintenant vers une nouvelle montée : {lieu}.

## lieu.annonce.secteur
- M Prochain secteur : {lieu}.
- M Le secteur suivant approche : {lieu}.
- M Bientôt sous les roues des coureurs : {lieu}.

## lieu.pied.montee
- M! Voici {lieu} !
- M! On y est : {lieu} !
- M! {Lieu}, c'est maintenant !
- M! La montée commence : {lieu} !

## lieu.pied.secteur
- M! On y est : {lieu} !
- M! Voici {lieu} !
- M! {Lieu}, c'est parti !
