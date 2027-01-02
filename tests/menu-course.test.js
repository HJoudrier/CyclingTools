/* author : Hugo Joudrier-Faure */
/* « Pause et réglages », le menu de la course (Commun/js/jeu/menu-course.js) : tous les réglages sans quitter la course, et le retour à la course. */
'use strict';
const sansTrad = require('./sans-trad.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { PYR } = require('./helpers.js');
const ROOT = path.join(__dirname, '..'), read = (f) => sansTrad(fs.readFileSync(path.join(ROOT, f), 'utf8'));

/** Juste assez de DOM pour la fenêtre : des éléments avec leurs attributs, leurs enfants et leurs gestes. */
class El {
  constructor(tag, at, kids) { this.tag = tag; this.at = {}; this.kids = []; this.on = {}; this.dataset = {}; this.hidden = false; this.open = false; this.textContent = ''; this.classList = { add() {}, toggle() {} }; for (const [k, v] of Object.entries(at || {})) if (k.startsWith('on')) this.on[k.slice(2)] = v; else { this.at[k] = v; if (k.startsWith('data-')) this.dataset[k.slice(5)] = v; } this.append(...kids); }
  append(...l) { for (const k of l.flat(9)) if (k !== null && k !== undefined && k !== '') { this.kids.push(k); if (k instanceof El) k.up = this; } }
  remove() { if (this.up) this.up.kids = this.up.kids.filter((k) => k !== this); }
  get all() { return this.kids.flatMap((k) => (k instanceof El ? [k, ...k.all] : [])); }
  contains() { return false; } focus() {} addEventListener(t, f) { this.on[t] = f; }
  querySelector(q) { return this.all.find((e) => e.at.class === q.slice(1)) || null; }
  showModal() { this.open = true; } close() { this.open = false; }
}
const attrs = new Set();
globalThis.document = { body: { append() {}, setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k) }, activeElement: null };
globalThis.window = { matchMedia: () => ({ matches: false }) };
const toasts = [];
PYR.dom = { h: (t, a, ...k) => new El(t, a, k), svg: (t, a, ...k) => new El(t, a, k), $$: () => [], clear(e) { e.kids = []; return e; }, toast: (t) => toasts.push(t) };
PYR.plein = { ok: () => false, listen() {} };
for (const f of ['engine/slowdown', 'engine/handling', 'jeu/graphismes', 'jeu/reglages']) require(path.join(ROOT, 'Commun/js', f + '.js'));
const STYLE = 'pyr.realiste.style';
PYR.partie = { STYLES: { anime: { name: 'Animé' }, realiste: { name: 'Réaliste' } }, read: () => ({ style: mem.get(STYLE) || 'anime', vr: mem.get('vr') === '1' }), choose: (p, patch) => Object.assign({}, p, patch), write(p) { mem.set(STYLE, p.style); mem.set('vr', p.vr ? '1' : '0'); } };
for (const f of ['reglages-vue', 'menu-course']) require(path.join(ROOT, `Commun/js/jeu/${f}.js`));

/** Une course factice et son menu. */
function course(t, o = {}) {
  mem.clear(); toasts.length = 0;
  t.mock.timers.enable({ apis: ['setInterval'] });
  const G = { run: true, cmds: [], reloads: 0, ready: true, did: [], cam: null }, V = { sound: true, world: {}, toggleSound() { V.sound = !V.sound; }, vrSupported: () => false, isReady: () => G.ready, reload() { G.reloads++; G.ready = false; }, command: (c, x) => G.cmds.push([c, x]) };
  PYR.view3d = V; PYR.steerInput = { tiltOn: false, keepTilt: async () => true };
  G.M = PYR.menuCourse(Object.assign({
    part: () => ({ piste: null, source: 'avatar' }), keep: () => true, now: () => undefined, did: (...a) => G.did.push(a), title: () => 'Pause', panes: () => [], links: () => [], main: () => 'Valider',
    paused: () => !G.run, pause() { const was = G.run; G.run = false; return was; }, resume() { G.run = true; }, onOpen() {}, onTab() {}, onClose() {},
  }, o));
  // ce que la fenêtre montre : la dernière construite
  const create = PYR.dom.h; PYR.dom.h = (tag, a, ...k) => { const e = create(tag, a, ...k); if (tag === 'dialog') G.box = e; return e; };
  t.after(() => { PYR.dom.h = create; G.M.stop(); });
  G.click = (id) => { const b = G.box.all.find((e) => e.dataset.o === id); assert.ok(b, 'absent : ' + id); b.on.click(); };
  return G;
}

test('valider ramène à la course ; Échap aussi, sauf si le joueur l\'avait mise en pause lui-même', (t) => {
  const G = course(t);
  G.M.open(); assert.equal(G.run, false); G.M.leave(true); assert.equal(G.run, true); assert.equal(G.M.isOpen, false); assert.equal(G.reloads, 0);
  G.M.open(); G.M.leave(false); assert.equal(G.run, true);
  G.run = false; G.M.open(); G.M.leave(false); assert.equal(G.run, false, 'la pause du joueur reste'); G.M.open(); G.M.leave(true); assert.equal(G.run, true);
});

test('un réglage s\'applique aussitôt, sans relancer la course ni recharger le monde', (t) => {
  const G = course(t); G.M.open('affichage');
  G.click('images'); assert.deepEqual(G.cmds.at(-1)[0], 'prefs'); assert.equal(mem.get(PYR.reglages.KEYS.stats), '1');
  G.click('camera:tv'); assert.deepEqual(G.cmds.at(-1), ['camera', { id: 'tv' }]);
  G.click('verrou'); assert.deepEqual(G.cmds.at(-1), ['camlock', { on: true }]);
  G.click('vue:son'); G.click('son'); assert.equal(PYR.view3d.sound, false);
  G.click('vue:temps'); G.click('vitesse:2'); assert.deepEqual(G.did.at(-1), ['vitesse', 2]);
  assert.equal(G.run, false); assert.equal(G.reloads, 0);
});

test('style, qualité, casque : le monde se recharge une seule fois, à la validation, et la course l\'attend', (t) => {
  const G = course(t); G.M.open('affichage');
  G.click('style:realiste'); G.click('qualite:haute'); assert.equal(G.reloads, 0);
  G.M.leave(true); assert.equal(G.reloads, 1); t.mock.timers.tick(1000); assert.equal(G.run, false); assert.match(toasts.at(-1), /se recharge/);
  G.M.open(); G.M.leave(false); assert.equal(G.run, false, 'rouvert puis refermé pendant la recharge'); assert.equal(G.reloads, 1);
  G.ready = true; t.mock.timers.tick(300); G.M.open(); G.M.leave(true); assert.equal(G.run, true);
});

test('changé puis remis comme avant : rien à recharger', (t) => {
  const G = course(t); G.M.open('affichage'); G.click('style:realiste'); G.click('style:anime'); G.M.leave(true); assert.equal(G.reloads, 0); assert.equal(G.run, true);
});

test('dans la course, ni « Partie » ni « Données » ; un réglage sans objet n\'est pas proposé, et une vue vide non plus', (t) => {
  const G = course(t, { keep: (id) => id !== 'vitesse' && id !== 'ralentir' && !id.startsWith('cas-') && !['trajectoire', 'aide', 'garde'].includes(id) });
  G.M.open();
  const views = G.box.all.map((e) => e.dataset.o || '').filter((x) => x.startsWith('vue:'));
  assert.deepEqual(views, ['vue:affichage', 'vue:son']);
});

test('les deux écrans de course ont ce menu, et la vue 3D sait relire ses réglages', () => {
  for (const f of ['hud3d', 'hud-piste']) assert.match(read(`Commun/js/jeu/${f}.js`), /PYR\.menuCourse\(\{/);
  for (const f of ['view3d', 'piste-jeu']) assert.match(read(`Commun/js/jeu/${f}.js`), /\breload\b[^\n]*[{,]/);
  for (const f of ['course', 'piste']) assert.match(read(`VirtualRide3DRealiste/${f}.html`), /css\/reglages\.css/);
  const main = read('VirtualRide3DRealiste/monde/js/main.js'), K = PYR.reglages.KEYS;
  assert.match(read('VirtualRide3DRealiste/monde/js/bridge.js'), /m\.cmd === 'prefs'\) this\.app\.prefs\(\)/);
  for (const k of [K.creatures, K.shake, K.voices, K.coach]) assert.ok(main.includes(`'${k}'`), k);
  assert.match(read('VirtualRide3DRealiste/monde/js/sound.js'), new RegExp(`TKEY = '${K.coach.replace(/\./g, '\\.')}'`));
});

test('réglages graphiques détaillés : leur page remplace les autres lignes, et le monde se recharge une seule fois, à la validation', (t) => {
  const G = course(t), K = PYR.reglages.KEYS, ids = () => G.box.all.map((e) => e.dataset.o).filter(Boolean);
  mem.set(STYLE, 'realiste'); mem.set(K.quality, 'mobile');
  G.M.open('affichage'); assert.ok(ids().includes('camera:tv')); assert.ok(!ids().some((i) => i.startsWith('g-')));
  G.click('details'); assert.ok(!ids().includes('camera:tv')); assert.ok(ids().includes('qualite:mobile'), 'les préréglages restent en haut');
  G.click('g-resolution:1080'); G.click('g-sol:1024'); G.click('g-sol:512');
  assert.deepEqual(JSON.parse(mem.get(K.details)), { on: true, own: { resolution: 1080 } }); assert.equal(G.reloads, 0);
  G.M.leave(true); assert.equal(G.reloads, 1); G.ready = true; t.mock.timers.tick(300); assert.equal(G.run, true);
  G.M.open(); G.M.leave(true); assert.equal(G.reloads, 1, 'rien de changé : rien à recharger');
  G.ready = true; G.M.open('affichage'); G.click('g-resolution:0'); G.M.leave(true); assert.equal(G.reloads, 2); assert.ok(!mem.has(K.details));
});
