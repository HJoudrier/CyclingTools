/* author : Hugo Joudrier-Faure */
/* Course 3D, écran de jeu plein écran et HUD superposé (Commun/js/jeu/hud3d.js) : le câblage des pages, des scripts, des styles,
 * de l'état par défaut et du niveau de réalisme. (Le moteur est testé dans arcade.test.js et team-orders.test.js ; l'écran a été vérifié dans
 * Chromium, sur grand écran et sur téléphone.) */
'use strict';
const sansTrad = require('./sans-trad.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PYR } = require('./helpers.js');
require(path.join(__dirname, '..', 'Commun', 'js', 'jeu', 'reglages.js'));
require(path.join(__dirname, '..', 'Commun', 'js', 'jeu', 'view3d.js'));

const ROOT = path.join(__dirname, '..');
const read = (f) => sansTrad(fs.readFileSync(path.join(ROOT, f), 'utf8'));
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
  assert.match(boot, /'Commun\/js\/jeu\/steer-input\.js', 'Commun\/js\/jeu\/cam-menu\.js', 'Commun\/js\/jeu\/reglages-vue\.js', 'Commun\/js\/jeu\/menu-course\.js', 'Commun\/js\/jeu\/hud3d\.js',\n  \];/);
  assert.match(boot, /^\s*jeu3dr: \{ dir: 'VirtualRide3DRealiste', ns: 'paceyourride\.jeu3dr', scripts: ENGINE\.concat\(SHARED_UI, GAME_UI\) \}/m);
  assert.doesNotMatch(boot, /jeu2d|jeu3d\b/);
  assert.ok(boot.indexOf('engine/steer.js') > 0 && boot.indexOf('engine/steer.js') < boot.indexOf('engine/peloton.js'));
  // chaque fichier que le chargeur nomme existe
  for (const [, f] of boot.matchAll(/'((?:Commun|PaceYourRide|Compteur|Jouer|Entrainer)\/[\w./-]+\.js)'/g)) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
});

test('trajectoire : réglage, page de choix, menu, touches, messages de la vue 3D, bas-côté dans la vue', () => {
  assert.match(read('Commun/js/core/store.js'), /steer: 'auto',/);
  const page = read('VirtualRide3DRealiste/index.html');
  for (const v of ['auto', 'manual']) assert.match(page, new RegExp(`<option value="${v}">`));
  assert.doesNotMatch(page, /<option value="wide">/);
  assert.match(read('Commun/js/core/store.js'), /if \(state\.game\.steer === 'wide'\) state\.game\.steer = 'auto';/);
  assert.match(page, /data-bind="game\.steer"/);
  assert.deepEqual([...HUD.slice(HUD.indexOf('const STEERS = ['), HUD.indexOf('];', HUD.indexOf('const STEERS = ['))).matchAll(/\{ id: '([a-z]+)'/g)].map((m) => m[1]), ['auto', 'manual']);
  assert.match(HUD, /kl === 'v'/);
  assert.match(HUD, /kl === 'f' \|\| \(T\.steerMode\(\) === 'manual' && \(k === 'ArrowLeft' \|\| k === 'ArrowRight'\)\)/);
  assert.match(HUD, /row\(ICON\.auto, 'Pilotage', tag\(manual \? 'Manuel' : 'Auto', !manual\), \(\) => \{ T\.toggleSteer\(\);/);
  assert.match(HUD, /PYR\.steerInput\.keepTilt\(!PYR\.steerInput\.tiltOn\)/);
  const v3 = read('Commun/js/jeu/view3d.js');
  for (const t of ['keyup', 'pad', 'vr']) assert.match(v3, new RegExp(`m\\.type === '${t}'`));
  assert.match(v3, /xr-spatial-tracking; gamepad/);
  const br = read('VirtualRide3DRealiste/monde/js/bridge.js');
  assert.match(br, /o\.free \? c\.half \+ 1\.5/);
  assert.match(br, /type: 'keyup'/);
  assert.match(br, /type: 'pad', src: 'vr'/);
  const tg = read('Commun/js/jeu/tab-game.js');
  for (const fn of ['setSteer(mode, byPad)', 'toggleSteer()', 'applySteer()', 'steerFrame(dtReal, dtSim)', 'setVrLoop(on)', 'padAction(act, extra)']) assert.ok(tg.includes(`    ${fn} {`), fn);
});

test('ordres du coureur : chacun est un ordre du moteur (ou manger), avec une touche distincte', () => {
  const acts = idsOf('ACTIONS');
  assert.deepEqual(acts, ['moveup', 'attack', 'cover', 'sprint', 'front', 'relay', 'follow', 'eat']);
  for (const a of acts) if (a !== 'eat') assert.ok(PYR.race.ORDER_MODES.includes(a), a);
  const keys = [...HUD.slice(HUD.indexOf('const ACTIONS = ['), HUD.indexOf('const ICON')).matchAll(/key: '(.)'/g)].map((m) => m[1]);
  assert.equal(keys.length, 7, 'Sprinter (un seul appui) n\'a pas de touche');
  assert.equal(new Set(keys).size, 7);
  // les touches de tactique communes aux jeux ne changent pas : celles du HUD reprennent 6, 8, 9 et S ; 7 accélère (appuis répétés)
  for (const k of ['6', '8', '9', 'S']) assert.ok(keys.includes(k), k);
  assert.match(HUD, /if \(k === '7'\) \{ T\.sprintTap\(\);/);
  for (const id of ['moveup', 'front']) assert.ok(PYR.tactics.LABELS[id], id);
  // chaque action qui dure a son nom court au milieu du compteur de gauche
  const short = [...HUD.match(/const SHORT = \{([^}]+)\}/)[1].matchAll(/(\w+): '/g)].map((m) => m[1]);
  for (const id of acts.filter((a) => a !== 'eat').concat('manual', 'strat')) assert.ok(short.includes(id), id);
});

test('pilotage manuel : aucun ordre pour le coureur piloté, celui en cours s\'arrête en gardant son effort ; les équipiers en reçoivent toujours', () => {
  const tg = read('Commun/js/jeu/tab-game.js'), Tac = PYR.tactics;
  const src = (name) => { const i = tg.indexOf(`    ${name} {`); assert.ok(i > 0, name); return tg.slice(i, tg.indexOf('\n    },', i)).trim(); };
  const box = { checked: false }, toasts = [], G = {}, set = { manual: true, seance: false };
  const T = new Function('G', 'Tac', 'D', 'PYR', 'coach', '$', 'performance', `const T = { ${src("dropOrder()")} }, ${src("refuseOrder()")} } }; return T;`)(
    G, Tac, { toast: (m) => toasts.push(m) }, {}, () => set.seance, () => box, { now: () => 1000 });
  T.handsOn = () => set.manual && !set.seance;
  const put = (tac, o) => { G.cmd = 200; G.auto = false; G.me = Object.assign({ human: true, st: { t: 50, s: 0 }, lastPcmd: 260, athlete: { ftp: 250 }, tac: Object.assign({ mode: 'manual', cmd: 200 }, tac) }, o); return G.me.tac; };
  let tac = put({}); assert.equal(T.dropOrder(), false); assert.equal(G.cmd, 200);
  tac = put({ mode: 'follow', on: { follow: true } }); assert.equal(T.dropOrder(), true); assert.deepEqual([tac.mode, tac.cmd, G.cmd, tac.on], ['manual', 260, 260, null]);
  tac = put({ mode: 'relay', pull: 310 }); T.dropOrder(); assert.deepEqual([tac.mode, G.cmd], ['manual', 310]);
  tac = put({ mode: 'front' }); T.dropOrder(); assert.deepEqual([tac.mode, G.cmd], ['manual', 200]);
  // un effort bref ne devient pas l'allure : on reprend celle d'avant
  tac = put({ mode: 'sprint', resume: { mode: 'manual', cmd: 180, on: null } }, { lastPcmd: 900 }); T.dropOrder(); assert.deepEqual([tac.mode, G.cmd], ['manual', 180]);
  // le pilote automatique du plan s'arrête aussi
  put({}); G.auto = box.checked = true; assert.equal(T.dropOrder(), true); assert.deepEqual([G.auto, box.checked, G.cmd], [false, false, 260]);
  // refus, avec une explication qui ne se répète pas ; ni en automatique, ni pendant une séance
  assert.equal(T.refuseOrder(), true); assert.equal(T.refuseOrder(), true); assert.equal(toasts.length, 1); assert.match(toasts[0], /pilotage Auto/);
  set.manual = false; assert.equal(T.refuseOrder(), false); set.manual = set.seance = true; assert.equal(T.refuseOrder(), false);
  // tout passe par là : clavier, manette et boutons ; manger et les ordres aux équipiers sont servis avant
  assert.match(tg, /handsOn\(\) \{ return T\.manual\(\) && !coach\(\); \}/);
  const act = src('act(action, r)');
  assert.ok(act.indexOf("action === 'eat'") < act.indexOf('Race.giveOrder') && act.indexOf('Race.giveOrder') < act.indexOf('T.refuseOrder()'));
  assert.match(src('setTactic(mode)'), /T\.refuseOrder\(\)/);
  assert.match(src('applySteer()'), /return T\.handsOn\(\) && !me\.finished && T\.dropOrder\(\);/);
  // la liste ne s'ouvre pas, se ferme si le pilotage change, et Manger passe dans le menu
  assert.match(HUD, /if \(!same && !T\.handsOn\(\)\) togglePop\('acts'\);/);
  assert.match(HUD, /S\.actsFor \? r === G\.me \|\| r\.finished : T\.handsOn\(\)\) \{ togglePop\(null\); return; \}/);
  assert.match(HUD, /if \(T\.handsOn\(\) && G\.me && G\.me\.fuel && !G\.finished\) \{/);
});

test('éléments du HUD : ceux du menu « Affichage » (éléments, sensations) sont ceux de l\'état par défaut, tous actifs sauf le temps, le prochain point et la météo', () => {
  const widgets = PYR.reglages.WIDGETS.map((w) => w.id), feel = PYR.reglages.FEEL.map((w) => w.id);
  assert.deepEqual(feel, ['redEdge', 'vibe']);
  const m = read('Commun/js/core/store.js').match(/hud3d: \{([^}]+)\}/);
  assert.ok(m, 'ui.hud3d dans store.js');
  const def = Object.fromEntries([...m[1].matchAll(/(\w+): (true|false)/g)].map((x) => [x[1], x[2] === 'true']));
  assert.deepEqual(Object.keys(def).sort(), widgets.concat(feel).sort());
  for (const f of feel) assert.equal(def[f], true, f);
  assert.deepEqual(widgets.filter((w) => !def[w]), ['time', 'point', 'wx']);
  for (const w of widgets) assert.ok(w === 'banner' || CSS.includes(`.h3-w-${w}`), `.h3-w-${w}`);
  for (const w of widgets) assert.ok(CSS.includes(`data-h3-off~="${w}"`), `masquer ${w}`);
});

test('feuille de style : les classes h3-* que dessine le module existent', () => {
  const used = new Set([...HUD.matchAll(/class(?:Name)?: '([^']+)'/g)].flatMap((x) => x[1].split(/\s+/)).filter((c) => /^h3-/.test(c)));
  assert.ok(used.size > 25);
  assert.doesNotMatch(CSS, /\.h3p|\.h3-(card|dock|pager|drive|chip)\b/, 'l\'ancienne disposition a disparu');
  for (const cls of used) assert.ok(CSS.includes('.' + cls), `.${cls}`);
});

test('une seule disposition, téléphone et ordinateur : informations en bas au centre, deux compteurs, place, temps, caméra et menu en haut', () => {
  for (const cls of ['h3-infos', 'h3-dial-l', 'h3-dial-r', 'h3-tl', 'h3-tools', 'h3-pop-rank', 'h3-pop-team', 'h3-pop-acts', 'h3-pop-menu', 'h3-rotate']) assert.ok(CSS.includes('.' + cls), cls);
  // l'ordre des informations : pente, FC, puissance (en grand) au milieu, vitesse, distance
  const line = HUD.slice(HUD.indexOf("class: 'h3-infos-row'"), HUD.indexOf('buildDials();\n'));
  assert.deepEqual([...line.matchAll(/E\.gradeBtn|E\.togoBtn|info\('(\w+)'/g)].map((m) => m[1] || m[0]), ['E.gradeBtn', 'hr', 'power', 'speed', 'E.togoBtn']);
  assert.match(CSS, /\.h3-w-power \.h3-val \{ font-size: calc\(42 \* var\(--u\)\)/);
  // un toucher sur la pente ouvre le profil, un toucher sur la distance passe de restante à parcourue, et le choix est gardé
  assert.match(HUD, /E\.gradeBtn = info\('grade'.*\(\) => toggleProfile\(\)\)/);
  // profil ouvert : en haut de l'écran, au milieu exactement ; les informations du bas ne bougent pas
  assert.match(CSS, /\.h3-prof \{ --ps: \d+px; position: absolute; top: var\(--mt\); left: 50%; transform: translateX\(-50%\);/);
  assert.match(CSS, /\.h3-infos \{[^}]*bottom: var\(--mb\);/);
  assert.match(HUD, /store\.set\('ui\.hudDist', distDone\(\) \? 'rest' : 'done'\)/);
  assert.match(read('Commun/js/core/store.js'), /hudDist: 'rest'/);
  // effort : Accélérer se tapote, et devient Sprint près d'une ligne (même geste) ; − et + restent faciles à toucher (28 px à voir, 48 à toucher)
  assert.match(HUD, /E\.accel\.addEventListener\('pointerdown', \(e\) => \{ if \(e\.cancelable\) e\.preventDefault\(\); tap\(\); \}\)/);
  assert.match(HUD, /const tap = \(\) => \{ T\.sprintTap\(\);/);
  assert.match(HUD, /s\.rest <= Tac\.SPRINT_REACH\) \|\| Tac\.lineFor\(G\.me, G\.cps, 'sprint'\) !== null/);
  assert.match(CSS, /\.h3-step::after \{ content: ""; position: absolute; inset: -10px;/);
  // réserves : Freiner seulement en trajectoire manuelle, et relâché si elle s'arrête pendant l'appui
  assert.match(CSS, /\.h3 \.h3-brake \{ display: none;/);
  assert.match(CSS, /\.h3-dial\.manual \.h3-brake \{ display: flex; \}/);
  assert.match(HUD, /if \(!manual && E\.brake\.classList\.contains\('on'\)\) \{[^}]*setBrakeButton\(false\)/);
  // en automatique, la même place montre l'action en cours ; les deux pourcentages restent dans l'ouverture du bas, dans les deux cas
  assert.match(HUD, /E\.brake, E\.now, h\('div', \{ class: 'h3-ress' \}/);
  assert.match(HUD, /txt\(E\.nowTxt, name \|\| 'Allure libre'\);\s+txt\(E\.nowX, left\);/);
  assert.match(CSS, /\.h3-dial\.manual \.h3-now \{ display: none; \}/);
  // un seul bouton d'ordres, celui-là : la toucher ouvre la liste, au-dessus du compteur ; plus de radio en haut à droite
  assert.match(HUD, /E\.now = h\('button', \{ class: 'h3-core h3-now h3-opener'[^}]*onclick: openActs \}/);
  assert.match(HUD, /acts: E\.now,/);
  assert.doesNotMatch(HUD + CSS, /E\.radio|h3-radio/);
  assert.match(CSS, /\.h3-pop-acts\.near \{ top: auto; right: auto; left: var\(--ml\); bottom:/);
  // l'aérobie prend les deux tiers de l'arc, l'anaérobie le dernier tiers
  assert.match(HUD, /const SPLIT = -HALF \+ 2 \* HALF \* 2 \/ 3;/);
  assert.match(HUD, /E\.aer = arc\(-HALF, SPLIT - 2, 'h3-a-aer'\); E\.ana = arc\(HALF, SPLIT \+ 2, 'h3-a-ana'\)/);
  assert.match(CSS, /\.h3-ress \{ position: absolute; left: 0; top: calc\(50% \+ var\(--d\) \* 0\.36\);/);
  assert.doesNotMatch(CSS, /\.h3-dial\.manual \.h3-res/);
  // équipe : ◀ ▶, un toucher pilote le coureur, le casque lui donne un ordre (et « Auto » le rend à sa stratégie)
  assert.match(HUD, /T\.nearRider\(dir\)/);
  assert.match(HUD, /onclick: \(\) => \{ T\.switchRider\(r\.id\); togglePop\(null\);/);
  assert.match(HUD, /S\.actsFor = r; togglePop\('acts'\)/);
  assert.match(HUD, /T\.act\('auto', r\)/);
  // téléphone : le coureur piloté au-dessus de sa place
  assert.match(CSS, /\.h3\[data-mode="phone"\]\[data-team\] \.h3-tlrow \{ flex-direction: column-reverse;/);
  assert.match(HUD, /doingNow = !me\.incident && !G\.auto \? ACTIONS\.find\(\(a\) => a\.id === b\.id\) : null;/);
  // un toucher ailleurs, Échap ou un geste dans la vue ferment la liste ouverte
  assert.match(HUD, /if \(k === 'Escape' && S\.pop\) \{ togglePop\(null\); return true; \}/);
  // paysage : plein écran et verrouillage au premier toucher, message en portrait
  assert.match(HUD, /Pl\.lock\(\)/);
  assert.match(read('Commun/js/core/plein.js'), /o\.lock\('landscape'\)/);
  assert.match(CSS, /@media \(orientation: portrait\) \{\n\s+\.h3\[data-mode="phone"\] \.h3-rotate/);
});

test('profil d\'élévation : courbe dans le cadre, tranches de même pente, dénivelé restant, parcours plat laissé plat', () => {
  assert.match(HUD, /H\.profileShape = profileShape;/);
  const src = HUD.slice(HUD.indexOf('  const PROF_BARS'), HUD.indexOf('  H.profileShape = profileShape;'));
  const shape = new Function('U', 'PYR', src + '\nreturn profileShape;')(PYR.U || PYR.util, { charts: { gradeColor: (g) => (g > 0.015 ? 'haut' : g < -0.015 ? 'bas' : 'plat') } });
  // 10 km : 5 km à 5 %, puis 5 km à −3 %
  const col = Float32Array.from({ length: 1001 }, (_, i) => (i <= 500 ? 200 + i * 0.5 : 450 - (i - 500) * 0.3)), P = shape(col, 10, 10000);
  assert.deepEqual(P.bars.map((b) => b.color), ['haut', 'bas']);
  assert.ok(Math.abs(P.eleAt(5000) - 450) < 0.1 && Math.abs(P.eleAt(2505) - 325.25) < 0.1);
  assert.ok(Math.abs(P.upLeft(0) - 250) < 0.5 && Math.abs(P.upLeft(4000) - 50) < 0.5 && P.upLeft(10000) === 0);
  assert.ok(P.y(5000) < P.y(10000) && P.y(10000) < P.y(0));
  for (let s = 0; s <= 10000; s += 500) assert.ok(P.y(s) >= 0 && P.y(s) <= 100, String(s));
  // bosses de 4 m : la courbe ne remplit pas le cadre
  const plat = shape(Float32Array.from({ length: 1001 }, (_, i) => 50 + 2 * Math.sin(i / 30)), 10, 10000);
  assert.ok(Math.abs(plat.y(470) - plat.y(1410)) < 6);
  assert.doesNotMatch(plat.line, /NaN/);
});

test('disque de gauche : l\'action en cours en deux mots, avec le temps ou la distance qui restent', () => {
  const Tac = PYR.tactics, r = { human: true, tac: {}, st: { t: 100, s: 5000 }, lat: null };
  const set = (o) => { r.tac = Object.assign({ mode: 'manual', since: 0, phaseT: 0 }, o); return Tac.brief(r, { pullSec: 30 }); };
  assert.deepEqual(set({}), { id: 'manual', left: '' });
  assert.deepEqual(set({ mode: 'follow' }), { id: 'follow', left: '' });
  assert.deepEqual(set({ mode: 'relay', phase: 'pull', phaseT: 94 }), { id: 'relay', left: '24 s' });
  assert.deepEqual(set({ mode: 'relay', phase: 'pull', phaseT: 94, relayFree: true }), { id: 'relay', left: '' });
  assert.deepEqual(set({ mode: 'attack', since: 82, target: null }), { id: 'attack', left: '42 s' });
  assert.deepEqual(set({ mode: 'attack', since: 82, target: 5310 }), { id: 'attack', left: '310 m' });
  assert.deepEqual(set({ mode: 'sprint', oneShot: true, since: 90, target: 5180 }), { id: 'sprint', left: '180 m' });
  assert.deepEqual(set({ mode: 'sprint', oneShot: true, since: 90, target: null }), { id: 'sprint', left: '25 s' });
  // accélération à appuis répétés, sans ligne : l'action interrompue reste affichée
  assert.deepEqual(set({ mode: 'sprint', target: null, resume: { mode: 'follow' } }), { id: 'follow', left: '' });
});

test('sensations : bord rouge et cœur au rythme de la FC, vibrations', () => {
  assert.match(HUD, /E\.root\.style\.setProperty\('--beat'/);
  assert.match(HUD, /U\.clamp\(\(EDGE_FROM - s\.wf\) \/ EDGE_FROM, 0, 1\)/);
  assert.match(CSS, /\.h3-edge\.on::after \{ animation: h3-pulse var\(--beat\)/);
  assert.match(CSS, /\.h3-heart\.beat \{ animation: h3-heart var\(--beat\)/);
  assert.match(HUD, /navigator\.vibrate\(pattern\)/);
  assert.match(read('Commun/js/jeu/reglages.js'), /FEEL\.filter\(\(f\) => f\.id !== 'vibe' \|\| o\.vibrate\)/);
  const f = PYR.view3d.frameMessage({ t: 1, me: { id: 'a', s: 10, v: 9, hr: 151.4, own: true }, others: [{ id: 'b', s: 12, own: true, w: 0.25 }, { id: 'c', s: 3 }] });
  assert.equal(f.riders[0].hr, 151);
  assert.equal(f.riders[1].own, 1);
  assert.equal(f.riders[2].own, undefined);
});

test('aide au pilotage : légère sur téléphone, au casque et au stick, aucune sinon, réglable dans « Pilotage », et gardée', () => {
  const tg = read('Commun/js/jeu/tab-game.js');
  assert.match(tg, /G\.padSteer \|\| PYR\.steerInput\.vrOn \|\| \(PYR\.gameMobile && PYR\.gameMobile\.isPhone\(\)\) \? 'light' : 'none'/);
  assert.match(tg, /Hd\.manual\(L, dtSim, inp\.u, \{ v, kappa: k, mu, brake: [^}]*aid: T\.steerAid\(\), edge, [^}]*\}\)/);
  assert.deepEqual(PYR.handling.AIDS.map((a) => a.id), ['none', 'light', 'full']);
  assert.match(read('Commun/js/jeu/reglages.js'), /set\('game\.steerAid', v\)/); assert.match(HUD, /id === 'aide' \? T\.steerAid\(\)/);
});

test('« Rester sur la route » : dans le menu, la pause et les réglages, coupée au départ ; un seul menu pour la pause et les réglages, et le menu principal', () => {
  const tg = read('Commun/js/jeu/tab-game.js'), piste = read('Commun/js/jeu/hud-piste.js'), jouer = read('Jouer/jouer.js');
  assert.match(tg, /L\.guard = L\.manual && T\.roadGuard\(\)/); assert.match(read('Commun/js/core/store.js'), /roadGuard: false,/);
  assert.equal(HUD.match(/store\.set\('game\.roadGuard'/g).length, 1); assert.match(read('Commun/js/jeu/reglages.js'), /set\('game\.roadGuard', v\)/); assert.match(read('VirtualRide3DRealiste/index.html'), /data-bind="game\.roadGuard"/);
  for (const src of [HUD, piste]) { for (const name of ['Pause et réglages', 'Menu principal', 'Valider et reprendre la course']) assert.ok(src.includes(`'${name}'`), name); assert.doesNotMatch(src, /'Tous les réglages'|Style et qualité graphique/); }
  assert.match(jouer, /id: 'accueil', name: 'Menu principal de Wattlas'/); assert.doesNotMatch(read('Jouer/index.html'), /Quitter/);
});

test('réalité virtuelle : lancée depuis « Pause et réglages » (Affichage), plus de bouton VR dans la vue intégrée', () => {
  assert.match(read('VirtualRide3DRealiste/monde/js/bridge.js'), /m\.cmd === 'vr'/);
  const v3 = read('Commun/js/jeu/view3d.js');
  assert.match(v3, /vrSupported, enterVR,/);
  assert.match(read('Commun/js/jeu/menu-course.js'), /'Passer dans le casque', act: \(\) => \{ leave\(true\); W\(\)\.enterVR\(\); \}/);
});

test('plein écran sur téléphone : dans le menu, essai à chaque geste (HUD, vue 3D, Démarrer), écran d\'accueil sur iPhone', () => {
  assert.match(HUD, /go\(toggleFullscreen\)/);
  assert.match(HUD, /if \(S\.mode !== 'phone' \|\| S\.fsDone \|\| fsOn\(\)\) return;/);
  assert.match(HUD, /H\.gesture = \(\) => \{ if \(S\.pop\) togglePop\(null\); autoFullscreen\(\);/);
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
  assert.doesNotMatch(CSS, /backdrop-filter/);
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

test('vitesse du temps : bouton, liste, touches + et −, et un choix par évènement dans les réglages', () => {
  assert.match(HUD, /E\.tools = h\('div', \{ class: 'h3-tools' \}, E\.spd, E\.cam, E\.menuBtn\)/);
  assert.match(HUD, /k === '\+' \|\| k === '=' \|\| k === '-'/);
  assert.match(HUD, /if \(!s\.paused && \(s\.slowed \|\| s\.hold > 0\)\) \{ togglePop\(null\); T\.resumeSpeed\(\); \} else togglePop\('time'\);/);
  assert.match(HUD, /renderSpeed\(\);/);
  require(path.join(ROOT, 'Commun/js/engine/slowdown.js'));
  const page = read('VirtualRide3DRealiste/index.html'), sel = page.slice(page.indexOf('id="g-slow-table"'));
  for (const c of PYR.slowdown.CASES) for (const k of ['Mode', '', 'Pause']) assert.ok(sel.includes(`data-bind="game.${c.key}${k}"`), c.key + k);
  for (const f of ['VirtualRide3DRealiste/index.html', 'VirtualRide3DRealiste/course.html']) {
    const html = read(f), s = html.slice(html.indexOf('data-bind="game.timeScale"'));
    assert.deepEqual([...s.slice(0, s.indexOf('</select>')).matchAll(/value="(\d+)"/g)].map((m) => +m[1]), PYR.slowdown.SPEEDS, f);
  }
});
