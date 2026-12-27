/* author : Hugo Joudrier-Faure */
/* PaceYourRide — le petit vélo des chargements : une icône grise, au trait, dont les roues tournent tant que l'on attend.
 *
 * PYR.velo() → élément à poser dans la page. Taille : font-size (le vélo fait 6 em de large) ; couleur : --velo, un gris par défaut.
 * Le retirer de la page suffit à l'arrêter.
 * Pendant la construction du monde, la page est occupée par à-coups. Chaque roue est donc une couche à part, animée par une transformation
 * CSS seule : le navigateur la fait tourner sans attendre la page. Un seul dessin animé de l'intérieur se figerait. */
(function (PYR) {
  'use strict';

  const TURN = 1.6;                 // durée d'un tour de roue (s)
  const W = 84, H = 54;             // cadre du dessin
  const R = 16, AR = [17, 37], AV = [67, 37];       // rayon d'une roue, moyeux

  const pc = (v, of) => (v / of * 100).toFixed(2) + '%';
  /** Roue, centrée sur son moyeu : la jante et trois rayons, qui font lire la rotation. */
  const wheel = ([x, y]) => `<svg class="v-t" viewBox="${-R} ${-R} ${2 * R} ${2 * R}" style="left:${pc(x - R, W)};top:${pc(y - R, H)};width:${pc(2 * R, W)}"><circle r="15"/><path d="M0 0V-15M0 0L13 7.5M0 0L-13 7.5" stroke-width="1.2" opacity=".55"/></svg>`;
  const FRAME = `<svg viewBox="0 0 ${W} ${H}"><path d="M39 37H17L31 16H57L39 37L29 10M24 10H34M67 37L55 8H62"/></svg>`;

  const CSS = `
.velo { position: relative; display: block; flex: none; width: 6em; aspect-ratio: ${W} / ${H}; color: var(--velo, #9aa2ab); }
.velo svg { position: absolute; left: 0; top: 0; width: 100%; overflow: visible; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.velo .v-t { animation: velo-tour ${TURN}s linear infinite; will-change: transform; }
@keyframes velo-tour { to { transform: rotate(360deg); } }
@keyframes velo-attente { 50% { opacity: .5; } }
@media (prefers-reduced-motion: reduce) { .velo .v-t { animation: none; } .velo { animation: velo-attente 2.4s ease-in-out infinite; } }`;

  function velo() {
    if (!document.getElementById('velo-css')) {
      const s = document.createElement('style');
      s.id = 'velo-css'; s.textContent = CSS;
      document.head.append(s);
    }
    const e = document.createElement('span');
    e.className = 'velo';
    e.setAttribute('aria-hidden', 'true');       // le texte d'à côté dit déjà que l'on attend
    e.innerHTML = wheel(AR) + wheel(AV) + FRAME;
    return e;
  }

  PYR.velo = velo;
})(globalThis.PYR = globalThis.PYR || {});
