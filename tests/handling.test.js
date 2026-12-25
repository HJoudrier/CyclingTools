/* author : Hugo Joudrier-Faure */
/* Physique des virages (handling.js) : le vélo avance dans l'axe de ses roues, tourne parce qu'il se penche, et l'adhérence se partage entre
 * tourner et freiner ; ligne de course et vitesse de passage. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PYR, makeProfile, setupFor } = require('./helpers.js');

const H = PYR.handling, G = 9.81, DEG = 180 / Math.PI;
const run = (B, T, o) => { for (let t = 0; t < T - 1e-9; t += 0.05) H.step(B, 0.05, typeof o === 'function' ? o(t) : o); return B; };

test('direction lâchée : le vélo file tout droit, et sort donc d\'un virage', () => {
  const line = run(H.create(0.5), 3, { v: 10, kappa: 0, phiCmd: 0, mu: 0.8, brake: 0 });
  assert.ok(Math.abs(line.y - 0.5) < 1e-9 && line.psi === 0);
  // virage à droite de 40 m de rayon à 8 m/s : après 1,5 s (12 m) la route a tourné, lui non : il est à l'extérieur d'environ d²/2R
  const out = run(H.create(0), 1.5, { v: 8, kappa: 1 / 40, phiCmd: 0, mu: 0.8, brake: 0 });
  assert.ok(Math.abs(out.y + 144 / 80) < 0.15, `y = ${out.y}`);
});

test('à l\'arrêt on ne se décale pas ; en roulant, jamais plus vite de côté que le cap ne le permet', () => {
  const B = run(H.create(0), 5, { v: 0, kappa: 0, phiCmd: 0.6, mu: 0.8, brake: 0 });
  assert.equal(B.y, 0);
  const M = H.create(0);
  for (let k = 0; k < 80; k++) {
    const y0 = M.y, v = 1 + k * 0.1;
    H.step(M, 0.05, { v, kappa: 0, phiCmd: 0.3, mu: 0.8, brake: 0 });
    assert.ok(Math.abs(M.y - y0) <= v * 0.05 * Math.abs(Math.sin(M.psi)) + 1e-9);
    if (M.psi > 0.5) M.psi = 0;
  }
});

test('le rayon du virage vient de la vitesse et de l\'inclinaison : tan φ = v² / (g R)', () => {
  const v = 10, R = 25, phi = Math.atan(v * v / (G * R));
  const B = H.create(0); B.phi = phi;
  run(B, 2, { v, kappa: 1 / R, phiCmd: phi, mu: 0.8, brake: 0 });
  assert.ok(Math.abs(B.y) < 0.02 && Math.abs(B.psi) < 0.01, `suit la route : y = ${B.y}, ψ = ${B.psi}`);
  assert.ok(phi * DEG > 21 && phi * DEG < 24);
});

test('adhérence : revêtement, eau, gel, pneu', () => {
  const { course, setup } = setupFor(makeProfile([{ len: 1000, grade: 0 }]), { surfaces: [{ startKm: 0.5, endKm: 1, surface: 'gravel_loose' }] });
  const dry = { wet: 0, T: 20, rh: 50 }, wet = { wet: 1, T: 15, rh: 90 }, ice = { wet: 1, T: 0, rh: 95 };
  const at = (i, c) => H.mu(course, i, c, setup);
  assert.ok(Math.abs(at(5, dry) - 0.8) < 1e-9);
  assert.ok(Math.abs(at(5, wet) / at(5, dry) - 0.7) < 1e-9, 'l\'eau enlève 30 %');
  assert.ok(at(5, ice) < 0.6 * at(5, wet) && at(80, dry) < 0.6 * at(5, dry));
  const gravel = Object.assign({}, setup, { tire: 'gravel' });
  assert.ok(H.mu(course, 80, dry, gravel) > at(80, dry) && H.mu(course, 5, dry, gravel) < at(5, dry));
});

test('trop penché pour l\'adhérence : on élargit, puis on tombe si on insiste ; en relâchant, on se rattrape', () => {
  const v = 9, phi = Math.atan(0.75);                   // 0,75 g demandés
  const dry = run(H.create(0), 3, { v, kappa: 0.09, phiCmd: phi, mu: 0.8, brake: 0 });
  assert.ok(!dry.fall, 'sur sec, ça tient');
  const wet = H.create(0); let t = 0;
  for (; t < 3 && !wet.fall; t += 0.05) H.step(wet, 0.05, { v, kappa: 0.09, phiCmd: phi, mu: 0.56, brake: 0 });
  assert.ok(wet.fall && t > 0.4 && t < 2.5, `tombe après ${t.toFixed(2)} s sur mouillé`);
  assert.ok(wet.y < -0.05, 'il a élargi avant de tomber');
  const saved = run(H.create(0), 3, (s) => ({ v, kappa: 0.09, phiCmd: s < 0.45 ? phi : 0.2, mu: 0.56, brake: 0 }));
  assert.ok(!saved.fall, 'relâché à temps');
});

test('freiner fort en plein virage mouillé fait décrocher ; sur sec, ou en ligne droite, non', () => {
  const v = 9, phi = Math.atan(0.48), go = (mu, brake, p) => run(H.create(0), 2, { v, kappa: Math.tan(p) * G / v / v, phiCmd: p, mu, brake });
  assert.ok(!go(0.56, 0, phi).fall, 'mouillé sans frein');
  assert.ok(go(0.56, 5, phi).fall, 'mouillé en freinant');
  assert.ok(!go(0.8, 5, phi).fall, 'sec en freinant');
  assert.ok(!go(0.56, 5, 0).fall, 'mouillé, tout droit');
});

test('conduite automatique : rejoint sa voie sans la dépasser, et tient un virage sans perdre l\'adhérence', () => {
  const B = H.create(0); let max = 0;
  for (let t = 0; t < 5; t += 0.05) { H.follow(B, 0.05, { v: 10, kappa: 0, target: 1.2, vyMax: 0.9, mu: 0.8 }); max = Math.max(max, B.y); }
  assert.ok(Math.abs(B.y - 1.2) < 0.03 && max < 1.25, `y = ${B.y}, max = ${max}`);
  const C = H.create(0); let s = 0, off = 0;
  for (let t = 0; t < 12; t += 0.05) { s += 10 * 0.05; const kap = (x) => (x > 30 && x < 70 ? 1 / 22 : 0); H.follow(C, 0.05, { v: 10, kappa: kap(s), kappaAhead: kap(s + 1.8), target: 0, vyMax: 0.6, mu: 0.8 }); off = Math.max(off, Math.abs(C.y)); }
  assert.ok(off < 0.35 && !C.fall && C.slip === 0, `écart ${off}`);
});

test('ligne de course : large à l\'entrée, à la corde au milieu, large à la sortie, sur la chaussée, et virage plus doux', () => {
  const arc = Array.from({ length: 5 }, () => ({ len: 10, grade: 0, turn: 24 }));
  const { course } = setupFor(makeProfile([{ len: 300, grade: 0 }, ...arc, { len: 300, grade: 0 }]), {}, { temperature: 20, roadWidth: 6 });
  const k = course.kappa, apex = k.indexOf(Math.max(...k)) * course.step + 5;
  const y = (d) => H.lineAt(course, apex + d).y;
  let inside = -9, entry = 9, exit = 9, edge = 0;
  for (let d = -80; d <= 80; d += 2) { const e = y(d); edge = Math.max(edge, Math.abs(e)); if (Math.abs(d) < 25) inside = Math.max(inside, e); else if (d < 0) entry = Math.min(entry, e); else exit = Math.min(exit, e); }
  assert.ok(inside > 1.2 && entry < -0.8 && exit < -0.8, `corde ${inside}, entrée ${entry}, sortie ${exit}`);
  assert.ok(edge <= 3 - 0.35);
  assert.ok(Math.abs(y(-250)) < 0.05, 'au milieu loin du virage');
  assert.equal(H.lineAt({ step: 10, n: 10, length: 100 }, 50).y, 0);
});

test('vitesse de passage : celle du parcours sur l\'asphalte, moins sur les revêtements qui accrochent peu', () => {
  const arc = Array.from({ length: 5 }, () => ({ len: 10, grade: 0, turn: 24 })), segs = [{ len: 300, grade: 0 }, ...arc, { len: 300, grade: 0 }];
  const a = setupFor(makeProfile(segs), {}).course, g = setupFor(makeProfile(segs), { surfaces: [{ startKm: 0.3, endKm: 0.4, surface: 'gravel_loose' }] }).course;
  const va = H.speedLimit(a), vg = H.speedLimit(g);
  for (let i = 0; i < a.n; i++) assert.ok(Math.abs(va[i] - a.vLim[i]) < 1e-3);
  assert.ok(vg[32] < 0.92 * va[32] && vg[27] <= va[27]);
});

test('entre deux secondes : la position passe par les deux bouts, sans cassure de cap', () => {
  const a = H.hermite(0, 0.4, 1, 0.8, 0), b = H.hermite(0, 0.4, 1, 0.8, 1);
  assert.deepEqual([a.y, a.vy, b.y, b.vy].map((x) => Math.round(x * 1e6) / 1e6), [0, 0.4, 1, 0.8]);
});
