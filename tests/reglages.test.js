/* author : Hugo Joudrier-Faure */
/* Réglages du jeu (Commun/js/jeu/reglages.js) : les mêmes avant la course et pendant, une seule valeur pour les deux. */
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
const imp = (f) => import('file://' + path.join(ROOT, 'VirtualRide3DRealiste/monde/js', f));
require(path.join(ROOT, 'Commun/js/engine/slowdown.js'));
require(path.join(ROOT, 'Commun/js/jeu/graphismes.js'));
require(path.join(ROOT, 'Commun/js/jeu/reglages.js'));
const R = PYR.reglages, ALL = { phone: true, touch: true, vibrate: true };
const one = (id, o) => R.list(Object.assign({}, ALL, o)).find((x) => x.id === id);
const saved = () => JSON.parse(PYR.kv.getItem(R.JEU));

test('réglages : chacun a un nom, une vue, un identifiant unique, et sa valeur fait partie de ses choix', () => {
  mem.clear();
  for (const o of [{}, { piste: true }]) {
    const L = R.list(Object.assign({}, ALL, o)).filter((x) => !x.head);
    assert.equal(new Set(L.map((x) => x.id)).size, L.length);
    for (const x of L) {
      assert.ok(x.name && ['affichage', 'pilotage', 'temps', 'son'].includes(x.sec), x.id);
      if (x.kind === 'choix') assert.ok(x.list.some(([id]) => id === x.value), `${x.id} : ${x.value}`);
    }
  }
});

test('réglages : ce qu\'on change est relu aussitôt, partout où la course le lit, sans toucher au reste', () => {
  mem.clear();
  PYR.kv.setItem(R.JEU, JSON.stringify({ route: { name: 'gardé' }, game: { bots: 12 }, ui: { hud3d: { hr: true, wx: false } } }));
  for (const o of [{}, { piste: true }]) for (const x of R.list(Object.assign({}, ALL, o))) {
    if (x.head) continue;
    if (x.kind === 'oui') { x.set(!x.value); assert.equal(one(x.id, o).value, !x.value, x.id); x.set(x.value); assert.equal(one(x.id, o).value, x.value, x.id); }
    else if (x.kind === 'choix') for (const [id] of x.list) { x.set(id); assert.equal(one(x.id, o).value, id, `${x.id} : ${id}`); }
    else for (const [id, , on] of x.list) { x.set(id, !on); assert.equal(one(x.id, o).list.find((w) => w[0] === id)[2], !on, id); }
  }
  assert.equal(saved().route.name, 'gardé'); assert.equal(saved().game.bots, 12);
  assert.equal(saved().ui.hud3d.hr, false); assert.equal(saved().ui.hud3d.wx, true);
});

test('réglages : sans rien d\'enregistré, les valeurs de départ de la course (store.js)', () => {
  mem.clear();
  const src = read('Commun/js/core/store.js'), def = Object.fromEntries([...src.match(/hud3d: \{([^}]+)\}/)[1].matchAll(/(\w+): (true|false)/g)].map((x) => [x[1], x[2] === 'true']));
  for (const id of ['elements', 'sensations']) for (const [k, , on] of one(id).list) assert.equal(on, def[k], k);
  assert.equal(one('vitesse').value, Number(src.match(/timeScale: (\d+)/)[1]));
  assert.match(src, /steer: 'auto',/); assert.equal(one('trajectoire').value, 'auto');
  assert.equal(one('distance').value, 'rest'); assert.equal(one('camera').value, 'chase'); assert.equal(one('qualite').value, '');
  assert.equal(one('aide').value, 'light'); assert.equal(one('aide', { phone: false }).value, 'none'); assert.equal(one('garde').value, false);
});

test('réglages : ralentis, selon le niveau de réalisme ; le détail n\'apparaît que s\'ils sont actifs', () => {
  mem.clear();
  assert.equal(one('ralentir').value, false, 'Simulation : coupés d\'office'); assert.equal(one('cas-finish'), undefined);
  one('ralentir').set(true);
  assert.equal(saved().game.slowSim, true); assert.equal(R.list(ALL).filter((x) => /^cas-/.test(x.id || '')).length, PYR.slowdown.CASES.length);
  one('cas-attack').set('pause'); assert.equal(saved().game.slowAttackMode, 'pause');
  R.set('game.realism', 'arcade');
  assert.equal(one('ralentir').value, true); one('ralentir').set(false); assert.equal(saved().game.slowArcade, false); assert.equal(saved().game.slowSim, true);
});

test('réglages : la caméra choisie garde les angles réglés à la main ; route et vélodrome ont chacun la leur', () => {
  mem.clear();
  mem.set(R.KEYS.camRoute, JSON.stringify({ cam: 'tv', lock: false, views: { tv: { yaw: 1, pitch: 0, zoom: 1 } } }));
  one('camera').set('heli'); one('verrou').set(true);
  assert.deepEqual(JSON.parse(mem.get(R.KEYS.camRoute)), { cam: 'heli', lock: true, views: { tv: { yaw: 1, pitch: 0, zoom: 1 } } });
  assert.equal(one('camera', { piste: true }).value, 'chase'); assert.equal(one('verrou', { piste: true }).value, false);
});

test('réglages : au vélodrome, rien de ce qui n\'existe que sur la route', () => {
  mem.clear();
  const ids = R.list({ piste: true }).map((x) => x.id);
  for (const id of ['elements', 'distance', 'aide', 'garde', 'trajectoire', 'creatures', 'inclinaison']) assert.ok(!ids.includes(id), id);
  mem.set(R.PISTE, JSON.stringify({ seen: [3] }));
  one('vitesse', { piste: true }).set(5); one('ralentir', { piste: true }).set(false);
  assert.deepEqual(JSON.parse(mem.get(R.PISTE)), { seen: [3], speed: 5, calm: 0 });
  assert.match(read('Commun/js/jeu/piste-jeu.js'), /KEY = 'paceyourride\.piste\.v1'/); assert.match(read('Commun/js/jeu/piste-jeu.js'), /SPEEDS\.includes\(memo\.speed\)\) G\.base = memo\.speed/);
});

test('réglages graphiques détaillés : une ligne changée fait une qualité « Personnalisée », un préréglage remet tout, et l\'une comme l\'autre se reprennent', () => {
  mem.clear(); const K = R.KEYS, O = { details: true, style: 'realiste' }, q = () => one('qualite', O), g = (id) => one('g-' + id, O);
  q().set('mobile'); assert.equal(g('sol').value, 512); assert.equal(g('ombreLoin').value, 90); assert.ok(!q().list.some(([id]) => id === 'perso'), 'rien de personnel encore');
  g('sol').set(1024); g('herbe').set(3);
  assert.equal(q().value, 'perso'); assert.match(q().say, /Mobile/); assert.equal(g('sol').value, 1024); assert.equal(mem.get(K.quality), 'mobile');
  q().set('haute'); assert.equal(q().value, 'haute'); assert.equal(g('sol').value, 1024); assert.equal(g('ombreLoin').value, 800); assert.equal(g('herbe').value, 3);
  q().set('portable'); assert.equal(g('herbe').value, 1); q().set('perso'); assert.equal(g('herbe').value, 3);
  g('herbe').set(1); assert.ok(!('herbe' in JSON.parse(mem.get(K.details)).own), 'revenue au préréglage');
});

test('réglages graphiques détaillés : mis de côté après un chargement mort, ils restent affichés et se reprennent', () => {
  mem.clear(); const K = R.KEYS, O = { details: true, style: 'realiste' };
  mem.set(K.quality, 'mobile'); mem.set(K.details, '{"on":true,"own":{"sol":1024,"relief":4}}'); mem.set(K.limit, 'mobile');
  assert.equal(one('qualite', O).value, 'mobile'); assert.match(one('qualite', O).say, /de côté/); assert.equal(one('g-relief', O).value, 4);
  one('g-relief', O).set(1); assert.deepEqual(JSON.parse(mem.get(K.details)), { on: true, own: { sol: 1024, relief: 1 } }); assert.ok(!mem.has(K.limit)); assert.equal(one('qualite', O).value, 'perso');
});

test('réglages graphiques détaillés : sans qualité choisie, celle de l\'appareil sert de départ ; ce que le moteur ne sait pas faire est grisé, et dit pourquoi', () => {
  mem.clear(); const O = { details: true, style: 'anime' };
  assert.equal(one('g-ombreLoin', O).value, 260, 'un ordinateur : Haute'); one('g-sol', O).set(512); assert.equal(one('qualite', O).value, 'perso'); assert.ok(!mem.has(R.KEYS.quality));
  const e = one('g-ecran', O); assert.ok(e.off(0)); assert.match(e.say, /Réaliste/); assert.ok(!one('g-sol', O).off);
  assert.equal(one('g-herbe', { details: true, piste: true }), undefined);
});

test('réglages : la course qui se ferme rend ses derniers changements, même pas encore enregistrés', () => {
  mem.clear(); one('distance').set('rest');
  const W = { store: { saveNow() { W.v = JSON.stringify({ ui: { hudDist: 'done' } }); } }, kv: { getItem: () => W.v } };
  R.adopt(W); assert.equal(one('distance').value, 'done');
  R.adopt(null); R.adopt({}); assert.equal(one('distance').value, 'done');
});

test('réglages : mêmes clés, mêmes qualités et mêmes caméras que le monde 3D', async () => {
  const { QUALITY } = await imp('quality.js'), M = (f) => read('VirtualRide3DRealiste/monde/js/' + f), K = R.KEYS;
  assert.deepEqual(R.QUALITY.slice(1), Object.entries(QUALITY).map(([id, q]) => [id, q.label]));
  const cams = (f, name) => [...M(f).split(name + ' = [')[1].split('];')[0].matchAll(/\{ id: '(\w+)', name: '([^']+)'/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(R.CAMERAS.route, cams('cameras.js', 'CAMERAS')); assert.deepEqual(R.CAMERAS.piste, cams('velodrome-camera.js', 'TRACK_CAMERAS'));
  for (const [f, keys] of [['main.js', [K.quality, K.scale, K.stats, K.camRoute, K.camPiste]], ['fauna.js', [K.creatures]], ['sound.js', [K.voices]], ['feel.js', [K.shake]]]) for (const k of keys) assert.ok(M(f).includes(`'${k}'`), `${f} : ${k}`);
  for (const f of ['view3d.js', 'piste-jeu.js']) assert.ok(read('Commun/js/jeu/' + f).includes(`'${K.mute}'`), f);
});

test('écran de jeu : le casque VR est dans Réglages, Affichage, en premier ; le style et le plein écran aussi, et cinq choix sur la ligne de la partie', () => {
  const J = read('Jouer/jouer.js'), Re = read('Commun/js/jeu/reglages-vue.js');
  assert.match(J, /const STEPS = \['route', 'coureur', 'materiel', 'rivaux', 'pedales'\];/);
  assert.doesNotMatch(J, /panelStyle/); assert.doesNotMatch(read('Jouer/index.html'), /id="plein"/);
  assert.doesNotMatch(J, /panelVr|'Casque VR'/);
  assert.match(Re, /return \[\s*\{ sec: 'affichage', id: 'vr'/);
  const boot = read('Commun/js/boot.js'), app = (id) => boot.slice(boot.indexOf(`    ${id}: {`)).split('\n    }')[0];
  assert.ok(app('jouer').indexOf('jeu/reglages.js') < app('jouer').indexOf('jeu/reglages-vue.js') && app('jouer').indexOf('jeu/reglages-vue.js') < app('jouer').indexOf('Jouer/jouer-reglages.js'));
  assert.equal(boot.split("'Commun/js/jeu/reglages.js'").length, 4, 'chargé par la route, la piste et l\'écran de jeu');
});

test('plein écran : une ligne d\'Affichage, qui le prend, le quitte et suit Échap ; absente sans plein écran (iPhone)', () => {
  const saved = ['dom', 'partie', 'plein', 'reglagesVue'].map((k) => [k, PYR[k]]), win = globalThis.window, nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), line = { setAttribute(k, v) { this[k] = v; } };
  let ok = true, on = false, heard; PYR.dom = { h() {}, $$: () => [line] }; PYR.partie = { STYLES: { anime: { name: 'Animé' } } };
  PYR.plein = { ok: () => ok, on: () => on, enter: () => { on = true; }, exit: () => { on = false; }, listen: (f) => { heard = f; } };
  globalThis.window = {}; Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  try {
    new Function(read('Commun/js/jeu/reglages-vue.js'))();
    const v = PYR.reglagesVue({ p: () => ({ style: 'anime' }), set() {}, vrOk: () => false, render() {} }), it = () => v.view('affichage').list.find((x) => x.id === 'plein');
    assert.equal(it().value, false); const row = it(); row.set(true); assert.equal(it().value, true); heard(); assert.equal(line['aria-checked'], 'true');
    row.set(true); assert.equal(it().value, false, 'la ligne déjà à l\'écran le quitte aussi'); heard(); assert.equal(line['aria-checked'], 'false');
    ok = false; assert.equal(it(), undefined);
  } finally { for (const [k, x] of saved) { if (x === undefined) delete PYR[k]; else PYR[k] = x; } globalThis.window = win; if (nav) Object.defineProperty(globalThis, 'navigator', nav); }
});

test('l’engrenage des réglages : une icône nommée, dans la bannière de toutes les pages', () => {
  const pages = ['index.html', 'documentation.html', 'DocModelePhysioCycliste.html', 'Editeur/index.html', 'Entrainer/index.html', 'Compteur/index.html', 'VirtualRide3DRealiste/index.html']
    .concat(['index', 'parcours', 'athlete', 'equipement', 'pacing'].map((p) => `PaceYourRide/${p}.html`));
  const icon = (f) => { const m = read(f).match(/<button[^>]*class="[^"]*\broue\b[^>]*>([\s\S]*?)<\/button>/); assert.ok(m, f); assert.match(m[0], /aria-label="Réglages"/, f); assert.equal(m[1].replace(/<[^>]*>/g, '').trim(), '', f + ' : pas de texte'); return m; };
  const same = new Set(pages.concat('Jouer/index.html').map((f) => icon(f)[1])); assert.equal(same.size, 1, 'le même dessin partout');
  for (const f of pages) assert.match(icon(f)[0], /data-reglages/, f);
  for (const f of pages.filter((p) => !/boot\.js/.test(read(p)))) assert.match(read(f), /<script src="Commun\/js\/roue\.js">/, f);
  assert.match(read('Commun/js/boot.js'), /querySelector\('\[data-reglages\]'\) \? \['Commun\/js\/roue\.js'\]/);
  for (const [, file] of read('Commun/js/roue.js').matchAll(/\['\w+', '([\w/-]+\.js)'\]/g)) assert.ok(fs.existsSync(path.join(ROOT, 'Commun/js', file)), file);
});

test('Données : un onglet à part, cet appareil puis le cloud (Dropbox), le même dans l\'écran de jeu et sur les autres pages, et plus rien dans « Partie »', async () => {
  const saved = ['dom', 'partie', 'cloud', 'libCache', 'reglagesVue', 'stockage', 'storageNs', 'appId'].map((k) => [k, PYR[k]]), calls = [], told = [], sent = [];
  const h = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat().filter(Boolean) });
  const st = { connected: false, busy: false, error: '', lastSync: 0 };
  const screen = { kids: null, replaceChildren(...k) { this.kids = k; } };
  PYR.dom = { h: (...a) => { const e = h(...a); e.childNodes = e.kids; return e; }, $$: (q) => (q.includes('"bases"') ? [screen] : []) };
  PYR.stockage = { size: (n) => n + ' o', measure: async () => ({ local: { count: 2, bytes: 30 }, bases: [{ say: 'Cartes', read: true, count: 3, bytes: 500 }, { say: 'Photos', read: true, count: 0, bytes: 0 }, { say: 'Figures', read: false }], usage: 900, quota: 5000, kept: false }) };
  PYR.partie = { STYLES: { anime: { name: 'Animé' } } };
  PYR.cloud = { status: () => Object.assign({}, st), login: async (back) => { calls.push('login ' + back); }, logout: () => { calls.push('logout'); st.connected = false; }, sync: async (only) => { calls.push('sync ' + only); } };
  PYR.libCache = { refresh: async () => { calls.push('refresh'); return 'ok'; } };
  const win = globalThis.window, nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  globalThis.window = { dispatchEvent: (e) => sent.push(e.type + ' ' + e.detail.key) }; Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  try {
    new Function(read('Commun/js/jeu/reglages-vue.js'))();
    const v = PYR.reglagesVue({ p: () => ({ style: 'anime' }), set() {}, vrOk: () => false, render() {}, tell: (t) => told.push(t), back: () => 'ici' });
    const at = v.view('donnees'), cloud = (l) => l.slice(l.findIndex((x) => x.head === 'Cloud') + 1); assert.equal(at.sub, 'donnees'); assert.deepEqual(at.views.at(-1), ['donnees', 'Données']);
    assert.deepEqual(at.list.map((x) => x.head || x.id), ['Sur cet appareil', 'place', 'local', 'bases', 'Cloud', 'relier']); assert.match(at.list[1].say, /Mesure/);
    await new Promise((ok) => setTimeout(ok, 0)); assert.equal(screen.kids[1].kids[0], '500 o');      // la ligne à l'écran se complète sur place
    const on = v.view('donnees').list; assert.equal(on[1].value, '900 o'); assert.match(on[1].say, /5000 o.*peut effacer ces données/); assert.deepEqual(on[3].lines, [['Cartes', '3 éléments · 500 o'], ['Photos', 'vide'], ['Figures', 'illisible']]);
    await cloud(at.list)[0].act(); assert.equal(calls.pop(), 'login ici');
    st.error = 'Connexion refusée.'; assert.equal(cloud(v.view('donnees').list)[0].say, 'Connexion refusée.');
    Object.assign(st, { connected: true, error: '', lastSync: Date.UTC(2026, 11, 28, 12) });
    let l = cloud(v.view('donnees').list); assert.deepEqual(l.map((x) => x.id), ['actualiser', 'quitter', 'fichiers']); assert.match(l[0].say, /Dernière mise à jour : 28 décembre/);
    // qui envoie, qui relit : Pace Your Ride dans les deux sens, ses pages d'édition envoient seulement, les autres relisent et préviennent la page
    PYR.storageNs = 'paceyourride'; PYR.appId = 'pro-home'; await l[0].act(); assert.equal(calls.pop(), 'sync false');
    PYR.appId = 'pro'; await l[0].act(); assert.equal(calls.pop(), 'sync true'); assert.equal(sent.length, 0);
    PYR.storageNs = 'paceyourride.jouer'; PYR.appId = 'jouer'; await l[0].act(); assert.equal(calls.pop(), 'refresh'); assert.deepEqual(sent, ['pyr:kv paceyourride.library.v1']);
    PYR.libCache.refresh = async () => 'vide'; await l[0].act(); assert.match(told.pop(), /rien/);
    // pendant un échange, le bouton ne relance rien
    st.busy = true; l = cloud(v.view('donnees').list); const b = v.row(l[0]).kids[1].kids[0]; calls.length = 0; b.attrs.onclick(); assert.equal(b.attrs['aria-disabled'], 'true'); assert.equal(calls.length, 0);
    st.busy = false; cloud(v.view('donnees').list)[1].act(); assert.equal(calls.pop(), 'logout');
  } finally { for (const [k, x] of saved) { if (x === undefined) delete PYR[k]; else PYR[k] = x; } globalThis.window = win; if (nav) Object.defineProperty(globalThis, 'navigator', nav); }
  assert.doesNotMatch(read('Jouer/jouer.js'), /Relier Dropbox|id: 'dropbox'/);
  assert.doesNotMatch(read('Commun/js/roue.js'), /\['Dropbox'/);
});

test('onglets des réglages : une icône devant chaque nom, le même dessin dans l\'écran de jeu et sur les autres pages', () => {
  const src = read('Commun/js/jeu/reglages-vue.js'), list = (re) => [...src.match(re)[1].matchAll(/(?:^|\[|\n\s*)'?(\w+)'?(?:, '|: \[')/g)].map((m) => m[1]);
  assert.deepEqual(list(/const ICONS = \{([\s\S]*?)\n {2}\};/), list(/const VIEWS = \[(.*)\];/));
  assert.match(src, /'aria-hidden': 'true'[\s\S]*?h\('span', null, name\)/);
  assert.match(read('Commun/js/roue.js'), /S\.vue\.tab\(id, name\)/); assert.match(read('Jouer/jouer-reglages.js'), /V\.tab\(id, name\)/);
});

test('page de la course : les réglages passent par son propre état', () => {
  mem.clear(); const seen = []; PYR.storageNs = 'paceyourride.jeu3dr'; PYR.store = { state: { ui: { hudDist: 'done' } }, set: (...a) => seen.push(a) };
  try { assert.equal(R.get('ui.hudDist'), 'done'); R.set('ui.hudDist', 'rest'); assert.deepEqual(seen, [['ui.hudDist', 'rest']]); PYR.storageNs = 'paceyourride'; assert.notEqual(R.get('ui.hudDist'), 'done', 'une autre page lit l’enregistrement'); } finally { delete PYR.store; delete PYR.storageNs; }
});

test('stockage : une base absente n\'est pas créée, les tailles se lisent', async () => {
  const { size, weight, BASES } = (new Function(read('Commun/js/core/stockage.js'))(), PYR.stockage);
  assert.equal(size(0), '0\u00a0octet'); assert.equal(size(12345), '12\u00a0Ko'); assert.equal(size(3.44e6), '3,4\u00a0Mo'); assert.equal(size(2e9), '2\u00a0Go');
  assert.equal(weight({ a: 'xyz', b: new Float32Array(4), c: [1, 2] }), 3 + 3 + 16 + 16);
  // chaque base ouverte par le site est dans la liste
  for (const [f, name] of [['Commun/js/core/kv.js', 'pyr-kv'], ['Commun/js/ui/map-tile.js', 'paceyourride-tiles'], ['Commun/js/ui/pro-photo.js', 'paceyourride-photos'], ['VirtualRide3DRealiste/monde/js/figure-store.js', 'pyr.realiste.figures']]) { assert.ok(read(f).includes(`'${name}'`), f); assert.ok(BASES.some((b) => b[0] === name), name); }
  let aborted = 0; const saved = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open() { const r = { transaction: { abort() { aborted++; r.onerror(); } } }; setTimeout(() => r.onupgradeneeded(), 0); return r; } } });
  try { const m = await PYR.stockage.measure(); assert.equal(aborted, BASES.length); assert.ok(m.bases.every((b) => b.read && b.count === 0)); }
  finally { if (saved) Object.defineProperty(globalThis, 'indexedDB', saved); else delete globalThis.indexedDB; }
});
