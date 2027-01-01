'use strict';
const sansTrad = require('./sans-trad.js');
/* Le son de la vue 3D allumé d'office (view3d.js) et le petit vélo des chargements (velo.js). */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = (f) => sansTrad(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));

/** Une page de course factice : la vue 3D dans son cadre, une fenêtre à part, un stockage local. */
function page(store) {
  const view = () => ({ got: [], postMessage(m) { this.got.push(m); }, closed: false, focus() {} });
  const frame = view(), popup = view(), on = {}, timers = [];
  const wrap = { append() {}, classList: { toggle() {} } };
  const g = {
    console, URLSearchParams, setInterval: (f) => timers.push(f), clearInterval() {}, document: { body: { dataset: { display: '3d' } } },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    PYR: { util: {}, dom: { h: () => ({ contentWindow: frame, hidden: true }), $: () => wrap, toast() {} } },
  };
  g.window = { addEventListener: (t, f) => { (on[t] = on[t] || []).push(f); }, open: () => popup };
  vm.runInNewContext(read('Commun/js/jeu/view3d.js'), g);
  const V = g.PYR.view3d, from = (w, m) => on.message.forEach((f) => f({ source: w, data: Object.assign({ pyr3d: 1 }, m) }));
  const last = (w) => w.got.filter((m) => m.cmd === 'sound').map((m) => m.on).pop();
  V.setStage(true);
  return { V, frame, popup, from, last, on, tick: () => timers.forEach((f) => f()) };
}

test('son : allumé d\'office dans une partie, et ce que la vue annonce en se construisant ne le coupe pas', () => {
  const p = page({});
  assert.strictEqual(p.V.sound, true);
  p.from(p.frame, { type: 'status', state: 'building', sound: false });
  p.from(p.frame, { type: 'hello' });
  assert.strictEqual(p.last(p.frame), true);
  p.from(p.frame, { type: 'status', state: 'building', sound: false });
  assert.strictEqual(p.V.sound, true);
});

test('son : coupé depuis le menu, il le reste à la partie suivante ; remis, il l\'est aussi', () => {
  const store = {}, a = page(store);
  a.V.toggleSound();
  assert.strictEqual(a.last(a.frame), false);
  const b = page(store);
  b.from(b.frame, { type: 'hello' });
  assert.strictEqual(b.V.sound, false); assert.strictEqual(b.last(b.frame), false);
  b.V.toggleSound();
  assert.strictEqual(page(store).V.sound, true);
});

test('son : la fenêtre à part et le cadre ne jouent jamais ensemble', () => {
  const p = page({});
  p.from(p.frame, { type: 'hello' });
  p.V.openWindow();
  p.from(p.popup, { type: 'hello' });
  assert.strictEqual(p.last(p.popup), true);
  assert.strictEqual(p.last(p.frame), true, 'le cadre joue tant que la fenêtre attend un geste');
  p.from(p.popup, { type: 'status', state: 'ready', sound: true, playing: true });
  assert.strictEqual(p.last(p.frame), false);
  p.popup.closed = true; p.tick();
  assert.strictEqual(p.last(p.frame), true, 'fenêtre fermée : le cadre reprend');
});

test('son : un geste sur la page réveille la vue, sauf si le joueur l\'a coupée', () => {
  const p = page({}); let n = 0;
  p.frame.VR3R = { driver: { wakeSound() { n++; } } };
  for (const t of ['pointerdown', 'touchend', 'click', 'keydown']) { assert.ok(p.on[t], t); p.on[t].forEach((f) => f({})); }
  assert.strictEqual(n, 4);
  p.V.toggleSound(); p.on.click.forEach((f) => f({}));
  assert.strictEqual(n, 4);
});

test('petit vélo : présent sur les écrans de chargement, chargé là où il sert, et animé sans la page', () => {
  const src = read('Commun/js/ui/velo.js'), boot = read('Commun/js/boot.js'), monde = read('VirtualRide3DRealiste/monde/index.html'), css = read('VirtualRide3DRealiste/monde/css/monde.css');
  // seulement des transformations : elles tournent même quand la page est occupée à construire le monde
  const frames = [...src.matchAll(/@keyframes velo-tour \{ to \{ ([\w-]+):/g)].map((m) => m[1]);
  assert.deepStrictEqual(frames, ['transform']);
  assert.match(src, /prefers-reduced-motion/);
  // une icône sobre : un seul gris, pas d'orange
  assert.deepStrictEqual([...src.matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0]), ['#9aa2ab']);
  assert.ok(monde.indexOf('ui/velo.js') > 0 && monde.indexOf('ui/velo.js') < monde.indexOf('js/main.js'));
  assert.match(css, /\.loading:is\(\.done, \.error\) \.velo[^}]*paused/);
  assert.match(css, /\.loading\.done \{[^}]*visibility: hidden/);
  for (const [user, app] of [['Jouer/jouer.js', 'Jouer/jouer.js'], ['PaceYourRide/js/route3d.js', 'PaceYourRide/js/route3d.js']]) {
    assert.match(read(user), /PYR\.velo\(/);
    assert.ok(boot.split('\n').some((l) => l.includes(`'${app}'`) && l.indexOf('ui/velo.js') >= 0 && l.indexOf('ui/velo.js') < l.indexOf(app)), app);
  }
});
