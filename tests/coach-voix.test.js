/* author : Hugo Joudrier-Faure */
/* Les voix de l'entraînement (jeu/coach-voix.js) : quand elles parlent, et de quoi, sur les séances livrées. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { PYR } = require('./helpers.js');
for (const f of ['engine/seance.js', 'engine/seances-base.js', 'jeu/scenario.js', 'jeu/coach-voix.js']) require(path.join(__dirname, '../Commun/js', f));
const X = PYR.scenario, B = PYR.seancesBase, V = PYR.coachVoix;
const O = { ftp: 250, mass: 82, cda: 0.32, crr: 0.0045, seed: 7 };

/** La séance seconde par seconde, sans moteur de course ; ratio(vue) : part de la cible tenue ; before(voix, t) : gestes du joueur. */
function play(w, ratio = () => 1, before) {
  const sc = X.write(w, O), dir = X.direct(sc, Array.from({ length: 12 }, (_, i) => ({ id: 'b' + i, name: 'B' + i }))), vox = V.create({ goal: w.goal }), out = [];
  let P = 0;
  for (let t = 0; t < sc.total + 30; t++) {
    dir.tick({ s: sc.sched[Math.min(sc.total, t)], v: 8, P, y: 0 }); const v = dir.view(), ev = dir.take();
    if (before) before(vox, t);
    const c = vox.step(v, ev, t, () => dir.report()); if (c) out.push(Object.assign({ t, v, ev: ev.map((e) => e.type) }, c));
    P = v.done ? 130 : (v.target || 180) * ratio(v, t);
  }
  return { sc, out, vox, flat: out.flatMap((c) => c.keys.flat()) };
}
module.exports = { play };

test('voix de l\'entraînement : sur toutes les séances, chaque clé a ses phrases, le départ et la fin sont dits, et l\'on ne parle ni trop ni trop peu', async () => {
  const { SCENES, loadCoach } = await import('../VirtualRide3DRealiste/monde/js/commentary-lines.js'); await loadCoach();
  for (const w of B.LIST) for (const r of [() => 1, () => 0.85, (v, t) => 0.92 + 0.16 * Math.abs(Math.sin(t / 40))]) {
    const { sc, out, flat } = play(w, r), n = `${w.id} `;
    for (const k of flat) assert.ok(SCENES[k] && SCENES[k].length, n + k);
    assert.deepEqual(out[0].keys, ['seance.debut', 'seance.debut.' + w.goal], n); assert.equal(out[out.length - 1].keys[0], 'seance.fin', n);
    const gaps = out.slice(1).map((c, i) => c.t - out[i].t);
    assert.ok(Math.min(...gaps) > 3, n + 'phrases collées : ' + Math.min(...gaps)); assert.ok(Math.max(...gaps) < 420, n + 'silence de ' + Math.max(...gaps));
    assert.ok(out.length <= sc.total / 22, `${n}${out.length} phrases en ${sc.total} s`);
  }
});

test('voix de l\'entraînement : un effort tenu est félicité, un effort manqué est encouragé, et le suivant réussi est un rebond', () => {
  const w = B.find('base:pma-5x3'), ok = play(w), ko = play(w, (v) => (v.step.part === 'on' && v.step.rep === 2 ? 0.7 : 1));
  assert.ok(ok.flat.includes('seance.reussi')); assert.ok(ok.flat.includes('seance.reussi.serie')); assert.ok(!ok.flat.some((k) => k.startsWith('seance.manque')));
  assert.ok(ok.flat.includes('seance.fin.parfaite')); assert.ok(ok.flat.includes('seance.rep.derniere'));
  const i = ko.flat.indexOf('seance.manque'), j = ko.flat.indexOf('seance.rebond'); assert.ok(i > 0 && j > i); assert.ok(!ko.flat.includes('seance.fin.parfaite'));
  assert.ok(ko.flat.some((k) => k === 'seance.allure.basse' || k === 'seance.dur'));
});

test('voix de l\'entraînement : le test à fond, sans cible, a ses mots et son décompte ; ni boire ni manger pendant l\'effort', () => {
  const t = play(B.find('base:test-20')).out.filter((c) => c.v.free), k = t.flatMap((c) => c.keys.flat());
  assert.ok(k.includes('seance.episode.test') && !k.includes('seance.episode.libre')); for (const r of ['600', '300', '60']) assert.ok(k.includes('seance.reste.' + r), r);
  assert.ok(!k.some((q) => /boire|manger|dernier-quart|moitie$/.test(q)), k.join(' '));
});

test('voix de l\'entraînement : allure trop haute, pause et reprise, intensité changée, arrêt avant la fin', () => {
  const w = B.find('base:pma-5x3');
  assert.ok(play(w, (v) => (v.step.part === 'on' ? 1.15 : 1)).flat.includes('seance.allure.haute'));
  const p = play(w, (v, t) => (t > 300 && t < 340 ? 0 : 1)).flat; assert.ok(p.indexOf('seance.pause') > 0 && p.indexOf('seance.reprise') > p.indexOf('seance.pause'));
  assert.ok(play(w, undefined, (x, t) => { if (t === 200 || t === 201) x.nudge(-1, t); }).flat.includes('seance.intensite.baisse'));
  const s = play(w).vox; assert.equal(s.cue(1e4).n > 0, true); const n = s.cue(1e4).n; s.end(1e4); assert.deepEqual([s.cue(1e4 + 2).n, s.cue(1e4 + 2).a, s.cue(1e4 + 2).keys], [n + 1, 2, ['seance.fin.interrompue']]);
  assert.deepEqual(V.create({}).cue(0), { n: 0, keys: [], prio: 0, a: 0 });
});
