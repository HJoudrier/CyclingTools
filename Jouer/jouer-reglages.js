/* author : Hugo Joudrier-Faure */
/* Wattlas, écran de jeu — « Réglages » : tout ce que règlent les menus de la course se règle aussi ici, avant de partir (Commun/js/jeu/reglages.js : une seule
 * valeur pour les deux). Cinq vues : Affichage (casque VR, style, qualité, caméra, éléments à l'écran), Pilotage, Temps, Son, et Partie (météo, direct, Dropbox). */
(function (PYR) {
  'use strict';

  const D = PYR.dom, R = PYR.reglages, P = PYR.partie;
  const VIEWS = [['affichage', 'Affichage'], ['pilotage', 'Pilotage'], ['temps', 'Temps'], ['son', 'Son'], ['partie', 'Partie']];
  const PHONE = '(max-width: 900px), (max-width: 950px) and (max-height: 520px) and (orientation: landscape)';       // le même écran de téléphone que dans la course (hud-piste.js)
  const is = (q) => !!(window.matchMedia && window.matchMedia(q).matches);

  /** x : S, h, set (change la partie), open, render, segments, piste() (au vélodrome), partie() (les entrées de la vue « Partie »), bg() (le fond). */
  PYR.jouerReglages = function (x) {
    const { S, h } = x;

    /** Ce qui vient de la partie : le casque et le style. */
    function own() {
      const no = S.vrOk === false, style = P.STYLES[S.p.style].name;
      return [
        { sec: 'affichage', id: 'vr', kind: 'choix', name: 'Casque VR', value: !!S.p.vr, off: (v) => v && no && !S.p.vr, list: [[false, 'Sans casque'], [true, 'Avec casque VR']], set: (v) => x.set({ vr: v }),
          say: no ? 'Aucun casque ici. Ouvre Wattlas dans le navigateur de ton casque (Meta Quest, par exemple).' : S.p.vr ? `En style ${style}, en vue cycliste ou en poursuite. Au départ, touche « Mettre le casque ».` : 'La course se joue sur cet écran.' },
        { sec: 'affichage', id: 'style', kind: 'choix', name: 'Style', say: '', value: S.p.style, list: Object.keys(P.STYLES).map((k) => [k, P.STYLES[k].name]), set: (v) => x.set({ style: v }) }];
    }
    const all = () => own().concat(R.list({ piste: x.piste(), phone: is(PHONE), touch: is('(pointer: coarse)'), vibrate: typeof navigator.vibrate === 'function', trainer: S.p.source === 'trainer' }));

    /** L'inclinaison : sur iPhone, l'autorisation se demande pendant le geste. */
    async function tilt(it, on) {
      const E = window.DeviceOrientationEvent;
      if (on && E && typeof E.requestPermission === 'function') { let ok = false; try { ok = (await E.requestPermission()) === 'granted'; } catch (e) { /* refusée */ } if (!ok) { D.toast('Le téléphone a refusé l’accès au capteur d’inclinaison.', 'error'); return; } }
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

    function panel() {
      const l = all(), views = VIEWS.filter(([id]) => id === 'partie' || l.some((it) => it.sec === id)), sub = views.some(([id]) => id === S.sub) ? S.sub : 'affichage';
      return { title: 'Réglages', say: sub === 'partie' ? 'Météo, règles, course en direct et Dropbox.' : 'Les mêmes que dans le menu de la course.', bg: x.bg(), vue: sub, kind: 'reglages',
        extra: () => { const s = x.segments(views.map(([id, name]) => [name, id === sub, () => x.open('reglages', id)])); views.forEach(([id], i) => { s.children[i].dataset.o = 'vue:' + id; }); return h('div', { class: 'rangs' }, s); },
        opts: sub === 'partie' ? x.partie() : l.filter((it) => it.sec === sub).map((it) => (it.head ? it : { reg: it, id: it.id, name: it.name, say: it.say })) };
    }

    /** Clavier et manette : ↑ ↓ d'un réglage à l'autre, ← → dans ses pastilles, sinon d'une vue à l'autre. */
    function move(dx, dy, act) {
      const box = D.$('#choix'), chips = act && act.closest('.pastilles');
      if (dx && chips) { const l = [...chips.children]; l[Math.max(0, Math.min(l.length - 1, l.indexOf(act) + dx))].focus(); return; }
      if (dx) { const l = D.$$('.segments button', box), i = l.findIndex((b) => b.getAttribute('aria-pressed') === 'true'), n = l[(i + dx + l.length) % l.length]; n.focus(); n.click(); return; }
      const rows = D.$$('.segments, .op > :is(.reg, a, button)', box), i = rows.findIndex((r) => r.contains(act)), r = rows[i < 0 ? 1 : Math.max(0, Math.min(rows.length - 1, i + dy))];
      if (!r) return;
      (r.matches('a, button') ? r : D.$('[aria-pressed=true]', r) || D.$('button', r)).focus();
      r.scrollIntoView({ block: 'nearest' });
    }

    return { panel, row, move };
  };
})(globalThis.PYR = globalThis.PYR || {});
