/* author : Hugo Joudrier-Faure */
'use strict';
/* Gabarits (VirtualRide3DRealiste/monde/js/rider-build.js) : la taille et le poids déforment le corps et le vélo communs, sans un triangle de plus. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
require('node:module').register('./three-loader.mjs', pathToFileURL(__filename));
require('./helpers');
require('../Commun/js/jeu/view3d.js');

const load = (f) => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', f)).href);
const SIZES = [['m', [167, 58, 'climber']], ['m', [178, 58, 'climber']], ['m', [177, 76, 'sprinter']], ['m', [194, 82, 'sprinter']], ['m', [180, 110, '']], ['f', [150, 42, 'climber']], ['f', [182, 74, 'tt']]];
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what} : ${a} au lieu de ${b} (± ${tol})`);

async function base(sex, frame = 'aero', position = 'hoods') {
  const [R, K, B] = await Promise.all(['rider-build.js', 'bike.js', 'body.js'].map(load));
  const layout = K.frameLayout(frame), morph = B.morphology(sex), plans = R.plansOf(layout, position, morph), J = B.restJoints(plans.seat, layout.BB, morph);
  return { R, K, B, J, M: { G: { position, sex }, layout, morph, plans, restInv: B.restInverse(J), hair: null } };
}

test('gabarit : sans taille ou sans poids, ou avec des mesures impossibles, le corps modelé reste tel quel', async () => {
  const { R } = await base('m');
  for (const b of [undefined, null, [], [180], ['', ''], [0, 70], [180, 0], [999, 70], [180, 999], [NaN, 70], 'x', { cm: 180 }]) assert.equal(R.buildOf(b, 'm'), null, JSON.stringify(b));
  const T = R.buildOf([180, 70, 'constructor'], 'm'); assert.ok(Object.values(T.thick).every(Number.isFinite), 'type inconnu');
  const n = R.buildOf([180, 21.3 * 1.8 * 1.8], 'm'); near(n.c, 0, 1e-9, 'corpulence du coureur moyen'); assert.equal(n.belly, 0);
});

test('gabarit : corpulence accentuée, ventre au-delà d\'un IMC de 25 seulement, types distincts à IMC égal', async () => {
  const { R } = await base('m'), of = (cm, kg, t) => R.buildOf([cm, kg, t], 'm'), thin = of(178, 58), big = of(177, 76);
  near(2 * (big.thick.thigh - thin.thick.thigh), 0.0375, 0.004, 'écart de diamètre de cuisse, du plus fin au plus fort (m)');
  assert.equal(big.belly, 0); assert.equal(of(180, 80).belly, 0); assert.ok(of(180, 95).belly > 0.015);
  assert.ok(of(180, 75, 'sprinter').thick.thigh > of(180, 75).thick.thigh && of(180, 65, 'climber').thick.uarm < of(180, 65).thick.uarm);
  for (const kg of [35, 60, 90, 130, 180]) for (const v of Object.values(of(175, kg).thick)) assert.ok(v > -0.03 && v < 0.06, kg + ' kg : ' + v);
});

test('gabarit : assis, les pieds restent sur les pédales, les mains sur le cintre, le genou garde son angle, de 1,50 m à 1,94 m', async () => {
  for (const [sex, body] of SIZES) for (const [frame, pos] of [['aero', 'hoods'], ['climber', 'drops'], ['piste', 'drops'], ['tt', 'tt_pro'], ['mtb', 'hoods'], ['city', 'upright']]) {
    const { R, B, M } = await base(sex, frame, pos), F = R.fitModel(M, R.buildOf(body, sex)), who = body.join('/') + ' ' + frame;
    let low = 9, high = 0;
    for (let k = 0; k < 24; k++) {
      const J = B.joints(F.plans.seat, k / 24 * Math.PI * 2, F.layout.BB, F.morph);
      for (const s of ['L', 'R']) {
        near(J['hip' + s].distanceTo(J['kn' + s]), F.morph.thigh, 0.002, who + ' cuisse'); near(J['kn' + s].distanceTo(J['an' + s]), F.morph.shin, 0.002, who + ' jambe');
        const a = Math.PI - J['hip' + s].clone().sub(J['kn' + s]).angleTo(J['an' + s].clone().sub(J['kn' + s])); low = Math.min(low, a); high = Math.max(high, a);
        near(J['el' + s].distanceTo(J['wr' + s]), F.plans.seat.elbows ? J['el' + s].distanceTo(J['wr' + s]) : F.morph.foreArm - 0.07, 0.003, who + ' avant-bras');
      }
    }
    if (frame === 'aero' || frame === 'climber') assert.ok(low > 0.52 && low < 0.76, who + ' : genou fléchi en bas du tour ' + (low * 57.3).toFixed(0) + '°');
    assert.ok(high < 2.2, who + ' : genou en haut du tour ' + (high * 57.3).toFixed(0) + '°');
    near(F.plans.seat.pelvis.y - F.layout.saddle.y, M.plans.seat.pelvis.y - M.layout.saddle.y, 0.012, who + ' : assis sur la selle');
    const T = F.plans.seat.shoulder.clone().sub(F.plans.seat.pelvis), T0 = M.plans.seat.shoulder.clone().sub(M.plans.seat.pelvis);
    near(Math.atan2(T.y, T.z) * 57.3, Math.atan2(T0.y, T0.z) * 57.3, 9, who + ' : inclinaison du buste (°)');
  }
});

test('gabarit : les os déformés restent jointifs, et la peau passe par les articulations du coureur', async () => {
  const [A, T] = await Promise.all([load('rider-anim.js'), import('three')]);
  for (const [sex, body] of SIZES) {
    const { R, B, M, J: rest } = await base(sex), F = R.fitModel(M, R.buildOf(body, sex)), D = new Float32Array((B.BONES.length + 3) * 16);
    const a = A.newState(12345, 0, 0), ctx = { cp: 280, grade: 0, kappa: 0, ahead: 0, wet: 0, feed: false, bottle: true, win: 0, toLine: 1e9 }; a.drinkT = 1e9;
    let J; for (let t = 0; t < 1.5; t += 1 / 60) { A.advance(a, { v: 10, P: 220 }, 1 / 60, ctx); a.v = 10; J = A.poseRider(F, a, D, 0, 1 / 60); }
    const at = (bone, p) => p.clone().applyMatrix4(new T.Matrix4().fromArray(D, B.B[bone] * 16)), who = body.join('/');
    for (const s of ['L', 'R']) for (const [bone, j, tol] of [['thigh', 'hip', 1e-3], ['thigh', 'kn', 2e-3], ['shin', 'kn', 1e-3], ['shin', 'an', 2e-3], ['foot', 'an', 1e-3], ['uarm', 'sh', 1e-3], ['uarm', 'el', 2e-3], ['farm', 'el', 1e-3], ['farm', 'wr', 2e-3], ['hand', 'wr', 1e-3], ['clav', 'sh', 1e-3], ['pelvis', 'hip', 0.012], ['chest', 'sh', 0.02]])
      assert.ok(at(bone + (bone === 'pelvis' || bone === 'chest' ? '' : s), rest[j + s]).distanceTo(J[j + s]) < tol, `${who} : ${bone} au ${j}${s}, ${at(bone + (bone === 'pelvis' || bone === 'chest' ? '' : s), rest[j + s]).distanceTo(J[j + s]).toFixed(4)} m`);
    for (const [bone, j] of [['pelvis', 'chest'], ['chest', 'neck'], ['head', 'neck']]) assert.ok(at(bone, rest[j]).distanceTo(J[j]) < 0.012, `${who} : ${bone} au ${j}`);
  }
});

test('vélo réglé : les roues, le pédalier et la fourche ne bougent pas ; selle, cintre et cocottes vont où la position les attend', async () => {
  const { R, K } = await base('m');
  for (const id of ['aero', 'climber', 'endurance', 'gravel', 'tt', 'piste', 'mtb', 'city']) for (const [sex, body] of SIZES) {
    const { M } = await base(sex, id), L = M.layout, b = R.buildOf(body, sex), N = R.fitBike(L, b, M.morph, R.fitMorph(M.morph, b)), who = id + ' ' + body.join('/');
    const go = (p, turns) => R.movePoint([p.x, p.y, p.z], turns, L.htBot, N.move), at = (q, p, tol, what) => { for (const [i, k] of ['x', 'y', 'z'].entries()) near(q[i], p[k], tol, who + ' ' + what + ' ' + k); };
    for (let k = 0; k < 24; k++) for (const [A, turns] of [[L.rearAxle, false], [L.frontAxle, false], [L.frontAxle, true]]) { const p = { x: 0.012, y: A.y + 0.34 * Math.cos(k / 12 * Math.PI), z: A.z + 0.34 * Math.sin(k / 12 * Math.PI) }; at(go(p, turns), p, 1e-9, 'roue'); }
    at(go(L.BB, false), L.BB, 1e-9, 'pédalier'); at(go({ x: 0.05, y: 0.5, z: 0.5 }, true), { x: 0.05, y: 0.5, z: 0.5 }, 1e-9, 'fourche');
    if (!L.F.saddleZ) at(go(L.saddle, false), N.saddle, 1e-6, 'selle');
    if (!L.F.fenders) at(go(L.stTop, false), N.stTop, 0.004, 'haut du tube de selle');
    if (L.cockpit.dropBar) { const p = K.barPath(L.cockpit), q = K.barPath(N.cockpit); p.forEach((v, i) => { if (v.x > 0.09) at(go(v, true), q[i], 0.002, 'cintre ' + i); }); }
    for (const [grip, co] of [[L.F.bar === 'tt' ? 'pads' : 'hoods', L.F.bar === 'tt']]) { const g = (l) => K.gripFrames(l, grip, co ? K.clipOns(l, true) : null)[1].W, w = g(L); at(go(w, true), g(N), 0.004, 'main'); }
    // la tige sort encore du cadre, la potence dépasse encore de la douille
    assert.ok(N.saddle.y - 0.04 - N.stTop.y > 0.015, who + ' : tige de selle'); assert.ok(N.cockpit.bz - N.htTop.z > 0.6 * (L.cockpit.bz - L.htTop.z), who + ' : potence');
    assert.ok(N.htTop.y - N.htBot.y > 0.06, who + ' : douille');
  }
});

test('gabarit : le jeu envoie taille, poids et type ; sans mesures, rien', () => {
  const P = globalThis.PYR, S = P.physics.bodyShape;
  assert.deepEqual(S({ height: 194, weight: 82.4 }, 'sprinter'), [194, 82, 'sprinter']); assert.deepEqual(S({ height: '176', weight: '66', name: 'Tadej Pogačar' }), [176, 66, 'stage']);
  for (const r of [undefined, {}, { height: 180 }, { weight: 70 }, { height: '', weight: '' }, { height: 'x', weight: 70 }]) assert.equal(S(r), undefined);
});

test('gabarit : une course du World Tour donne à chacun le corps de ses mesures, sur la route et sur la piste, et la vue le reçoit', () => {
  const { PYR: P, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers');
  const { course } = setupFor(makeProfile([{ len: 5000, grade: 0 }])), race = P.race.create({ course, rules: {}, seed: 7, gustSeed: 1 });
  const bots = P.race.addBots(race, { n: 20, level: 'worldtour', rider: DEFAULT_RIDER, bike: DEFAULT_BIKE, v0: 5 });
  for (const r of bots) { const it = P.pros.find(r.bot.pro), d = it.data.rider; assert.deepEqual(r.body, [d.height, Math.round(d.weight), it.pro.type], r.name); }
  assert.ok(new Set(bots.map((r) => r.body[0])).size > 5, 'des tailles variées');
  const f = P.view3d.frameMessage({ t: 1, me: { id: 'me', s: 1, body: bots[0].body }, others: [{ id: 'b', s: 2 }] });
  assert.deepEqual(f.riders[0].bd, bots[0].body); assert.ok(!('bd' in f.riders[1]), 'sans mesures : rien');
});

test('gabarit : pas un triangle, pas un sommet, pas un appel de dessin de plus, à toutes les qualités', async () => {
  const ctx2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 100 }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } }), had = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
  try {
    const { Riders } = await load('riders.js'), { QUALITY } = await load('engine.js'), { COL, ST, ROW_W } = await load('rider-shading.js'), T = await import('three');
    const camera = new T.PerspectiveCamera(30, 1, 0.05, 50); camera.position.set(-2.7, 1.5, -4);
    for (const q of ['mobile', 'moyenne'].filter((k) => QUALITY[k])) {
      const riders = new Riders({
        engine: { renderer: null, scene: new T.Scene(), camera, Q: QUALITY[q], prepare: (m) => m, csm: null }, atmo: { u: { uWet: { value: 0 } } }, terrain: { heightAt: () => 0 }, halfAt: () => 3,
        path: { sample: (s, o) => Object.assign(o || {}, { x: 0, y: -0.04, z: s, tx: 0, tz: 1, rx: 1, rz: 0, grade: 0, curv: 0 }) },
      }, { me: { gear: {} } });
      riders.onlySeen = false;
      const cost = (sized) => {
        riders.state.clear(); riders.set(SIZES.map(([, body], i) => ({ id: i ? 'b' + i : 'me', name: 'x' + i, color: '#36c', kind: i ? 'bot' : 'avatar', sex: 'm', s: i * 2, lat: 0, v: 10, P: 200, cp: 280, body: sized ? body : undefined })), 'me');
        for (let i = 0; i < 3; i++) riders.update(1 / 60, camera);
        const out = { draws: 0, tris: 0, verts: 0, attrs: 0 };
        riders.group.traverse((m) => { if (m.isInstancedMesh && m.count) { const g = m.geometry; out.draws++; out.tris += m.count * g.index.count / 3; out.verts += m.count * g.attributes.position.count; out.attrs = Math.max(out.attrs, Object.keys(g.attributes).length); } });
        return out;
      };
      const plain = cost(false), at = (row, k) => riders.boneData[row * ROW_W * 4 + COL.STATE * 4 + ST.build + k];
      for (let r = 0; r < SIZES.length; r++) for (let k = 0; k < 16; k++) assert.equal(at(r, k), 0, 'sans mesures : le corps modelé');
      const sized = cost(true); assert.deepEqual(sized, plain, q); assert.ok(sized.tris > 5000 && sized.draws >= 3);
      assert.ok(at(0, 3) < 0 && at(2, 3) > 0, 'cuisses du grimpeur et du sprinteur');
      const eye = riders.list.map((o) => o._eye); assert.ok(eye[0] < -0.05 && eye[3] > 0.05, 'les yeux suivent la taille : ' + eye.map((x) => x.toFixed(3)));
      // son corps change en cours de route : il se refait ; les mesures disparaissent : le corps modelé revient
      const o = riders.list[1], a = riders.state.get(o.id), f = a.fit; o.body = [...o.body]; riders.update(1 / 60, camera); assert.equal(a.fit, f, 'même corps : rien à refaire');
      o.body = [190, 80, '']; riders.update(1 / 60, camera); assert.notEqual(a.fit, f); o.body = undefined; riders.update(1 / 60, camera); assert.ok(!a.fit.state && o._eye === 0);
      riders.dispose();
    }
  } finally { globalThis.document = had; }
});

test('gabarit : les adversaires « de ton niveau » ont chacun leur taille, autour de la tienne, sans rien changer à leur poids ni à leur puissance', () => {
  const { PYR: P, makeProfile, setupFor, DEFAULT_RIDER, DEFAULT_BIKE } = require('./helpers'), { course } = setupFor(makeProfile([{ len: 5000, grade: 0 }]));
  const field = (rider, level = 'equal', seed = 7, sizes = true) => P.race.addBots(P.race.create({ course, rules: {}, seed, gustSeed: 1 }), { n: 179, level, rider: Object.assign({}, DEFAULT_RIDER, rider), bike: DEFAULT_BIKE, v0: 5, sizes });
  const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length, bmi = (b) => b[1] / (b[0] / 100) ** 2;
  for (const [cm, kg] of [[178, 72], [160, 50], [195, 92], [175, 100]]) for (const level of ['weaker', 'equal', 'mixed']) {
    const bots = field({ height: cm, weight: kg }, level), h = bots.map((r) => r.body[0]), who = `${cm}/${kg} ${level}`;
    near(mean(h), cm, 0.012 * cm, who + ' : taille moyenne'); assert.ok(new Set(h).size >= 12, who + ' : tailles variées');
    assert.ok(Math.min(...h) >= cm * 0.92 && Math.max(...h) <= cm * 1.08, who + ' : ' + Math.min(...h) + '–' + Math.max(...h));
    for (const r of bots) { near(bmi(r.body) / (kg / (cm / 100) ** 2), 1, 0.09, who + ' : corpulence proche de la tienne'); near(r.setup.aRef, P.physics.frontalRef(r.body[0], r.setup.mRider), 1e-9, who + ' : la même taille pour la prise au vent et pour la vue'); }
    const by = bots.slice().sort((a, b) => a.setup.mRider - b.setup.mRider); assert.ok(mean(by.slice(-60).map((r) => r.body[0])) > mean(by.slice(0, 60).map((r) => r.body[0])) + 0.03 * cm, who + ' : les plus lourds sont plus grands');
  }
  // tirage à part : poids et puissance d'avant ; même graine, mêmes tailles
  const a = field({}), b = field({}); assert.deepEqual(a.map((r) => r.body), b.map((r) => r.body)); assert.notDeepEqual(a.map((r) => r.body[0]), field({}, 'equal', 8).map((r) => r.body[0]));
  const plain = field({}, 'equal', 7, false), pw = (l) => l.map((r) => [r.setup.mRider, r.athlete.cp, r.bot.sprint, r.bot.climb]); assert.deepEqual(pw(a), pw(plain));
  assert.ok(plain.every((r) => r.body[0] === DEFAULT_RIDER.height), 'sans « sizes » : la taille du joueur');
  assert.match(require('fs').readFileSync(path.join(__dirname, '..', 'Commun/js/jeu/tab-game.js'), 'utf8'), /addBots\(race, \{[^}]*sizes: true/, 'le jeu le demande');
  // le joueur porte le nom d'un pro : ses adversaires n'en prennent pas le type
  assert.ok(field({ name: 'Tadej Pogačar' }).every((r) => r.body[2] === ''));
});
