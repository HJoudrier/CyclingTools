/* author : Hugo Joudrier-Faure */
/* Organisation des pages : les liens mènent à des pages et à des vues qui existent, la navigation est la même partout, chaque vue a un contenu. */
'use strict';
const sansTrad = require('./sans-trad.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => sansTrad(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const PREP = ['index', 'parcours', 'athlete', 'equipement', 'pacing'].map((p) => `PaceYourRide/${p}.html`);
const SETUP = ['VirtualRide3DRealiste'].map((d) => `${d}/index.html`);
const WORK = [...PREP, ...SETUP, 'Compteur/index.html'];
const views = (html) => { const m = /data-vues="([^"]+)"/.exec(html); return m ? m[1].split('|').map((v) => v.split(':')[0]) : []; };

/** Les étapes de Pace Your Ride : chacune a son adresse (index.html#meteo). */
const STEPS = /const PAGES = \[([^\]]+)\]/.exec(read('PaceYourRide/js/projet.js'))[1].match(/\w+/g);

test('chaque lien mène à une page qui existe, et son ancre à une vue ou à un élément de cette page', () => {
  for (const f of ['index.html', 'Editeur/index.html', ...WORK, 'VirtualRide3DRealiste/course.html']) {
    for (const [, href] of read(f).matchAll(/<a [^>]*href="([^"]+)"/g)) {
      if (/^(https?:|mailto:)/.test(href)) continue;
      const [url, hash] = href.split('#'), target = url ? path.posix.join(path.posix.dirname(f), url.split('?')[0]) : f;
      assert.ok(fs.existsSync(path.join(ROOT, target)), `${f} → ${href}`);
      if (hash) { const html = read(target); assert.ok(views(html).includes(hash) || html.includes(`id="${hash}"`) || (target === 'PaceYourRide/index.html' && STEPS.includes(hash)), `${f} → ${href}`); }
      const focus = /[?&]focus=([\w-]+)/.exec(href);
      if (focus) assert.match(read(target), new RegExp(`id="${focus[1]}"`), `${f} → ${href}`);
    }
  }
});

test('la même navigation partout : les autres parties de Wattlas depuis les réglages de la course', () => {
  for (const f of SETUP) {
    const html = read(f);
    for (const id of ['btn-menu', 'site-menu']) assert.ok(html.includes(`id="${id}"`), `${f} : ${id}`);
    const nav = /<nav class="sections"[\s\S]*?<\/nav>/.exec(html);
    assert.ok(nav, f);
    for (const to of ['Jouer', 'Entrainer', 'Editeur', 'Compteur']) assert.ok(nav[0].includes(`../${to}/index.html`), `${f} → ${to}`);
  }
});

test('Rouler : la ligne de Pace Your Ride, son en-tête et ses feuilles ; chaque étape a sa page', () => {
  const html = read('Compteur/index.html'), top = /<header class="topbar">[\s\S]*?<\/header>/.exec(html)[0], js = read('Compteur/js/tab-ride.js'), line = read('Compteur/js/rouler.js');
  assert.match(top, /<h1 class="titre"><a href="\.\.\/index\.html"[^>]*>Rouler<\/a><\/h1>/); assert.match(top, /data-reglages/);
  assert.doesNotMatch(html, /class="sections"|btn-menu|site-menu/);
  for (const css of ['../Commun/css/fil.css', '../PaceYourRide/css/projet.css', 'css/rouler.css']) assert.ok(html.includes(`href="${css}"`), css);
  for (const id of ['scene', 'choix', 'go', 'retour', 'valider', 'avis', 'map']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(line, /PYR\.fil\(\{/); assert.match(line, /history\.back\(\)/, 'le bouton Retour du téléphone ramène à la ligne');
  // toutes les étapes de la ligne ont un contenu (celle de l'athlète vient d'athletes.js)
  const steps = [...js.slice(js.indexOf('const STEP = {'), js.indexOf('function steps()')).matchAll(/^    (\w+)\(\) \{/gm)].map((m) => m[1]);
  assert.deepEqual(steps, ['parcours', 'athlete', 'velo', 'plan', 'ravito', 'capteurs', 'defi', 'partie', 'ecran']);
  const pages = js.slice(js.indexOf('      pages: {'), js.indexOf('    buildKit();\n  }'));
  for (const k of steps) if (k !== 'athlete') assert.match(pages, new RegExp(`\\n        ${k}: \\{ title: '`), k);
});

test('Pace Your Ride : l\'en-tête de Jouer et de l\'Éditeur, sans fond ; ni bas de page, ni nuage, ni menu', () => {
  for (const f of PREP) {
    const html = read(f), top = /<header class="topbar">[\s\S]*?<\/header>/.exec(html)[0];
    assert.match(top, /data-reglages/, f);
    assert.doesNotMatch(html, /class="pages"|class="sections"|btn-menu|site-menu|hm-cloud|cloud-dlg/, f);
    if (f.endsWith('/index.html')) { assert.match(top, /<h1 class="titre"><a href="\.\.\/index\.html"[^>]*>Pace Your Ride<\/a><\/h1>/); assert.doesNotMatch(top, /Quitter|Wattlas</); }
    else { assert.match(top, /class="brand" href="\.\.\/index\.html"/, f); assert.match(top, /class="lien vers-projet" href="index\.html"/, f + ' ramène au projet'); }
  }
  const css = read('Commun/css/atelier.css'), plein = read('Commun/css/plein.css');
  assert.match(css, /\.prep \.topbar \{[^}]*background: none; border: 0; \}/);
  assert.match(css, /\n\.brand \{[^}]*font-weight: 800; font-size: 16px; line-height: 1\.35;/); assert.doesNotMatch(/\n\.brand \{[^}]*\}/.exec(css)[0], /--titre/, 'la police de .marque');
  assert.match(plein, /\.haut \{[^}]*font-weight: 800;/); assert.match(plein, /body \{ font: 16px\/1\.35 'Sofia Sans'/);
});

test('Pace Your Ride : chaque page détaillée s\'ouvre depuis la ligne ou une étape ; exporter, importer et réinitialiser sont dans les réglages', () => {
  const J = read('PaceYourRide/js/projet.js'), H = read('PaceYourRide/js/home.js'), V = read('Commun/js/jeu/reglages-vue.js');
  for (const k of ['rider', 'bike', 'perf']) assert.match(J, new RegExp(`H\\.PAGE\\.${k}\\b`), k);
  assert.match(H, /PAGE\.rider/);
  assert.match(V, /PYR\.appId === 'pro' \? PYR\.store : PYR\.home && PYR\.home\.fichier/, 'seulement dans Pace Your Ride'); for (const src of [H, read('Commun/js/core/store.js')]) for (const k of ['exportProject', 'importProject', 'reset']) assert.match(src, new RegExp(`\\b${k}\\b`), k);
  for (const id of ['exporter', 'importer', 'zero', 'relier']) assert.ok(V.includes(`geste('${id}'`), id);
});

test('Pace Your Ride, parcours : on y choisit seulement ; ajouter, modifier et supprimer se font dans l\'Éditeur, et il n\'y a plus de page Bibliothèque', () => {
  const H = read('PaceYourRide/js/home.js'), J = read('PaceYourRide/js/projet.js'), car = H.slice(H.indexOf('PYR.libPick.routePicker('), H.indexOf('  // ---------- Athlètes'));
  assert.match(car, /onPick/); assert.doesNotMatch(car, /actions|extra|onAdd|Supprimer|Modifier|Dupliquer|Nouveau/);
  assert.match(H, /Editeur\/index\.html#parcours/, 'sans parcours, le chemin vers l\'Éditeur'); assert.doesNotMatch(H, /L\.remove\(\w+, 'route'/);
  assert.doesNotMatch(J, /Modifier ce parcours|Ma bibliothèque/);
  assert.doesNotMatch(read('Compteur/js/tab-ride.js') + read('Commun/js/ui/lib-pick.js'), /chooseGpx|onAdd|Ajouter un parcours/, 'Rouler non plus n\'ajoute pas de parcours');
  assert.ok(!fs.existsSync(path.join(ROOT, 'PaceYourRide/bibliotheque.html')));
  for (const f of ['Commun/js/boot.js', 'Commun/js/portail.js', 'PaceYourRide/js/home.js', 'PaceYourRide/js/projet.js', 'Compteur/js/tab-ride.js', 'VirtualRide3DRealiste/index.html', 'VirtualRide3DRealiste/course.html', 'README.md', 'documentation.html']) assert.doesNotMatch(read(f), /bibliotheque\.html/, f);
});

test('vues : chaque vue annoncée a un contenu, chaque contenu une vue annoncée', () => {
  for (const f of ['PaceYourRide/athlete.html', 'PaceYourRide/parcours.html', 'PaceYourRide/equipement.html', 'PaceYourRide/pacing.html', ...SETUP]) {
    const html = read(f), ids = views(html);
    const used = new Set([...html.matchAll(/data-vue="([^"]+)"/g)].flatMap((m) => m[1].split(' ')));
    used.delete('*');
    assert.deepEqual([...used].sort(), [...ids].sort(), f);
  }
});

test('« Jouer » : plein écran dès l\'accueil, le jeu dans un cadre de la même page, avec les droits dont la course a besoin', () => {
  const boot = read('Commun/js/boot.js'), por = read('Commun/js/portail.js'), jeu = read('Jouer/jouer.js');
  assert.equal(boot.split("'Commun/js/core/plein.js'").length, 3, 'chargé avec le moteur et avec les pages légères');
  assert.match(por, /e\.preventDefault\(\);\n\s*PYR\.plein\.enter\(\);/, 'demandé pendant le geste');
  const allow = (src) => /allow: '([^']+)'/.exec(src)[1];
  assert.equal(allow(por), allow(jeu), 'le cadre du jeu transmet les mêmes droits que celui de la course');
  assert.match(por, /!PYR\.plein\.ok\(\)\) return;/, 'sans plein écran (iPhone), le lien ordinaire');
  assert.match(read('index.html'), /id="po-jouer" href="Jouer\/index\.html"/);
  for (const f of ['Jouer/jouer.js', 'Commun/js/jeu/hud3d.js']) assert.doesNotMatch(read(f), /requestFullscreen|document\.fullscreenElement/, f + ' passe par plein.js');
});

test('écran de jeu : « Ta course » résume la partie, chaque choix a sa page ; un retour et « Valider » y ramènent, le bouton Retour du téléphone aussi', () => {
  const J = read('Jouer/jouer.js'), html = read('Jouer/index.html'), css = read('Jouer/jouer.css'), boot = read('Commun/js/boot.js');
  assert.match(J, /tab: 'partie', sub: null/, 'on arrive sur le résumé'); assert.match(boot, /'Commun\/js\/ui\/fil\.js'[^\n]*'Jouer\/jouer\.js'/);
  assert.match(html, /id="retour" hidden/); assert.match(html, /id="valider" type="button" hidden>Valider</); assert.doesNotMatch(html + css + J, /tuiles/, 'plus de rangée de boutons en bas');
  assert.match(J, /if \(S\.tab === 'partie'\) history\.pushState\(\{ page: 1 \}, ''\);/); assert.match(J, /if \(history\.state && history\.state\.page\) history\.back\(\);/);
  assert.match(J, /show\('partie'\);\n    \$\('#go'\)\.focus\(\);/, 'la course rend la main au résumé');
});

test('« Ta course » : un rond numéroté par choix, sur une ligne, avec ce qui est choisi ; ce qui reste à faire se voit ; toucher ouvre la page', () => {
  require(path.join(ROOT, 'Commun/js/ui/fil.js')); const PYR = globalThis.PYR;
  const el = (tag, at, ...kids) => ({ tag, at: at || {}, kids: kids.flat().filter((x) => x !== null && x !== undefined) }), text = (n) => (typeof n === 'string' ? n : n.kids.map(text).join('|')), opened = [];
  const list = PYR.fil({ h: el, open: (k) => opened.push(k), vignette: () => el('i'), steps: () => [{ id: 'route', label: 'Parcours', name: 'Col', say: '13 km' }, { id: 'pedales', label: 'Contrôles', name: 'Home trainer', say: '', todo: true }] }).list();
  assert.equal(list.tag, 'ol'); assert.deepEqual(list.kids.map(text), ['1||Parcours|Col|13 km', '2||Contrôles|Home trainer']); assert.deepEqual(list.kids.map((x) => x.at.class), [null, 'reste']);
  const b = list.kids[1].kids[0]; assert.equal(b.tag, 'button'); assert.equal(b.at['aria-label'], 'Contrôles : Home trainer. Changer'); b.at.onclick(); assert.deepEqual(opened, ['pedales']);
});

test('la ligne se sépare en deux et se rejoint : les ronds se suivent, une voie pas utilisée reste creuse', () => {
  require(path.join(ROOT, 'Commun/js/ui/fil.js')); const PYR = globalThis.PYR;
  const el = (tag, at, ...kids) => ({ tag, at: at || {}, kids: kids.flat().filter((x) => x !== null && x !== undefined) }), all = (n, f) => (typeof n === 'string' ? [] : (f(n) ? [n] : []).concat(n.kids.flatMap((k) => all(k, f))));
  const s = (id, o) => Object.assign({ id, label: id, name: id, say: '' }, o);
  const line = (prise) => PYR.fil({ h: el, open() {}, vignette: () => null, steps: () => [s('parcours'), { voies: [{ label: 'Tu choisis', steps: [s('velo'), s('tenue')] }, { label: 'Tu estimes', steps: [s('cda', { libre: !prise })], prise }] }, s('meteo')] });
  const f = line(false), list = f.list(), pas = (l) => all(l, (n) => n.at.class === 'pas').map((n) => n.at['data-k'] + n.kids[0].kids[0]);
  assert.deepEqual(pas(list), ['parcours1', 'velo2', 'tenue3', 'cda4', 'meteo5']); assert.deepEqual(pas(f.list()), pas(list), 'la numérotation repart de 1 à chaque dessin');
  assert.equal(list.kids.length, 3); assert.equal(list.kids[1].at.class, 'fourche'); assert.deepEqual(list.kids[1].kids.map((v) => v.at['aria-label']), ['Tu choisis', 'Tu estimes']); assert.equal(all(list, (n) => n.at.class === 'libre').length, 1);
  const two = PYR.fil({ h: el, open() {}, vignette: () => null, steps: () => [s('cda', { label: 'Frottements et CdA', parts: [{ label: 'Frottements', name: '0,0038', say: 'Crr' }, { label: 'CdA', name: '0,316 m²', say: '' }] })] }).list();
  assert.equal(pas(two).length, 1); assert.deepEqual(all(two, (n) => n.tag === 'b').map((n) => n.kids[0]), ['0,0038', '0,316 m²']); assert.equal(all(two, (n) => n.at.class === 'pas')[0].at['aria-label'], 'Frottements et CdA : Frottements, 0,0038, Crr ; CdA, 0,316 m². Changer');
  const on = line(true).list(); assert.equal(on.kids[1].at.class, 'fourche prise'); assert.equal(all(on, (n) => n.at.class === 'libre').length, 0);
});

test('Pace Your Ride : la ligne va de l\'athlète à la météo, le matériel d\'un côté, les frottements et le CdA de l\'autre, réunis en une étape ; chaque étape a sa page et son adresse', () => {
  const J = read('PaceYourRide/js/projet.js'), H = read('PaceYourRide/js/home.js'), html = read('PaceYourRide/index.html'), boot = read('Commun/js/boot.js');
  const pages = /const PAGES = \[([^\]]+)\]/.exec(J)[1].match(/\w+/g);
  assert.deepEqual(pages, ['athlete', 'parcours', 'velo', 'tenue', 'position', 'cda', 'meteo']);
  assert.match(J, /\[of\('athlete'\), of\('parcours'\), \{ voies: \[\{ label: 'Tu choisis', steps: \['velo', 'tenue', 'position'\]\.map\(of\) \}, \{ label: 'Tu estimes', steps: \[of\('cda'\)\]/);
  const step = J.slice(J.indexOf('const STEP = {'), J.indexOf('const steps =')), page = J.slice(J.indexOf('const PAGE = {'), J.indexOf('function render()'));
  for (const k of pages) { assert.match(step, new RegExp(`\\b${k}\\(\\) \\{`), 'étape ' + k); assert.match(page, new RegExp(`\\b${k}: `), 'page ' + k); }
  assert.match(boot, /'pro-home': [^\n]*'Commun\/js\/engine\/activity\.js'[^\n]*'Commun\/js\/ui\/fil\.js', 'Commun\/js\/engine\/weather\.js', 'PaceYourRide\/js\/projet-meteo\.js', 'PaceYourRide\/js\/projet\.js'\]/);
  for (const f of ['../Commun/css/fil.css', 'css/projet.css']) assert.ok(html.includes(`href="${f}"`), f); assert.match(read('Jouer/index.html'), /Commun\/css\/fil\.css"[\s\S]*jouer\.css"/);
  assert.match(H, /PYR\.home = \{[^\n]*watch\(fn\)/); assert.doesNotMatch(html + H, /routePreview|id="wiz-steps"/, 'plus d\'assistant en étapes');
});

test('stratégie : le résultat et le plan d\'abord, carte et courbes à côté ; la météo se règle sur la page Météo', () => {
  const html = read('PaceYourRide/pacing.html'), T = read('PaceYourRide/js/tab-perf.js');
  assert.deepEqual(views(html), ['plan', 'courbes', 'details', 'reglages', 'exporter']);
  assert.ok(html.indexOf('id="side"') < html.indexOf('class="stage"'), 'le plan avant la carte'); assert.match(html, /href="css\/strategie\.css"/); assert.doesNotMatch(html, /data-wx-api/); assert.match(html, /href="index\.html#meteo"/);
  for (const [, id] of T.matchAll(/\$\('#((?:res|btn|opt|seg|perf|split)-[\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(T, /planGpx\.sections\(plan, \{ max: /); assert.match(T, /'Recalculer' : 'Calculer la stratégie'/);
});
