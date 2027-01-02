/* author : Hugo Joudrier-Faure */
/* Wattlas — « Pause et réglages » : le seul menu de la course qui la met en pause, le même sur la route (hud3d.js) et au vélodrome (hud-piste.js).
 *   - tous les réglages (reglages-vue.js : les mêmes lignes et les mêmes valeurs qu'avant la course), sans quitter la course ;
 *   - à côté, ce que chaque écran y ajoute (où l'on en est, profil, classements, résultat) ;
 *   - « Valider et reprendre la course » : chaque réglage s'applique dès qu'on le touche ; le style, la qualité et le casque demandent de recharger le monde 3D,
 *     ce qui se fait une seule fois, à la validation. La course attend qu'il soit prêt et reprend où elle en était. */
(function (PYR) {
  'use strict';

  const D = PYR.dom || {}, h = (...a) => D.h(...a), R = PYR.reglages, P = PYR.partie;
  const X = ['M6 6l12 12M18 6 6 18'];
  /** Ce que le monde 3D relit sur l'appareil (bridge.js, commande « prefs »). */
  const WORLD = new Set(['resolution', 'images', 'creatures', 'secousses', 'voix', 'coach']);
  const key = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  /** Ce qui demande de recharger le monde ; des réglages détaillés mis de côté, puis repris, aussi. */
  const look = () => { const p = P.read(), d = PYR.graphismes.read(key(R.KEYS.details)); return [p.style, !!p.vr, key(R.KEYS.quality), d.on ? JSON.stringify(d.own) + key(R.KEYS.limit) : ''].join(); };

  /**
   * x : { part() (la partie en cours), keep(id), now(id) et did(id, ...valeurs) (reglages-vue.js, course ; celles de tous les écrans sont ici), title(), panes() ([{ id, label, ico, el }]
   * avant les réglages si first), links() ([[texte, geste]]), main() (le texte du bouton), paused(), pause(), resume(), onOpen(), onTab(id), onClose() }.
   */
  PYR.menuCourse = function (x) {
    const S = { box: null, sub: '', first: true, panes: [], parts: null, vrOk: null, refus: '', look: '', byMenu: false, wait: 0 };
    const W = () => PYR.view3d, I = PYR.steerInput;

    /* ---------- les réglages, appliqués à la course ---------- */

    const V = PYR.reglagesVue({ p: () => Object.assign(P.read(), x.part()), set: (patch) => { P.write(P.choose(P.read(), patch)); }, vrOk: () => S.vrOk, render: () => { S.refus = ''; render(); }, tell: (t) => { S.refus = t; render(); },
      course: {
        keep: (id) => x.keep(id),
        now: (id) => (id === 'son' ? !!W().sound : id === 'inclinaison' ? I.tiltOn : x.now(id)),
        did(id, v) {
          if (id === 'son') { if (!!W().sound !== v) W().toggleSound(); }
          else if (id === 'camera') W().command('camera', { id: v });
          else if (id === 'verrou') W().command('camlock', { on: v });
          else if (id === 'inclinaison') I.keepTilt(v).then((ok) => { S.refus = v && !ok ? trad('Gyroscope indisponible (capteur absent ou permission refusée).') : ''; render(); });
          else if (WORLD.has(id)) W().command('prefs');
          x.did(id, v);
        },
        /** Ce qui n'existe que dans la course : des gestes, et d'où vient le paysage. */
        more() {
          const info = W().world || {}, ready = W().vrSupported() && look() === S.look, L = [], geste = (id, name, say, verb, act) => L.push({ sec: 'affichage', id, kind: 'geste', name, say, verb, act });
          if (info.bench || info.real) L.push({ sec: 'affichage', head: trad('Monde 3D') });
          if (info.bench) geste('mesure', trad('Mesurer la carte graphique'), trad('30 s environ. Touche le résultat pour revenir ici.'), trad('Mesurer'), () => bench(true));
          if (info.real) L.push({ sec: 'affichage', id: 'source', kind: 'info', name: trad('Paysage réel'), say: trad('© contributeurs OpenStreetMap (ODbL), Overture Maps.'), value: '' });
          if (ready) L.unshift({ sec: 'affichage', id: 'casque', kind: 'geste', main: true, name: trad('Casque prêt'), say: trad('La course continue dans le casque'), verb: trad('Passer dans le casque'), act: () => { leave(true); W().enterVR(); } });
          return L;
        },
      } });

    /* ---------- la fenêtre ---------- */

    const icon = (d) => D.svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, d.map((p) => D.svg('path', { d: p })));
    function build() {
      const box = S.box = h('dialog', { class: 'page-reglages menu-course', 'aria-labelledby': 'menu-course-titre' }), E = S.parts = {};
      E.title = h('h2', { id: 'menu-course-titre' }); E.say = h('p', { class: 'dit', role: 'status' });
      E.tabs = h('div', { class: 'rangs' }); E.body = h('div', { class: 'volets' }); E.foot = h('footer', null);
      box.append(h('header', null, E.title, h('button', { type: 'button', class: 'fermer', 'aria-label': trad('Fermer'), title: trad('Fermer (Échap)'), onclick: () => leave(false) }, icon(X))), E.say, E.tabs, E.body, E.foot);
      box.addEventListener('cancel', (e) => { e.preventDefault(); leave(false); });
      // les flèches vont d'un réglage à l'autre ; les touches de la course n'entendent rien
      box.addEventListener('keydown', (e) => {
        e.stopPropagation();
        const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key], at = document.activeElement;
        if (d && at && (at.closest('.regs') || at.closest('.segments') || at === box)) { e.preventDefault(); V.move(box, d[0], d[1], at); }
      });
      document.body.append(box);
    }

    function render() {
      if (!isOpen()) return;
      const E = S.parts, pane = S.panes.find((p) => p.id === S.sub), v = V.view(pane ? '' : S.sub), act = document.activeElement, keep = S.box.contains(act) && act.dataset.o;
      if (!pane) S.sub = v.sub;
      const old = E.body.querySelector('.regs'), top = old && old.dataset.vue === v.page ? old.scrollTop : 0;
      E.say.textContent = S.refus; E.say.classList.toggle('refus', !!S.refus); E.say.hidden = !S.refus;
      const views = S.panes.filter((p) => p.first).concat(v.views.map(([id, label]) => ({ id, label })), S.panes.filter((p) => !p.first));
      D.clear(E.tabs).append(h('div', { class: 'segments', role: 'group', 'aria-label': trad('Vues du menu') }, views.map((t) => h('button', { type: 'button', 'data-o': 'vue:' + t.id, 'aria-pressed': String(t.id === S.sub), onclick: () => show(t.id) }, V.tab(t.id, t.label, t.ico)))));
      for (const p of S.panes) p.el.hidden = p !== pane;
      if (old) old.remove();
      if (!pane) {
        const regs = h('div', { class: 'regs', 'data-vue': v.page }, v.list.map((it) => (it.head ? h('h3', null, it.head) : V.row(it))));
        E.body.append(regs); regs.scrollTop = top;
      }
      const again = keep && D.$$('[data-o]', S.box).find((e) => e.dataset.o === keep);
      if (again) again.focus({ preventScroll: true });
    }
    function show(id) { S.sub = id; S.refus = ''; render(); x.onTab(id); }

    const isOpen = () => !!S.box && S.box.open;

    /** Ouvre le menu sur une vue ('' : la dernière, Affichage la première fois). La course se met en pause, si elle peut. */
    function open(sub) {
      if (isOpen()) return;
      if (!S.box) build();
      if (!S.look) S.look = look();
      const waiting = !!S.wait; clearInterval(S.wait); S.wait = 0;
      S.byMenu = x.pause() || waiting;
      S.panes = x.panes(); S.refus = '';
      S.sub = sub || (S.panes.some((p) => p.id === S.sub) ? '' : S.sub) || 'affichage';
      const E = S.parts;
      E.title.textContent = x.title();
      D.clear(E.body).append(...S.panes.map((p) => { p.el.classList.add('volet'); return p.el; }));
      D.clear(E.foot).append(h('div', { class: 'ailleurs' }, x.links().map(([t, f]) => h('button', { type: 'button', onclick: () => { shut(); f(); } }, t))), E.go = h('button', { type: 'button', class: 'valider', onclick: () => leave(true) }, x.main()));
      if (S.vrOk === null) {
        S.vrOk = false;
        if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { S.vrOk = ok; render(); }, () => {});
      }
      x.onOpen();
      S.box.showModal(); render(); x.onTab(S.sub);
      E.go.focus({ preventScroll: true });
    }

    function shut() { if (!isOpen()) return; S.box.close(); x.onClose(); D.clear(S.parts.body); S.panes = []; }

    /** Retour à la course. done : « Valider et reprendre », qui la relance toujours ; sinon (Échap, la croix, bouton Menu), seulement si c'est le menu qui l'avait arrêtée. */
    function leave(done) {
      if (!isOpen()) return;
      const back = x.paused() && (done || S.byMenu), now = look(), redo = now !== S.look, helmet = redo && !S.look.includes('true') && now.includes('true');
      shut();
      if (redo) { S.look = now; W().reload(); }
      if (helmet || (back && !W().isReady())) later(back, helmet); else if (back) x.resume();
    }
    /** Le monde se recharge : la course l'attend. Si on la relance soi-même (Espace), on n'attend plus. */
    function later(back, helmet) {
      if (back) D.toast(trad('Le monde 3D se recharge : la course reprend dès qu’il est prêt.'), undefined, 6000);
      clearInterval(S.wait);
      S.wait = setInterval(() => {
        if (back && !x.paused()) back = false;
        if (!W().isReady() && (back || helmet)) return;
        clearInterval(S.wait); S.wait = 0;
        if (helmet) D.toast(W().vrSupported() ? trad('Casque prêt : ouvre « Pause et réglages », puis touche « Passer dans le casque ».') : trad('Aucun casque VR trouvé dans ce navigateur : la course se joue à l’écran.'), undefined, 8000);
        if (back) x.resume();
      }, 250);
    }

    /** La mesure de la carte graphique s'affiche dans la vue : le HUD s'efface, puis le menu revient. */
    function bench(on) {
      if (on) { const was = S.byMenu; shut(); S.byMenu = was; document.body.setAttribute('data-h3-monde', ''); W().command('bench'); return; }
      if (!document.body.hasAttribute('data-h3-monde')) return;
      document.body.removeAttribute('data-h3-monde'); W().command('bench', { on: false });
      const was = S.byMenu; open('affichage'); S.byMenu = S.byMenu || was;
    }

    /** L'écran de course s'en va : rien ne reste en attente. */
    function stop() { clearInterval(S.wait); S.wait = 0; shut(); }

    return { open, leave, stop, render, bench: () => bench(false), get isOpen() { return isOpen(); } };
  };
})(globalThis.PYR = globalThis.PYR || {});
