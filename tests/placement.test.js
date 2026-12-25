/* author : Hugo Joudrier-Faure */
/* Placement dans le peloton sans gaspiller d'énergie : « Dans les roues » garde son élan au lieu de freiner derrière le dernier du groupe et
 * prend les places qui se libèrent devant ; « Remonter en tête » remonte vite, par l'extérieur, quitte à s'exposer au vent. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PYR, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js');

const Race = PYR.race, Tac = PYR.tactics, Pel = PYR.peloton, Dr = PYR.draft;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const mean = (a, f) => a.reduce((s, x) => s + f(x), 0) / a.length;

/** Un peloton de n coureurs virtuels lancé depuis 90 s ; un coureur arrive `gap` m derrière lui, `dv` m/s plus vite, et roule T s en `mode`. */
function join(seed, { n = 40, gap, dv, mode, T, bot = false }) {
  const { course, setup, athlete } = setupFor(makeProfile([{ len: 12000, grade: 0 }]), { surfaces: [], winds: [] }, { temperature: 20, roadWidth: 6 });
  const race = Race.create({ course, rules: { peloton: true }, seed, gustSeed: 1 });
  Race.addBots(race, { n, level: 'equal', rider: DEFAULT_RIDER, bike: DEFAULT_BIKE, v0: 10 });
  const me = Race.addRider(race, { id: 'me', name: 'Moi', human: true, setup, athlete, v0: 10 });
  Pel.grid(race);
  race.riders.forEach((r) => { r.st.s += 300; r.prevS = r.st.s; });
  const others = race.riders.filter((r) => r !== me);
  for (let t = 0; t < 90; t++) { me.st.s = me.prevS = 1; me.st.v = 10; Race.step(race); }
  // le dernier du gros du peloton (des coureurs ont pu s'échapper ou décrocher)
  const groups = [[]];
  others.slice().sort((a, b) => b.st.s - a.st.s).forEach((o, i, l) => {
    if (i && l[i - 1].st.s - o.st.s - Dr.BIKE > Dr.GROUP_GAP) groups.push([]);
    groups[groups.length - 1].push(o);
  });
  const pack = groups.reduce((a, b) => (b.length > a.length ? b : a)), tail = pack[pack.length - 1];
  me.st.s = me.prevS = tail.st.s - Dr.BIKE - gap;
  me.st.v = tail.st.v + dv;
  me.st.wbal = PYR.sim.w0Of(me.ctx, me.st);
  Pel.setY(me, tail.lat.y);
  if (bot) { // coéquipier : un coureur virtuel qui a reçu l'ordre
    me.botProfile = others[0].bot; me.bot = me.botProfile; me.human = false;
    Race.giveOrder(race, me, { mode });
  } else Tac.setMode(me, mode, race.t);
  const out = { brake: 0, J: 0, rank: [], P: [], y: [], front: Infinity, others: 0, places: Tac.frontPlaces(n + 1) };
  for (let t = 0; t < T; t++) {
    Race.step(race);
    if (me.st.braking) out.brake++;
    if (me.tac.phase === 'slip') out.say = Tac.describe(me, race.rules);
    out.P.push(me.lastP); out.J += me.lastP; out.y.push(me.lat.y);
    // place dans son groupe (ceux qui se sont échappés devant ne comptent pas)
    let rank = 0, s = me.st.s;
    for (const o of others.filter((x) => x.st.s > s).sort((a, b) => a.st.s - b.st.s)) { if (o.st.s - s - Dr.BIKE > Dr.GROUP_GAP) break; s = o.st.s; rank++; }
    out.rank.push(rank);
    if (rank <= out.places && out.front === Infinity) out.front = t;
  }
  out.others = mean(others, (o) => o.trace.P.slice(-T).reduce((a, b) => a + b, 0)) / T;
  return out;
}

const cap = (r) => Math.min(90, r.front); // s avant les premières places (90 : pas encore arrivé)

/** Un coureur lancé arrive sur la queue du groupe : il ne freine (presque) pas et gagne des places (avant : 1,7 s de freinage, 3 places). */
function keepsMomentum(rs) {
  assert.ok(mean(rs, (r) => r.brake) <= 0.8, `freinage : ${rs.map((r) => r.brake)} s`);
  assert.ok(mean(rs, (r) => r.rank[0] - r.rank[15]) >= 5, `places gagnées en 15 s : ${rs.map((r) => r.rank[0] - r.rank[15])}`);
}

/** Il remonte de la queue aux premières places assez vite (avant : 10 fois sur 12, pas en 90 s). */
function reachesFront(rs) {
  assert.ok(rs.filter((r) => r.front < 90).length >= 10, `aux premières places après ${rs.map((r) => r.front)} s`);
  assert.ok(mean(rs, cap) <= 50, `en moyenne ${mean(rs, cap)} s`);
}

test("dans les roues : en arrivant lancé sur un groupe, on garde son élan et on remonte au lieu de freiner derrière le dernier", () => {
  const rs = SEEDS.map((seed) => join(seed, { gap: 12, dv: 3, mode: 'follow', T: 30 }));
  keepsMomentum(rs);
  assert.ok(rs.every((r) => /tu gardes ton élan/.test(r.say)), `message du HUD : ${rs[0].say}`);
});

test('dans les roues : parti de la queue, on dépense moins que la moyenne du peloton tout en gagnant des places', () => {
  const rs = SEEDS.map((seed) => join(seed, { gap: 0.6, dv: 0, mode: 'follow', T: 480 }));
  const end = (r) => mean(r.rank.slice(-120), (x) => x), extra = mean(rs, (r) => r.J / 480 - r.others);
  // la moyenne du peloton compte ceux qui mènent au vent : à l'abri, on doit être en dessous (au tout début : 30 W au-dessus, 28e sur 41)
  assert.ok(extra < -3, `${Math.round(extra)} W par rapport à la moyenne du peloton`);
  assert.ok(mean(rs, end) < 25, `places à la fin : ${rs.map((r) => Math.round(end(r)))}`);
  // les freinages qui restent évitent une collision : moins que les coureurs virtuels du même peloton (30 s)
  assert.ok(mean(rs, (r) => r.brake) <= 26, `freinage : ${rs.map((r) => r.brake)} s sur 480`);
});

test("remonter en tête : assez vite, par l'extérieur du groupe", () => {
  const rs = SEEDS.map((seed) => join(seed, { gap: 0.6, dv: 0, mode: 'moveup', T: 90 }));
  reachesFront(rs);
  // extérieur : après s'être décalé, on roule dans le couloir laissé libre au bord (route de 6 m : à plus de 1,9 m de l'axe)
  const out = mean(rs, (r) => mean(r.y.slice(5, Math.max(6, Math.min(90, r.front + 1))), (y) => (Math.abs(y) > 1.9 ? 1 : 0)));
  assert.ok(out > 0.85, `part de la remontée à l'extérieur : ${out.toFixed(2)}`);
});

test('un équipier qui reçoit ces ordres se place comme le joueur', () => {
  keepsMomentum(SEEDS.map((seed) => join(seed, { gap: 12, dv: 3, mode: 'follow', T: 30, bot: true })));
  reachesFront(SEEDS.map((seed) => join(seed, { gap: 0.6, dv: 0, mode: 'moveup', T: 90, bot: true })));
});
