/* author : Hugo Joudrier-Faure */
/* Wattlas — les réglages du jeu à l'écran : tout ce que règlent les menus de la course se règle aussi ici, avant de partir (reglages.js : une seule valeur pour les deux).
 * Cinq vues : Affichage (casque VR, style, qualité, caméra, éléments à l'écran), Pilotage, Temps, Son, et Partie, propre à chaque page. Commun à l'écran de jeu
 * (Jouer/jouer-reglages.js) et à la fenêtre qu'ouvre l'engrenage des autres pages (Commun/js/roue.js). */
(function (PYR) {
  'use strict';

  const D = PYR.dom, { h } = D, R = PYR.reglages, P = PYR.partie;
  const VIEWS = [['affichage', 'Affichage'], ['pilotage', 'Pilotage'], ['temps', 'Temps'], ['son', 'Son'], ['partie', 'Partie']];
  const PHONE = '(max-width: 900px), (max-width: 950px) and (max-height: 520px) and (orientation: landscape)';       // le même écran de téléphone que dans la course (hud-piste.js)
  const is = (q) => !!(window.matchMedia && window.matchMedia(q).matches);

  /** x : p() (la partie), set(patch) (la change), vrOk() (faux : aucun casque), render(), tell(texte) (un refus à dire). */
  PYR.reglagesVue = function (x) {
    /** Ce qui vient de la partie : le casque et le style. */
    function own() {
      const no = x.vrOk() === false, p = x.p(), style = P.STYLES[p.style].name;
      return [
        { sec: 'affichage', id: 'vr', kind: 'choix', name: 'Casque VR', value: !!p.vr, off: (v) => v && no && !p.vr, list: [[false, 'Sans casque'], [true, 'Avec casque VR']], set: (v) => x.set({ vr: v }),
          say: no ? 'Aucun casque ici. Ouvre Wattlas dans le navigateur de ton casque (Meta Quest, par exemple).' : p.vr ? `En style ${style}, en vue cycliste ou en poursuite. Au départ, touche « Mettre le casque ».` : 'La course se joue sur cet écran.' },
        { sec: 'affichage', id: 'style', kind: 'choix', name: 'Style', say: '', value: p.style, list: Object.keys(P.STYLES).map((k) => [k, P.STYLES[k].name]), set: (v) => x.set({ style: v }) }];
    }
    const all = () => own().concat(R.list({ piste: !!x.p().piste, phone: is(PHONE), touch: is('(pointer: coarse)'), vibrate: typeof navigator.vibrate === 'function', trainer: x.p().source === 'trainer' }));

    /** L'inclinaison : sur iPhone, l'autorisation se demande pendant le geste. */
    async function tilt(it, on) {
      const E = window.DeviceOrientationEvent;
      if (on && E && typeof E.requestPermission === 'function') { let ok = false; try { ok = (await E.requestPermission()) === 'granted'; } catch (e) { /* refusée */ } if (!ok) { x.tell('Le téléphone a refusé l’accès au capteur d’inclinaison.'); return; } }
      it.set(on); x.render();
    }

    function row(it) {
      const act = (...a) => { if (it.id === 'inclinaison') { tilt(it, a[0]); return; } it.set(...a); x.render(); };
      const text = h('span', { class: 'quoi' }, h('b', null, it.name), it.say ? h('small', null, it.say) : null);
      if (it.kind === 'oui') return h('button', { type: 'button', class: 'reg oui', role: 'switch', 'aria-checked': String(it.value), 'data-o': it.id, onclick: () => act(!it.value) }, text, h('i', { 'aria-hidden': 'true' }));
      const many = it.kind === 'cases';
      return h('div', { class: 'reg' + (it.id.startsWith('cas-') ? ' serre' : ''), role: 'group', 'aria-label': it.name }, text, h('div', { class: 'pastilles' + (many ? ' plusieurs' : '') }, it.list.map(([id, name, lit]) => {
        const on = many ? lit : id === it.value, off = !!(it.off && it.off(id));
        return h('button', { type: 'button', 'data-o': `${it.id}:${id}`, 'aria-pressed': String(on), 'aria-disabled': off ? 'true' : null, onclick: () => { if (off) return; if (many) act(id, !on); else if (!on) act(id); } }, name);
      })));
    }

    /** Les réglages d'une vue, et les vues qui en ont (« Partie » toujours) : { sub (celle à montrer), views, list }. */
    function view(want) {
      const l = all(), views = VIEWS.filter(([id]) => id === 'partie' || l.some((it) => it.sec === id)), sub = views.some(([id]) => id === want) ? want : 'affichage';
      return { sub, views, list: l.filter((it) => it.sec === sub) };
    }

    /** Clavier et manette : ↑ ↓ d'un réglage à l'autre, ← → dans ses pastilles, sinon d'une vue à l'autre. */
    function move(box, dx, dy, act) {
      const chips = act && act.closest('.pastilles');
      if (dx && chips) { const l = [...chips.children]; l[Math.max(0, Math.min(l.length - 1, l.indexOf(act) + dx))].focus(); return; }
      if (dx) { const l = D.$$('.segments button', box), i = l.findIndex((b) => b.getAttribute('aria-pressed') === 'true'), n = l[(i + dx + l.length) % l.length]; n.focus(); n.click(); return; }
      const rows = D.$$('.segments, :is(.op, .regs) > :is(.reg, a, button)', box), i = rows.findIndex((r) => r.contains(act)), r = rows[i < 0 ? 1 : Math.max(0, Math.min(rows.length - 1, i + dy))];
      if (!r) return;
      (r.matches('a, button') ? r : D.$('[aria-pressed=true]', r) || D.$('button', r)).focus();
      r.scrollIntoView({ block: 'nearest' });
    }

    return { view, row, move };
  };
})(globalThis.PYR = globalThis.PYR || {});
