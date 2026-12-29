/* author : Hugo Joudrier-Faure */
/* Organisation des pages : les liens mènent à des pages et à des vues qui existent, la navigation est la même partout, chaque vue a un contenu. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PREP = ['index', 'bibliotheque', 'parcours', 'athlete', 'equipement', 'pacing'].map((p) => `PaceYourRide/${p}.html`);
const SETUP = ['VirtualRide3DRealiste'].map((d) => `${d}/index.html`);
const WORK = [...PREP, ...SETUP, 'Compteur/index.html'];
const views = (html) => { const m = /data-vues="([^"]+)"/.exec(html); return m ? m[1].split('|').map((v) => v.split(':')[0]) : []; };

test('chaque lien mène à une page qui existe, et son ancre à une vue ou à un élément de cette page', () => {
  for (const f of ['index.html', 'Editeur/index.html', ...WORK, 'VirtualRide3DRealiste/course.html']) {
    for (const [, href] of read(f).matchAll(/<a [^>]*href="([^"]+)"/g)) {
      if (/^(https?:|mailto:)/.test(href)) continue;
      const [url, hash] = href.split('#'), target = url ? path.posix.join(path.posix.dirname(f), url.split('?')[0]) : f;
      assert.ok(fs.existsSync(path.join(ROOT, target)), `${f} → ${href}`);
      if (hash) { const html = read(target); assert.ok(views(html).includes(hash) || html.includes(`id="${hash}"`), `${f} → ${href}`); }
      const focus = /[?&]focus=([\w-]+)/.exec(href);
      if (focus) assert.match(read(target), new RegExp(focus[1].startsWith('w-start-') ? 'data-wx-api' : `id="${focus[1]}"`), `${f} → ${href}`);
    }
  }
});

test('la même navigation partout : les autres parties de Wattlas depuis chaque page de travail', () => {
  for (const f of WORK) {
    const html = read(f);
    for (const id of ['btn-menu', 'site-menu']) assert.ok(html.includes(`id="${id}"`), `${f} : ${id}`);
    const nav = /<nav class="sections"[\s\S]*?<\/nav>/.exec(html);
    assert.ok(nav, f);
    for (const to of ['Jouer', 'Entrainer', 'Editeur', 'Compteur']) assert.ok(nav[0].includes(`../${to}/index.html`), `${f} → ${to}`);
  }
  const pages = PREP.map((f) => /<nav class="pages"[\s\S]*?<\/nav>/.exec(read(f))[0]);
  for (const [i, nav] of pages.entries()) {
    assert.equal(nav.replace(' aria-current="page"', ''), pages[0].replace(' aria-current="page"', ''), PREP[i]);
    assert.match(nav, new RegExp(`href="${path.basename(PREP[i])}" aria-current="page"`));
  }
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
  assert.match(J, /tab: 'partie', sub: null/, 'on arrive sur le résumé'); assert.match(boot, /'Jouer\/jouer-resume\.js'[^\n]*'Jouer\/jouer\.js'/);
  assert.match(html, /id="retour" hidden/); assert.match(html, /id="valider" type="button" hidden>Valider</); assert.doesNotMatch(html + css + J, /tuiles/, 'plus de rangée de boutons en bas');
  assert.match(J, /if \(S\.tab === 'partie'\) history\.pushState\(\{ page: 1 \}, ''\);/); assert.match(J, /if \(history\.state && history\.state\.page\) history\.back\(\);/);
  assert.match(J, /show\('partie'\);\n    \$\('#go'\)\.focus\(\);/, 'la course rend la main au résumé');
});

test('« Ta course » : un rond numéroté par choix, sur une ligne, avec ce qui est choisi ; ce qui reste à faire se voit ; toucher ouvre la page', () => {
  require(path.join(ROOT, 'Jouer/jouer-resume.js')); const PYR = globalThis.PYR;
  const el = (tag, at, ...kids) => ({ tag, at: at || {}, kids: kids.flat().filter((x) => x !== null && x !== undefined) }), text = (n) => (typeof n === 'string' ? n : n.kids.map(text).join('|')), opened = [];
  const list = PYR.jouerResume({ h: el, open: (k) => opened.push(k), vignette: () => el('i'), steps: () => [{ id: 'route', label: 'Parcours', name: 'Col', say: '13 km' }, { id: 'pedales', label: 'Contrôles', name: 'Home trainer', say: '', todo: true }] }).list();
  assert.equal(list.tag, 'ol'); assert.deepEqual(list.kids.map(text), ['1||Parcours|Col|13 km', '2||Contrôles|Home trainer']); assert.deepEqual(list.kids.map((x) => x.at.class), [null, 'reste']);
  const b = list.kids[1].kids[0]; assert.equal(b.tag, 'button'); assert.equal(b.at['aria-label'], 'Contrôles : Home trainer. Changer'); b.at.onclick(); assert.deepEqual(opened, ['pedales']);
});
