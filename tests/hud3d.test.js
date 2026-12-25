/* author : Hugo Joudrier-Faure */
/* Course 3D, écran de jeu plein écran et HUD superposé (Commun/js/jeu/hud3d.js) : le câblage des pages, des scripts, des styles,
 * de l'état par défaut et du niveau de réalisme. (Le moteur est testé dans arcade.test.js et team-orders.test.js ; l'écran a été vérifié dans
 * Chromium, sur grand écran et sur téléphone.) */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PYR } = require('./helpers.js');
require(path.join(__dirname, '..', 'Commun', 'js', 'jeu', 'view3d.js'));

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const HUD = read('Commun/js/jeu/hud3d.js');
const CSS = read('Commun/css/hud3d.css');
/** Identifiants d'une liste du module (« const NAME = [ { id: '…' … } ] »). */
const idsOf = (name) => {
  const block = HUD.slice(HUD.indexOf(`const ${name} = [`), HUD.indexOf('];', HUD.indexOf(`const ${name} = [`)));
  return [...block.matchAll(/\{ id: '([a-z]+)'/g)].map((m) => m[1]);
};

test('écran de course : plein écran, avec le HUD superposé', () => {
  const html = read('VirtualRide3DRealiste/course.html');
  assert.match(html, /<body[^>]*data-hud="overlay"/);
  assert.match(html, /css\/hud3d\.css/);
});

test('chargeur : un seul jeu, avec steer-input.js puis hud3d.js après les écrans de jeu ; steer.js avec le moteur', () => {
  const boot = read('Commun/js/boot.js');
  assert.match(boot, /'Commun\/js\/jeu\/steer-input\.js', 'Commun\/js\/jeu\/hud3d\.js',\n  \];/);
  assert.match(boot, /^\s*jeu3dr: \{ dir: 'VirtualRide3DRealiste', ns: 'paceyourride\.jeu3dr', scripts: ENGINE\.concat\(SHARED_UI, GAME_UI\) \}/m);
  assert.doesNotMatch(boot, /jeu2d|jeu3d\b/);
  assert.ok(boot.indexOf('engine/steer.js') > 0 && boot.indexOf('engine/steer.js') < boot.indexOf('engine/peloton.js'));
  // chaque fichier que le chargeur nomme existe
  for (const [, f] of boot.matchAll(/'((?:Commun|PaceYourRide|Compteur|Jouer|Entrainer)\/[\w./-]+\.js)'/g)) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
});

test('trajectoire : réglage, page de choix, vignette, touches, messages de la vue 3D, bas-côté dans la vue', () => {
  assert.match(read('Commun/js/core/store.js'), /steer: 'auto',/);
  const page = read('VirtualRide3DRealiste/index.html');
  for (const v of ['auto', 'manual']) assert.match(page, new RegExp(`<option value="${v}">`));
  assert.doesNotMatch(page, /<option value="wide">/);
  assert.match(read('Commun/js/core/store.js'), /if \(state\.game\.steer === 'wide'\) state\.game\.steer = 'auto';/);
  assert.match(page, /data-bind="game\.steer"/);
  assert.deepEqual([...HUD.slice(HUD.indexOf('const STEERS = ['), HUD.indexOf('];', HUD.indexOf('const STEERS = ['))).matchAll(/\{ id: '([a-z]+)'/g)].map((m) => m[1]), ['auto', 'manual']);
  assert.match(HUD, /kl === 'v'/);
  assert.match(HUD, /kl === 'f' \|\| \(T\.steerMode\(\) === 'manual' && \(k === 'ArrowLeft' \|\| k === 'ArrowRight'\)\)/);
  for (const cls of ['h3-steer', 'h3p-traj', 'h3-drive', 'h3-brake', 'h3-tiltbtn']) assert.ok(CSS.includes('.' + cls), cls);
  const v3 = read('Commun/js/jeu/view3d.js');
  for (const t of ['keyup', 'pad', 'vr']) assert.match(v3, new RegExp(`m\\.type === '${t}'`));
  assert.match(v3, /xr-spatial-tracking; gamepad/);
  const br = read('VirtualRide3DRealiste/monde/js/bridge.js');
  assert.match(br, /o\.free \? c\.half \+ 1\.5/);
  assert.match(br, /type: 'keyup'/);
  assert.match(br, /type: 'pad', src: 'vr'/);
  const tg = read('Commun/js/jeu/tab-game.js');
  for (const fn of ['setSteer(mode)', 'toggleSteer()', 'applySteer()', 'steerFrame(dtReal, dtSim)', 'setVrLoop(on)', 'padAction(act, extra)']) assert.ok(tg.includes(`    ${fn} {`), fn);
});

test('actions des vignettes : chacune est un ordre du moteur (ou manger), avec une touche distincte', () => {
  const acts = idsOf('ACTIONS');
  assert.deepEqual(acts, ['moveup', 'attack', 'cover', 'sprint', 'front', 'relay', 'follow', 'eat']);
  for (const a of acts) if (a !== 'eat') assert.ok(PYR.race.ORDER_MODES.includes(a), a);
  const keys = [...HUD.slice(HUD.indexOf('const ACTIONS = ['), HUD.indexOf('const ICON')).matchAll(/key: '(.)'/g)].map((m) => m[1]);
  assert.equal(keys.length, 7, 'Sprinter jusqu\'à la ligne n\'a pas de touche');
  assert.equal(new Set(keys).size, 7);
  // les touches de tactique communes aux jeux ne changent pas : celles du HUD reprennent 6, 8, 9 et S ; 7 accélère (appuis répétés)
  for (const k of ['6', '8', '9', 'S']) assert.ok(keys.includes(k), k);
  assert.match(HUD, /if \(k === '7'\) \{ T\.sprintTap\(\);/);
  for (const id of ['moveup', 'front']) assert.ok(PYR.tactics.LABELS[id], id);
});

test('éléments du HUD : ceux du menu « Affichage » (éléments, sensations) sont ceux de l\'état par défaut, tous actifs sauf le temps et la météo', () => {
  const widgets = idsOf('WIDGETS'), feel = [...HUD.slice(HUD.indexOf('const FEEL = ['), HUD.indexOf('];', HUD.indexOf('const FEEL = ['))).matchAll(/\{ id: '([a-zA-Z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(feel, ['redEdge', 'vibe']);
  const m = read('Commun/js/core/store.js').match(/hud3d: \{([^}]+)\}/);
  assert.ok(m, 'ui.hud3d dans store.js');
  const def = Object.fromEntries([...m[1].matchAll(/(\w+): (true|false)/g)].map((x) => [x[1], x[2] === 'true']));
  assert.deepEqual(Object.keys(def).sort(), widgets.concat(feel).sort());
  for (const f of feel) assert.equal(def[f], true, f);
  assert.equal(def.time, false);
  assert.equal(def.wx, false);
  for (const w of widgets) assert.ok(w === 'banner' || CSS.includes(`.h3-w-${w}`), `.h3-w-${w}`);
  for (const w of widgets) assert.ok(CSS.includes(`data-h3-off~="${w}"`), `masquer ${w}`);
});

test('feuille de style : les classes h3-* que dessine le module existent', () => {
  const used = new Set([...HUD.matchAll(/class(?:Name)?: '([^']+)'/g)].flatMap((x) => x[1].split(/\s+/)).filter((c) => /^h3-/.test(c)));
  used.add('h3-paged'); used.add('h3-team'); // posées par classList.toggle
  assert.ok(used.size > 20);
  for (const cls of used) assert.ok(CSS.includes('.' + cls), `.${cls}`);
});

test('téléphone en paysage : haut et bas (maquette D), radio d\'équipe et liste d\'actions en une colonne (F), paysage demandé', () => {
  // la couche du téléphone n'apparaît qu'en mode « phone » ; elle remplace les vignettes, le défileur et l'ancienne cellule Frein
  assert.match(CSS, /\.h3\[data-mode="phone"\] \.h3p \{ display: block;/);
  assert.match(CSS, /\.h3\[data-mode="phone"\] \.h3-dock,/);
  assert.match(HUD, /if \(S\.mode === 'phone'\) \{ renderPhone\(s\); return; \}/);
  // les éléments : équipe, trajectoire, ◀ ▶, éclair, cœur, Freiner, Accélérer (tapoté), effort, aspiration, aérobie, anaérobie
  for (const cls of ['h3p-tl', 'h3p-top', 'h3p-nav', 'h3p-heart', 'h3p-brake', 'h3p-accel', 'h3p-low', 'h3p-draft', 'h3p-aer', 'h3p-ana', 'h3p-pop-acts', 'h3p-pop-team', 'h3p-rotate'])
    assert.ok(HUD.includes(cls) && CSS.includes('.' + cls), cls);
  for (const k of ['team', 'bolt', 'radio', 'accel', 'rotate']) assert.match(HUD, new RegExp(`\\n    ${k}: \\[`), k);
  assert.match(HUD, /P\.accel\.addEventListener\('pointerdown', \(e\) => \{ if \(e\.cancelable\) e\.preventDefault\(\); T\.sprintTap\(\);/);
  assert.match(HUD, /PYR\.steerInput\.setBrakeButton\(on\)/);
  assert.match(HUD, /T\.nearRider\(dir\)/);
  // actions du coureur actif, toutes (une colonne), et l'équipe : un toucher pilote le coureur
  assert.match(HUD, /for \(const a of ACTIONS\) \{\n\s+const on = /);
  assert.match(HUD, /onclick: \(\) => \{ T\.switchRider\(r\.id\); togglePop\(null\);/);
  // paysage : plein écran et verrouillage au premier toucher, message en portrait
  assert.match(HUD, /o\.lock\('landscape'\)/);
  assert.match(CSS, /@media \(orientation: portrait\) \{\n\s+\.h3\[data-mode="phone"\] \.h3p-rotate/);
});

test('sensations (maquette I) : bord rouge et cœur au rythme de la FC, vibrations', () => {
  assert.match(HUD, /P\.root\.style\.setProperty\('--beat'/);
  assert.match(HUD, /U\.clamp\(\(EDGE_FROM - s\.wf\) \/ EDGE_FROM, 0, 1\)/);
  assert.match(CSS, /\.h3p-edge\.on::after \{ animation: h3p-pulse var\(--beat\)/);
  assert.match(CSS, /\.h3p-heart\.beat \{ animation: h3p-heart var\(--beat\)/);
  assert.match(HUD, /navigator\.vibrate\(pattern\)/);
  assert.match(HUD, /if \(w\.id === 'vibe' && !canVibrate\(\)\) continue;/);
  const f = PYR.view3d.frameMessage({ t: 1, me: { id: 'a', s: 10, v: 9, hr: 151.4, own: true }, others: [{ id: 'b', s: 12, own: true, w: 0.25 }, { id: 'c', s: 3 }] });
  assert.equal(f.riders[0].hr, 151);
  assert.equal(f.riders[1].own, 1);
  assert.equal(f.riders[2].own, undefined);
});

test('aide au pilotage : légère sur téléphone, aucune sinon, réglable dans « Affichage », et gardée', () => {
  const tg = read('Commun/js/jeu/tab-game.js');
  assert.match(tg, /isPhone\(\) \? 'light' : 'none'/);
  assert.match(tg, /Hd\.manual\(L, dtSim, inp\.u, \{ v, kappa: k, mu, brake: [^}]*aid: T\.steerAid\(\) \}\)/);
  assert.deepEqual(PYR.handling.AIDS.map((a) => a.id), ['none', 'light', 'full']);
  assert.match(HUD, /store\.set\('game\.steerAid', sel\.value, true\)/);
});

test('trajectoire : un seul bouton « Traj. Auto », jaune (pressé) en automatique, qui bascule vers la manuelle', () => {
  assert.doesNotMatch(HUD, /h3p-seg|h3-seg|steerBtns/);
  assert.match(HUD, /onclick: \(e\) => \{ e\.stopPropagation\(\); T\.toggleSteer\(\); update\(true\); \}/);
  assert.match(HUD, /P\.steer = trajBtn\('h3p-traj', 'Traj\. Auto'\)/);
  assert.match(HUD, /P\.steer\.setAttribute\('aria-pressed', String\(T\.steerMode\(\) !== 'manual'\)\)/);
  assert.match(CSS, /\.h3p-traj\[aria-pressed="true"\] \{ background: var\(--h3-effort\)/);
});

test('réalité virtuelle : lancée depuis le menu (onglet Affichage), plus de bouton VR dans la vue intégrée', () => {
  assert.match(read('VirtualRide3DRealiste/monde/js/bridge.js'), /m\.cmd === 'vr'/);
  const v3 = read('Commun/js/jeu/view3d.js');
  assert.match(v3, /vrSupported, enterVR,/);
  assert.match(HUD, /'Réalité virtuelle'/);
  assert.match(HUD, /PYR\.view3d\.enterVR\(\)/);
});

test('plein écran sur téléphone : bouton ⛶, essai à chaque geste (HUD, vue 3D, Démarrer), écran d\'accueil sur iPhone', () => {
  assert.match(HUD, /P\.full = btn\('h3-tool h3p-full phone-only'/);
  assert.match(HUD, /if \(S\.mode !== 'phone' \|\| S\.fsDone \|\| fsOn\(\)\) return;/);
  assert.match(HUD, /H\.gesture = \(\) => autoFullscreen\(\);/);
  assert.match(read('Commun/js/jeu/view3d.js'), /m\.type === 'touch'/);
  assert.match(read('VirtualRide3DRealiste/monde/js/bridge.js'), /if \(this\.embedded\) this\.post\(\{ type: 'touch' \}\);/);
  assert.match(read('Commun/js/jeu/tab-game.js'), /PYR\.hud3d\.gesture\(\); T\.start\(\);/);
  // l'application installée est l'écran de jeu : la course s'ouvre dedans
  const html = read('Jouer/index.html');
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(html, /<link rel="manifest" href="jeu\.webmanifest">/);
  const man = JSON.parse(read('Jouer/jeu.webmanifest'));
  assert.equal(man.display, 'fullscreen');
});

test('niveau de réalisme : Arcade ou Simulation sur la page de réglages, Simulation par défaut', () => {
  const html = read('VirtualRide3DRealiste/index.html');
  assert.match(html, /id="gs-realism"/);
  assert.match(html, /data-realism="arcade"/);
  assert.match(html, /data-realism="simulation"/);
  assert.match(read('Commun/js/jeu/game-setup.js'), /store\.set\('game\.realism'/);
  assert.match(read('Commun/js/core/store.js'), /realism: 'simulation'/);
  assert.match(read('Commun/js/jeu/tab-game.js'), /physio\|realism\|pullSec\|peloton\|strategy\|team\|source/);
});

test('écran de course : tab-game.js et game-mobile.js passent au HUD (touches, montage, arrivée)', () => {
  const tg = read('Commun/js/jeu/tab-game.js');
  assert.match(tg, /PYR\.hud3d\.onKey\(e\)/);
  for (const fn of ['pctOf(r)', 'pctNow(r)', 'setPct(pct, r)', 'act(action, r)', 'eatFor(r)']) assert.ok(tg.includes(`    ${fn} {`), fn);
  const gm = read('Commun/js/jeu/game-mobile.js');
  for (const fn of ['PYR.hud3d.mount(mode)', 'PYR.hud3d.unmount()', 'PYR.hud3d.update(s)', 'PYR.hud3d.finished()', 'PYR.hud3d.init()']) assert.ok(gm.includes(fn), fn);
});

test('téléphone, vue 3D plein écran : la carte cachée n\'est ni dessinée ni animée, et aucun panneau ne floute l\'image dessous', () => {
  const mob = read('Commun/css/game-mobile.css');
  assert.match(mob, /\.map-wrap\.v3d-on #map \{[^}]*visibility: hidden/);
  assert.match(mob, /\.map-wrap\.v3d-on \.wsock-flap \{[^}]*animation: none/);
  assert.match(CSS, /\.h3p-sq[^{]*\{[^}]*backdrop-filter: none/);
});

test('vue 3D par-dessus la carte : trente envois et six rafraîchissements du HUD par seconde ; carte visible : à chaque image', () => {
  const { runInNewContext } = require('node:vm'), src = read('Commun/js/jeu/tab-game.js');
  const body = src.slice(src.indexOf('paint(now, frac, ext, hudMs = 90) {'), src.indexOf('\n    },', src.indexOf('paint(now, frac, ext, hudMs = 90) {'))) + '\n}';
  const run = (covers) => runInNewContext(`(() => {
    const PAINT_3D_MS = 28, HUD_3D_MS = 160, G = { lastHud: 0 }, n = { render: 0, hud: 0, limits: 0 }, PYR = { view3d: { covers: () => ${covers} } };
    const T = { render() { n.render++; }, renderHud() { n.hud++; }, renderLimits() { n.limits++; }, ${body} };
    for (let i = 1; i <= 120; i++) T.paint(1000 + i * 1000 / 120, 0);
    return n; })()`);
  const over = run(true), map = run(false);
  assert.ok(over.render >= 28 && over.render <= 36 && over.hud >= 5 && over.hud <= 8 && over.limits === 0, JSON.stringify(over));
  assert.ok(map.render === 120 && map.hud >= 9 && map.limits + map.hud === 120, JSON.stringify(map));
});
