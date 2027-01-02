/* author : Hugo Joudrier-Faure */
/* Couleurs d'une épreuve (Virtual Ride 3D Réaliste, js/tons.js) : chaque course a les siennes, un parcours personnel garde l'image d'origine. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { register } = require('node:module');
const { pathToFileURL } = require('url');
register('./three-loader.mjs', pathToFileURL(__filename));

const ROOT = path.join(__dirname, '..'), JS = path.join(ROOT, 'VirtualRide3DRealiste', 'monde', 'js');
const imp = (f) => import(pathToFileURL(path.join(JS, f)).href);
const mean = (t) => t.li[0] / t.li[2];

test('toutes les épreuves du calendrier World Tour ont leurs couleurs, et des réglages mesurés', async () => {
  const { TONS, tonOf } = await imp('tons.js'), ctx = {}; ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'Commun/donnees/world-tour/index.js'), 'utf8'), ctx);
  const ids = new Set(Object.values(ctx.PYR.wtIndex.saisons).flat().map((r) => r.id));
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'Commun/donnees/world-tour/femmes.js'), 'utf8'), ctx);
  assert.ok(ids.size > 30); for (const id of ids) assert.ok(TONS[id], `épreuve sans couleurs : ${id}`);
  for (const r of Object.values(ctx.PYR.wtIndex.femmes).flat()) assert.ok(tonOf(r.id), `épreuve féminine sans couleurs : ${r.id}`);
  assert.equal(tonOf('tdff'), TONS.tdf); assert.equal(tonOf('inconnue'), null); assert.equal(tonOf(''), null);
  for (const [id, t] of Object.entries(TONS)) {
    assert.ok(Math.abs(t.k) <= 450 && t.sat >= 0.78 && t.sat <= 1.1 && t.con >= 0.95 && t.con <= 1.08, id);
    for (const v of [...t.sh, ...t.li]) assert.ok(v >= 0.83 && v <= 1.1, id);
  }
});

test('Roubaix est froide et terreuse, le Giro doré ; le final réchauffe tout, sans à-coup', async () => {
  const { tonFor, finalPart } = await imp('tons.js');
  const pr = tonFor('pr'), giro = tonFor('giro');
  assert.ok(pr.k < 0 && giro.k > 0 && pr.sat < 0.85 && giro.sat > 1);
  const end = tonFor('pr', 1); assert.ok(end.k > pr.k + 200 && mean(end) > mean(pr) && end.sat > pr.sat);
  assert.equal(finalPart(30000, 150000), 0); assert.equal(finalPart(0, 150000), 1); assert.equal(finalPart(-200, 150000), 1);
  let last = 0; for (let d = 12000; d >= 0; d -= 50) { const f = finalPart(d, 150000); assert.ok(f >= last && f - last < 0.02); last = f; }
  assert.equal(tonFor('', 1), null); assert.equal(tonFor('toString'), null);
});

test('parcours personnel : palette et table de couleurs identiques ; épreuve : la palette change, la table n’est refaite que s’il le faut', async () => {
  const T = await imp('tons.js'), A = await imp('anime.js'), { Grade } = await imp('post/grade.js');
  const sky = { el: 35 }, raw = A.paletteFor(sky);
  let draws = 0; const E = { Q: { level: 1 }, target: () => ({ texture: {} }), pass: (f, u) => ({ uniforms: u }), draw: () => draws++ }, G = new Grade(E), look = () => [...G.u.uLook.value.toArray(), ...G.u.uShadows.value.toArray(), ...G.u.uWB.value.elements];
  T.setTon('', 0); const p = A.setPalette(sky); for (const k of ['sun', 'amb', 'haze', 'top', 'cl']) assert.deepEqual(p[k], raw[k], k);
  assert.equal(A.finalU.uSatA.value, 1.16);
  G.update(1, true); const base = look(); assert.equal(draws, 1); G.update(1, true); assert.equal(draws, 1);
  T.setTon('pr', 0); const q = A.setPalette(sky); assert.notDeepEqual(q.sun, raw.sun); assert.ok(q.haze[2] / q.haze[0] > raw.haze[2] / raw.haze[0], 'brume plus froide'); assert.ok(A.finalU.uSatA.value < 1);
  G.update(1, true); assert.equal(draws, 2); assert.notDeepEqual(look(), base);
  T.setTon('pr', 0.001); G.update(1, true); assert.equal(draws, 2, 'un mètre de plus ne refait rien');
  T.setTon('', 0); G.update(1, true); assert.deepEqual(look(), base);
  for (const id of Object.keys(T.TONS)) for (const v of T.tint(raw, T.tonFor(id, 1)).cl.flat()) assert.ok(v >= 0 && v < 1.6, id);
});
