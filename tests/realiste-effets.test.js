/* author : Hugo Joudrier-Faure */
/* Tests de Virtual Ride 3D Réaliste : eau (vagues, courant, carte de flux), effets (recettes, bidons), sensations (événements de course,
 * vibrations, courbes), manette (appuis jamais perdus) et son (réglages, réponses impulsionnelles, banque, coût pour le processeur). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));

const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(MONDE, f)).href);
const rms = (d) => Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length);
const peak = (d) => d.reduce((a, x) => Math.max(a, Math.abs(x)), 0);

/* ---------- eau ---------- */

test('eau : sur un lac de montagne, le vent ne lève que quelques centimètres de clapot (pas de houle, donc pas de FFT)', async () => {
  const W = await imp('water-waves.js');
  const brise = W.fetchSea(5, 200), fort = W.fetchSea(15, 250);
  assert.ok(brise.Hs > 0.02 && brise.Hs < 0.06, 'brise : ' + brise.Hs);
  assert.ok(fort.Hs < 0.16 && fort.lambda < 2, 'vent fort : ' + fort.Hs + ' m, ' + fort.lambda + ' m');
  assert.ok(W.dispersion(2 * Math.PI / 10) / (2 * Math.PI / 10) > W.dispersion(2 * Math.PI) / (2 * Math.PI), 'les vagues longues vont plus vite');
});

test('eau : la tuile de clapot se répète (ondes entières), de pente normalisée, et la pente suit le vent', async () => {
  const W = await imp('water-waves.js'), L = 8, waves = W.clapotWaves(40, L, 256, 7321);
  assert.equal(waves.length, 40);
  let v = 0;
  for (const o of waves) {
    for (const k of [o.kx, o.kz]) { const m = k * L / (2 * Math.PI); assert.ok(Math.abs(m - Math.round(m)) < 1e-9); }
    v += 0.5 * (o.a * Math.hypot(o.kx, o.kz)) ** 2;
  }
  assert.ok(Math.abs(v - 1) < 1e-9);
  assert.deepEqual(waves, W.clapotWaves(40, L, 256, 7321), 'même graine, mêmes vagues');
  assert.ok(W.clapotSlope(0) > 0.02 && W.clapotSlope(12) > 2 * W.clapotSlope(1));
});

test('eau : les vagues longues restent assez douces pour ne jamais se replier, même par grand vent', async () => {
  const W = await imp('water-waves.js');
  for (const U of [1, 6, 14]) {
    const w = W.longWaves(U, 0.8, 0.6);
    assert.ok(w.length >= 2 && w.reduce((s, o) => s + o.q * o.k * o.a, 0) < 1, 'vent ' + U);
    assert.ok(w.every((o) => Math.abs(Math.hypot(o.dx, o.dz) - 1) < 1e-9 && Math.abs(o.w - W.dispersion(o.k)) < 1e-9));
  }
});

const river = () => { const n = 60, x = [], z = [], wl = [], rw = []; for (let i = 0; i < n; i++) { x.push(i * 20); z.push(12 * Math.sin(i / 6)); wl.push(100 - (i < 30 ? i * 0.02 : 0.6 + (i - 30) * 0.6)); rw.push(7); } return { x, z, wl, rw, n }; };

test('eau : le courant accélère et blanchit dans la pente ; rochers dans le lit, les mêmes pour tous les joueurs', async () => {
  const W = await imp('water-waves.js'), rv = river(), P = W.planRiver(rv, 42);
  assert.ok(P.speed[50] > 2 * Math.min(...P.speed.slice(5, 25)));
  assert.ok(P.rapid[50] > 0.8);
  assert.ok(P.rocks.length > 10 && P.rocks.every((r) => Math.abs(r.u) < 7));
  assert.deepEqual(P.rocks, W.planRiver(rv, 42).rocks);
  const p = W.riverPoint(rv, P, P.along[10], 0, {});
  assert.ok(Math.abs(p.x - rv.x[10]) < 1e-6 && Math.abs(p.z - rv.z[10]) < 1e-6);
});

test('eau : la carte de flux contourne un obstacle, écume dans son sillage et ralentit au bord', async () => {
  const W = await imp('water-waves.js'), rv = river(), P = W.planRiver(rv, 1, [{ x: 900, z: rv.z[45], r: 1.5 }]), pier = P.rocks.find((r) => r.pier);
  assert.ok(pier, 'pile de pont trouvée');
  P.rocks = [pier];
  const F = W.bakeFlux([rv], [P]), b = F.bands[0];
  const at = (s, u) => { const i = Math.round(s / b.dx), j = b.row0 + Math.floor((u / 7 * 0.5 + 0.5) * W.FLUX.ROWS), q = (j * F.w + i) * 4; return { vu: (F.data[q] / 255 * 2 - 1) * W.FLUX.UMAX, vs: F.data[q + 1] / 255 * W.FLUX.VMAX, foam: F.data[q + 2] / 255 }; };
  assert.ok(at(pier.s - 2, pier.u + 1.3).vu > 0.15 && at(pier.s - 2, pier.u - 1.3).vu < -0.15, 'le courant s\'écarte');
  assert.ok(at(pier.s + 4, pier.u).foam > at(pier.s - 6, pier.u).foam, 'sillage');
  assert.ok(at(500, 6.6).vs < 0.6 * at(500, 0).vs, 'bord lent');
  const o = [0, 0]; W.aroundRock(0, 1.0001, 1, o); assert.ok(Math.abs(o[0] - 2) < 0.01, 'deux fois plus vite au flanc du cylindre');
});

/* ---------- effets ---------- */

test('effets : chaque recette renvoie à une nature connue ; les roues ne projettent que ce que le sol permet', async () => {
  const V = await imp('vfx-presets.js');
  for (const [k, e] of Object.entries(V.EFFECTS)) { assert.ok(V.KINDS[e.nature], k); assert.ok(e.vie[0] > 0 && e.vie[1] >= e.vie[0] && e.n > 0, k); }
  const r = (s, v, w) => ({ ...V.wheelRates(s, v, w, {}) });
  assert.deepEqual(r('asphalt', 12, 0), { gerbe: 0, brouillard: 0, poussiere: 0, gravillons: 0, boue: 0 });
  assert.ok(r('asphalt', 12, 1).gerbe > 10 && r('asphalt', 12, 1).poussiere === 0);
  assert.ok(r('gravel_hard', 12, 0).poussiere > 5 && r('gravel_hard', 12, 0).gerbe === 0);
  assert.ok(r('dirt', 12, 1).boue > 5 && r('dirt', 12, 1).poussiere === 0);
  assert.equal(r('gravel_hard', 0, 0).poussiere, 0);
  assert.equal(V.breathVisible(15, 50), 0);
  assert.ok(V.breathVisible(-2, 80) > 0.8 && V.breathPeriod(1) < V.breathPeriod(0.3));
});

test('effets : un bidon jeté rebondit, roule et s\'arrête sur le sol sans le traverser ni gagner d\'énergie', async () => {
  const { Rigid } = await imp('vfx-debris.js'), b = new Rigid(), ground = (x) => 0.05 * Math.sin(x);
  b.launch(0, 1, 0, 9, 1.4, 3, 8, 2, -10);
  let hits = 0, low = 1, top = 9;
  for (let i = 0; i < 60 * 25; i++) {
    if (b.step(1 / 60, ground) > 0.5) hits++;
    low = Math.min(low, b.p.y - ground(b.p.x));
    if (i === 120) top = b.p.y;
    assert.ok(b.p.y < 1.3 && Number.isFinite(b.q.x));
  }
  assert.ok(hits >= 2, 'rebonds : ' + hits);
  assert.ok(low > 0.02, 'au plus près du sol : ' + low);
  assert.ok(top < 0.5);
  assert.ok(b.v.length() < 0.15, 'arrêté : ' + b.v.length());
});

/* ---------- sensations ---------- */

test('sensations : sprint, freinage, dépassement, sommet, col et arrivée sont reconnus une fois', async () => {
  const F = await imp('feel-core.js'), R = new F.RaceEvents(), seen = [];
  const me = { id: 'me', s: 0, lat: 0, v: 9, P: 200 }, other = { id: 'b', s: 5, lat: 0.8, v: 7 }, road = { surf: 'asphalt', y: 0, grade: 0.06 };
  const run = (sec, fn) => { for (let i = 0; i < sec * 60; i++) { if (fn) fn(i / 60); me.s += me.v / 60; other.s += other.v / 60; road.y += road.grade * me.v / 60; for (const e of R.update(1 / 60, me, [me, other], 280, road, [{ s1: 700, cat: 1 }], 1000)) seen.push(e.type); } };
  run(10);
  assert.deepEqual(seen.splice(0), ['depasse']);
  me.P = 700; run(2); assert.deepEqual(seen.splice(0), ['sprint']);
  me.P = 180; run(3); assert.deepEqual(seen.splice(0), ['releve']);
  me.P = 0; run(1.2, () => { me.v = Math.max(3, me.v - 5 / 60); }); assert.deepEqual(seen.splice(0), ['frein']);
  me.v = 10; me.P = 200; run(50); road.grade = -0.03; run(1); road.surf = 'cobbles'; run(1);
  assert.deepEqual(seen.splice(0).filter((x) => x !== 'frein'), ['sommet', 'revetement'].concat(me.s >= 700 ? ['col'] : []).sort((a, b) => (a === 'col' ? -1 : b === 'col' ? 1 : 0)));
  me.s = 990; run(1); me.s = 998; run(2);
  assert.equal(seen.filter((x) => x === 'arrivee').length, 1);
  const n = seen.length; me.s = 100; run(0.1); assert.equal(seen.length, n, 'une reprise plus loin n\'invente aucun événement');
});

test('sensations : courbes, ressort sans dépassement, vibrations bornées qui retombent', async () => {
  const F = await imp('feel-core.js');
  for (const [k, f] of Object.entries(F.EASE)) { assert.ok(Math.abs(f(0)) < 1e-3 && Math.abs(f(1) - 1) < 1e-3, k); }
  const st = { x: 0, v: 0 };
  let max = 0;
  for (let i = 0; i < 240; i++) max = Math.max(max, F.spring(st, 1, 9, 1 / 60));
  assert.ok(max <= 1.0001 && st.x > 0.99);
  const H = new F.HapticMix();
  H.bed(0.3, 0.1); H.shot(0, 2, 0.5, 0.3);
  assert.equal(H.sample(0.03).strong, 1);
  assert.equal(H.sample(1).strong, 0.3);
});

test('manette : un appui plus bref qu\'une image n\'est pas perdu, ni compté deux fois ; un appui trop ancien est oublié', async () => {
  const I = await imp('input.js'), b = new I.InputBuffer(), e = new I.EdgeSampler(), v = new Array(16).fill(0);
  const at = (i, x, t) => { v[i] = x; e.sample(v, t, b); };
  at(0, 1, 0.001); at(0, 0, 0.006); at(0, 1, 0.011); at(0, 0, 0.015);      // deux appuis en 15 ms, entre deux images
  assert.equal(b.take(0.016).btn, 0); assert.equal(b.take(0.016).btn, 0); assert.equal(b.take(0.016), null);
  at(0, 1, 1); at(0, 0.45, 1.01); at(0, 1, 1.02);                           // tremblement autour du seuil : un seul appui
  assert.ok(b.take(1.02)); assert.equal(b.take(1.02), null);
  at(4, 1, 2); at(12, 1, 2.01);
  b.take(2.01); assert.equal(b.take(2.01).shift, true, 'LB + croix : pas de 50 W');
  at(3, 1, 3); assert.equal(b.take(3.4), null);
  assert.equal(I.triggerCurve(0.1), 0); assert.equal(I.triggerCurve(-1), -1); assert.ok(I.triggerCurve(0.5) < 0.4);
});

/* ---------- son ---------- */

test('son : pneus, roue libre, vent et Doppler suivent la physique', async () => {
  const A = await imp('audio-dsp.js');
  assert.ok(A.tyreTone('cobbles', 10, 0).rumble > 5 * A.tyreTone('rough', 10, 0).rumble / 2);
  assert.ok(A.tyreTone('gravel_loose', 8, 0).crunch > 0.1 && A.tyreTone('asphalt', 8, 0).crunch === 0);
  assert.ok(A.tyreTone('asphalt', 10, 1).hiss > 0.05 && A.tyreTone('asphalt', 10, 0).hiss === 0);
  assert.ok(Math.abs(A.freewheelRate(10.5) - 120) < 1e-9);
  assert.ok(A.windTone(14, 0, 0.5).gain < 0.5 * A.windTone(14, 0, 0).gain);
  assert.ok(A.doppler(20, 0) > 1.05 && A.doppler(-20, 0) < 0.95 && A.doppler(0, 0) === 1);
});

test('son : une colline entre la source et l\'auditeur l\'étouffe, un terrain plat non', async () => {
  const A = await imp('audio-dsp.js'), a = { x: 0, y: 2, z: 0 }, b = { x: 100, y: 2, z: 0 };
  assert.equal(A.occlusion(a, b, () => 0), 0);
  const o = A.occlusion(a, b, (x) => 20 * Math.exp(-((x - 50) ** 2) / 200));
  assert.ok(o > 0.9);
  assert.ok(A.muffle(100, o).freq < 0.15 * A.muffle(100, 0).freq);
  assert.equal(A.occlusion(a, b, () => null), 0);
});

test('son : les réponses impulsionnelles ont une énergie de 1, s\'éteignent à la durée voulue et diffèrent d\'une oreille à l\'autre', async () => {
  const A = await imp('audio-dsp.js'), rate = 8000;
  for (const z of Object.keys(A.ZONES)) {
    const [l, r] = A.impulseResponse(z, rate, 3), Z = A.ZONES[z];
    assert.ok(Math.abs(rms(l) ** 2 * l.length - 1) < 1e-3, z);
    const e = (a, b) => l.slice(Math.floor(a * rate), Math.floor(b * rate)).reduce((s, x) => s + x * x, 0);
    if (Z.pre > 0.01) assert.ok(e(0, Z.pre * 0.9) < 1e-9, z + ' : silence avant le premier retour');
    assert.ok(e(Z.pre + Z.rt * 0.9, Z.pre + Z.rt) < 1e-3 * e(Z.pre, Z.pre + Z.rt * 0.3), z);
    let c = 0; for (let i = 0; i < l.length; i++) c += l[i] * r[i];
    assert.ok(Math.abs(c) < 0.5, z);
  }
  assert.equal(A.zoneOf({ bridge: 1, village: 1, forest: 0, relief: 0 }), 'pont');
  assert.equal(A.zoneOf({ bridge: 0, village: 0, forest: 0.1, relief: 0.8 }), 'vallee');
});

test('son : la banque ne contient ni silence, ni saturation, ni boucle qui claque', async () => {
  const B = await imp('audio-bank.js'), r = 12000;
  const all = { pink: B.pink(r, 1, 1), cobbles: B.cobbles(r, 40, 1), gravel: B.gravel(r, 1), freewheel: B.freewheel(r, 24, 1), heart: B.heart(r), crowd: B.crowd(r, 30, 1), claps: B.claps(r, 12, 1), stream: B.stream(r, 1), bell: B.cowbell(r, 600, 1), bird0: B.bird(r, 0, 1), bird1: B.bird(r, 1, 1), bird2: B.bird(r, 2, 1), owl: B.bird(r, 3, 1), crickets: B.crickets(r, 5, 1), thunder: B.thunder(r, 1, 1), rain: B.rain(r, 1), splash: B.splash(r, 1), bottle: B.bottle(r, 1),
    hands: B.hands(r, 1), hands2: B.hands(r, 3), w0: B.whistle(r, 0, 1), w1: B.whistle(r, 1, 1), w2: B.whistle(r, 2, 1), w3: B.whistle(r, 3, 1), shake: B.shake(r, 700, 1), sticks: B.beats(r, 360, [1, 0.5, 0.5], 0.3, 1), drum: B.beats(r, 92, [1, 1], 0.4, 1), horn: B.horn(r, [392, 494], [[0, 0.3], [0.45, 1]], 1) };
  for (const [k, d] of Object.entries(all)) {
    assert.ok(d.every(Number.isFinite), k);
    assert.ok(peak(d) <= 1.0001 && peak(d) > 0.05, k + ' crête ' + peak(d));
    assert.ok(rms(d) > 0.004, k + ' efficace ' + rms(d));
  }
  for (const k of ['pink', 'crowd', 'stream', 'rain']) { const d = all[k]; assert.ok(Math.abs(d[0] - d[d.length - 1]) < 0.8 * peak(d), k); }
});

test('son : le public ne tourne jamais en boucle', async () => {
  const { stitch, Bag, Fans, KINDS } = await imp('audio-crowd.js'), { rng } = await imp('audio-dsp.js'), R = rng(5), spans = [[0.1, 8.3], [0.6, 14.8]], bag = new Bag(2, R), seen = [];
  let prev = null, len = 0;
  for (let i = 0; i < 120; i++) { const k = stitch(spans, bag, prev, R), [a, b] = spans[k.take]; assert.ok(k.at >= a && k.at + k.len * k.rate <= b + 1e-9 && k.len >= 1.8, 'dans la prise, assez long pour deux fondus'); seen.push(k); len += k.len; prev = k; }
  assert.ok(len > 300); assert.equal(new Set(seen.map((k) => k.take + ':' + k.at.toFixed(4) + ':' + k.rate.toFixed(4))).size, 120, 'aucun passage ne revient');
  for (let i = 1; i < 120; i++) assert.ok(seen[i].take !== seen[i - 1].take || Math.abs(seen[i].at - seen[i - 1].at) > 0.2, 'pas deux fois de suite le même endroit');
  const one = new Bag(5, R), L = Array.from({ length: 50 }, () => one.next()); for (let i = 0; i < 50; i += 5) assert.equal(new Set(L.slice(i, i + 5)).size, 5); for (let i = 1; i < 50; i++) assert.notEqual(L[i], L[i - 1]);
  // qui l'on distingue : des sortes variées, et la corne de brume de temps en temps, jamais sans public
  const B = { fans: {} }; for (const k of Object.keys(KINDS)) B.fans[k] = [1, 2, 3];
  const run = (near, many) => { const F = new Fans({ ctx: { currentTime: 0 } }, B, rng(9)), n = {}; F.play = (k) => { n[k] = (n[k] || 0) + 1; }; for (let t = 0; t < 600; t += 0.05) F.update(0.05, near, 0.5, many, null, false); return n; };
  const full = run([{ x: 1, y: 0, z: 1 }], 1), few = run([{ x: 1, y: 0, z: 1 }], 0.1);
  for (const k of Object.keys(KINDS)) assert.ok(full[k] >= 3, k + ' ' + full[k]);
  assert.ok(full.horn > 12 && full.horn < 45, 'une corne toutes les 13 à 50 s : ' + full.horn); assert.equal(few.horn, undefined); assert.ok(few.hands < full.hands / 2); assert.deepEqual(run([], 0), {});
});

test('son : le paysage sonore suit l\'heure, la saison et le temps ; le public étouffe le reste', async () => {
  const A = await imp('audio-dsp.js'), base = { rain: 0, T: 22, sunY: 0.7, hour: 13, snow: 0, forest: 0.2, alt: 1300, village: 0, south: false, wind: 3 };
  const jour = { ...A.soundscape(base) }, soir = { ...A.soundscape({ ...base, sunY: -0.1, hour: 22 }) }, pluie = { ...A.soundscape({ ...base, rain: 0.8 }) }, hiver = { ...A.soundscape({ ...base, T: -4, snow: 1 }) };
  assert.ok(jour.bells > 0.3 && jour.crickets === 0 && jour.birds > 0.1);
  assert.ok(soir.crickets > 0.6 && soir.bells === 0);
  assert.equal(pluie.birds, 0);
  assert.ok(hiver.birds === 0 && hiver.crickets === 0 && hiver.bells === 0);
  const m = A.mixTargets({ cam: 'chase', crowd: 1, effort: 1, thunder: 0 });
  assert.ok(m.velo < A.mixTargets({ cam: 'chase', crowd: 0 }).velo && A.mixTargets({ cam: 'heli' }).velo < 0.2);
});

test('son : l\'ambiance ne disparaît jamais (plan éloigné, montée lente) et reste sous les voix', async () => {
  const A = await imp('audio-dsp.js'), db = (x) => 20 * Math.log10(x), run = (level, s, st = { x: 1 }) => { for (let i = 0; i < s * 30; i++) A.leveler(st, level, 1 / 30); return st.x; };
  // niveaux relevés avant correction : −50 dB en hélicoptère, −44 dB en montée, −34 dB au milieu du peloton, −24 dB avec du public
  assert.ok(db(10 ** (-44 / 20) * run(10 ** (-44 / 20), 6)) > -34, 'montée');
  assert.ok(db(run(10 ** (-50 / 20), 10)) <= 14.1, 'le silence n\'est pas monté sans limite');
  assert.ok(run(10 ** (-24 / 20), 10) <= 1.01, 'le public n\'est pas monté');
  // un passage bruyant redescend vite, un creux remonte sans à-coup
  const st = { x: 4 }; run(10 ** (-20 / 20), 0.6, st); assert.ok(st.x < 1.6);
  const c = { x: 1 }; A.leveler(c, 0.003, 1 / 30); assert.ok(c.x < 1.05);
  assert.equal(A.leveler({ x: 1 }, NaN, 1 / 30), 1);
});

test('son : dans les plans éloignés, le micro reste près de la course', async () => {
  const A = await imp('audio-dsp.js'), f = { x: 0, y: 0, z: 0 }, d = (p) => Math.hypot(p.x, p.y, p.z);
  assert.ok(Math.abs(d(A.micro('heli', { x: 60, y: 60, z: 0 }, f)) - 14) < 0.01);
  assert.ok(Math.abs(d(A.micro('roadside', { x: 80, y: 1, z: 0 }, f)) - 30) < 0.01);
  assert.deepEqual(A.micro('chase', { x: 4, y: 2, z: 0 }, f), { x: 4, y: 2, z: 0 });
});

test('son : le cœur ne s\'entend qu\'à haute intensité, à la fréquence du joueur', async () => {
  const A = await imp('audio-dsp.js');
  assert.equal(A.heartTone(0.9, 0.7, 130).gain, 0, 'allure tranquille');
  assert.equal(A.heartTone(0.45, 0.95, 160).gain, 0, 'au seuil');
  assert.ok(A.heartTone(0.1, 0.9, 178).gain > 0.35, 'réserve anaérobie vide');
  assert.ok(A.heartTone(0.8, 1.3, 170).gain > 0.2, 'bien au-dessus de la puissance critique');
  assert.equal(A.heartTone(0.1, 1.2, 178).bpm, 178);
  const x = A.heartTone(undefined, 1.4, undefined); assert.ok(x.gain > 0.2 && x.bpm > 140 && x.bpm < 200);
});

test('son : la direction et la distance donnent le côté et le niveau', async () => {
  const A = await imp('audio-dsp.js'), ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0 }, h = (x, z, occ) => ({ ...A.hear(ear, { x, y: 0, z }, 5, 1, occ) });
  assert.ok(h(30, 0).pan > 0.7 && h(-30, 0).pan < -0.7 && Math.abs(h(0, -30).pan) < 1e-9 && Math.abs(h(0.3, 0).pan) < 0.2);
  assert.equal(h(0, -5).gain, 1); assert.ok(Math.abs(h(0, -20).gain - 0.25) < 1e-9);
  assert.ok(h(0, -20, 1).gain < 0.3 * h(0, -20).gain && h(0, -20, 1).freq < 2000);
});

/** Contexte audio de papier : compte les nœuds, les sources qui tournent et les réglages programmés. */
function paperContext() {
  const C = { currentTime: 0, sampleRate: 8000, made: {}, running: 0, planned: 0, destination: {} };
  const param = () => ({ value: 0, setTargetAtTime() { C.planned++; } });
  const node = (kind, extra) => () => { C.made[kind] = (C.made[kind] || 0) + 1; return Object.assign({ connect() {}, disconnect() {} }, extra && extra()); };
  C.createGain = node('gain', () => ({ gain: param() })); C.createAnalyser = node('analyser'); C.createStereoPanner = node('pan', () => ({ pan: param() }));
  C.createBiquadFilter = node('filter', () => ({ frequency: param(), Q: param() })); C.createConvolver = node('convolver');
  C.createDynamicsCompressor = node('comp', () => ({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }));
  C.createBufferSource = node('source', () => ({ playbackRate: param(), start() { C.running++; }, stop() { C.running--; } }));
  C.createBuffer = (n, len, rate) => ({ duration: len / rate, copyToChannel() {} });
  return C;
}

test('son : une boucle muette n\'existe pas, une boucle stable ne programme rien (le fil audio débordé coupait tout le son)', async () => {
  const { Mixer, Loop } = await imp('audio-core.js'), C = paperContext(), mx = new Mixer(C), l = new Loop(mx, { duration: 1 }, 'velo', { type: 'lowpass', freq: 500, pan: true });
  const go = (sec, f) => { for (let i = 0; i < sec * 60; i++) { C.currentTime += 1 / 60; f(i); } };
  go(2, () => l.set(0)); assert.equal(C.running, 0); assert.equal(C.made.source, undefined);
  C.planned = 0; go(5, (i) => l.set(0.3 + 0.002 * Math.sin(i), 0.1, 1, 500 + 3 * Math.sin(i), 0.2)); assert.equal(C.running, 1); assert.ok(C.planned <= 3, C.planned + ' réglages');
  go(0.5, () => l.set(0)); assert.equal(C.running, 1, 'gardée un instant'); go(3, () => l.set(0)); assert.equal(C.running, 0); assert.equal(mx.loops.size, 0);
  go(0.1, () => l.set(0.4)); assert.equal(C.running, 1); l.stop(); assert.equal(C.running, 0);
});

test('son : pas de réverbération en terrain ouvert, une seule ailleurs', async () => {
  const { Mixer } = await imp('audio-core.js'), C = paperContext(), mx = new Mixer(C), go = (z) => { for (let i = 0; i < 8; i++) { C.currentTime += 0.5; mx.setZone(z); } };
  go('ouvert'); assert.equal(C.made.convolver, undefined); assert.equal(mx.conv, null);
  go('pont'); assert.ok(mx.conv); go('foret'); assert.ok(mx.conv); go('ouvert'); assert.equal(mx.conv, null);
  mx.dry = true; go('village'); assert.equal(mx.conv, null, 'son allégé');
});

test('son : aucune source spatialisée lourde, et une dizaine de boucles au plus dans tout le jeu', () => {
  const src = ['sound.js', 'audio-scape.js', 'audio-core.js', 'commentary.js'].map((f) => fs.readFileSync(path.join(MONDE, f), 'utf8')).join('\n');
  assert.ok(!/createPanner|HRTF/.test(src));
  assert.ok((src.match(/\bL\(B\.|\bL\(bank\./g) || []).length <= 13);
  assert.ok(!/music/i.test(src), 'pas de musique');
});

test('son : un fil audio qui prend du retard est repéré, une page figée ou un léger flottement non', async () => {
  const A = await imp('audio-dsp.js'), run = (k, sec, st = {}) => { let n = 0; for (let t = 0; t < sec; t += 1 / 60) if (A.overrun(st, t * k, t)) n++; return n; };
  assert.equal(run(1, 60), 0); assert.equal(run(0.98, 60), 0);
  assert.ok(run(0.86, 5) === 1 && run(0.7, 9) === 2);
  const st = {}; run(1, 10, st); assert.equal(A.overrun(st, 10, 40), false);
});
