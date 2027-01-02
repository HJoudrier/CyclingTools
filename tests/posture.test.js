/* Position en course : elle suit l'effort, la vitesse, la pente et l'abri, sans hésiter ; elle compte un peu dans l'air ; et le coureur 3D la prend. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
const { PYR, makeProfile, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers.js');
register('./three-loader.mjs', pathToFileURL(__filename));
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const imp = (f) => import(pathToFileURL(path.join(ROOT, 'VirtualRide3DRealiste', 'monde', 'js', f)).href);
const Pos = PYR.posture, Race = PYR.race;

const hold = (x, s = 40, p = Pos.create('a')) => { for (let i = 0; i < s; i++) Pos.step(p, Object.assign({ cp: 250, grade: 0, dr: 0 }, x), 1); return p.id; };

test('chaque allure a sa position', () => {
  assert.equal(hold({ P: 120, v: 10, dr: 0.35 }), 'relax', 'tranquille dans le peloton');
  assert.equal(hold({ P: 120, v: 10 }), 'hoods', 'la même allure seul au vent : on ne se relève pas');
  assert.equal(hold({ P: 210, v: 10.5 }), 'aero', 'effort solitaire qui dure');
  assert.equal(hold({ P: 210, v: 10.5 }, 3), 'hoods', 'pas pour trois secondes');
  assert.equal(hold({ P: 170, v: 11, dr: 0.35 }), 'hoods', 'dans les roues, à allure moyenne');
  assert.equal(hold({ P: 200, v: 14, grade: -0.05 }), 'drops', 'descente');
  assert.equal(hold({ P: 0, v: 17, grade: -0.06 }), 'tuck', 'descente rapide sans pédaler');
  assert.equal(hold({ P: 330, v: 13.5 }), 'drops', 'très vite et très fort');
  assert.equal(hold({ P: 260, v: 5, grade: 0.08 }), 'stand', 'côte raide à bloc');
  assert.equal(hold({ P: 230, v: 5, grade: 0.05 }), 'hoods', 'en montée, se coucher ne sert à rien');
  assert.equal(hold({ P: 800, v: 15 }), 'sprint');
  assert.equal(hold({ P: 400, v: 14, sprint: true }), 'sprint', 'ordre de sprinter');
});

test('la position ne change pas à chaque hésitation', () => {
  const p = Pos.create('b'); let n = 0, was = 'hoods';
  for (let i = 0; i < 600; i++) { const id = Pos.step(p, { P: 155 + 25 * Math.sin(i * 1.7), cp: 250, v: 8.9 + 0.4 * Math.sin(i / 3), grade: 0, dr: 0 }, 1); if (id !== was) n++; was = id; }
  assert.ok(n <= 4, `${n} changements en dix minutes à la limite de deux positions`);
  // un peloton ne se relève pas comme un seul homme
  const T = new Set(); for (let k = 0; k < 20; k++) { const q = Pos.create('bot' + k); let t = 0; while (q.id !== 'relax' && t < 60) { Pos.step(q, { P: 120, cp: 250, v: 10, grade: 0, dr: 0.35 }, 1); t++; } T.add(t); }
  assert.ok(T.size >= 3);
});

test('effet sur l\'air : modeste, et limité par le matériel', () => {
  const C = Pos.CDA; assert.ok(C.relax > C.hoods && C.hoods > C.aero && C.aero > C.drops && C.drops > C.tuck);
  for (const id of Pos.IDS) assert.ok(C[id] >= 0.9 && C[id] <= 1.07, id);
  const S = (r, b) => PYR.physics.buildSetup(Object.assign({}, DEFAULT_RIDER, r), Object.assign({}, DEFAULT_BIKE, b));
  assert.equal(Pos.cda('drops', S({}, {})), C.drops);
  assert.equal(Pos.cda('drops', S({ position: 'drops' }, {})), 1, 'déjà en bas : rien de plus à gagner');
  assert.equal(Pos.cda('drops', S({}, { frame: 'mtb' })), 1, 'pas de creux sur un cintre plat');
  for (const id of ['relax', 'aero', 'drops', 'tuck']) assert.equal(Pos.cda(id, S({ position: 'tt' }, { frame: 'tt' })), 1, 'prolongateurs');
  // à la même vitesse, se coucher demande quelques watts de moins : ni zéro, ni cinquante
  const s = S({}, {}), W = (k) => PYR.physics.steadyPower(Object.assign({}, s, { cda: s.cda * k }), 11, 0, 1, 1.2, 0, 0), gain = W(C.hoods) - W(C.aero);
  assert.ok(gain > 2 && gain < 20, gain.toFixed(1) + ' W');
});

function solo(rules, cmd, segs) {
  const course = PYR.course.buildCourse(makeProfile(segs), {}, { temperature: 20 }, { aLat: 4.4, vmaxKmh: 90 }), race = Race.create({ course, rules: Object.assign({ arcade: true }, rules), seed: 2, gustSeed: 1 });
  const me = Race.addRider(race, { id: 'me', name: 'moi', human: true, setup: PYR.physics.buildSetup(DEFAULT_RIDER, DEFAULT_BIKE), athlete: PYR.physio.buildAthlete(DEFAULT_RIDER), rider: DEFAULT_RIDER, cmd });
  const seen = new Set(); while (!me.finished && race.t < 5000) { Race.step(race); seen.add(me.posture.id); if (!rules.posture) assert.equal(me.cond.cdaK, me.draft.k); else assert.equal(me.cond.cdaK, me.draft.k * Pos.cda(me.posture.id, me.setup)); }
  return { t: me.time, seen };
}
test('en course : la règle est explicite, l\'effet reste petit', () => {
  assert.equal(Race.normRules({}).posture, false, 'les anciens défis gardent leurs temps'); assert.equal(Race.normRules({ posture: true }).posture, true);
  const segs = [{ len: 3000, grade: 0 }, { len: 1500, grade: 0.07 }, { len: 3000, grade: -0.05 }];
  const a = solo({}, 240, segs), b = solo({ posture: true }, 240, segs);
  assert.ok(b.seen.has('aero') && b.seen.has('drops'), [...b.seen].join(' '));
  assert.notEqual(a.t, b.t); assert.ok(Math.abs(b.t / a.t - 1) < 0.02, `${a.t} → ${b.t}`);
  assert.match(read('Commun/js/core/store.js'), /state\.game\.posture = true;/);
});

test('la vue 3D reçoit la position, et la déduit de l\'allure quand elle manque', async () => {
  const { posOf } = await imp('rider-anim.js');
  assert.match(read('Commun/js/jeu/view3d.js'), /if \(x\.po\) e\.po = /);
  const names = read('VirtualRide3DRealiste/monde/js/bridge.js').match(/const POSES = \[([^\]]+)\]/)[1].match(/\w+/g);
  assert.deepEqual([...names].sort(), [...Pos.IDS].sort(), 'mêmes noms des deux côtés');
  for (const x of [{ P: 120, v: 10, dr: 0.35 }, { P: 210, v: 10.5 }, { P: 0, v: 17, grade: -0.06 }, { P: 200, v: 14, grade: -0.05 }, { P: 260, v: 5, grade: 0.08 }, { P: 800, v: 15 }, { P: 330, v: 13.5 }])
    assert.equal(posOf(x, 250, x.grade || 0), hold(x), JSON.stringify(x));
});

test('le coureur 3D prend la position : bras à angle droit, mains en bas, buste relevé', async () => {
  const K = await imp('bike.js'), B = await imp('body.js'), A = await imp('rider-anim.js');
  for (const sex of ['m', 'f']) for (const frame of ['aero', 'endurance', 'gravel']) {
    const L = K.frameLayout(frame), morph = B.morphology(sex), seat = K.plan(L, 'hoods_bent', false, morph), J0 = B.restJoints(seat, L.BB, morph);
    const ride = Object.fromEntries(['neutral', 'cruise', 'tops', 'aero', 'drops'].map((k) => [k, K.plan(L, k, false, morph)]));
    const M = { plans: { seat, stand: K.plan(L, 'hoods', true, morph), tops: ride.tops, ride }, morph, layout: L, restInv: B.restInverse(J0), hair: null }, D = new Float32Array(16 * 64);
    const at = (pos, v, P) => {
      const a = A.newState(12345, 0, 0); let J = null, knee = 9;
      for (let i = 0; i < 240; i++) {
        a.drinkT = 99; a.t = pos === 'relax' ? (Math.PI / 2 - (a.h % 89) + 200 * Math.PI) / (2 * Math.PI) * a.style.period * 4 : a.t;
        A.advance(a, { v, P, pos, tuck: pos === 'tuck' }, 1 / 30, { cp: 280, grade: 0, kappa: 0, toLine: 1e9, win: 0 }); J = A.poseRider(M, a, D, 0, 1 / 30);
        if (i > 150) for (const s of ['L', 'R']) knee = Math.min(knee, J['kn' + s].distanceTo(J['el' + s]));
      }
      const u = J.shR.clone().sub(J.elR), w = J.wrR.clone().sub(J.elR);
      return { elbow: u.angleTo(w) * 57.3, back: Math.atan2(J.chest.y - J.pelvis.y, J.chest.z - J.pelvis.z) * 57.3, sh: J.shR.y, hand: J.wrR.y, fore: Math.asin(w.y / w.length()) * 57.3, knee };
    };
    const n = `${sex} ${frame}`, relax = at('relax', 9, 130), hoods = at('hoods', 10, 200), aero = at('aero', 12, 250), drops = at('drops', 15, 330), tuck = at('tuck', 18, 0);
    assert.ok(aero.elbow > 82 && aero.elbow < 102, `${n} : coude à ${aero.elbow.toFixed(0)}°`);
    assert.ok(Math.abs(aero.fore) < 25, `${n} : avant-bras à ${aero.fore.toFixed(0)}°`);
    assert.ok(relax.sh > hoods.sh + 0.04 && hoods.sh > aero.sh + 0.04, `${n} : épaules ${relax.sh.toFixed(2)} ${hoods.sh.toFixed(2)} ${aero.sh.toFixed(2)}`);
    assert.ok(drops.hand < hoods.hand - 0.06 && Math.abs(aero.hand - hoods.hand) < 0.01, `${n} : mains`);
    assert.ok(tuck.sh < drops.sh - 0.03, `${n} : recroquevillé`);
    for (const x of [aero, drops, tuck]) assert.ok(x.knee > 0.06, `${n} : genou à ${x.knee.toFixed(2)} m du coude`);
  }
});

test('bras et jambes gardent la même longueur dans toutes les positions, à l’arrêt sur image comme en mouvement', async () => {
  const K = await imp('bike.js'), B = await imp('body.js'), A = await imp('rider-anim.js');
  for (const sex of ['m', 'f']) for (const frame of ['aero', 'alu', 'tt', 'gravel', 'mtb', 'city', 'piste']) for (const pos of Object.keys(K.POSITIONS)) {
    const L = K.frameLayout(frame), mo = B.morphology(sex), plan = (id, st) => K.plan(L, id, !!st, mo), seat = plan(pos), n = `${sex} ${frame} ${pos}`;
    const same = (J, when, most) => { for (const s of ['L', 'R']) for (const [a, b, l] of [['sh', 'el', mo.upperArm], ['el', 'wr', mo.foreArm - K.WRIST], ['hip', 'kn', mo.thigh], ['kn', 'an', mo.shin]]) {
      const d = J[a + s].distanceTo(J[b + s]); assert.ok(Math.abs(d - l) < most, `${n}, ${when} : ${a}-${b} ${(d * 1000).toFixed(0)} mm au lieu de ${(l * 1000).toFixed(0)}`); } };
    const J0 = B.restJoints(seat, L.BB, mo); for (const s of ['L', 'R']) assert.ok(Math.abs(J0['sh' + s].distanceTo(J0['el' + s]) - mo.upperArm) < 0.001 && Math.abs(J0['el' + s].distanceTo(J0['wr' + s]) - mo.foreArm + K.WRIST) < 0.001, n + ' : modèle');
    same(B.joints(seat, 0, L.BB, mo), 'pose', 0.001);
    // avant-bras posés : il passe par l'appui, et le coude est juste derrière
    if (seat.pads) for (const i of [0, 1]) {
      const s = i ? 'R' : 'L', e = J0['el' + s], w = J0['wr' + s], p = seat.pads[i], t = p.clone().sub(e).dot(w.clone().sub(e)) / e.distanceToSquared(w);
      assert.ok(e.clone().lerp(w, t).distanceTo(p) < 0.004 && t > -0.02 && t < 0.45, `${n} : avant-bras sur l’appui (${t.toFixed(2)})`);
    }
    const drop = ['tops', 'hoods', 'hoods_bent', 'drops'].includes(pos) && L.cockpit.dropBar, ride = drop ? Object.fromEntries(['neutral', 'cruise', 'tops', 'aero', 'drops'].map((k) => [k, plan(k)])) : null;
    const M = { plans: { seat, stand: plan('hoods', true), tops: ride && ride.tops, ride }, morph: mo, layout: L, restInv: B.restInverse(J0), hair: null }, D = new Float32Array(16 * 64);
    for (const [when, o] of [['assis', { v: 10, P: 200 }], ['recroquevillé', { v: 18, P: 0, tuck: true, pos: 'tuck' }], ['danseuse', { v: 6, P: 420, standing: true, pos: 'stand' }], ['sprint', { v: 17, P: 900, pos: 'sprint' }]]) {
      const a = A.newState(12345, 0, 0);
      for (let i = 0; i < 90; i++) { a.drinkT = 99; A.advance(a, o, 1 / 30, { cp: 280, grade: 0, kappa: 0, toLine: 1e9, win: 0 }); same(A.poseRider(M, a, D, 0, 1 / 30), when, 0.006); }
    }
  }
});

test('sprint ramassé : dos à plat, poitrine et tête juste au-dessus du cintre, coudes très pliés', async () => {
  const K = await imp('bike.js'), B = await imp('body.js'), A = await imp('rider-anim.js');
  for (const sex of ['m', 'f']) for (const frame of ['aero', 'endurance', 'gravel']) {
    const L = K.frameLayout(frame), morph = B.morphology(sex), seat = K.plan(L, 'hoods', false, morph), ride = Object.fromEntries(['neutral', 'cruise', 'tops', 'aero', 'drops'].map((k) => [k, K.plan(L, k, false, morph)]));
    const M = { plans: { seat, stand: K.plan(L, 'hoods', true, morph), tops: ride.tops, ride }, morph, layout: L, restInv: B.restInverse(B.restJoints(seat, L.BB, morph)), hair: null }, D = new Float32Array(16 * 64), a = A.newState(12345, 0, 0), n = `${sex} ${frame}`;
    for (let i = 0; i < 300; i++) {
      a.drinkT = 99; A.advance(a, { v: 17, P: 900, pos: 'sprint' }, 1 / 30, { cp: 280, grade: 0, kappa: 0, toLine: 1e9, win: 0 }); const J = A.poseRider(M, a, D, 0, 1 / 30); if (i < 120) continue;
      const by = L.cockpit.by, back = Math.atan2(J.neck.y - J.pelvis.y, J.neck.z - J.pelvis.z) * 57.3; let sh = (J.shL.y + J.shR.y) / 2 - by;
      assert.ok(Math.abs(back) < 10, `${n} : dos à ${back.toFixed(0)}°`); assert.ok(sh > 0.15 && sh < 0.27, `${n} : épaules à ${sh.toFixed(2)} m du cintre`);
      assert.ok(J.head.y - by < 0.32 && J.head.y - by > 0.2, `${n} : tête à ${(J.head.y - by).toFixed(2)} m du cintre`);
      for (const s of ['L', 'R']) { const e = J['sh' + s].clone().sub(J['el' + s]).angleTo(J['wr' + s].clone().sub(J['el' + s])) * 57.3; assert.ok(e > 40 && e < 95, `${n} : coude à ${e.toFixed(0)}°`); assert.ok(J['kn' + s].distanceTo(J['el' + s]) > 0.12, `${n} : genou contre le coude`); }
    }
  }
});
