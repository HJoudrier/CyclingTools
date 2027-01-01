/* author : Hugo Joudrier-Faure */
/* Les langues (Commun/js/core/langue.js, Commun/langues/en.js) : chaque texte du code et des pages a sa traduction, aucune ne traîne, et le français ne change pas. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DIRS = ['Commun/js', 'Jouer', 'Entrainer', 'Editeur', 'Compteur', 'PaceYourRide', 'VirtualRide3DRealiste'];
const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (/vendor|tools|node_modules|sons/.test(e.name) ? [] : walk(`${d}/${e.name}`)) : [`${d}/${e.name}`]));
const FILES = ['index.html', ...DIRS.flatMap(walk)], JS = FILES.filter((f) => f.endsWith('.js') && !f.endsWith('core/langue.js')), PAGES = FILES.filter((f) => f.endsWith('.html'));
require('../Commun/js/core/langue.js');
const { trad } = globalThis;

/** Le dictionnaire anglais, clé → traduction ; double : les clés écrites deux fois. */
const EN = new Map(), double = [];
for (const l of read('Commun/langues/en.js').split('\n')) {
  const m = /^ {2}'((?:[^'\\]|\\.)*)': '((?:[^'\\]|\\.)*)',$/.exec(l);
  if (!m) continue;
  const [k, v] = [m[1], m[2]].map((s) => s.replace(/\\n/g, '\n').replace(/\\(.)/g, '$1'));
  if (EN.has(k)) double.push(k);
  EN.set(k, v);
}

/** Les textes donnés à trad dans un script : [clé], les valeurs d'un gabarit devenant {0}, {1}… ; les gabarits imbriqués comptent aussi. */
function keysOf(src) {
  const out = [];
  const unesc = (s) => s.replace(/\\(?:u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|(\n)|([^]))/g, (_, u, x, nl, c) => (u || x ? String.fromCharCode(parseInt(u || x, 16)) : nl ? '' : { n: '\n', t: '\t' }[c] || c));
  function gabarit(i) {                                    // i : juste après l'accent grave ; rend [texte à trous, position après le dernier]
    let t = '', n = 0;
    for (;;) {
      const c = src[i];
      if (c === '`') return [t, i + 1];
      if (c === '\\') { t += src.slice(i, i + 2); i += 2; continue; }
      if (c === '$' && src[i + 1] === '{') {
        t += `{${n++}}`; i += 2;
        for (let depth = 1; depth;) {
          const d = src[i];
          if (d === '{') depth++; else if (d === '}') depth--;
          else if (d === '`') { i = gabarit(i + 1)[1]; continue; }
          else if (d === "'" || d === '"') { i++; while (src[i] !== d) i += src[i] === '\\' ? 2 : 1; }
          else if (d === '/' && /[(,=:?&|!]\s*$/.test(src.slice(i - 3, i))) { i++; while (src[i] !== '/') { if (src[i] === '[') while (src[i] !== ']') i += src[i] === '\\' ? 2 : 1; i += src[i] === '\\' ? 2 : 1; } }   // une expression régulière
          i++;
          if (i > src.length) throw new Error('gabarit mal lu : ' + t.slice(0, 80));
        }
        continue;
      }
      t += c; i++;
    }
  }
  for (const m of src.matchAll(/\btrad(?:`|\((?=['"]))/g)) {
    const at = m.index + m[0].length;
    if (m[0].endsWith('`')) { out.push(unesc(gabarit(at)[0])); continue; }
    const s = /^(['"])((?:(?!\1)[^\\]|\\[^])*)\1(?:, '([^']*)')?/.exec(src.slice(at));
    out.push(unesc(s[2]) + (s[3] && EN.has(unesc(s[2]) + '¦' + s[3]) ? '¦' + s[3] : ''));
  }
  return out;
}
const LETTER = (k) => /[a-zA-Zà-ÿ]/.test(k.replace(/\{\d+\}/g, '').replace(/<[^>]*>/g, '').replace(/&\w+;/g, ''));
const pieces = (s) => { const out = []; trad.morceaux(s, (k) => { out.push(k); return undefined; }); return out; };

/** Les textes d'une page, découpés comme trad.page : par blocs, sans les attributs des balises en ligne. */
function pageKeys(html) {
  const out = [], title = /<title>([^<]*)/.exec(html), desc = /name="description" content="([^"]*)"/.exec(html), dec = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, '\u00a0');
  for (const m of [title, desc]) if (m) out.push(dec(m[1]));
  const body = html.slice(html.indexOf('<body')).replace(/<!--[^]*?-->/g, '').replace(/<(script|style|svg|noscript)\b[^]*?<\/\1>/g, '<hr>');
  for (const a of body.matchAll(/\s(?:title|aria-label|placeholder|alt)="([^"]*)"/g)) out.push(dec(a[1]));
  const vues = /data-vues="([^"]*)"/.exec(body);
  if (vues) for (const v of vues[1].split('|')) { const n = v.split(':')[1]; out.push(EN.has(n + '¦vue') ? n + '¦vue' : n); }
  const INLINE = /^(?:b|strong|em|i|a|br|sub|sup|kbd|code|u|abbr)$/i;
  const text = body.replace(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g, (_, s, n) => (INLINE.test(n) ? `<${s}${n}>` : '\u0001'));
  for (const p of text.split('\u0001')) {
    const seul = (p.match(/<\w/g) || []).filter((t) => !/^<br?$/.test(t) || t === '<b').length !== (p.match(/<\//g) || []).length;      // une balise en ligne coupée par un dessin : trad.page la traite comme un bloc
    const k = (seul ? p.replace(/<[^>]*>/g, '') : p).replace(/[ \t\r\n]+/g, ' ').trim(), alone = /^<(\w+)>([^<]*)<\/\1>$/.exec(k);
    if (alone) out.push(alone[2].trim()); else out.push(k);
  }
  return out.filter((k) => k && LETTER(k));
}
const inline = (html) => [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([^]*?)<\/script>/g)].map((m) => m[1]).join('\n');

const CODE = new Map(JS.map((f) => [f, keysOf(read(f)).flatMap(pieces)])), HTML = new Map(PAGES.map((f) => [f, [...pageKeys(read(f)), ...keysOf(inline(read(f))).flatMap(pieces)]]));

test('anglais : chaque texte du code et des pages est dans le dictionnaire', () => {
  const miss = [];
  for (const [f, L] of [...CODE, ...HTML]) for (const k of L) if (!EN.has(k)) miss.push(`${f} : ${k.slice(0, 160)}`);
  assert.deepEqual(miss, [], 'à ajouter dans Commun/langues/en.js');
  assert.ok(EN.size > 4000, String(EN.size));
});

test('anglais : rien ne traîne dans le dictionnaire, et chaque entrée n\'y est qu\'une fois', () => {
  const used = new Set([...CODE.values(), ...HTML.values()].flat()), sens = JS.map(read).join('\n');
  const old = [...EN.keys()].filter((k) => !used.has(k) && !(k.includes('¦') && sens.includes(`'${k.split('¦')[1]}')`)) && !/^(par défaut|comme le jeu)$/.test(k));
  assert.deepEqual(old, [], 'plus aucun texte ne s\'en sert : à retirer de Commun/langues/en.js');
  assert.deepEqual(double, []);
});

test('anglais : une traduction ne demande que les valeurs que le texte donne, garde ses balises, et n\'a pas de ponctuation française', () => {
  const bad = [];
  for (const [k, v] of EN) {
    const holes = new Set(k.match(/\{\d+\}/g)), tags = (s) => (s.match(/<\/?[a-z]+/g) || []).sort().join();
    if ((v.match(/\{\d+\}/g) || []).some((h) => !holes.has(h))) bad.push('valeur inconnue : ' + k);
    if (tags(k) !== tags(v)) bad.push('balises : ' + k);
    if (/[«»]|\s[;:!?](\s|$)|\d\s%/.test(v)) bad.push('ponctuation : ' + v);
    if (!v.trim()) bad.push('vide : ' + k);
  }
  assert.deepEqual(bad, []);
});

test('les pages chargent la langue dans leur entête, avant tout autre script', () => {
  for (const f of PAGES) { const h = read(f), first = /<script[^>]*>/.exec(h)[0]; assert.match(h, /<script src="(\.\.\/)*Commun\/js\/core\/langue\.js"><\/script>/, f); if (!/monde\/vitrine/.test(f)) assert.match(first + h, /^<script( src="[^"]*langue\.js"|>if)/, f); }
});

test('français : trad rend le texte tel quel ; rangs et virgules à la française', () => {
  assert.equal(trad.langue, 'fr');
  assert.equal(trad('Prêt !'), 'Prêt !');
  assert.equal(trad`Encore ${3} tours ; ${'a'} %`, 'Encore 3 tours ; a %');
  assert.deepEqual([1, 2].map((n) => trad.rang(n)), ['er', 'e']);
  assert.equal(trad.rang(1, true), 're');
  assert.equal(trad.virgule(1.5), '1,5');
  assert.equal(trad.adresse('../documentation.en.html#w'), '../documentation.html#w');
});

/** Un petit programme lancé avec l'interface en anglais. */
const english = (code) => execFileSync(process.execPath, ['-e', code], { cwd: ROOT, env: Object.assign({}, process.env, { WATTLAS_LANGUE: 'en' }), encoding: 'utf8' }).trim();
test('anglais : textes simples, à trous, avec balises, ponctuation, rangs et nombres', () => {
  const out = JSON.parse(english(`require('./Commun/js/core/langue.js');
    trad.dico({ 'Encore {0} tours': '{0} laps to go', 'Le vent': 'The wind', 'Fermer': 'Close', 'bas': 'low', 'bas¦vélo': 'drops' });
    console.log(JSON.stringify([trad\`Encore \${3} tours\`, trad(' Le vent '), trad('<div title="Fermer"><p>Le vent</p></div>'), trad\`\${'a'} : \${4} % ; « \${'b'} »\`, trad('bas', 'vélo'), trad('bas', 'autre'),
      [1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map((n) => n + trad.rang(n)).join(' '), trad.virgule(1.5), trad.adresse('documentation.html#w')]))`));
  assert.deepEqual(out, ['3 laps to go', ' The wind ', '<div title="Close"><p>The wind</p></div>', 'a: 4%; “b”', 'drops', 'low', '1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 101st 111th', '1.5', 'documentation.en.html#w']);
});

test('anglais : le moteur calcule la même course, et les nombres prennent le point', () => {
  const run = `const H = require('./tests/helpers.js'), P = H.makeProfile([{ len: 3000, grade: 0.05 }, { len: 2000, grade: -0.03 }]), s = H.setupFor(P, {}, { temperature: 20 });
    console.log(JSON.stringify([PYR.util.fmt(1234.5, 1), Math.round(s.athlete.cp), s.course.n, [...trad.manques]]))`;
  const en = JSON.parse(english(run));
  assert.equal(en[0], '1,234.5'); assert.deepEqual(en[3], []);
  const fr = JSON.parse(execFileSync(process.execPath, ['-e', run], { cwd: ROOT, encoding: 'utf8' }));
  assert.deepEqual(en.slice(1, 3), fr.slice(1, 3));
});

test('réglages : la langue se choisit avec un drapeau, le nom écrit dans sa langue', () => {
  const src = read('Commun/js/jeu/reglages-vue.js');
  assert.match(src, /id: 'langue', kind: 'choix', name: 'Langue · Language'[^\n]*value: trad\.langue, list: trad\.langues, dessin: flag, set: \(l\) => trad\.choisir\(l\)/);
  assert.deepEqual(trad.langues, [['fr', 'Français'], ['en', 'English']]);
  for (const [l] of trad.langues) assert.ok(src.includes(`    ${l}: [[`), 'un drapeau pour ' + l);
  assert.equal(JSON.parse(read('Jouer/jeu.en.webmanifest')).lang, 'en');
});
