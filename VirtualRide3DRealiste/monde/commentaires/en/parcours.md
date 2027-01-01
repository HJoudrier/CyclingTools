# The course

What the commentators say about the road ahead: climbs, descents, sectors. The numbers come from the route or from the tables of places; one announcement strings together several
short sentences (the place, the length, the gradient, the elevation gain, the profile). The format is explained in [README.md](README.md).

## programme.montagne
- M On the menu, a day in the high mountains.
  C The climbers circled this date a long time ago.
- M It's a mountain stage waiting for the riders.
  C You'll have to ration your strength. This road will forgive nothing.

## programme.vallonne
- M A hilly route is waiting for the riders.
  C Up and down, and never a quiet moment. This is terrain for attackers.
- M No big passes today, but hills, lots of hills.
  C No rest for the legs, and traps everywhere.

## programme.plat
- M The route is fairly flat.
  C The sprinters are rubbing their hands. But first, the breakaways have to be kept in check.
- M Not many hills on the menu.
  C Careful, flat doesn't mean easy. The wind can change everything.

## programme.paves
- M On today's menu, cobbles, and more cobbles.
  C A race like no other. It takes strength, skill, and a lot of luck.
- M A day on the cobbles is waiting for the riders.
  C You don't win it by accident, but you can lose it to a puncture.

## programme.chemins
- M Dirt roads are on the programme today.
  C Dust, stones, and riders who finish completely white. I love it.

## programme.secteurs.{n} — n = 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 25 30
- M {n:Nombre} sectors to get through before the finish.

## programme.montees.{n} — n = 2 3 4 5 6 7 8 9 10 12 15 20 25 30
- M {n:Nombre} climbs are listed along the route.

## programme.denivele.{n} — n = 500 1000 1500 2000 2500 3000 3500 4000 4500 5000 5500
- C In total, around {n:m} of climbing.

## annonce.{n} — n = 10 5 3 2 1
- M In {n:km}, the scenery changes.
- M Watch out, in {n:km}, something is going to happen.
- M Just {n:km} now to the next big moment.

## annonce.montee
- M There's a climb coming up soon for the riders.
- M The road is about to go uphill.
- M Another climb is coming into view.
- M Let's see what's waiting for the riders: a climb.

## annonce.paves
- M A cobbled sector is approaching.
- M The next cobbles aren't far away now.
- M We're getting close to another cobbled sector.

## annonce.chemin
- M A dirt road sector is approaching.
- M The tarmac is about to disappear from under the wheels.

## annonce.encore
- M Here we are again! The riders already know this place.
- M Back onto these roads, already ridden a little earlier.
- C We're coming through here again. And this time, the legs are heavier.

## annonce.dernier
- C This is the last difficulty of the day. After this, it'll be too late.
- C After this, there's not a single climb before the finish. Everybody knows it.
- C The last chance to make a difference on a climb.

## annonce.arrivee
- C And the finish is right at the top. No descent to make up for it.
- C The finish is at the summit. Crack here, and you've lost everything.

## annonce.cle
- C This is a strategic zone. You absolutely have to enter it in the first twenty.
- C This is where the race can blow apart. The battle for position has already started.
- C Every team director has circled this place in red.
- R They're already jostling at the front. Everybody wants to hit this section first.

## longueur.{n} — n = 300 350 400 450 500 550 600 650 700 750 800 900
- M {n:M} uphill.
- C {n:M} of effort.

## longueur.{n} — n = 1000 1100 1200 1300 1400 1500 1600 1700 1800 1900 2000 2200 2400 2500 2700 3000 3300 3500 4000 4500 5000 6000 7000 8000 9000 10000 11000 12000 13000 14000 15000 16000 17000 18000 19000 20000 21000 22000 23000 24000 25000 26000
- M The climb is {n:km} long.
- C {n:Km} uphill.

## pente.moyenne.{n} — n = 2 2.5 3 3.5 4 4.5 5 5.5 6 6.5 7 7.5 8 8.5 9 9.5 10 11 12 13
- M An average gradient of {n:pct}.
- C It averages {n:pct}.

## pente.max.{n} — n = 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 22 23 24 26
- M And there are ramps of {n:pct}!
- C With a maximum of {n:pct} at the steepest point.

## pente.km.{n} — n = 5 6 7 8 9 10 11 12 13 14 15
- M The steepest kilometre is at {n:pct}.
- C With one kilometre at {n:pct}, the hardest part of the climb.

## denivele.{n} — n = 50 100 150 200 250 300 350 400 450 500 600 700 800 900 1000 1100 1200 1300 1400 1500 1600 1700
- M Height gain: {n:m}.
- C In total, {n:m} to climb.

## montee.reguliere
- C It's a steady climb. You find your rhythm, and you stay there.
- C The gradient hardly changes. This is ground for strong riders who can climb.
- C A climb with no surprises. Ideal for those who like to ride at a steady tempo.

## montee.irreguliere
- C It's a very uneven climb. Impossible to find your rhythm.
- C Flat, ramp, flat, ramp: it couldn't be more disruptive.
- C The gradient changes all the time. You never stop working the gears.

## montee.finit.raide
- C And the hardest part is at the end. You have to keep something in reserve.
- C Watch out, the slope kicks up in the last part.
- C It's at the top that it hurts. Anyone who starts too fast is going to regret it.

## montee.commence.raide
- C The steepest part comes right away, at the bottom. You have to be in position beforehand.
- C It starts very hard, then the slope calms down a little.
- C It bites from the very first metres. Better have warm legs.

## montee.mur
- C It's a wall, plain and simple. A few minutes of effort, flat out from bottom to top.
- C Short, but terribly steep. You have to force your way over.
- C On a ramp like that, it's every rider for themselves.

## montee.roulante
- C The gradient is gentle. You can still benefit from the others' shelter.
- C It's a fast climb. They'll go up quickly, and probably all together.

## montee.longue
- C It goes on forever. You have to cut the climb into little pieces in your head.
- C A climb this long is almost a race within the race.

## montee.pavee
- C And all of that on cobbles! Lose your grip, and you have to put a foot down.
- C A cobbled climb. You stay seated, and you keep the weight on the back wheel.

## montee.mi
- M The head of the race is halfway up this climb.
- R We're halfway up. The faces are starting to look hollow.
- C Half of it is done. Now we'll see who has paced it well.

## apres.descente
- C After that, they'll have to go straight into the descent.
- C And once they're up there, no respite: the descent starts right away.

## reste.{n} — n = 1 2 3 4 5 6 8 10 12 15 20 25 30 40 50 60 80 100
- M From the summit, it will be {n:km} to the finish.

## descente.{n} — n = 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 20 22 25 28
- M Time for {n:km} of descending.
- R Here's the descent! {n:Km} at breakneck speed.

## descente.technique
- C It's a technical descent, with a lot of corners. You have to choose your lines.
- C Careful, the hairpins come one after another. One braking mistake, and it's the ravine.
- C A descent for tightrope walkers. You can gain a lot of time here, or lose everything.
- C It never stops turning. The good descenders are going to love this.

## descente.rapide
- C It's a fast descent, with hardly any corners. The heaviest will be the happiest.
- C Long straights. They'll be going over eighty kilometres an hour.
- C Not much braking here. Curl up small, and let it run.

## descente.raide
- C The slope is very steep. The brakes are going to get hot.
- C It's steep, very steep. Keep your hands on the brakes.

## secteur.longueur.{n} — n = 200 300 400 500 600 700 800 900 1000 1100 1200 1300 1400 1500 1600 1700 1800 1900 2000 2100 2200 2300 2400 2500 2700 3000 3300 3500 3700 4000 4400 4800 6400 8000 9300 11500 12000
- M This sector is {n:long} long.

## secteur.etoiles.1
- C Just one star. You ride over it without thinking, or nearly.

## secteur.etoiles.2
- C Two stars. It's not the nastiest.
- C Ranked two stars. There's a chance to breathe a little.

## secteur.etoiles.3
- C Three stars. Time to start being careful.
- C A three-star sector, right in the middle of the range. It shakes you up.

## secteur.etoiles.4
- C! Four stars! Here, the cobbles are really bad.
- C! A four-star sector! The gaps are going to grow.

## secteur.etoiles.5
- C! Five stars, the top mark! It doesn't get any harder anywhere in the world!
- C! Five stars! Loose cobbles, holes, and nowhere to hide!

## secteur.fin
- M The sector is over. Back onto the tarmac.
- R That's the end of the sector. Everybody is turning round to see who's missing.
- C Phew, tarmac. Shake your hands, and check that the tyres have survived.

## secteur.final
- C That's the last sector. After this, there's nothing left but pure strength.

## lieu.phare.montee
- M The big moment of the day: {lieu}.
- M One name is on everyone's lips: {lieu}.
- M The moment everybody is waiting for: {lieu}.

## lieu.phare.secteur
- M The most feared section of the day: {lieu}.
- M One name makes the whole peloton shiver: {lieu}.

## lieu.annonce.montee
- M Next climb: {lieu}.
- M Coming up soon for the riders: {lieu}.
- M We're getting close to a long-awaited moment: {lieu}.
- M On the programme, in just a moment: {lieu}.
- M And the road now leads to another climb: {lieu}.

## lieu.annonce.secteur
- M Next sector: {lieu}.
- M The next sector is approaching: {lieu}.
- M Soon to be under the riders' wheels: {lieu}.

## lieu.pied.montee
- M! Here comes {lieu}!
- M! This is it: {lieu}!
- M! {Lieu}, right now!
- M! The climb begins: {lieu}!

## lieu.pied.secteur
- M! This is it: {lieu}!
- M! Here comes {lieu}!
- M! {Lieu}, off we go!
