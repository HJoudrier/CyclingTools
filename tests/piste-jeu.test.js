/* author : Hugo Joudrier-Faure */
/* Piste : ce que l'écran de course dit de la course (jeu/piste-suivi.js), la partie au vélodrome (jeu/partie.js) et le câblage des pages. L'écran lui-même a
 * été vérifié dans Chromium, sur grand écran et sur téléphone. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { PYR, C, R, Q, V, play, event } = require('./piste.js');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'), js = (f) => path.join(ROOT, 'Commun/js', f);
for (const f of ['core/library.js', 'core/lib-cache.js', 'engine/gear-kit.js', 'monde/demo-routes.js', 'jeu/partie.js', 'jeu/piste-suivi.js']) require(js(f));
const P = PYR.partie, Y = PYR.pisteSuivi;
const ME = { id: 'me', name: 'Moi', rider: { weight: 74, height: 178, age: 40, ftp: 250, sex: 'm', records: {} } };
const mine = (ev, seed) => { const race = event(ev, seed, { me: ME }).next(); return { race, me: race.riders.find((r) => r.human) }; };

test('partie : l\'épreuve de piste est remise d\'aplomb, et un parcours, une séance ou une équipe en font sortir', () => {
  store.clear(); PYR.libCache.load();
  assert.equal(P.normalize({}).piste, null);
  assert.deepEqual(P.normalize({ piste: { event: 'fusée', n: 900, level: 'dieu', rider: 12, length: 3 } }).piste, { event: 'keirin', length: 'court', sex: '', level: 'toi', n: 6, rider: '' });
  assert.equal(P.normalize({ piste: { event: 'points', n: 900 } }).piste.n, 24);
  let p = P.choose(P.read(), { piste: { event: 'omnium', rider: PYR.pistards.RIDERS[0].id } });
  assert.equal(P.page(p), 'piste.html'); assert.equal(P.pisteMe(p).name, PYR.pistards.RIDERS[0].name);
  p = P.choose(p, { style: 'realiste' }); assert.equal(p.piste.event, 'omnium', 'le style ne change pas l\'épreuve');
  p = P.choose(p, { athlete: '' }); assert.equal(p.piste.rider, '', 'son coureur à la place du pistard'); assert.equal(p.piste.event, 'omnium');
  assert.equal(P.write(p).piste.event, 'omnium'); assert.equal(P.read().piste.event, 'omnium');
  const out = P.choose(p, { route: 'demo:col' }); assert.equal(out.piste, null); assert.equal(P.page(out), 'course.html');
  assert.equal(P.choose(p, { team: Object.assign({}, p.team, { on: true, team: 'UAD' }) }).piste, null);
});

test('partie : une pistarde court avec les femmes, sur un vélo de piste', () => {
  const it = PYR.pistards.all('f')[0], p = P.normalize({ piste: { event: 'keirin', sex: 'm', rider: it.id } });
  assert.equal(P.pisteSex(p), 'f'); assert.equal(P.pisteGear(p).frame, 'piste'); assert.equal(P.pisteGear(p).sex, 'f');
});

for (const ev of ['keirin', 'points', 'scratch', 'tempo', 'elimination']) test(`${ev} : le tableau, la salle et les images tiennent toute la course`, () => {
  const { race, me } = mine(ev, 31), said = [];
  race.onEvent = (e) => { const m = Y.say(race, e, me); if (m) { assert.ok(m.text && !/undefined|NaN/.test(m.text + m.sub), JSON.stringify(m)); said.push(m.text); } };
  let calm = 0, i = 0; const heads = new Set();
  Y.mark(race);
  while (!race.over && i++ < 12000) {
    Y.mark(race); C.step(race);
    const b = Y.board(race), x = Y.excite(race, me);
    assert.ok(b.left >= 0 && b.lap <= b.laps && !/undefined|NaN/.test(b.next), JSON.stringify(b)); assert.ok(x >= 0 && x <= 1); heads.add(b.next);
    if (Y.calm(race, me, -1e9)) calm++;
    if (i % 7 === 0) {
      const f = Y.frame({ race, part: 0.4, k: 1, run: true, me: 'me', title: 'x', excite: x, cel: 3 });
      assert.equal(f.riders.length, race.riders.filter((r) => !r.gone).length + (race.derny && !race.derny.gone ? 1 : 0));
      assert.ok(!/null/.test(JSON.stringify(f)), 'aucun nombre perdu');
    }
  }
  assert.ok(race.over); assert.ok(heads.size > 2); assert.ok(calm > 20 && calm < i, `×1 ${calm} pas sur ${i}`);
  assert.ok(said.length > 1, said.join(' | '));
  const pl = Y.places(race); assert.equal(Object.values(pl).filter((x) => x === 1).length, 1, 'un seul vainqueur');
  assert.equal(pl[R.standing(race)[0].id], 1);
});

test('images : entre deux quarts de seconde, chacun avance sans à-coup', () => {
  const { race } = mine('points', 4), at = (part) => Y.frame({ race, part, k: 1, run: true, me: 'me', excite: 0 }).riders[0].s;
  for (let i = 0; i < 40; i++) { Y.mark(race); C.step(race); }
  const end = at(1); Y.mark(race); C.step(race);
  assert.ok(Math.abs(at(0) - end) < 0.002); assert.ok(at(0.5) > at(0) && at(1) > at(0.5));
});

test('home trainer : l\'abri allège la charge, monter le virage la durcit', () => {
  const r = { s: 103, ps: 100, h: 1, ph: 1, cda: 0.22, R: 0 }, a = Y.load(r), b = Y.load(Object.assign({}, r, { R: 0.4 })), up = Y.load(Object.assign({}, r, { h: 1.4 }));
  assert.ok(b.cw < a.cw * 0.65); assert.ok(up.grade > a.grade + 1 && up.grade <= 12); assert.ok(a.cw > 0.1 && a.cw < 0.2);
});

test('page et chargeur : tous les fichiers existent, le moteur avant l\'écran, l\'écran avant le jeu', () => {
  const html = read('VirtualRide3DRealiste/piste.html'), boot = read('Commun/js/boot.js');
  assert.match(html, /data-app="piste"/); for (const m of html.matchAll(/href="\.\.\/([^"]+)"/g)) assert.ok(fs.existsSync(path.join(ROOT, m[1])), m[1]);
  const line = boot.slice(boot.indexOf('    piste: {'), boot.indexOf("    // l'écran de jeu (Jouer/)")), list = [...line.matchAll(/'((?:Commun|Jouer)\/[^']+\.js)'/g)].map((m) => m[1]);
  for (const f of list) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  const order = ['piste-suivi.js', 'hud-piste.js', 'piste-jeu.js'].map((f) => list.findIndex((x) => x.endsWith(f)));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2] && order[2] === list.length - 1); assert.ok(line.indexOf('...PISTE') < line.indexOf('piste-suivi'));
  assert.match(boot, /'Jouer\/jouer-piste\.js', 'Jouer\/jouer\.js'/);
  assert.ok(fs.existsSync(path.join(ROOT, 'Commun/img/monde/velodrome.jpg')));
});

test('écran de piste : ses classes existent dans les feuilles de style, ses actions dans la tactique', () => {
  const hud = read('Commun/js/jeu/hud-piste.js'), css = read('Commun/css/piste.css') + read('Commun/css/hud3d.css'), miss = new Set();
  for (const m of hud.matchAll(/class: '([^']+)'/g)) for (const c of m[1].split(/\s+/)) if (/^h[p3]-\w/.test(c) && !css.includes('.' + c)) miss.add(c);
  assert.deepEqual([...miss], []);
  for (const m of hud.slice(hud.indexOf('const ACTIONS'), hud.indexOf('const SHORT')).matchAll(/id: '(\w+)'/g)) assert.ok(PYR.pisteTactique.MODES[m[1]], m[1]);
});

test('« Dans les roues » : en tête, le joueur prend son relais puis laisse passer la file', () => {
  for (const seed of [4, 7]) {
    const race = event('scratch', seed, { me: ME, level: 'toi' }).next(), me = race.riders.find((r) => r.human); let wind = 0, n = 0, run = 0, max = 0;
    while (!race.over && R.racing(me) && n++ < 9000) { C.step(race); if (me.R < 0.1) { wind++; max = Math.max(max, ++run); } else run = 0; }
    assert.ok(wind / n < 0.35, `au vent ${(wind / n * 100).toFixed(0)} %`); assert.ok(max * C.DT < 60, `${max * C.DT} s d'affilée`);
  }
});
