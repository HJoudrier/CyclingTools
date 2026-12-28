/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — les commentateurs au vélodrome. Le jeu envoie les faits de la course (Commun/js/jeu/piste-suivi.js, fact) ; trackEvents en fait des phrases
   (commentaires/piste.md), et la cabine de js/commentary-core.js choisit quand les dire. */
import { SCENES } from './commentary-lines.js';
import { Commentary } from './commentary.js';

const PLACE = { 1: 'piste.joueur.1', 2: 'piste.joueur.2', 3: 'piste.joueur.3' };
const BELL = 1.7;                             // s : on laisse sonner la cloche avant d'en parler
const REST = { attaque: 25, tempo: 45 };       // s : entre deux annonces du même genre

/**
 * Évènements de la cabine pour un fait f : {what, kind (épreuve), left, why, mine (c'est le coureur du joueur), rank, nat, alone (personne derrière), board (la place se joue au
 * tableau, pas sur la ligne), me (place finale du joueur), pair (deux coureurs du pays vainqueur sur le podium), step (course de l'omnium), last}.
 */
export function trackEvents(f) {
  const E = [], say = (type, prio, ttl, keys) => { const k = keys.filter((x) => x && SCENES[x]); if (k.length) E.push({ type, prio, ttl, keys: k }); };
  switch (f.what) {
    case 'presente': say('presente', 92, 15, [f.step ? 'piste.omnium.' + f.step : null, 'piste.regle.' + f.kind]); break;
    case 'depart': say('depart', 90, 9, ['piste.depart']); break;
    case 'tour': if (f.kind !== 'elimination' && (f.kind !== 'keirin' || f.left === 2)) say('tours', f.left <= 5 ? 62 : 40, 5, ['piste.tours.' + f.left]); break;
    case 'cloche': say('cloche', f.why === 'dernier' ? 82 : 60, 4, ['piste.cloche.' + f.why]); break;
    case 'sprint':
      if (f.last) break;
      if (f.kind === 'points') say('sprint', f.mine ? 64 : 50, 6, [f.mine ? 'piste.joueur.sprint' : 'piste.sprint']); else if (f.mine) say('tempo', 42, 5, ['piste.joueur.tempo']);
      break;
    case 'derny': say('derny', 78, 5, ['piste.derny']); break;
    case 'attaque': say('attaque', f.mine ? 63 : 48, 6, [f.mine ? 'piste.joueur.attaque' : 'piste.attaque']); break;
    case 'tour-pris': say('tour-pris', f.mine ? 72 : 66, 10, [f.mine ? 'piste.joueur.tourpris' : f.kind === 'scratch' ? 'piste.tourpris.scratch' : 'piste.tourpris']); break;
    case 'tour-perdu': if (f.mine) say('tour-perdu', 60, 10, ['piste.joueur.tourperdu']); break;
    case 'elimination': say('elimination', f.mine ? 96 : 64, 7, f.mine ? ['piste.joueur.elimine'] : ['piste.elimine', 'piste.reste.' + f.left]); break;
    case 'arrivee':
      if (f.board) { if (f.rank === 1) say('arrivee', 100, 12, ['piste.compte']); } else if (f.rank === 1)
        say('arrivee', 100, 20, [f.kind === 'elimination' ? 'piste.arrivee.elimination' : f.alone ? 'piste.arrivee.seul' : 'piste.arrivee.sprint', f.mine ? PLACE[1] : 'piste.pays.' + f.nat, f.mine ? null : 'piste.arrivee.avis']);
      else if (f.mine) say('joueur', 98, 20, [PLACE[f.rank] || 'piste.joueur.fin']);
      break;
    case 'fin':
      if (f.board) say('resultat', 100, 20, ['piste.arrivee.points', f.me === 1 ? PLACE[1] : 'piste.pays.' + f.nat, f.me > 1 ? PLACE[f.me] : null]);
      else if (f.pair) say('podium', 90, 12, ['piste.podium.pays']);
      break;
    default:
  }
  return E;
}

/** Phrases d'entre deux sprints : kind, left (tours restants). */
export function trackQuiet(kind, left) { return [kind !== 'elimination' && kind !== 'keirin' && left > 3 && left <= 8 ? 'piste.calme.fin' : null, 'piste.calme.' + kind, 'piste.calme.public', 'piste.calme.peloton', 'piste.calme.savoir'].filter((k) => k && SCENES[k]); }

export class TrackCommentary extends Commentary {
  /** Un fait envoyé par le jeu. */
  fact(f, rung) {
    if (f.what === 'cloche' && !rung) { (this.later || (this.later = [])).push({ f, at: this.mx.ctx.currentTime + BELL }); return; }
    const now = this.mx.ctx.currentTime, at = this.at || (this.at = {});
    if (f.what === 'presente') { this.kind = f.kind; this.started = false; this.booth.over = false; this.booth.list = []; } else if (f.what === 'depart') this.started = true;
    this.booth.push(trackEvents(f).filter((e) => { const r = REST[e.type]; if (!r || e.prio > 60) return true; if (now - (at[e.type] || -1e9) < r) return false; at[e.type] = now; return true; }), now);
  }

  update(dt, app) {
    if (!this.texts) return;
    const D = app.driver, now = this.mx.ctx.currentTime, L = D.list || [], left = D.fr && D.fr.piste ? D.fr.piste.left : 0;
    if (this.later && this.later.length && now >= this.later[0].at) this.fact(this.later.shift().f, true);
    const sit = this.sit || (this.sit = {}); sit.run = this.started && D.timeK > 0 && (this.kind === 'elimination' || left > 3);
    this.place.quiet = trackQuiet(this.kind, left);
    const sc = this.booth.next(now, this.busy, sit, this.place);
    if (sc) this._tell(sc, L.length > 0 && L.every((r) => r.sex === 'f' || r.kind === 'derny'));
  }
}
