/* Commentateurs et sons enregistrés du monde 3D : ce qui est annoncé correspond à la course, chaque réplique a son fichier.
   node --test tests/realiste-commentaires.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const MONDE = path.join(__dirname, '..', 'VirtualRide3DRealiste', 'monde');
const imp = (f) => import(pathToFileURL(path.join(MONDE, 'js', f)).href);
const FIN = 100000;

/** Course jouée d'avance : 20 coureurs à 10 m/s, dont `n` échappés qui prennent de l'avance ; step(s) avance d'une seconde de course à la fois. */
async function course(opt = {}) {
  const { RaceReader } = await imp('commentary-core.js'), R = new RaceReader(), all = [];
  const riders = Array.from({ length: opt.field || 20 }, (_, i) => ({ id: 'r' + i, s: (opt.at || 0) + 40 - i * 2, v: 10, kind: 'bot' }));
  const o = { t: opt.t || 0, k: 1, run: true, me: 'r5', end: FIN, s0: 0, riders, grade: 0, koms: [], sprints: [], feeds: [], sectors: [], sky: 'soleil', wind: 2, ...opt.road };
  const step = (n, f) => { const out = []; for (let i = 0; i < n; i++) { o.t += 1; for (const r of riders) if (!r.fin && !r.st) r.s += r.v; if (f) f(o); out.push(...R.read(1, o)); } all.push(...out); return out; };
  return { R, o, riders, step, all };
}
const types = (l) => l.map((e) => e.type);

test('commentaires : le départ, puis une attaque à trois loin de l\'arrivée', async () => {
  const c = await course(), { SCENES } = await imp('commentary-lines.js');
  assert.deepEqual(types(c.step(1)), ['depart']);
  assert.deepEqual(types(c.step(60)), [], 'un peloton groupé ne dit rien');
  for (const r of c.riders.slice(0, 3)) r.v = 12;
  const a = c.step(60).filter((e) => e.type === 'attaque');
  assert.equal(a.length, 1); assert.deepEqual(a[0].keys, ['attaque.3', 'attaque.loin']);
  assert.match(SCENES['attaque.3'][0][0].text, /^Attaque de trois coureurs en tête du peloton/);
  assert.match(SCENES['attaque.loin'][0][0].text, /un peu loin de l'arrivée, mais c'est l'occasion de montrer le maillot/);
  assert.ok(a[0].ok(c.R.sit)); assert.equal(c.R.sit.front, 3);
});

test('commentaires : l\'écart annoncé est le vrai, à la hausse puis à la baisse, et la jonction n\'est dite qu\'une fois', async () => {
  const c = await course(); c.step(30);
  for (const r of c.riders.slice(0, 3)) r.v = 11;
  let up = 0;
  for (let i = 0; i < 6000 && c.R.sit.gap < 250; i++) for (const e of c.step(1)) if (e.type === 'ecart') { const g = +e.keys[0].split('.')[2]; assert.ok(e.keys[0].startsWith('ecart.plus.')); assert.ok(Math.abs(c.R.sit.gap - g) <= Math.max(3, 0.06 * g), e.keys[0] + ' ' + c.R.sit.gap); assert.ok(g > up); up = g; }
  assert.ok(up >= 180);
  for (const r of c.riders.slice(0, 3)) r.v = 8;
  let down = 1e9, fin = [];
  for (let i = 0; i < 4000 && !fin.length; i++) { const l = c.step(1); for (const e of l) if (e.type === 'ecart') { assert.ok(e.keys[0].startsWith('ecart.moins.')); down = +e.keys[0].split('.')[2]; } fin = l.filter((e) => e.type === 'repris'); }
  assert.ok(down <= 60); assert.equal(fin.length, 1); assert.equal(c.R.sit.front, 0);
  for (const r of c.riders) r.v = 10;
  assert.equal(c.step(200).filter((e) => e.type === 'repris').length, 0);
});

test('commentaires : quinze minutes d\'avance, « c\'est peut-être le bon coup »', async () => {
  const c = await course(), { SCENES } = await imp('commentary-lines.js'); c.step(30);
  for (const r of c.riders.slice(0, 3)) r.s += 8900;
  const l = c.step(400, () => { for (const r of c.riders.slice(0, 3)) r.v = 10.5; }).filter((e) => e.type === 'ecart');
  assert.deepEqual(l[0].keys, ['ecart.plus.900', 'ecart.grand.avis']);
  assert.match(SCENES['ecart.plus.900'][0][0].text, /quinze minutes d'avance/); assert.match(SCENES['ecart.grand.avis'][0][0].text, /peut-être le bon coup/);
});

test('commentaires : une crevaison de l\'échappé, ou l\'arrivée des premiers, ne passe pas pour une jonction', async () => {
  const c = await course(); c.step(30); c.riders[0].s += 600; c.step(20);
  c.riders[0].st = true;
  assert.deepEqual(types(c.step(20)), ['arret']);
  const d = await course({ at: FIN - 4000, t: 9000 }); d.step(5); for (const r of d.riders.slice(0, 3)) r.s += 900; d.step(20);
  const l = d.step(400, (o) => { for (const r of o.riders) if (r.s >= FIN) r.fin = true; });
  assert.ok(!types(l).includes('repris'), types(l).join(' '));
  assert.deepEqual(types(l).filter((t) => ['flamme', 'final', 'arrivee', 'joueur'].includes(t)), ['flamme', 'final', 'arrivee', 'joueur']);
  assert.equal(l.find((e) => e.type === 'arrivee').keys[0], 'arrivee.sprint');
});

test('commentaires : le joueur vainqueur, deuxième, ou seul sur la route', async () => {
  const fin = (o) => { for (const r of o.riders) if (r.s >= FIN) r.fin = true; };
  const a = await course({ at: FIN - 1500, t: 9000 }); a.step(3); a.riders[5].s += 700; const l = a.step(300, fin);
  assert.deepEqual(l.find((e) => e.type === 'arrivee').keys, ['arrivee.seul', 'joueur.1']); assert.ok(!types(l).includes('joueur'));
  const b = await course({ at: FIN - 1500, t: 9000 }); b.step(3); b.riders[0].s += 800; b.riders[5].s += 700;
  assert.deepEqual(b.step(300, fin).find((e) => e.type === 'joueur').keys, ['joueur.2']);
  const s = await course({ field: 1 }); s.o.me = 'r0'; s.riders[0].s = 0;
  assert.deepEqual(s.step(1)[0].keys, ['depart.seul']);
  const m = s.step(10100, fin); assert.ok(m.every((e) => !/attaque|ecart|repris|cassure/.test(e.type))); assert.deepEqual(m.at(-1).keys, ['seul.fin']);
});

test('commentaires : cols, sprints, pavés et kilomètres au passage de la tête ; reprise et pause ne racontent pas le passé', async () => {
  const c = await course({ at: 1000, road: { koms: [{ s0: 3000, s1: 9000, cat: 1 }], sprints: [12000], sectors: [{ s0: 14000, title: 'SECTEUR PAVÉ' }] } });
  c.step(1500); const t = types(c.all);
  for (const x of ['col', 'approche', 'sommet', 'sprint', 'paves']) assert.ok(t.includes(x), x);
  assert.equal(c.all.find((e) => e.type === 'col').keys[0], 'col.pied.1');
  // saut dans le temps : six cols de plus, une échappée déjà partie, rien n'est annoncé
  c.o.t += 3000; for (const r of c.riders) r.s += 30000; c.riders[0].s += 2000;
  assert.deepEqual(types(c.step(10)), []);
  c.o.run = false; for (const r of c.riders) r.v = 0; assert.deepEqual(types(c.step(10)), []);
});

test('commentaires : la cabine ne coupe la parole que pour l\'important, oublie ce qui n\'est plus vrai, et ne se répète pas', async () => {
  const { Booth } = await imp('commentary-core.js'); let x = 7; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const B = new Booth(rnd), sit = { run: true, big: true, field: 20, front: 0, gap: 0, grade: 0, left: 50000 }, place = {};
  B.push([{ type: 'attaque', prio: 70, ttl: 20, keys: ['attaque.3', 'attaque.loin'], ok: (s) => s.front > 0 }], 0);
  assert.equal(B.next(0.1, false, sit, place), null, 'l\'échappée n\'existe déjà plus');
  sit.front = 3; B.push([{ type: 'attaque', prio: 70, ttl: 20, keys: ['attaque.3', 'attaque.loin'], ok: (s) => s.front > 0 }], 1);
  const s = B.next(1, false, sit, place); assert.equal(s.lines.length, 2); assert.notEqual(s.lines[0].voice, s.lines[1].voice);
  B.push([{ type: 'km', prio: 36, ttl: 15, keys: ['km.50'] }], 2); assert.equal(B.next(2, true, sit, place), null);
  B.push([{ type: 'arrivee', prio: 100, ttl: 20, keys: ['arrivee.seul'] }], 3); assert.equal(B.next(3, true, sit, place).cut, true);
  assert.equal(B.next(300, false, sit, place), null, 'après l\'arrivée, plus de remplissage');
  B.over = false; const seen = [];
  for (let t = 400; t < 1200; t += 0.5) { const q = B.next(t, false, sit, place); if (q) seen.push(q.lines[0].id); }
  assert.ok(seen.length > 5 && seen.length < 55); assert.equal(new Set(seen).size, seen.length, 'aucune phrase d\'ambiance deux fois en un quart d\'heure');
});

test('commentaires : trois voix, toutes les clés existent, et chaque réplique a son enregistrement (sinon : tools/voix.py)', async () => {
  const { SCENES, allLines, GAPS, KMS } = await imp('commentary-lines.js'), L = allLines(), dir = path.join(MONDE, 'sons', 'voix');
  assert.deepEqual([...new Set(L.map((l) => l.voice))].sort(), ['consultante', 'meneur', 'moto']);
  assert.deepEqual(fs.readdirSync(dir).sort(), L.map((l) => l.id + '.mp3').sort());
  for (const f of fs.readdirSync(dir)) assert.ok(fs.statSync(path.join(dir, f)).size > 3000, f);
  // clés écrites en toutes lettres dans le lecteur de course
  const src = fs.readFileSync(path.join(MONDE, 'js', 'commentary-core.js'), 'utf8');
  for (const [, k] of src.matchAll(/'((?:depart|attaque|ecart|repris|seul|cassure|col|sprint|ravito|paves|gravier|mi|km|flamme|final|arrivee|joueur|calme|arret|chute|pente|vent|eclaircie)(?:\.[a-z0-9]+)*)'/g)) assert.ok(SCENES[k] || /^(attaque|km|sprint|col|chute|arrivee|joueur|ecart|final)$/.test(k), k);
  for (const w of ['fin', 'col', 'loin', 'milieu']) assert.ok(SCENES['attaque.' + w]);
  for (const [g] of GAPS) assert.ok(SCENES['ecart.plus.' + g] && SCENES['ecart.moins.' + g]);
  for (const [n] of KMS) assert.ok(SCENES['km.' + n]);
  for (const s of ['pluie', 'orage', 'neige']) assert.ok(SCENES[s]);
});

test('sons enregistrés : tous les fichiers sont là et crédités ; plus aucun bruit de respiration', async () => {
  const { FILES } = await imp('audio-files.js'), dir = path.join(MONDE, 'sons'), cr = fs.readFileSync(path.join(dir, 'CREDITS.md'), 'utf8');
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort(), FILES.map((f) => f + '.mp3').sort());
  for (const f of FILES) assert.ok(cr.includes('`' + f + '`'), f);
  for (const f of ['sound.js', 'audio-bank.js', 'audio-scape.js', 'feel.js']) assert.doesNotMatch(fs.readFileSync(path.join(MONDE, 'js', f), 'utf8'), /breath|respiration/i, f);
});

/** Contexte audio de théâtre : l'horloge avance à la main, les fichiers arrivent quand on le décide. */
function stage(Commentary) {
  const ctx = { currentTime: 10, createGain: () => ({ gain: { value: 1 }, connect() {} }), createBufferSource: () => { const s = { connect() {}, start(t) { s.at = t; }, stop(t) { s.end = t; } }; return s; } };
  const T = new Commentary({ ctx, bus: { voix: {} } }), wait = [];
  T._load = () => new Promise((ok) => wait.push(ok));
  return { ctx, T, arrive: async () => { wait.splice(0).forEach((ok) => ok({ duration: 2 })); await new Promise((r) => setTimeout(r)); } };
}
const scene = (cut) => ({ lines: [{ id: 'a' }], cut });

test('commentaires : l\'ambiance ne baisse que lorsqu\'une voix se fait entendre, pas pendant le chargement', async () => {
  const { Commentary } = await imp('commentary.js'), { ctx, T, arrive } = stage(Commentary);
  T._say(scene(false)); assert.equal(T.speaking, false); assert.equal(T.busy, true, 'rien d\'autre n\'est choisi en attendant');
  ctx.currentTime += 3; assert.equal(T.speaking, false); await arrive();
  assert.equal(T.speaking, true); ctx.currentTime += 5; assert.equal(T.speaking, false); assert.equal(T.busy, false);
});

test('commentaires : une voix coupée parle jusqu\'à ce que la suivante soit prête ; une phrase arrivée trop tard est oubliée', async () => {
  const { Commentary } = await imp('commentary.js'), { ctx, T, arrive } = stage(Commentary);
  T._say(scene(false)); await arrive(); const first = T.playing[0];
  T._say(scene(true)); assert.equal(first.end, undefined); assert.equal(T.speaking, true); await arrive(); assert.ok(first.end > 0); assert.equal(T.playing.length, 1);
  ctx.currentTime += 10; T._say(scene(false)); ctx.currentTime += 9; await arrive(); assert.equal(T.speaking, false); assert.equal(T.busy, false);
});
