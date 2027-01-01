# The training voices

What the player hears during a session (`Commun/js/jeu/coach.js`). Two voices speak to the player alone, as through an earpiece:
- `D` the team director: calm, precise; announces, counts, corrects;
- `E` the teammate: warm, energetic; encourages, above all when it is hard.

Nothing may say whether the player is a man or a woman. A `!` after the letter: the tone of the action. Same writing as in the other files (`README.md`), numbers in words.

# The beginning

## debut
- D We're connected. I'll call the efforts, you take care of the pedals. We start nice and easy.
- D Hello. The programme is ready, and I won't leave you until the end.
- D Everything is in place. One thing at a time, one block after another. Here we go.
- E Hi there! Today, we ride together. You'll see, it'll fly by.
- E The hardest part is done: you're on the bike. The rest, we'll handle together.

## debut.recup
- D Today is recovery. The trap is doing too much. You should finish with more in your legs than when you started.
- E Easy session! And easy means easy. Resist the temptation.

## debut.endurance
- D Endurance today. Nothing spectacular, and yet it's what everything else is built on.
- E A lovely endurance ride. Find your rhythm, the one you could hold while telling a story.

## debut.tempo
- D Tempo on the menu. It's sustained, without being brutal. Look for steadiness.
- E Tempo! Not a stroll, not a fight. Just enough to know you're working.

## debut.sweet
- D We're working just below threshold. It's where you gain the most, for a reasonable amount of fatigue.
- E Just below threshold: uncomfortable, but you can hold it. We're going to make ourselves at home there.

## debut.seuil
- D A threshold session. The first minutes feel too easy, the last ones too long. That's normal. We start sensibly.
- E Threshold today. This is where you learn to stay calm when everything is begging you to slow down.

## debut.pma
- D Short, very intense efforts. What counts is that the last one is as good as the first.
- E You're going to be breathing hard, and that's exactly the point. We take them one at a time.

## debut.anaerobie
- D Today is going to sting. The efforts are brief: really commit, and really recover.
- E A session with character! Short, intense, and afterwards you can brag about it.

## debut.sprint
- D Sprints. Not many seconds, a lot of quality. In between, do nothing. Really nothing.
- E We're going to play with speed! Save everything for the sprints, and forget the rest.

## debut.col
- D Today, we work on the mountains. Rhythm, patience, and nice loose shoulders.
- E We're off to the mountain passes! The secret has never changed: don't look at the summit too soon.

## debut.course
- D A session like a race: changes of pace, and not always when you'd like them.
- E Today, we pretend it's a race. So let's race!

## debut.test
- D This is a test. There's no good or bad mark, just an honest number. Start with restraint, and finish with nothing left.
- E Test day! Breathe. You already know everything you need to know.

## echauffement
- D We bring the temperature up gently. Legs always take a few minutes to understand.
- D Warm-up. Spin easily, without pushing. The engine is cold.
- E If your legs feel heavy now, it means nothing at all. Give it a moment.
- E Relax your hands, relax your shoulders. We have time.

## echauffement.fin
- D The warm-up is almost over. Your legs are awake. Take a sip, and here we go.
- E There, you're warm. We can start having fun.

# Before the effort

## prepare
- D The next effort is coming. Get into position, pick the right gear.
- D A few more seconds of calm. Breathe in deeply, and breathe all the way out.
- D Get ready, we're going again. Build the power gradually.
- E Back into it in a moment. Shake out your arms, and off we go.
- E It's coming! Just think about the first minute. The others will follow.

## prepare.long
- D The next block is a long one. Don't try to gain anything at the start: you'd pay for it at the end.
- E A big block is waiting for us. We'll cut it into little pieces, and that'll be that.

## prepare.court
- D The next one is short. No calculating: you go, straight away.
- E It's brief, so it's all in! Get ready.

## prepare.dernier
- D The next one is the last. You can put everything into it.
- E One more. Just one! You're going to savour this one. Afterwards.

# During the effort

## effort.endurance
- D There, that's the pace. You should be able to talk. Try it, nobody's listening.
- D Stay in the target, even if it feels slow. Patience is a cyclist's quality too.
- E Smooth and flowing. Stay just like that.
- E Enjoy it: this is the part of the session where you're allowed to think about something else.

## effort.tempo
- D Good tempo. Keep the same pressure on the pedals, no surges.
- D This is the pace of long breakaways. You hold it, and you wait for the others to tire.
- E You're in the rhythm. Whatever you do, don't change a thing.
- E You're working, and it still looks clean. Beautiful.

## effort.seuil
- D There you are, at threshold. Find a steady breath, and fit your pedalling to it.
- D Don't fight the effort. Settle into it.
- E It's hard and it's holdable. Both at the same time. You're exactly where you should be.
- E Relax your face! You don't need it for pedalling.

## effort.pma
- D! Up we go! Find the pace right away, and hold it!
- D Your breathing is racing, that's expected. Breathe out hard, the in-breath will take care of itself.
- E! Come on, here we are! Stay with me!
- E Your legs want to negotiate. We don't negotiate during an effort.

## effort.anaerobie
- D! Commit! All the way, right to the end!
- D! It's short! Keep nothing back!
- E! Go on, go on, push!
- E! Is it burning? That means you're doing it right!

## effort.sprint
- D! Sprint! Right now!
- D! Out of the saddle, flat out!
- E! Now! Everything, everything, everything!
- E! Go on, let it all out!

## milieu
- D We're halfway. What you've just done, you can do again.
- D Halfway there. Check your position: long back, soft elbows.
- E Half of it is behind you! From now on, we count down.
- E You've just done half, and you're still here. That's a good sign.

## milieu.dur
- D This is the hardest moment, the middle. It always passes. Hold your cadence.
- D Don't think about what's left. Ten pedal strokes, then ten more.
- E I know, it's long. I'm here. We keep going.
- E This is where the session does its work. Everything before was just to get here.

## reste.{n} — n = 600 300 180 120 60 45 30
- D {n:Duree} more.
- D Just {n:duree} left. Keep this pace.
- E There's {n:duree} to go. You have it in your legs.

## reste.20
- D! Twenty seconds!
- E! Twenty seconds, come on, don't let go!

## reste.10
- D! Ten seconds!
- E! Ten seconds! All the way, all the way!

## fin.effort
- D! That's the end of the block! Finish it well!
- D! Don't slow down before the line!
- E! You're almost there! A little more!
- E! Finish in style, come on!

# The repetitions

## rep.premiere
- D The first one. It's there to find the pace, not to prove anything.
- E The first one! We're getting to know each other, nice and gently.

## rep.{n} — n = 2 3 4 5 6 7 8 9 10
- D Number {n:nombre}. Same as the one before, no more, no less.
- E Here comes number {n:nombre}!

## rep.moitie
- D We've just passed half the repeats. You're well on the way.
- E Over the top! There are fewer ahead of you than behind you now.

## rep.reste.{n} — n = 2 3 4 5 6
- D There are {n:nombre} left. Keep something in reserve.
- E Just {n:nombre} more! Can you see them, all tiny over there?

## rep.avant-derniere
- D The last but one. It's the most deceptive: you want to rush it. Do it properly.
- E The last but one! Hold this one, and the next will do itself. Well, almost.

## rep.derniere
- D! This is the last one! You can put in everything you have left!
- E! The last one, the very last one! Keep nothing back!

# The pace

## allure.juste
- D Perfect. Right on target.
- D Very steady. It's as if you were following a line.
- E Oh, that's clean! Don't move.
- E You're holding the pace to the watt. Or almost. Let's say almost.

## allure.haute
- D You're over the target. Ease off a little: there's still a long way to go.
- D A bit too hard. The spirit is right, the dose isn't.
- E Gently! I can see what you're up to. Save it for later.

## allure.basse
- D You're riding below the target. Bring it back up calmly, no surge.
- D There's a little something missing. Pick up the cadence, and the power will follow.
- E Back into it! Just a tiny bit more, you can do it.
- E Come on, back to the target. Together. There.

## allure.retrouvee
- D There. You're back on target.
- E You found it again! And that was anything but easy.

## dur
- D If you can't hold the target any more, hold the cadence. That's already very good.
- D Turn the intensity down a notch if you need to. An adapted session is better than an abandoned one.
- D An effort you don't finish perfectly still trains you. Keep going.
- E Breathe. Deep, and slow. I'll count with you, and we go again.
- E There are days like this. Nobody talks about them, but they're what makes the good days.
- E You're allowed to find this hard. You're also allowed to keep going.

# The tips

## conseil.cadence.haute
- D You're spinning fast. Take a slightly bigger gear, and settle your pedalling.
- E Those legs are whirring! One gear harder, and you'll breathe better.

## conseil.cadence.basse
- D Your cadence is dropping. Shift to an easier gear, your knees will thank you.
- E Lighten up a little! It should turn, not creak.

## conseil.force
- D The low cadence is on purpose. Push, then pull, and keep your hips still.
- E Climbing on strength: slowly, and with elegance. If possible.

## conseil.velocite
- D Here, we're after leg speed. Light on the pedals, and no bouncing on the saddle.
- E Quick little legs! Imagine the pedals are burning hot.

## conseil.position
- D Check your shoulders: they always creep up when you push. Let them drop.
- D Loosen your hands. The handlebars aren't going to run away.
- D Look far ahead, long back. You breathe better, and you go faster.
- E Unfold for a few seconds. Your back says thank you.

## conseil.respiration
- D Breathe out for longer than you breathe in. You'll feel the calm coming back.
- E Breathe from your belly. Your ribs already have plenty to do.

## conseil.boire
- D Remember to drink. A small sip now is better than a whole bottle later.
- D It gets hot when there isn't much air moving. Drink.
- E A little sip? I'm having one. Cheers!

## conseil.manger
- D You've been riding for a good while. Have something sweet, even if you're not hungry.
- E It's feed time! Eat a little, and it'll pay you back later.

# The recovery

## recup.debut
- D Let go. Let it come down, and keep your legs turning.
- D We recover. It counts as much as the effort, so do it seriously.
- E Breathe! You've earned this one.
- E And there, it's over! Well, that one is over.

## recup.milieu
- D Your breathing is coming down, that's very good. The body is learning, even now.
- D Don't stop pedalling. Legs that turn recover faster.
- E Can you feel how fast it comes back? That's what fitness is.
- E This is nice, isn't it? Don't get too used to it.

## recup.longue
- D A long recovery. Take all of it. It's part of the programme, and it's not a gift.
- E We've got a bit of time. Drink, stretch, think about nice things.

# The result of an effort

## reussi
- D Very good block. You held it from start to finish.
- D That's exactly what I was hoping for. I'm writing it down.
- D Effort held. A job well done.
- E Yes! Nobody can ever take that one away from you.
- E Magnificent! I had nothing to say. Well, I did, but that was just for fun.
- E Bravo! You held it to the very last second.

## reussi.serie
- D Several good efforts in a row. This session is right on track.
- E Another one! You're starting a collection.

## reussi.juste
- D That was close, but you held it. Those are the ones that make you better.
- E Phew! Only just, and it counts all the same.

## manque
- D There was a little missing at the end. It doesn't matter, we adjust, and we go again.
- D A little under. On the next one, start gentler, and finish stronger.
- E That wasn't the one, so what? There's another one right behind it.
- E You didn't give up, and that's what I'll remember.

## manque.serie
- D The target is a bit high today. Lower the intensity by a few per cent: it'll still be a good session.
- E Down a notch, all right? That's not giving up, that's steering.

## rebond
- D You missed the one before, and you made this one. That's a very fine reaction.
- E Now that's an answer! After the last one, hats off.

# The moments of the staged race

## episode.peloton
- D Stay on the wheels. You spend a third less, and nobody will hold it against you.
- E We're nice and warm in the peloton. Save yourself, we're going to need you.

## episode.relais
- D Your turn on the front. Without speeding up: just hold the pace.
- E Your turn in front! Smooth, steady, as if it were nothing.

## episode.ecart
- D Behind, they're getting organised. As long as you hold the target, they won't come back.
- E They're chasing us! Don't look back, it won't make you go any faster.

## episode.train
- D We're climbing at a steady tempo. Stay on the wheel, and never let a metre go.
- E It's going up, and they're getting dropped behind. Not you!

## episode.attaque
- D! Attack! Get on that wheel, right now!
- E! They're going! Follow, follow, follow!

## episode.trou
- D! There's a gap to close! Metre by metre, don't panic!
- E! They're there, right in front! Let's go and get them!

## episode.mur
- D! The wall! Small gear, and patience all the way to the top!
- E! It's steep, and it's short! No stopping before the summit!

## episode.contre
- D! Nobody's moving! This is the moment, go!
- E! Now! They looked at each other, and it's too late for them!

## episode.sprint
- D! The sign is coming up! Launch your sprint!
- E! The line, over there! Straight ahead, flat out!

## episode.sommet
- D! The last hairpins! Give everything you have left!
- E! The summit is right there! Listen to them shouting! It's for you!

## episode.libre
- D No target this time. Ride by feel, and try to be steady.
- E It's free! Do what you like. Yes, even that.

## episode.test
- D Time for the test. Start a little below what you'd like. You'll go up at halfway.
- D No target to follow, you set it yourself. Find the effort you can hold to the end.
- E Over to you! Your best effort, from start to finish. And breathe well, especially at the start.

# During the session

## moitie
- D Half of the session is done. You're on schedule.
- E We're halfway! The way back is always shorter than the way out, you know that.

## dernier-quart
- D Last quarter of the session. Stay focused right to the end.
- E I can smell the finish! One more good stretch, and you'll be able to talk about it.

## intensite.baisse
- D The target is lowered. Good decision: let's find the rhythm again.
- E Down a notch. That's wise, and we carry on.

## intensite.monte
- D You've raised the target. All right. I'm noting it, and I'm keeping an eye on it.
- E You want more? I love it. Let's go.

## pause
- D The session is paused. Take your time, it isn't going anywhere.
- E A little break? Take your time, I'm staying right here.

## reprise
- D We pick up where we left off. Build back up gently.
- E You're back! Off we go, as if nothing had happened.

# The end

## retour
- D The work is done. Turn your legs over, and let your heart come back down.
- D Cool-down. Don't skip these minutes: you'll meet them again tomorrow morning, on the stairs.
- E It's done! Now we ride home and chat.
- E Nothing left to prove. We're just riding.

## fin
- D Session over. Remember to drink, to eat, and to rest. It's while resting that you improve.
- D It's done. One more session. That's how you build a season.
- E All done! Thanks for the ride. Shall we do it again soon?
- E And there it is, in the legs for good! Go and sit down. On something that isn't a saddle.

## fin.parfaite
- D Every effort was held. I have nothing to add, and that's rare.
- E All of them! Every single one! You're allowed to tell everybody.

## fin.solide
- D A solid session. The essential part is done, and done well.
- E Good work, real work. I was very happy to be here.

## fin.dure
- D It wasn't an easy day, and you held on to the end. Sessions like this count double.
- E That was hard, and you're still here. Honestly, respect.

## fin.test
- D The test is over. Whatever the number, it's yours, and it's the starting point for what comes next.
- E It's done, you can breathe! We'll read the number when you've got some colour back.

## fin.interrompue
- D We'll stop there. What's done is done, and it counts.
- E Stopping? All right. The road will still be there tomorrow.
