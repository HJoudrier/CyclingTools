/* author : Hugo Joudrier-Faure */
/* Wattlas — la langue de l'interface : français (celle du code) ou anglais.
 * Le texte s'écrit en français dans le code, enveloppé par trad ; en anglais, trad le cherche dans le dictionnaire (Commun/langues/en.js) :
 *   trad('Prêt !')                       un texte simple
 *   trad`Encore ${n} tours`              un texte à trous ; sa clé dans le dictionnaire est « Encore {0} tours »
 *   trad('faible', 'fiabilité')          deux traductions pour un même mot : la clé est « faible¦fiabilité », sinon « faible »
 * La clé ignore les espaces du début et de la fin et réduit les autres à un seul. Un texte qui contient des balises est découpé aux balises de bloc :
 * chaque morceau et chaque attribut lisible (title, aria-label, placeholder…) a sa propre clé. Un texte absent du dictionnaire reste en français ;
 * tests/langues.test.js échoue alors.
 * Les pages HTML s'écrivent en français sans rien de particulier : trad.page() les traduit avant que leurs scripts démarrent.
 * Ce fichier se charge dans <head>, avant tout autre script : changer de langue recharge la page (trad.choisir). */
(function () {
  'use strict';
  if (globalThis.trad) return;

  const KEY = 'wattlas.langue', LANGUES = [['fr', 'Français'], ['en', 'English']], LOCALE = { fr: 'fr-FR', en: 'en-GB' };
  const web = typeof document !== 'undefined' && !!document.documentElement && typeof document.documentElement.hasAttribute === 'function';   // ni un fil ni un test

  /** La langue de la page si elle n'en a qu'une (data-langue : la documentation) ; sinon celle choisie dans les réglages ; à défaut, celle du navigateur : le français pour un
   * navigateur en français, sinon l'anglais. */
  function lire() {
    const page = web && document.documentElement.getAttribute('data-langue'); if (LOCALE[page]) return page;
    if (!web) return typeof process !== 'undefined' && process.env && process.env.WATTLAS_LANGUE === 'en' ? 'en' : 'fr';
    let v = ''; try { v = localStorage.getItem(KEY) || ''; } catch (e) { /* stockage refusé : la langue du navigateur */ }
    if (LOCALE[v]) return v;
    return /^fr\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || 'fr') ? 'fr' : 'en';
  }

  const langue = lire(), dico = new Map(), manques = new Set(), tout = new Map(), gabarits = new WeakMap();
  const INLINE = 'b|strong|em|i|a|br|sub|sup|kbd|code|u|abbr', ATTRS = ['title', 'aria-label', 'placeholder', 'alt', 'data-tip', 'aria-valuetext'];
  const TAG = new RegExp('(<(?!/?(?:' + INLINE + ')\\b)/?[a-zA-Z!][^>]*>)'), ATTR = new RegExp('(\\s(?:' + ATTRS.join('|') + ')=")([^"]*)(")', 'g');
  const plat = (s) => s.replace(/[ \t\r\n]+/g, ' ').trim();
  const lisible = (k) => /[a-zA-Zà-ÿ]/.test(k.replace(/\{\d+\}/g, '').replace(/<[^>]*>/g, '').replace(/&\w+;/g, ''));

  /** La ponctuation anglaise : ni espace avant « : ; ! ? % », ni guillemets français. */
  const ponct = (t) => t.replace(/\s+([:;!?%])/g, '$1').replace(/«\s*/g, '“').replace(/\s*»/g, '”');

  /** Remplace chaque morceau lisible de s par f(clé) ; f rend undefined pour le laisser en français. Ce qui n'a pas de lettre ne perd que ses espaces. */
  function morceaux(s, f) {
    const un = (t) => {
      const k = plat(t), v = lisible(k) ? f(k) : undefined;
      return v === undefined ? ponct(t) : (/^[:;!?%]/.test(v) ? '' : /^\s*/.exec(t)[0]) + v + /\s*$/.exec(t)[0];
    };
    if (!/<[a-zA-Z/]/.test(s)) return un(s);
    return s.split(TAG).map((p) => (TAG.test(p) ? p.replace(ATTR, (_, a, b, c) => a + un(b) + c) : un(p))).join('');
  }
  const mot = (k) => { const v = dico.get(k); if (v === undefined) manques.add(k); return v; };
  function texte(s) {
    let v = tout.get(s); if (v !== undefined) return v;
    v = morceaux(s, mot); tout.set(s, v); return v;
  }

  function trad(s, ...v) {
    if (typeof s === 'string') return langue === 'fr' ? s : v.length && dico.has(s + '¦' + v[0]) ? dico.get(s + '¦' + v[0]) : texte(s);
    let g = s;
    if (langue !== 'fr') { g = gabarits.get(s); if (!g) { g = texte(s.reduce((a, x, i) => a + `{${i - 1}}` + x)).split(/\{(\d+)\}/); gabarits.set(s, g); } }
    let out = g[0];
    if (langue === 'fr') for (let i = 1; i < g.length; i++) out += `${v[i - 1]}` + g[i];
    else for (let i = 1; i < g.length; i += 2) out += `${v[+g[i]]}` + g[i + 1];
    return out;
  }

  /** Ce qui suit un nombre dans un rang : 1er, 1re, 2e ; 1st, 2nd, 3rd, 4th. petit : en exposant, pour un texte sans balise. */
  trad.rang = (n, feminin, petit) => {
    if (langue === 'en') return n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
    return n === 1 ? (feminin ? (petit ? 'ʳᵉ' : 're') : petit ? 'ᵉʳ' : 'er') : petit ? 'ᵉ' : 'e';
  };
  trad.langue = langue; trad.locale = LOCALE[langue]; trad.langues = LANGUES; trad.manques = manques; trad.morceaux = morceaux;
  /** Le nombre tel qu'on l'écrit : virgule en français, point en anglais. */
  trad.virgule = (x) => (langue === 'fr' ? String(x).replace('.', ',') : String(x));
  /** Le dictionnaire se range ici (Commun/langues/en.js). */
  trad.dico = (o) => { for (const k of Object.keys(o)) dico.set(k, o[k]); tout.clear(); };
  /** L'adresse d'une page qui existe dans les deux langues : documentation.html, documentation.en.html. */
  trad.adresse = (href, l = langue) => String(href).replace(/\b(documentation|DocModelePhysioCycliste)(\.en)?\.html/, (_, n) => `${n}${l === 'en' ? '.en' : ''}.html`);
  /** Garde la langue choisie sans rien recharger : pendant une course, elle vaut pour la page suivante. */
  trad.garder = (l) => { if (LOCALE[l]) try { localStorage.setItem(KEY, l); } catch (e) { /* stockage refusé */ } };
  /** La langue choisie, que la page la montre déjà ou non. */
  trad.choisie = () => { let l = null; try { l = localStorage.getItem(KEY); } catch (e) { /* stockage refusé */ } return LOCALE[l] ? l : langue; };
  /** Garde la langue choisie et recharge la page (ou ouvre sa version dans cette langue). */
  trad.choisir = (l) => {
    if (!LOCALE[l]) return;
    trad.garder(l);
    const to = trad.adresse(location.href, l);
    if (to !== location.href) location.replace(to); else location.reload();
  };

  /** Traduit le HTML d'une page : ses textes, ses attributs, son titre et sa description. À appeler avant les scripts qui s'en servent. */
  trad.page = (root) => {
    if (langue === 'fr' || !web) return;
    const inline = new RegExp('^(?:' + INLINE + ')$', 'i'), dedans = (n) => n.nodeType === 3 || (n.nodeType === 1 && inline.test(n.localName) && !n.querySelector(':scope :not(' + INLINE.replace(/\|/g, ',') + ')'));
    function suite(run) {   // des textes et des balises en ligne qui se suivent : un seul morceau, dont la clé ne garde pas les attributs des balises
      if (run.filter((n) => n.nodeType === 1 || n.data.trim()).length === 1) { const n = run.find((x) => x.nodeType === 1); if (n) { voir(n); return; } }
      const box = document.createElement('div'); for (const n of run) box.append(n.cloneNode(true));
      for (const e of box.querySelectorAll('a')) if (e.hasAttribute('href')) e.setAttribute('href', trad.adresse(e.getAttribute('href')));
      const garde = {}, html = box.innerHTML, k = plat(html.replace(/<(\w+)(\s[^>]*)>/g, (_, n, at) => { (garde[n] = garde[n] || []).push(at); return `<${n}>`; }));
      if (!lisible(k)) return;
      const v = mot(k); if (v === undefined) return;
      const t = document.createElement('template');
      t.innerHTML = /^\s*/.exec(html)[0] + v.replace(/<(\w+)>/g, (m, n) => (garde[n] && garde[n].length ? `<${n}${garde[n].shift()}>` : m)) + /\s*$/.exec(html)[0];
      run[0].before(t.content); for (const n of run) n.remove();
    }
    function voir(el) {
      if (/^(script|style|noscript)$/i.test(el.localName) || el.hasAttribute('data-sans-trad')) return;
      for (const a of ATTRS) if (el.hasAttribute(a)) { const k = plat(el.getAttribute(a)); if (lisible(k)) { const v = mot(k); if (v !== undefined) el.setAttribute(a, v); } }
      if (el.localName === 'a' && el.hasAttribute('href')) { const h = el.getAttribute('href'), to = trad.adresse(h); if (to !== h) el.setAttribute('href', to); }
      let run = []; const fin = () => { if (run.length) suite(run); run = []; };
      for (const n of [...(el.localName === 'template' ? el.content : el).childNodes]) { if (dedans(n)) run.push(n); else { fin(); if (n.nodeType === 1) voir(n); } }
      fin();
    }
    voir(root || document.body);
    if (!root) {
      const t = mot(plat(document.title)); if (t !== undefined) document.title = t;
      const d = document.querySelector('meta[name=description]'), v = d && mot(plat(d.content)); if (v !== undefined && d) d.content = v;
      const m = document.querySelector('link[rel=manifest]'); if (m) m.href = m.getAttribute('href').replace(/(\.en)?\.webmanifest/, '.en.webmanifest');
    }
  };

  globalThis.trad = trad;
  if (web && !document.documentElement.hasAttribute('data-langue')) document.documentElement.lang = langue;   // data-langue : une page écrite dans une seule langue (la documentation)
  if (langue === 'en') {
    if (!web) { if (typeof require === 'function') require('../../langues/en.js'); }
    else { const s = document.currentScript; if (s && s.src) document.write(`<script src="${new URL('../../langues/en.js', s.src).href}"><\/script>`); }
  }
})();
