/* author : Hugo Joudrier-Faure */
/* Wattlas — l'interface commune des pages de travail : le menu, les vues des pages longues et les explications repliées.
 * Menu burger des pages du site (en haut à droite de chaque page). Il s'ouvre au clic sur le bouton, se referme
 * au clic ailleurs, à Échap (le focus revient alors au bouton) et dès qu'on choisit une page. Sans JavaScript, le menu reste fermé. */
(function () {
  'use strict';
  const btn = document.getElementById('btn-menu');
  const menu = document.getElementById('site-menu');
  if (!btn || !menu) return;

  function setOpen(open) {
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  btn.addEventListener('click', () => {
    const open = menu.hidden;
    setOpen(open);
    if (open) { const a = Array.from(menu.querySelectorAll('a')).find((x) => x.offsetParent); if (a) a.focus(); }
  });
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || menu.hidden) return;
    setOpen(false);
    btn.focus();
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('a, button')) setOpen(false); });
  // le menu ne doit pas rester ouvert quand la page revient depuis le cache du navigateur (bouton Précédent)
  window.addEventListener('pageshow', () => setOpen(false));
})();

/* Explications longues : deux lignes, puis « Lire la suite ». Celles qu'un script remplit (avec un id) restent entières. */
(function () {
  'use strict';
  if (!document.querySelector('link[href$="atelier.css"]')) return;      // le style du repli vient de cette feuille
  let n = 0;
  for (const p of document.querySelectorAll('p.hint:not([id]), .field > small.hint:not([id]), .gs-gpu')) {
    if (p.textContent.trim().length < 190 || p.querySelector('[id], button, input')) continue;
    const b = document.createElement('button');
    p.id = p.id || 'aide-' + (n += 1); p.classList.add('long');
    b.type = 'button'; b.className = 'suite'; b.setAttribute('aria-controls', p.id);
    const set = (open) => { p.classList.toggle('ouvert', open); b.textContent = open ? trad('Replier') : trad('Lire la suite'); b.setAttribute('aria-expanded', String(open)); };
    b.addEventListener('click', () => set(!p.classList.contains('ouvert')));
    p.addEventListener('focusin', () => set(true));          // un lien caché dans la suite, atteint au clavier
    set(false); p.after(b);
  }
})();

/* Pages à plusieurs vues : on n'affiche qu'un sujet à la fois, au lieu d'une page de quinze écrans.
 * data-vues="id:Nom|id:Nom" dit où va la barre (dans un panneau ou un conteneur vide : dedans ; sur <main> : au-dessus) ; data-vue="id" (ou plusieurs, ou *) sur
 * un élément l'attribue à une vue, avec ses voisins suivants jusqu'au prochain data-vue. L'adresse retient la vue (#puissance) ; un lien vers un
 * élément d'une autre vue, ou l'évènement « wattlas:montre », ouvre la sienne. Sans JavaScript, tout reste affiché.
 * (Après le repli des explications : ses boutons suivent la vue de leur texte.) */
(function () {
  'use strict';
  const host = document.querySelector('[data-vues]');
  if (!host) return;
  const vues = host.dataset.vues.split('|').map((x) => x.split(':')).map(([id, name]) => [id, trad(name, 'vue')]), bar = document.createElement('nav'), parts = [];
  for (const el of document.querySelectorAll('[data-vue]')) {
    const ids = el.dataset.vue.split(' ');
    for (let n = el; n && (n === el || !n.dataset.vue); n = n.nextElementSibling) parts.push([n, ids]);
  }
  bar.className = 'vues'; bar.setAttribute('aria-label', trad('Vues de la page'));
  let cur = '';
  const of = (el) => { let v = null; for (const [n, ids] of parts) if (ids[0] !== '*' && n.contains(el)) v = ids; return v; };      // la plus proche : la dernière du document
  function show(id) {
    cur = id;
    for (const [n, ids] of parts) n.classList.toggle('hors-vue', ids[0] !== '*' && !ids.includes(id));
    for (const b of bar.children) { const on = b.dataset.v === id; b.setAttribute('aria-pressed', String(on)); if (on && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = b.offsetLeft - 40; }
    document.documentElement.dataset.vueOuverte = id;
    // une vue dans un autre volet de la page (Équipement : réglages ou magasin, app.js)
    const p = parts.map(([n, ids]) => ids.includes(id) && n.closest('.panel')).find(Boolean);
    const b = p && p.hidden && document.querySelector(`[data-section="${p.dataset.panel}"]`);
    if (b) b.click();
  }
  function choose(id) {
    show(id);
    history.replaceState(history.state, '', location.pathname + location.search + '#' + id);
    const side = bar.closest('.side'), top = side && side.scrollHeight > side.clientHeight ? side : null;
    if (top) top.scrollTop = 0;
    // la barre est collée en haut : la vue commence juste dessous
    else if (bar.getBoundingClientRect().top < 80 && scrollY > 0) { const y = document.querySelector('.topbar'); bar.style.position = 'static'; const at = bar.getBoundingClientRect().top + scrollY - (y && getComputedStyle(y).position === 'sticky' ? y.offsetHeight : 0); bar.style.position = ''; scrollTo(0, Math.min(scrollY, at)); }
    for (const s of document.querySelectorAll('.stage > *, .side')) s.scrollTop = 0;
  }
  for (const [id, name] of vues) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.v = id; b.textContent = name; b.addEventListener('click', () => choose(id));
    bar.append(b);
  }
  if (host.tagName === 'MAIN') host.before(bar); else host.prepend(bar);
  const known = (id) => vues.some((v) => v[0] === id);
  const reveal = (el) => { const ids = el && of(el); if (ids && !ids.includes(cur)) show(ids[0]); return !!ids; };
  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (known(id)) show(id);
    else if (/^[\w-]+$/.test(id)) { const el = document.getElementById(id); if (reveal(el)) el.scrollIntoView({ block: 'start' }); }
  }
  show(vues[0][0]);
  fromHash();
  addEventListener('hashchange', fromHash);
  document.addEventListener('wattlas:montre', (e) => reveal(e.target));
  // le volet a changé sans passer par la barre (adresse ?vue=magasin, dernier volet ouvert)
  const sync = () => {
    const p = document.querySelector('.panel:not([hidden])'), first = p && document.querySelectorAll('.panel').length > 1 && parts.find(([n]) => p.contains(n));
    if (first && !parts.some(([n, ids]) => ids.includes(cur) && p.contains(n))) show(first[1][0]);
  };
  for (const p of document.querySelectorAll('.panel')) new MutationObserver(sync).observe(p, { attributes: true, attributeFilter: ['hidden'] });
})();
