/* author : Hugo Joudrier-Faure */
/* Tests de Virtual Ride 3D Réaliste (VirtualRide3DRealiste/) : les coureurs — animation (machine à états, ressorts, gestes, prises),
 * queue de cheval, public, chaîne du vélo : fonctions pures des modules js/rider-*.js, hair.js et bike.js. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));

const load = (f) => import(pathToFileURL(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', f)).href);

async function model(sex = 'm') {
  const [A, K, B, H] = await Promise.all(['rider-anim.js', 'bike.js', 'body.js', 'hair.js'].map(load));
  const L = K.frameLayout('aero'), morph = B.morphology(sex), seat = K.plan(L, 'hoods', false, morph), J = B.restJoints(seat, L.BB, morph);
  const rest = H.ponytailRest(J, morph);
  const M = { plans: { seat, stand: K.plan(L, 'hoods', true, morph), tops: K.plan(L, 'tops', false, morph) }, morph, layout: L, restInv: B.restInverse(J), hair: sex === 'f' ? { rest, inv: H.ponytailInverse(rest) } : null };
  const D = new Float32Array((B.BONES.length + 3) * 16), ctx = { cp: 280, grade: 0, kappa: 0, ahead: 0, wet: 0, feed: false, bottle: true, win: 0, toLine: 1e9 };
  const run = (a, o, c, T, see) => { for (let t = 0; t < T; t += 1 / 60) { A.advance(a, o, 1 / 60, Object.assign({}, ctx, c)); a.v = o.v; const J2 = A.poseRider(M, a, D, 0, 1 / 60); for (const x of D) assert.ok(Number.isFinite(x), 'matrices finies'); if (see) see(J2, t); } };
  const rider = (h = 12345) => { const a = A.newState(h, 0, 0); a.pony = new H.Ponytail(); a.drinkT = 1e9; return a; };
  return { A, K, B, H, L, M, D, run, rider };
}

test('coureurs : assis, les mains restent sur le cintre et les pieds sur les pédales', async () => {
  const { M, run, rider, L } = await model(), a = rider();
  run(a, { v: 10, P: 200 }, {}, 4, (J, t) => {
    if (t < 1) return;
    for (const [i, s] of [[0, 'L'], [1, 'R']]) {
      const grip = J['wr' + s].clone().lerp(J['hd' + s], 0.7);
      assert.ok(grip.distanceTo(M.plans.seat.hands[i]) < 0.03, 'main à ' + grip.distanceTo(M.plans.seat.hands[i]).toFixed(3) + ' m de sa prise');
      assert.ok(Math.abs(J['pedal' + s].distanceTo(L.BB) - Math.hypot(0.17, J['pedal' + s].x)) < 0.02, 'pédale sur son cercle');
    }
  });
});

test('coureurs : se lever commence par un tassement, dépasse puis se pose ; se rasseoir revient à zéro', async () => {
  const { run, rider } = await model(), a = rider(), x = [];
  run(a, { v: 6, P: 320 }, { grade: 0.08 }, 2);
  run(a, { v: 6, P: 320, standing: true }, { grade: 0.08 }, 3, () => x.push(a.st.x));
  assert.ok(Math.min(...x) < -0.01, 'anticipation'); assert.ok(Math.max(...x) > 1.02 && Math.max(...x) < 1.25, 'prolongement'); assert.ok(Math.abs(x[x.length - 1] - 1) < 0.02, 'posé');
  run(a, { v: 6, P: 200 }, {}, 3);
  assert.ok(Math.abs(a.st.x) < 0.02); assert.strictEqual(a.mode, 'seated');
});

test('coureurs : jambes jamais tendues en danseuse ni au sprint', async () => {
  const { M, run, rider } = await model(), a = rider(), max = M.morph.thigh + M.morph.shin;
  const see = (J) => { for (const s of ['L', 'R']) assert.ok(J['hip' + s].distanceTo(J['an' + s]) < max * 0.997, 'jambe pliée'); };
  run(a, { v: 6, P: 330, standing: true }, { grade: 0.08 }, 4, see);
  run(a, { v: 15, P: 900, standing: true }, {}, 4, see);
  assert.strictEqual(a.mode, 'sprint');
});

test('coureurs : en danseuse, le corps reste vertical et c\'est le vélo qui passe d\'un côté à l\'autre', async () => {
  for (const sway of [0.8, 1.15]) for (const sex of ['m', 'f']) for (const o of [{ v: 6, P: 330, standing: true }, { v: 15, P: 900, standing: true }]) {
    const { M, run, rider } = await model(sex), a = rider(), arm = M.morph.upperArm + M.morph.foreArm;
    a.style.sway = sway;
    let bike = 0, away = 0, n = 0;
    // position latérale dans le monde : le vélo tourne autour du contact des pneus (+ : son haut va vers x < 0)
    const X = (p) => p.x * Math.cos(a.sway) - p.y * Math.sin(a.sway), Y = (p) => p.x * Math.sin(a.sway) + p.y * Math.cos(a.sway);
    run(a, o, { grade: 0.05 }, 6, (J, t) => {
      if (t < 3) return;
      n++; bike = Math.max(bike, Math.abs(a.sway));
      // la pédale du côté x < 0 pousse quand sin(manivelle) > 0 : le haut du vélo part alors vers x > 0
      if (Math.abs(Math.sin(a.crank)) < 0.3 || Math.sin(a.crank) * a.sway < 0) away++;
      // le corps suit le vélo de moins d'un tiers (1 cm près) : le haut du vélo passe sous lui
      for (const k of ['pelvis', 'neck', 'head']) assert.ok(Math.abs(X(J[k])) < 0.33 * Math.abs(a.sway) * Y(J[k]) + 0.01, k + ' à ' + X(J[k]).toFixed(3) + ' m de l\'aplomb des roues, vélo à ' + a.sway.toFixed(3));
      assert.ok(Math.abs(X(J.neck)) < 0.04, 'tête et épaules presque immobiles');
      assert.ok(Math.abs(Y(J.shL) - Y(J.shR)) < 0.03 && Math.abs(Y(J.hipL) - Y(J.hipR)) < 0.03, 'épaules et bassin de niveau');
      for (const s of ['L', 'R']) assert.ok(J['sh' + s].distanceTo(J['wr' + s]) < arm - 0.07, 'bras assez long');
    });
    assert.ok(bike > 0.08 && bike < 0.25, 'vélo penché de ' + bike.toFixed(3)); assert.strictEqual(away, n, 'le vélo s\'écarte de la jambe qui pousse');
  }
});

test('coureurs : boire — la main prend le bidon dans la cage, le porte à la bouche, le repose', async () => {
  const { A, B, L, run, rider, D } = await model(), a = rider();
  run(a, { v: 9, P: 150 }, {}, 2);
  const col = (B.BONES.length + 2) * 16;                            // la gourde : après les os et la queue de cheval
  a.drinkT = 0;
  let cage = 9, high = 0, lift = 0;
  run(a, { v: 9, P: 150 }, {}, A.DRINK_T + 1, (J) => {
    if (a.drink < 0) return;
    const hand = J.wrL.clone().lerp(J.hdL, 0.7);
    if (a.drink > 0.45 && a.drink < 0.58) lift = Math.max(lift, Math.abs(D[col + 13]));
    if (a.drink < 0.25) cage = Math.min(cage, hand.distanceTo(L.bottle.center));
    if (a.drink > 0.45 && a.drink < 0.58) high = Math.max(high, hand.y / J.head.y);
  });
  assert.ok(cage < 0.12, 'main à ' + cage.toFixed(3) + ' m du bidon'); assert.ok(high > 0.88 && lift > 0.2, 'bidon à la bouche');
  assert.ok(a.drink < 0); for (let k = 0; k < 16; k++) assert.ok(Math.abs(D[col + k] - (k % 5 === 0 ? 1 : 0)) < 1e-6, 'bidon rendu à sa cage');
  // un effort violent interrompt le geste
  a.drinkT = 0; run(a, { v: 9, P: 150 }, {}, 1); assert.ok(a.drink > 0);
  run(a, { v: 9, P: 900 }, {}, 0.8); assert.ok(a.drink < 0, 'geste abandonné');
});

test('coureurs : victoire, bras levés au-dessus de la tête puis mains reposées', async () => {
  const { A, run, rider } = await model(), a = rider();
  run(a, { v: 14, P: 300 }, {}, 2);
  let top = -1; run(a, { v: 14, P: 300 }, { win: 1, toLine: 20, cel: 0 }, 2.5, (J) => { top = Math.max(top, Math.min(J.hdL.y, J.hdR.y) - J.head.y); });
  assert.ok(top > 0.05, 'mains ' + top.toFixed(2) + ' m au-dessus de la tête');
  run(a, { v: 3, P: 0, fin: true }, { toLine: -9 }, A.VICTORY_T + 2);
  assert.ok(Math.abs(a.vic.x) < 0.03);
});

test('coureurs : chacun son style, et le même à chaque course', async () => {
  const { A } = await model(), s = [1, 2, 3, 4].map((h) => A.newState(h * 7919, 0, 0).style.cad);
  assert.strictEqual(new Set(s).size, 4);
  assert.deepStrictEqual(A.newState(77, 0, 0).style, A.newState(77, 0, 0).style);
});

test('coureurs : la queue de cheval garde sa longueur et se couche dans le vent', async () => {
  const { run, rider } = await model('f'), ext = (v) => { const a = rider(5); run(a, { v, P: 150 }, {}, 4, () => { const p = a.pony.p; for (let i = 1; i < 3; i++) assert.ok(Math.abs(p[i].distanceTo(p[i - 1]) - 0.115) < 0.03); }); return a.pony.p[0].z - a.pony.p[2].z; };
  assert.ok(ext(18) > ext(3) + 0.02, 'plus couchée à 65 km/h qu’à 11 km/h');
});

test('coureurs : public — seize poses animées, pieds au sol, mains à portée', async () => {
  const C = await load('rider-crowd.js');
  for (let k = 0; k < C.CROWD_ROWS; k++) for (let t = 0; t < 6; t += 0.21) {
    const J = C.crowdJoints(k, t);
    for (const s of ['L', 'R']) { assert.ok(J['an' + s].y > 0.085 && J['an' + s].y < 0.25); assert.ok(J['wr' + s].distanceTo(J['sh' + s]) < 0.56); assert.ok(J['hip' + s].distanceTo(J['an' + s]) < 0.86); }
  }
});

test('coureurs : la chaîne est une boucle fermée qui engrène le plateau et le pignon', async () => {
  const { K, L } = await model(), { pts } = K.chainPath(L.BB);
  assert.ok(pts[0].distanceTo(pts[pts.length - 1]) < 1e-9);
  assert.ok(Math.abs(Math.max(...pts.map((p) => p.z)) - (L.BB.z + 0.0995)) < 0.003);
  assert.ok(pts.every((p) => p.y > 0.12 && p.x === -0.0515));
});

test('coureurs : la vitrine (sans cascades d\'ombres, sans atmosphère) construit, équipe et anime son cycliste', async () => {
  // même « monde » que js/vitrine.js : csm null, prepare neutre ; seule la planche des dossards demande un canevas, ici factice
  const ctx2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 100 }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  const had = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
  try {
    const { Riders } = await load('riders.js'), { QUALITY } = await load('engine.js'), T = await import('three');
    const src = require('fs').readFileSync(path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js', 'vitrine.js'), 'utf8');
    assert.match(src, /csm: null/, 'la vitrine n\'a pas de cascades : si cela change, ce test doit suivre');
    const camera = new T.PerspectiveCamera(30, 1, 0.05, 50); camera.position.set(-2.7, 1.5, 1.4);
    const world = {
      engine: { renderer: null, scene: new T.Scene(), camera, Q: QUALITY.moyenne, prepare: (m) => m, csm: null },
      atmo: { u: { uWet: { value: 0 } } }, terrain: { heightAt: () => 0 }, halfAt: () => 3,
      path: { sample: (s, o) => Object.assign(o || {}, { x: 0, y: -0.04, z: 0, tx: 0, tz: 1, rx: 1, rz: 0, grade: 0, curv: 0 }) },
    };
    const me = { id: 'me', name: 'Toi', color: '#eb6834', kind: 'avatar', s: 0, lat: 0, v: 3.5, P: 150, cp: 280 };
    const riders = new Riders(world, { me: { gear: { frame: 'alu', wheels: 'alu' } }, noBots: true });
    for (const gear of [null, { frame: 'tt', wheels: 'disc', position: 'tt_pro', helmet: 'tt', clothing: 'skinsuit_tt', sex: 'f' }]) {
      if (gear) riders.setGear(gear);
      riders.set([me], 'me');
      for (let i = 0; i < 5; i++) riders.update(1 / 60, camera);
      const M = [...riders.models.values()][0];
      assert.ok(M.fine.mesh.count >= 1 && M.bike.mesh.count >= 1, 'le cycliste et son vélo sont dessinés');
      for (const x of riders.boneTex.image.data.subarray(0, 16 * 18)) assert.ok(Number.isFinite(x), 'os finis');
    }
  } finally { globalThis.document = had; }
});

test('coureurs : en course, le gagnant célèbre à la ligne du monde ; détaché, il commence avant ; les deux suivants font un geste sobre', async () => {
  const ctx2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 100 }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  const had = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
  try {
    const { Riders } = await load('riders.js'), { QUALITY } = await load('engine.js'), { SOBER, isSad } = await load('celebrations.js'), T = await import('three');
    const camera = new T.PerspectiveCamera(30, 1, 0.05, 50); camera.position.set(-2.7, 1.5, 995);
    const make = () => new Riders({
      engine: { renderer: null, scene: new T.Scene(), camera, Q: QUALITY.moyenne, prepare: (m) => m, csm: null },
      atmo: { u: { uWet: { value: 0 } } }, terrain: { heightAt: () => 0 }, halfAt: () => 3, route: { sStart: 250, sEnd: 1000 },   // ce que le vrai monde fournit (world.js)
      path: { sample: (s, o) => Object.assign(o || {}, { x: 0, y: -0.04, z: s, tx: 0, tz: 1, rx: 1, rz: 0, grade: 0, curv: 0 }) },
    }, { me: { gear: {} } });
    const who = (id, s, o) => Object.assign({ id, name: id, color: '#36c', kind: id === 'me' ? 'avatar' : 'bot', s, lat: 0, v: 12, P: 200, cp: 280, fin: false }, o);
    const play = (R, list, n = 3) => { R.set(list, 'me'); for (let i = 0; i < n; i++) R.update(1 / 60, camera); return (id) => R.state.get(id); };
    let R = make(), at = play(R, [who('me', 990), who('b', 985)]);
    assert.equal(at('me').vicT, -1, 'au sprint : pas avant la ligne');
    R.cel = 77; at = play(R, [who('me', 1004, { fin: true, pl: 1, P: 0 }), who('b', 1001, { fin: true, pl: 2, P: 0, ally: true }), who('d', 999, { fin: true, pl: 3, P: 0 }), who('c', 980)]);
    assert.ok(at('me').vicT > 0 && at('me').cel === 77, 'la célébration tirée par le jeu'); assert.ok(at('b').vicT > 0 && SOBER.includes(at('b').cel), 'le gagnant est son équipier'); assert.ok(at('d').vicT > 0 && isSad(at('d').cel), 'battu par une autre équipe'); assert.equal(at('c').vicT, -1);
    R = make(); at = play(R, [who('me', 975), who('b', 800)]); assert.ok(at('me').vicT > 0, 'seul en tête : dès l\'approche de la ligne'); assert.equal(at('b').vicT, -1);
  } finally { globalThis.document = had; }
});

test('coureurs : dans les paliers légers, le niveau de détail tient à l\'écran et ne bat jamais d\'une image à l\'autre', async () => {
  const { pickLod, midOf } = await load('riders.js'), D = { fine: 5, mid: 6.5 };
  // au-delà de 90 coureurs, le corps intermédiaire s'arrête plus près (sauf sur téléphone)
  assert.equal(midOf({ mid: 60 }, 90), 60); assert.equal(midOf({ mid: 60 }, 180), 30); assert.equal(midOf(D, 180), 6.5);
  // un coureur dépasse et s'éloigne : au plus un changement par niveau, malgré une distance qui tremble
  let lod = pickLod(2, 3, D, true, true, true), n = 0;
  assert.equal(lod, 0);
  for (let k = 0; k < 400; k++) { const w = pickLod(lod, 3 + k * 0.03 + 0.4 * Math.sin(k * 2.1), D, true, true, true); if (w !== lod) { n++; lod = w; } }
  assert.ok(lod === 2 && n <= 2, n + ' changements');
  assert.equal(pickLod(0, 9, D, true, true, true), 0, 'gardé tant qu\'il est à l\'écran');
  assert.equal(pickLod(0, 9, D, true, true, false), 2, 'rendu dès qu\'il n\'y est plus');
  assert.equal(pickLod(0, 3, D, false, true, true), 1, 'la place va au plus proche');
  assert.equal(pickLod(1, 3, D, true, false, true), 1, 'lot plein');
});

test('roue arrière : une main reste au cintre, le vélo se lève puis se repose, la roue arrière ne quitte pas la route', async () => {
  const C = await load('celebrations.js'), T = await import('three'), wheels = C.CELEBRATIONS.map((x, i) => i).filter((i) => C.celebrate(i, 0).roue);
  assert.ok(wheels.length >= 10, `${wheels.length} roues arrière`);
  for (const sex of ['m', 'f']) {
    const { A, M, run, rider, L } = await model(sex);
    for (const i of wheels) {
      const n = C.nameOf(i), held = [0, 1].filter((s) => !C.celebrate(i, 0).arms[s]), a = rider(), side = held[0] ? 1 : -1; let top = 0, low = 9, turned = 0;
      assert.equal(held.length, 1, n); assert.ok(!C.SOBER.includes(i));
      run(a, { v: 11, P: 0, fin: false }, { toLine: 1e9 }, 3); assert.equal(a.roue.x, 0);
      run(a, { v: 11, P: 0, fin: true }, { toLine: -5, win: 1, cel: i }, 12, (J, t) => {
        const s = held[0] ? 'R' : 'L', grip = J['wr' + s].clone().lerp(J['hd' + s], 0.7), d = grip.distanceTo(A.steerPoint(M.plans.seat.hands[held[0]].clone(), L, a.bar));
        if (a.roue.x > 0.02) assert.ok(d < 0.05, `${n} (${sex}, ${t.toFixed(1)} s) : main à ${d.toFixed(3)} m du cintre`);
        // la roue avant tourne du côté du bras qui tire (la main est du côté x de même signe), et se repose droite
        turned = Math.max(turned, a.bar * side); if (a.roue.x > 0.3 && t > 2 && t < 7.5) assert.ok(a.bar * side > 0.1, `${n} : cintre à ${a.bar.toFixed(2)}`);
        if (a.roue.x < 0.05) assert.ok(Math.abs(a.bar) < 0.08, `${n} : roue avant droite près du sol (${a.bar.toFixed(2)})`);
        assert.equal(Math.sign(M.plans.seat.hands[held[0]].x), side);
        top = Math.max(top, a.roue.x); if (t > 2 && t < 7.5) low = Math.min(low, a.roue.x);
      });
      assert.ok(top > 0.5 && top < 1.1 && low > 0.1, `${n} : de ${low.toFixed(2)} à ${top.toFixed(2)} rad`); assert.ok(turned > 0.3 && turned < 0.55); assert.ok(a.roue.x < 0.01, `${n} : la roue avant est reposée`);
      // la vue dans les yeux du coureur ne bascule pas
      const b = rider(); run(b, { v: 11, P: 0, fin: true }, { toLine: -5, win: 1, cel: i, flat: true }, 2); assert.equal(b.roue.x, 0);
      // presque arrêté, il la fait en moins haut
      let small = 0; const c = rider();
      run(c, { v: 0, P: 0, fin: true }, { toLine: -50, win: 1, cel: i }, 8, () => { small = Math.max(small, c.roue.x); }); assert.ok(small > 0.2 && small < 0.5, `${n} : ${small.toFixed(2)}`);
    }
    assert.ok(L.rearAxle.z < 0);
  }
  // riders.js : la rotation se fait autour de l'axe de la roue arrière, vers le haut à l'avant
  const src = require('fs').readFileSync(path.join(__dirname, '..', 'VirtualRide3DRealiste/monde/js/riders.js'), 'utf8'), line = src.split('\n').find((l) => l.includes('makeRotationX(-a.roue.x)'));
  const axle = new T.Vector3(0, 0.34, -0.41), m = new T.Matrix4().makeTranslation(5, 1, 9);
  new Function('a', 'M', '_b', line.trim().replaceAll('this._m', 'this.m')).call({ m }, { roue: { x: 0.7 } }, { layout: { rearAxle: axle } }, new T.Matrix4());
  assert.ok(axle.clone().applyMatrix4(m).distanceTo(new T.Vector3(5, 1.34, 8.59)) < 1e-6, 'l\'axe arrière n\'a pas bougé'); assert.ok(new T.Vector3(0, 0.34, 0.58).applyMatrix4(m).y > 1.9, 'la roue avant est en l\'air');
});

test('matériel : aucune marque, le nom du jeu sur le vélo et la tenue, la hauteur sur les jantes de carbone, et pas de socle dans la vitrine', async () => {
  const read = (f) => require('fs').readFileSync(path.join(__dirname, '..', 'VirtualRide3DRealiste/monde/js', f), 'utf8');
  const shade = read('rider-shading.js'), bike = read('rider-bike.js'), show = read('vitrine.js');
  assert.doesNotMatch(shade, /ALTISUD|CIMES 21|NORVENT|RIVAGE|AUBRAC/);
  assert.match(shade, /write\('WATTLAS', 2\)/); assert.match(shade, /write\('CARBON' \+ mm, 3 \+ i\)/);
  assert.match(bike, /word2\(uv, 2\.0\)/, 'cadre : le nom du jeu');
  assert.doesNotMatch(show, /trainer|BoxGeometry/, 'ni pied ni cale sous les roues');
  // la hauteur inscrite est celle de la jante montée : rang en partie entière du rayon (aTex.w)
  const B = await import('../VirtualRide3DRealiste/monde/js/bike.js');
  const mark = (g) => { const T = g.attributes.aTex; let m = 0; for (let i = 0; i < T.count; i++) if (T.getZ(i) % 100 === B.STUFF.RIM) m = Math.max(m, Math.floor(T.getW(i))); return m ? B.RIM_MM[m - 1] : 0; };
  for (const [wheels, front, rear] of [['climb', 30, 30], ['c45', 45, 45], ['c65', 60, 60], ['c80', 80, 80], ['disc', 80, 0], ['piste', 55, 0], ['alu', 0, 0], ['box', 0, 0]]) {
    const b = B.buildBike(B.normGear({ wheels })); assert.equal(mark(b.front), front, wheels + ' avant'); assert.equal(mark(b.rear), rear, wheels + ' arrière');
    b.front.computeBoundingBox(); assert.ok(Math.abs(b.front.boundingBox.min.y + b.layout.frontAxle.y) < 0.002, 'le pneu touche le sol');
  }
});

test('coureurs hors champ : ni devant, ni au bord, ni dans un lac miroir, on ne les dessine pas ; les autres toujours', async () => {
  const { inView, mirrorLevel } = await load('riders.js'), THREE = await import('three');
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 2000), F = new THREE.Frustum(), V = new THREE.Vector3();
  const look = (y, ty) => { cam.position.set(0, y, 0); cam.lookAt(0, ty, -20); cam.updateMatrixWorld(); F.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); };
  look(1.6, 1.4);
  assert.ok(inView(F, 0, 0, -10)); assert.ok(!inView(F, 0, 0, 10)); assert.ok(!inView(F, 0, 0, 3)); assert.ok(!inView(F, 40, 0, -10));
  // rien de visible n'est écarté : un point du coureur (jusqu'aux bras levés) ou de son vélo dans l'image suffit à le garder
  let shown = 0, hidden = 0;
  for (let x = -30; x <= 30; x += 0.7) for (let z = -40; z <= 8; z += 0.9) {
    let on = false; for (const [dx, dy, dz] of [[0, 0, -0.95], [0, 0, 0.95], [0.85, 2.3, 0], [-0.85, 2.3, 0], [0.9, 1.4, 0], [-0.9, 1.4, 0]]) if (F.containsPoint(V.set(x + dx, dy, z + dz))) on = true;
    if (on) { shown++; assert.ok(inView(F, x, 0, z), `${x} ${z}`); } else if (!inView(F, x, 0, z)) hidden++;
  }
  assert.ok(shown > 500 && hidden > 1000);
  // la caméra regarde l'eau : le coureur sur la berge est au-dessus du cadre, son reflet est dedans
  look(4, -16); assert.ok(!inView(F, 0, 8, -8)); assert.ok(inView(F, 0, 8, -8, 2)); assert.ok(!inView(F, 0, 8, 12, 2));
  assert.equal(mirrorLevel(null), null); assert.equal(mirrorLevel({ on: false }), null); assert.equal(mirrorLevel({ on: true, uniforms: { uMiroir: { value: { x: 412 } } } }), 412);
});

test('coureurs : l\'épaule suit le bras (l\'omoplate monte quand il se lève), sans torsion du coude ; au guidon, elle ne bouge pas', async () => {
  const { B, L, M, D, run, rider } = await model(), C = await load('celebrations.js'), T = await import('three');
  const lift = (J) => { const up = J.neck.clone().sub(J.chest).normalize(); return ['shL', 'shR'].map((k) => J[k].clone().sub(J.neck).dot(up)); };
  const m = (b) => new T.Matrix4().fromArray(D, B.B[b] * 16), turn = (a, b) => new T.Quaternion().setFromRotationMatrix(m(a)).angleTo(new T.Quaternion().setFromRotationMatrix(m(b)));
  const pose = (name) => { let last; run(rider(), { v: 10, P: 100 }, name ? { win: 1, toLine: 20, cel: C.byName(name) } : {}, 2.5, (J) => { last = J; }); return last; };
  const road = lift(pose(null)), rest = lift(B.restJoints(M.plans.seat, L.BB, M.morph));
  for (const i of [0, 1]) assert.ok(Math.abs(road[i] - rest[i]) < 0.01, 'au guidon, épaule en place');
  const sky = lift(pose('Les bras au ciel'));
  for (const i of [0, 1]) assert.ok(sky[i] - road[i] > 0.035 && sky[i] - road[i] < 0.075, `bras au ciel : épaule montée de ${(sky[i] - road[i]).toFixed(3)} m`);
  for (const name of ['Les bras en V', 'Les bras au ciel', 'Les bras en croix', 'Les biceps', 'Les bras croisés', 'Les mains sur les hanches']) {
    const J = pose(name);
    for (const s of ['L', 'R']) {
      // l'omoplate est à mi-chemin du thorax et du bras ; l'avant-bras ne tourne pas plus que le coude ne plie, à la demi-torsion de la main près
      assert.ok(turn('chest', 'clav' + s) < turn('chest', 'uarm' + s) + 0.35, name + ' : omoplate entre thorax et bras');
      for (const [a, b, at] of [['uarm', 'farm', 'el'], ['clav', 'uarm', 'sh']]) {
        const p = J[at + s].clone().applyMatrix4(m(a + s).invert()).applyMatrix4(m(b + s));
        assert.ok(p.distanceTo(J[at + s]) < 1e-3, `${name} : ${a} et ${b} se rejoignent (${p.distanceTo(J[at + s]).toFixed(4)} m)`);
      }
    }
  }
});

test('coureurs : le maillot élastique passe tout droit de la poitrine au ventre, et du col à la poitrine, selon la tenue', async () => {
  const B = await load('body.js'), K = await load('bike.js'), L = K.frameLayout('alu');
  for (const sex of ['m', 'f']) for (const [pos, clothing] of [['hoods', 'aero'], ['drops', 'fitted'], ['hoods', 'loose'], ['tt', 'skinsuit']]) {
    const mo = B.morphology(sex), J = B.restJoints(K.plan(L, pos, false, mo), L.BB, mo);
    const g = B.buildBody(J, { helmet: 'road', clothing, glasses: 'sport', socks: 'classic', shoes: 'road', sex }, 0.012), P = g.attributes.position, loc = g.attributes.aLoc;
    const t = J.neck.clone().sub(J.pelvis), l = t.length(); t.normalize();
    // devant du buste (m sous la droite bassin-cou) le long de cette droite, sur une bande de demi-largeur w ; puis le plus grand creux sous un fil tendu
    const hollow = (w, from, to) => {
      const N = 24, at = new Array(N).fill(-9), line = [];
      for (let i = 0; i < P.count; i++) {
        if (loc.getW(i) !== (clothing === 'skinsuit' ? 8 : 0) || Math.abs(P.getX(i)) > w) continue;
        const y = P.getY(i) - J.pelvis.y, z = P.getZ(i) - J.pelvis.z, b = Math.floor(((y * t.y + z * t.z) / l - from) / (to - from) * N);
        if (b >= 0 && b < N) at[b] = Math.max(at[b], z * t.y - y * t.z);
      }
      at.forEach((h, i) => { if (h > 0) line.push([i, h]); });
      assert.ok(line.length > 12, 'le devant du buste est mesuré');
      let m = 0;
      for (const a of line) for (const b of line) for (const c of line) if (c[0] > a[0] && c[0] < b[0]) m = Math.max(m, a[1] + (b[1] - a[1]) * (c[0] - a[0]) / (b[0] - a[0]) - c[1]);
      return m * 1000;
    };
    const chest = hollow(0.08, 0.3, 0.95), neck = hollow(0.025, 0.72, 1.05);
    assert.ok(chest < 9, `${sex} ${pos} ${clothing} : creux de ${chest.toFixed(0)} mm sous la poitrine`);
    assert.ok(neck < 4, `${sex} ${pos} ${clothing} : creux de ${neck.toFixed(0)} mm sous le col`);
  }
});

test('coureurs : base du cou : fine, sans bosse sous le col, ni dôme entre les épaules quand les bras se lèvent', async () => {
  const C = await load('celebrations.js');
  for (const sex of ['m', 'f']) {
    const { B, M, D, run, rider, L } = await model(sex), J0 = B.restJoints(M.plans.seat, L.BB, M.morph);
    const g = B.buildBody(J0, { helmet: 'road', clothing: 'aero', glasses: 'sport', socks: 'classic', shoes: 'road', sex }, 0.012);
    const P = g.attributes.position, I = g.attributes.skinIndex.array, W = g.attributes.skinWeight.array, loc = g.attributes.aLoc;
    // largeur du cou (mm) au plus mince, entre le col et la mâchoire
    const up = J0.head.clone().sub(J0.neck).normalize(), wide = [0, 0, 0];
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i) - J0.neck.y, z = P.getZ(i) - J0.neck.z, k = Math.floor((y * up.y + z * up.z - 0.06) / 0.012);
      if (k >= 0 && k < 3 && Math.hypot(P.getX(i), y, z) < 0.2) wide[k] = Math.max(wide[k], 2000 * Math.abs(P.getX(i)));
    }
    const neck = Math.min(...wide), fit = sex === 'f' ? [98, 112] : [106, 120];
    assert.ok(neck > fit[0] && neck < fit[1], `${sex} : cou de ${neck.toFixed(0)} mm de large`);
    // par centimètre depuis l'axe : le point le plus haut (le long du buste) et le plus en avant à la hauteur du cou (mm)
    const shape = (name) => {
      let J; run(rider(), { v: 10, P: 100 }, name ? { win: 1, toLine: 20, cel: C.byName(name) } : {}, 2.5, (q) => { J = q; });
      const t = J.neck.clone().sub(J.chest).normalize(), top = new Array(18).fill(-99), front = new Array(18).fill(-99);
      for (let i = 0; i < P.count; i++) {
        if (loc.getW(i) > 2) continue;
        const p = [0, 0, 0];
        for (let k = 0; k < 4; k++) { const w = W[i * 4 + k], o = I[i * 4 + k] * 16; for (let a = 0; a < 3; a++) p[a] += w * (D[o + a] * P.getX(i) + D[o + 4 + a] * P.getY(i) + D[o + 8 + a] * P.getZ(i) + D[o + 12 + a]); }
        const y = p[1] - J.neck.y, z = p[2] - J.neck.z, k = Math.floor(Math.abs(p[0] - J.neck.x) * 100), h = y * t.y + z * t.z;
        if (k < 18 && h < 0.2) { top[k] = Math.max(top[k], h * 1000); if (Math.abs(h) < 0.01) front[k] = Math.max(front[k], (z * t.y - y * t.z) * 1000); }
      }
      return { top, front };
    };
    const { front } = shape(null), dip = front[0] - Math.min(...front.slice(5, 13).filter((v) => v > 0));
    assert.ok(dip < 36, `${sex}, au guidon : le centre ressort de ${dip.toFixed(0)} mm sous le col`);
    for (const n of ['Les bras en V', 'Les bras au ciel']) {
      const { top } = shape(n); let dome = 0;
      for (let a = 9; a < 17; a++) for (let b = a + 1; b < 18; b++) dome = Math.max(dome, top[a] - top[b]);
      assert.ok(dome < 7, `${sex}, ${n} : dôme de ${dome.toFixed(0)} mm autour du cou`);
    }
  }
});

test('coureurs : de profil, le dos est un seul arc, sans bosse d\'omoplate ; bras levés, l\'épaule est au milieu du buste', async () => {
  const C = await load('celebrations.js');
  for (const sex of ['m', 'f']) {
    const { B, M, D, run, rider, L } = await model(sex);
    const pose = (c, T) => { let last; run(rider(), { v: 10, P: 150 }, c, T, (J) => { last = J; }); return last; };
    const g = B.buildBody(B.restJoints(M.plans.seat, L.BB, M.morph), { helmet: 'road', clothing: 'skinsuit', glasses: 'sport', socks: 'classic', shoes: 'road', sex }, 0.016);
    const P = g.attributes.position, I = g.attributes.skinIndex.array, W = g.attributes.skinWeight.array, loc = g.attributes.aLoc;
    // silhouette du buste, le long de la droite bassin-cou : bosse (ce que le haut du dos gagne sur le milieu) et place des épaules (0 : poitrine, 1 : dos)
    const side = (J) => {
      const t = J.neck.clone().sub(J.pelvis), l = t.length(); t.normalize();
      const along = (y, z) => (y - J.pelvis.y) * t.y + (z - J.pelvis.z) * t.z, up = (y, z) => (y - J.pelvis.y) * t.z - (z - J.pelvis.z) * t.y;
      const back = new Array(8).fill(-9); let lo = 9, hi = -9;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i); if (loc.getW(i) !== 8 || Math.abs(x) > 0.14) continue;
        let y = 0, z = 0;
        for (let k = 0; k < 4; k++) { const w = W[i * 4 + k], o = I[i * 4 + k] * 16; y += w * (D[o + 1] * x + D[o + 5] * P.getY(i) + D[o + 9] * P.getZ(i) + D[o + 13]); z += w * (D[o + 2] * x + D[o + 6] * P.getY(i) + D[o + 10] * P.getZ(i) + D[o + 14]); }
        const s = along(y, z) / l, h = up(y, z), b = Math.floor((s - 0.4) / 0.6 * 8);
        if (b >= 0 && b < 8) back[b] = Math.max(back[b], h);
        if (Math.abs(s - 0.84) < 0.06 && Math.abs(x) < 0.1) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
      }
      return { hump: Math.max(...back.slice(3)) - back[2], depth: ['shL', 'shR'].map((k) => (up(J[k].y, J[k].z) - lo) / (hi - lo)) };
    };
    const road = side(pose({}, 2));
    assert.ok(road.hump < 0.004, `${sex}, au guidon : bosse de ${(road.hump * 1000).toFixed(0)} mm`);
    for (const n of ['Les bras en V', 'Le poing levé']) {
      const r = side(pose({ win: 1, cel: C.byName(n), toLine: 20 }, 2.5));
      const up = Math.max(...r.depth);
      assert.ok(r.hump < 0.008, `${sex}, ${n} : bosse de ${(r.hump * 1000).toFixed(0)} mm`);
      assert.ok(up > 0.45 && up < 0.68, `${sex}, ${n} : épaule à ${up.toFixed(2)} de l'épaisseur du buste`);
    }
  }
});

test('vélo : aucune pièce n\'est à l\'envers (bidons, bouchons, moyeux, roue pleine), à tous les niveaux de détail', async () => {
  const { buildBike, normGear, STUFF } = await load('bike.js'), NAMES = Object.fromEntries(Object.entries(STUFF).map(([k, v]) => [v, k]));
  // on vise le vélo de partout : la première face rencontrée doit nous regarder, sinon on voit l'intérieur de la pièce
  const flipped = (g, rays) => {
    const P = g.attributes.position.array, T = g.attributes.aTex, I = g.index.array, n = I.length / 3, out = {}; let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < rays; r++) {
      const t0 = Math.floor(R() * n) * 3, th = R() * 6.283, z = 2 * R() - 1, c = Math.sqrt(1 - z * z), d = [c * Math.cos(th), z, c * Math.sin(th)], o = [0, 1, 2].map((k) => (P[I[t0] * 3 + k] + P[I[t0 + 1] * 3 + k] + P[I[t0 + 2] * 3 + k]) / 3 - 3 * d[k]); let best = 1e9, front = true, kind = 0;
      for (let t = 0; t < n; t++) {
        const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, e = I[t * 3 + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], x1 = P[b] - ax, y1 = P[b + 1] - ay, z1 = P[b + 2] - az, x2 = P[e] - ax, y2 = P[e + 1] - ay, z2 = P[e + 2] - az;
        const px = d[1] * z2 - d[2] * y2, py = d[2] * x2 - d[0] * z2, pz = d[0] * y2 - d[1] * x2, det = x1 * px + y1 * py + z1 * pz; if (Math.abs(det) < 1e-14) continue;
        const tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az, u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
        const qx = ty * z1 - tz * y1, qy = tz * x1 - tx * z1, qz = tx * y1 - ty * x1, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < 0 || u + v > 1) continue;
        const h = (x2 * qx + y2 * qy + z2 * qz) / det; if (h > 0 && h < best) { best = h; front = det > 0; kind = Math.round(T.array[I[t * 3] * T.itemSize + 2]) % 100; }
      }
      if (best < 1e9) { const w = out[NAMES[kind]] || (out[NAMES[kind]] = [0, 0]); w[front ? 0 : 1]++; }
    }
    return out;
  };
  for (const [gear, low] of [[{ frame: 'route', wheels: 'c35' }, 0], [{ frame: 'aero', wheels: 'disc' }, 0], [{ frame: 'gravel', wheels: 'c35' }, 0], [{ frame: 'route', wheels: 'c35' }, 1], [{ frame: 'route', wheels: 'c35' }, 2]]) {
    const parts = buildBike(normGear(gear), low); let seen = 0;
    for (const k of ['static', 'front', 'rear', 'crank']) if (parts[k] && parts[k].index) for (const [name, [ok, ko]] of Object.entries(flipped(parts[k], 1200))) { if (/^BOTTLE/.test(name)) seen += ok; if (name !== 'TEETH') assert.ok(ko <= 2 || ko < 0.08 * (ok + ko), `${gear.frame} ${low}, ${k} ${name} : ${ko} sur ${ok + ko} à l'envers`); }      // pignons : deux disques sans tranche
    assert.ok(seen > 20, 'bidons vus');
  }
});
