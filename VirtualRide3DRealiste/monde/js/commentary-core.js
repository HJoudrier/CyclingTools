/* Virtual Ride 3D Réaliste — commentaires de la course, partie calcul (testée sous Node). RaceReader lit la course image après image et en tire ce
   qu'un commentateur raconterait (attaque, écart, jonction, col, sprint, chute, arrivée… et la route qui vient : js/commentary-course.js) ; Booth choisit quand parler et avec quelles répliques
   (js/commentary-lines.js). Le jeu des voix est dans js/commentary.js. */
import { trad } from './langue.js';
import { SCENES, near, scenesFor, valuesOf } from './commentary-lines.js';
import { announce, big, enter, over, programme } from './commentary-course.js';

const SPLIT = 5;           // s : écart qui sépare deux groupes
const CLOSE = 1.5;         // s : une échappée déjà partie le reste jusque-là
const LATE = 2;            // s : dans le final, une attaque compte dès cet écart
const FINALE = 10000;      // m : le final
const STILL = 180;         // s : un écart qui n'a pas bougé depuis ce temps est redit une fois
const AFTERMATH = 30;      // s : après une attaque, une chute ou une jonction, le savant attend
const TALES = 75;          // s : silence du savant entre deux histoires
const SETTLED = 90;        // s : un écart qui stagne depuis ce temps peut être arrondi
const BIKE = 1.8;          // m
const HOLD = 4;            // s de course : une situation doit durer pour être annoncée
const FIELD = 6;           // coureurs : en dessous, on ne parle ni de peloton ni d'échappée
const NAMING = 10;         // s : la composition de la tête doit tenir ce temps avant que l'on dise les noms
const RENAME = 900;        // s : un nom déjà dit peut l'être à nouveau
const PORTRAIT = 20;       // s de calme avant de raconter un coureur
const REPEAT = 5400;       // s : une phrase d'ambiance ne revient pas avant
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Groupes de l'avant vers l'arrière : [{ids, n, head, tail, v}] ; les coureurs arrivés, arrêtés et les fantômes n'en sont pas. split(g, r, n) : écart (s)
 *  à partir duquel r n'est plus du groupe g, n coureurs étant déjà passés. */
export function groupsOf(riders, split = () => SPLIT) {
  const out = [], act = riders.filter((r) => r.kind !== 'ghost' && !r.fin && !r.st).sort((a, b) => b.s - a.s);
  let g = null, n = 0;
  for (const r of act) {
    if (!g || (g.tail - r.s - BIKE) / Math.max(3, r.v || 0, g.v) >= split(g, r, n)) { g = { ids: [], n: 0, head: r.s, tail: r.s, v: r.v || 0 }; out.push(g); }
    g.ids.push(r.id); g.n++; n++; g.tail = r.s;
  }
  return out;
}

/** Écart g de la liste L : à combien de secondes près on peut l'annoncer. */
export function slack(L, g) { const i = L.indexOf(g), step = Math.min(i > 0 ? g - L[i - 1] : Infinity, i < L.length - 1 ? L[i + 1] - g : Infinity); return Math.max(0.5, Math.min(0.25 * step, 0.06 * g)); }
/** Valeur enregistrée que l'on peut annoncer ; round : un écart qui stagne entre deux valeurs est arrondi à la plus proche, à 10 % près. */
const spoken = (L, gap, round) => {
  const g = L.reduce((a, b) => (Math.abs(b - gap) < Math.abs(a - gap) ? b : a), L[0]);
  return Math.abs(gap - g) <= (round ? Math.max(0.5, 0.1 * g) : slack(L, g)) ? g : undefined;
};
/** Depuis combien de temps (t) un écart reste autour de ref. */
const settle = (c, gap, dr) => { if (!c || Math.abs(gap - c.ref) > Math.max(0.7, Math.min(5, 0.02 * c.ref))) return { ref: gap, t: 0 }; c.t += dr; return c; };
/** Silence (s réelles) entre deux annonces d'écart, selon la distance restante ; far : l'écart a beaucoup changé. */
export const pause = (left, far) => { const w = left > 50000 ? 90 : left > FINALE ? 40 : left > 3000 ? 20 : 12; return far ? Math.min(40, w) : w; };
const BANDS = [5, 13, 30, 60, 120, 300, 600, 1200];
/** Ce que vaut un écart à cette distance de l'arrivée : clé « ecart.zone.fin.13 ». */
export const worth = (g, left) => `ecart.zone.${left > 50000 ? 'loin' : left > FINALE ? 'milieu' : 'fin'}.${BANDS.find((b) => g <= b) || 1200}`;
/** Ce que la consultante peut en dire : la remarque propre à cet écart, et ce qu'il vaut ici (à plusieurs devant, il est aussi question d'entente). */
const words = (g, S) => { const w = worth(g, S.left); return ['ecart.mot.' + g, w, S.duel > 1 ? w + '.groupe' : null].filter(Boolean); };

const counted = (base, n) => (SCENES[base + '.' + n] ? `${base}.${n}` : base + '.n');
const AFTER = { photo: 1, nom: 1, marge: 1, fete: 1, podium: 1, joueur: 1 };
const WET = { pluie: 1, orage: 1, neige: 1 };

/**
 * read(dt, o) rend les événements de l'image : [{type, keys (clés de SCENES, dites à la suite ; une liste : l'une d'elles, au choix de la cabine), prio, ttl (s réelles avant d'être périmé), ok(sit),
 * long (description que l'on coupe pour une vraie nouvelle)}]. Une clé peut imposer sa voix : « longueur.3000@meneur ».
 * o : {t (s de course), k (s de course par seconde réelle), run, me (id), end (abscisse de l'arrivée), s0 (départ), riders: [{id, s, v, kind, fin, st, down,
 *      ft (temps à l'arrivée), pl (1 à 3 : place), ally (2ᵉ ou 3ᵉ, équipier du vainqueur)}], roue (le vainqueur fête sur la roue arrière),
 *      grade (pente en tête), koms: [{s0, s1, cat}], sprints: [s], feeds: [{s0}], sectors: [{s0, title}], sky (temps qu'il fait), wind (m/s),
 *      known (coureurs que l'on sait nommer : loadRiders de js/commentary-lines.js ; r.who : le nom du coureur),
 *      book (livre de route, js/commentary-course.js : remplace koms et sectors)}.
 * `sit` garde la situation : {field, big, lead, left, front (coureurs devant le peloton), gap (s), lost, meFront, groups, part (part du parcours faite en tête), here (lieu où
 * se trouve la tête)}.
 */
export class RaceReader {
  constructor() { this.sit = null; this.reset(); }

  /** Oublie la course ; ce qui est déjà en place à la lecture suivante n'est pas annoncé. */
  reset() {
    this.t = null; this.pel = null; this.away = new Set(); this.front = 0; this.seen = 0; this.held = 0; this.lost = 0; this.lostSeen = 0; this.lostHeld = 0; this.meBack = false; this.meHeld = 0;
    this.hotAt = -1e9; this.gapSaid = null; this.gapAt = -1e9; this.calm = this.told = this.chaseCalm = null; this.headSeen = 0; this.headHeld = 0; this.headAt = -1e9; this.chaseSaid = null; this.chaseAt = -1e9; this.head = 0; this.s = null; this.sky = null; this.windAt = -1e9; this.steepAt = -1e9; this.down = new Set(); this.stop = new Map(); this.stopAt = -1e9;
    this.named = new Map(); this.stir = ''; this.stirAt = 0; this.close = false;
    this.fin = null; this.won = false; this.after = 0; this.finals = false; this.clock = 0; this.fresh = true; this.told = new Set(); this.plan = false;
  }

  _situation(o) {
    const riders = o.riders.filter((r) => r.kind !== 'ghost'), few = Math.max(3, 0.3 * riders.length), last = riders.reduce((m, r) => (r.fin ? m : Math.max(m, r.s)), o.s0) > o.end - FINALE && o.end - o.s0 > 2 * FINALE;
    const G = groupsOf(riders, (g, r, n) => (!this.away.has(r.id) && g.ids.every((id) => this.away.has(id)) ? CLOSE : last && n <= few ? LATE : SPLIT)), S = { t: o.t, run: o.run, k: o.k || 1, race: o.race || '', grade: o.grade || 0, field: riders.length, big: riders.length >= FIELD, groups: G, front: 0, gap: 0, chase: null, lost: 0, flip: false, meFront: false, meBack: false, lead: 0, left: Infinity, duel: 1, part: 0, here: null, sky: o.sky, wind: o.wind || 0 };
    if (!G.length) return S;
    S.lead = G[0].head; S.left = o.end - S.lead; S.duel = G[0].n; S.part = (S.lead - o.s0) / Math.max(1, o.end - o.s0);
    S.pace = Math.max(1, G[0].v) * S.k; S.ending = S.left <= (o.end - o.s0 < 40000 ? 3000 : FINALE); S.top = (o.koms || []).some((c) => S.lead > c.s1 - 1000 && S.lead < c.s1);
    if (o.book) for (const x of o.book.items) if (x.name && S.lead >= x.s0 && S.lead < x.s1) S.here = x.name;
    // le peloton : le groupe qui garde le plus de l'ancien ; s'il s'est éparpillé, le plus gros
    let p = 0, best = -1;
    if (this.pel) G.forEach((g, i) => { let c = 0; for (const id of g.ids) if (this.pel.has(id)) c++; if (c > best) { best = c; p = i; } });
    if (!this.pel || best < this.pel.size / 2) { S.flip = !!this.pel; p = 0; G.forEach((g, i) => { if (g.n > G[p].n) p = i; }); }
    this.pel = new Set(G[p].ids);
    S.away = new Set(G.slice(0, p).flatMap((g) => g.ids));
    G.forEach((g, i) => { if (i < p) S.front += g.n; else if (i > p) S.lost += g.n; });
    if (p > 0) S.gap = (G[0].tail - G[p].head - BIKE) / Math.max(3, G[p].v);
    if (p > 1) S.chase = { n: G[1].n, gap: (G[0].tail - G[1].head - BIKE) / Math.max(3, G[1].v) };
    S.stars = S.front ? G[0].ids.map((id) => this._name(o, riders.find((r) => r.id === id))).filter(Boolean).sort((a, b) => o.known.get(b) - o.known.get(a)).slice(0, S.duel > 3 ? 2 : 3) : [];
    const mine = G.findIndex((g) => g.ids.includes(o.me));
    S.meFront = mine >= 0 && mine < p; S.meBack = mine > p;
    return S;
  }

  /** Le nom du coureur, si on sait le dire ; un coureur créé ou renommé par le joueur reste anonyme. */
  _name(o, r) { const n = r && (r.who || r.name); return n && o.known && o.known.has(n) ? n : ''; }

  read(dt, o) {
    const E = [], say = (type, prio, ttl, keys, ok, long) => { const k = keys.filter(Boolean); if (k.length) E.push({ type, prio, ttl, keys: k, ok, long: !!long }); };
    if (!o.riders.length) return E;
    // reprise, nouveau départ, son rallumé après un moment : on regarde sans rien dire
    const jump = this.t !== null && (o.t < this.t - 2 || o.t - this.t > 12 + 4 * dt * (o.k || 1));
    if (jump) this.reset();
    const S = this.sit = this._situation(o), first = this.fresh, dr = dt * (o.k || 1);
    this.t = o.t; this.fresh = false; this.clock += dt;
    this._finish(o, S, first, say);
    if (!o.run) { this.fresh = first; return E; }
    if (first) {
      if (o.t < 30) say('depart', 95, 15, S.field >= 2 ? ['depart', 'depart.avis'] : ['depart.seul']);
      this.front = this.seen = S.front; this.head = S.duel; this.gapSaid = this.chaseSaid = null; this.gapAt = this.chaseAt = this.clock; this.away = S.away || this.away; this.lost = this.lostSeen = S.lost; this.meBack = S.meBack; this.s = S.lead; this.sky = o.sky;
      return E;
    }
    if (S.groups.length) {
      // dès qu'un coureur a passé la ligne, les groupes se vident par l'avant : ce ne sont plus des jonctions
      if (S.big && o.t > 20 && !this.fin.size) this._moves(dr, o, S, say);
      this._road(o, S, say);
    }
    this._incidents(dr, o, S, say);
    this._sky(o, say);
    if (E.some((e) => e.prio >= 60)) this.hotAt = this.clock;
    S.calm = this.clock - this.hotAt;
    S.portraits = S.big && S.left > 3000 && S.calm > PORTRAIT ? (S.stars || []).filter((n) => this.named.has(n)) : [];
    return E;
  }

  /* attaques, jonctions, cassures, écarts */
  _moves(dr, o, S, say) {
    const L = o.end - o.s0, final = S.left < 1500;
    this.held = S.front === this.seen ? this.held + dr : 0; this.seen = S.front;
    if (S.front !== this.front && this.held >= HOLD) {
      const was = this.front, now = this.front = S.front, head = this.head, back = [...this.away].some((id) => this.pel.has(id)); this.away = S.away; this.head = S.duel;
      if (S.left > 300 && !this.quiet) {
        if (!was && now) {
          const where = S.left < Math.min(8000, 0.2 * L) ? 'fin' : S.grade > 0.045 ? 'col' : S.left > 0.45 * L || S.left > 30000 ? 'loin' : 'milieu';
          say('attaque', 70, 20, [counted('attaque', now), S.meFront ? 'joueur.attaque' : 'attaque.' + where], (x) => x.front > 0);
          this.gapSaid = null; this.gapAt = this.clock; this.chaseSaid = null;
        } else if (was && !now) { if (back) say('repris', 66, 20, ['repris', final ? null : 'repris.avis'], (x) => !x.front); this.gapSaid = null; }
        else if (now > was && S.chase && S.duel <= head) { if (this.clock - this.chaseAt > 60) { this.chaseAt = this.clock; say('contre', 55, 12, ['contre', 'contre.avis'], (x) => !!x.chase); } }
        else if (now > was && this.clock - this.gapAt > 15) { const n = S.duel; say('renfort', 55, 12, [counted('renfort', n)], (x) => x.duel === n); }
        else if (now === 1) say('seul', 64, 15, ['seul'], (x) => x.front === 1);
      }
      this.quiet = false;
    }
    // du mouvement à l'avant, sans personne de plus entre la tête et le peloton : le contre a rejoint l'échappée, ou un échappé s'en va seul
    this.headHeld = S.duel === this.headSeen ? this.headHeld + dr : 0; this.headSeen = S.duel;
    if (this.front > 1 && S.front === this.front && S.duel !== this.head && this.headHeld >= HOLD) {
      const n = S.duel, more = n > this.head; this.head = n;
      if (S.left > 300 && this.clock - this.headAt > 60 && (more || n === 1)) { this.headAt = this.clock; say(more ? 'renfort' : 'seul', more ? 55 : 64, 12, [more ? counted('renfort', n) : 'seul'], (x) => x.front > 0 && x.duel === n); }
    }
    if (S.flip) this.quiet = true;           // le peloton a changé de groupe : ce n'est ni une attaque ni une jonction
    else if (this.quiet && this.front === S.front && this.held > HOLD) this.quiet = false;
    // un groupe lâché à l'arrière
    this.lostHeld = S.lost === this.lostSeen ? this.lostHeld + dr : 0; this.lostSeen = S.lost;
    if (this.lostHeld >= HOLD && S.lost !== this.lost) {
      const more = S.lost - this.lost; this.lost = S.lost;
      if (more >= Math.max(3, 0.12 * S.field) && !S.flip && !final) say('cassure', 50, 14, ['cassure', 'cassure.avis']);
    }
    this.meHeld = S.meBack !== this.meBack ? this.meHeld + dr : 0;
    if (this.meHeld > HOLD) { this.meBack = S.meBack; this.meHeld = 0; if (S.meBack && !final) say('lache', 58, 15, ['joueur.lache'], (x) => x.meBack); }
    if (this.front && S.front === this.front) { this._gaps(dr, S, say); this._names(S, say); }
  }

  /* qui est devant : jusqu'à trois, chacun est nommé ; au-delà, les deux plus connus */
  _names(S, say) {
    const now = this.front + '/' + this.head + '/' + S.duel;
    if (now !== this.stir) { this.stir = now; this.stirAt = this.clock; }
    if (this.clock - this.stirAt < NAMING || S.left < 800) return;
    const L = S.stars.filter((n) => !(this.clock - this.named.get(n) < RENAME));
    if (!L.length) return;
    for (const n of L) this.named.set(n, this.clock);
    say('noms', 47, 45, L.map((n, i) => `coureur.${i ? 'avec' : 'tete'}|${n}`), (x) => x.front > 0 && L.every((n) => x.stars.includes(n)));
  }

  /* l'écart sur le peloton quand il passe près d'une valeur enregistrée, puis celui des poursuivants ; des valeurs sont sautées : on ne parle pas sans arrêt */
  _gaps(dr, S, say) {
    const L = valuesOf('ecart.plus'), prio = S.left < 3000 ? 60 : 45, was = this.gapSaid, since = this.clock - this.gapAt;
    if (S.left < 800) return;
    this.calm = settle(this.calm, S.gap, dr); this.chaseCalm = S.chase ? settle(this.chaseCalm, S.chase.gap, dr) : null;
    const g = spoken(L, S.gap, this.calm.t > SETTLED), near = (v) => (x) => x.front > 0 && Math.abs(x.gap - v) <= Math.max(1, 2 * slack(L, v));
    if (g && g !== was && since > pause(S.left, was === null || Math.abs(g - was) > 0.25 * was)) {
      const up = was === null || g > was;
      this.gapSaid = g; this.gapAt = this.clock; this.told = this.calm = { ref: S.gap, t: 0 };
      const view = up ? (g >= 300 ? 'ecart.grand.avis' : S.front > 1 ? 'ecart.monte.avis' : 'ecart.monte.seul') : S.left < FINALE && g <= 45 ? 'ecart.baisse.fin' : 'ecart.baisse.avis';
      say('ecart', prio, 12, [`ecart.${up ? 'plus' : 'moins'}.${g}`, [...words(g, S), view]], near(g));
    } else if (this.calm === this.told && this.calm.t > STILL && since > pause(S.left)) {
      this.told = null; this.gapAt = this.clock;
      say('ecart', 40, 12, ['ecart.stable.' + was, words(was, S)], near(was));
    } else if (S.chase && since > 12 && this.clock - this.chaseAt > 1.5 * pause(S.left) + 10) {
      const C = valuesOf('ecart.chasse'), c = spoken(C, S.chase.gap, this.chaseCalm.t > SETTLED);
      if (!c || c === this.chaseSaid) return;
      this.chaseSaid = c; this.chaseAt = this.clock;
      say('chasse', prio - 2, 12, ['ecart.chasse.' + c, 'ecart.chasse.avis'], (x) => !!x.chase && Math.abs(x.chase.gap - c) <= Math.max(1, 2 * slack(C, c)));
    }
  }

  /* la route : cols, sprints, ravitaillements, secteurs, kilomètres restants */
  _road(o, S, say) {
    const a = this.s, b = S.lead; this.s = Math.max(a, b);
    if (b <= a) return;
    const at = (x) => a < x && b >= x, L = o.end - o.s0;
    if (o.book) this._book(o.book, a, b, o, S, say);
    for (const c of (o.book ? null : o.koms) || []) {
      if (at(c.s0)) say('col', 48, 15, ['col.pied.' + clamp(c.cat, 0, 4), c.cat <= 2 ? 'col.dur.avis' : 'col.facile.avis'], (x) => x.lead < c.s1 - 300);
      if (c.s1 < o.end - 200) {
        if (c.s1 - c.s0 > 3000 && at(c.s1 - 1000)) say('approche', 40, 6, ['col.approche'], (x) => x.lead < c.s1 - 500);
        if (at(c.s1)) say('sommet', 52, 12, ['col.sommet', 'col.sommet.avis'], (x) => x.lead < c.s1 + 1200);
      }
    }
    for (const s of o.sprints || []) {
      if (at(s - 1000)) say('sprint', 42, 6, ['sprint.approche'], (x) => x.lead < s - 500);
      if (at(s)) say('sprint', 52, 6, ['sprint.passage']);
    }
    for (const z of o.feeds || []) if (at(z.s0)) say('ravito', 38, 8, ['ravito']);
    for (const z of (o.book ? null : o.sectors) || []) if (at(z.s0)) { if ((z.title.startsWith('SECTEUR') || z.title === trad('SECTEUR PAVÉ'))) say('paves', 60, 10, ['paves']); else say('gravier', 44, 8, ['gravier']); }
    for (const n of valuesOf('km')) if (n * 1000 < L - 500 && at(o.end - n * 1000)) say('km', n <= 5 ? 62 : 36, 15, ['km.' + n, n <= 20 && n !== 2 ? 'km.avis' : null], (x) => x.left > n * 850);
    if (L > 12000 && at(o.end - L / 2)) say('mi', 34, 15, ['mi']);
    if (L > 1500 && at(o.end - 1000)) say('flamme', 80, 6, ['flamme', S.field < 2 ? null : S.duel > 1 ? 'flamme.groupe' : 'flamme.seul'], (x) => x.left > 500);
    if (!this.finals && S.field > 1 && S.left < 300 && S.left > 60) { this.finals = true; say('final', 84, 3, [S.duel > 1 ? 'final.groupe' : 'final.seul'], (x) => x.left > 40); }
    if (S.grade > 0.1 && this.clock - this.steepAt > 420) { this.steepAt = this.clock; say('pente', 30, 6, ['pente'], (x) => x.grade > 0.08); }
  }

  /* la route qui vient : le programme, puis chaque montée et chaque secteur, annoncés, abordés, quittés */
  _book(B, a, b, o, S, say) {
    const at = (x) => a < x && b >= x, voice = () => (Math.random() < 0.65 ? 'meneur' : 'consultante');
    if (!this.plan && this.clock > 40) { this.plan = true; if (S.part < 0.06 && o.t < 1800) say('programme', 43, 40, programme(B), null, true); }
    B.items.forEach((x, i) => {
      const prev = B.items[i - 1], far = big(x) ? (x.type === 'montee' ? 3000 : 2000) : 1000;
      // pas avant d'avoir quitté l'élément précédent ; trop près, l'annonce se fait en entrant ; un petit bout de chemin sans nom n'en a pas
      const from = Math.max(x.s0 - far, prev ? prev.s1 + 60 : -Infinity);
      if (x.place && x.place.major && x.s0 - 10000 > o.s0 + 5000 && !x.again && at(x.s0 - 10000)) say('annonce10', 42, 20, ['annonce.10', 'annonce|' + x.name], (q) => q.lead < x.s0 - 8500, true);
      if (x.s0 - from >= 500 && (x.name || x.type === 'montee' || x.len >= 400) && at(from)) { this.told.add(x); say('annonce', big(x) ? 49 : 44, 25, announce(x, x.s0 - from, voice()), (q) => q.lead < x.s0 - 250, true); }
      if (at(x.s0)) say(x.type === 'montee' ? 'col' : x.kind === 'paves' ? 'paves' : 'gravier', x.type === 'secteur' ? (x.stars >= 4 ? 61 : 54) : big(x) ? 56 : 46, 14, enter(x, this.told.has(x), voice(), o.race), (q) => q.lead < Math.min(x.s1, x.s0 + 1500), !this.told.has(x));
      const top = x.type === 'montee' && x.s1 < o.end - 200, long = x.s1 - x.s0;
      if (x.type === 'montee' && long > 5000 && at((x.s0 + x.s1) / 2)) say('mipente', 31, 12, ['montee.mi']);
      if (top && long > 3000 && at(x.s1 - 1000)) say('approche', 40, 6, ['col.approche'], (q) => q.lead < x.s1 - 500);
      if (top && at(x.s1)) { const D = over(x); say('sommet', 52, 12, ['col.sommet', ...(D.length ? D : ['col.sommet.avis'])], (q) => q.lead < x.s1 + 1200); }
      if (x.type === 'secteur' && (x.stars >= 3 || !(i % 3)) && at(x.s1)) say('sortie', 32, 6, ['secteur.fin'], (q) => q.lead < x.s1 + 400);
    });
  }

  _incidents(dr, o, S, say) {
    for (const r of o.riders) {
      if (r.kind === 'ghost' || r.fin) continue;
      const d = (r.down || 0) > 0.3;
      if (d && !this.down.has(r.id)) { this.down.add(r.id); this.stop.set(r.id, -30); if (r.id === o.me) say('chute', 78, 12, ['joueur.chute']); else if (r.s > S.lead - 6000) say('chute', 72, 12, ['chute', 'chute.avis']); }
      else if (!d) this.down.delete(r.id);
      // arrêté sans être tombé depuis peu
      const w = r.st && !d ? (this.stop.get(r.id) || 0) + dr : Math.min(0, (this.stop.get(r.id) || 0) + (r.st ? 0 : dr));
      this.stop.set(r.id, w);
      if (w > 3 && w - dr <= 3 && this.clock - this.stopAt > 120 && r.id !== o.me && S.field > 1) { this.stopAt = this.clock; say('arret', 46, 15, ['arret']); }
    }
  }

  _sky(o, say) {
    if (o.sky !== this.sky) {
      const was = this.sky, wet = (x) => x === 'pluie' || x === 'orage' || x === 'neige'; this.sky = o.sky;
      if (wet(o.sky) && was !== null) say('ciel', 47, 12, [o.sky]); else if (wet(was) && o.sky === 'soleil') say('ciel', 32, 12, ['eclaircie']);
    }
    if ((o.wind || 0) > 9 && this.clock - this.windAt > 600) { this.windAt = this.clock; say('vent', 33, 12, ['vent']); }
  }

  _finish(o, S, first, say) {
    const done = new Set(o.riders.filter((r) => r.kind !== 'ghost' && r.fin).map((r) => r.id));
    if (this.fin && !first) {
      const mine = done.has(o.me) && !this.fin.has(o.me);
      if (S.field < 2) { if (mine) say('fin', 100, 20, ['seul.fin']); } else {
        const rest = o.riders.filter((r) => r.kind !== 'ghost' && !done.has(r.id)), close = rest.some((r) => (o.end - r.s) / Math.max(3, r.v || 0) < 3) || done.size > 1;
        const win = this._name(o, o.riders.find((r) => r.fin && r.pl === 1 && r.kind !== 'ghost'));
        if (!this.fin.size && done.size) this.close = close;      // au sprint, le nom vient quand le deuxième a passé la ligne (_after)
        if (!this.fin.size && done.size) say('arrivee', 100, 20, [close ? 'arrivee.sprint' : win ? 'coureur.victoire|' + win : 'arrivee.seul', mine ? 'joueur.1' : 'arrivee.avis']);
        else if (mine) { const n = done.size; say('joueur', 98, 20, [n <= 3 ? 'joueur.' + n : n <= 10 && S.field > 15 ? 'joueur.10' : 'joueur.fin']); }
      }
      if (S.field > 1) this._after(o, done, say);
    } else if (done.size) this.after = 3;        // course reprise après l'arrivée : déjà raconté
    this.fin = done;
  }

  /* une fois le vainqueur connu : la photo, l'écart, sa roue arrière, la joie ou la déception des deux suivants ; une phrase au plus de chaque, pour les trois premiers */
  _after(o, done, say) {
    const at = (n) => o.riders.find((r) => r.kind !== 'ghost' && r.fin && r.pl === n), a = at(1), b = at(2), c = at(3), was = this.after;
    if (!a) return;
    if (was < 1 && done.size) { this.after = 1; if (o.roue) say('fete', 90, 25, ['arrivee.roue']); }
    if (was < 2 && b) {
      this.after = 2; const gap = b.ft - a.ft, photo = gap >= 0 && gap < 0.06, win = this.close && this._name(o, a);
      if (win && !photo) say('nom', 91, 20, ['coureur.victoire|' + win]);
      if (photo) say('photo', 92, 20, ['arrivee.photo', win ? 'coureur.victoire|' + win : null]); else if (gap >= 1.5) say('marge', 88, 20, [near('arrivee.ecart', gap < 13.5 ? Math.round(gap) : gap)]);
    }
    if (was < 3 && c) { this.after = 3; if (b.ally || c.ally) say('podium', 89, 30, ['arrivee.equipe']); else if (b.id !== o.me) say('podium', 86, 25, ['arrivee.decu']); }
  }
}

/**
 * Ce qui se dit pendant le film de l'arrivée, à chaque changement de plan : clé de SCENES ou null. shot : 'line' | 'photo' | 'face' ; slow : au ralenti ;
 * first : le film commence ; alone : le vainqueur est seul à l'image ; roue : il fête sur la roue arrière.
 */
export function filmKey({ shot, slow, first, alone, roue }) {
  if (first) return 'film.debut';
  if (shot === 'photo') return 'film.photo';
  if (shot === 'face') return roue ? 'film.roue' : 'film.geste';
  return slow ? 'film.ralenti' : alone ? 'film.seul' : 'film.lance';
}

/** Phrases d'ambiance possibles. place : {village (0–1), crowd (0–1), beast (espèce proche), legend (créature qui vient de crier), quiet (clés déjà choisies : la piste)}. */
export function quietKeys(sit, place) {
  const k = [];
  if (place.beast && SCENES['animaux.' + place.beast]) k.push('animaux.' + place.beast);
  if (place.crowd > 0.45) k.push('calme.public');
  if (sit.big && place.village > 0.5) k.push('calme.village');
  if (sit.field > 1 && sit.grade > 0.045) k.push('calme.montee');
  if (sit.field > 1 && sit.grade < -0.045) k.push('calme.descente');
  if (sit.here && SCENES['recit|' + sit.here]) k.unshift('recit|' + sit.here);
  if (sit.field > 1 && WET[sit.sky]) k.push('calme.pluie');
  if (sit.field > 1 && sit.wind > 7) k.push('calme.vent');
  if (sit.field > 1 && sit.part > 0 && sit.part < 0.12) k.push('calme.debut');
  if (sit.big && sit.part > 0.75 && sit.left > 2000 && sit.left < 25000) k.push('calme.fin');
  if (sit.big && sit.front && sit.left > 3000) k.push(sit.chase ? 'calme.poursuivants' : null, sit.gap < 60 ? 'calme.chasse' : null);
  if (sit.big && sit.left > 3000) k.push(!sit.front ? 'calme.peloton' : sit.duel === 1 ? 'calme.seul' : 'calme.echappee');
  if (sit.field > 1 && Math.abs(sit.grade) < 0.008) k.push('calme.plat');
  if (sit.field > 1) k.push('calme.route', 'calme.savoir');
  return k.filter(Boolean);
}

/** La cabine : file des événements, tour de parole, phrases déjà dites. */
export class Booth {
  constructor(rnd = Math.random) { this.rnd = rnd; this.race = ''; this.list = []; this.said = new Map(); this.last = null; this.prio = 0; this.wait = 12; this.over = false; this.tale = null; this.taleAt = -1e9; this.tales = new Set(); }

  push(events, now) {
    for (const e of events) { this.list = this.list.filter((x) => x.type !== e.type); this.list.push(Object.assign({ at: now }, e)); }
  }

  /** Phrases dites, de la plus ancienne à la plus récente ; remember : les reprendre d'une course précédente, elles reviendront en dernier. */
  heard() { return [...this.said].sort((a, b) => a[1] - b[1]).map((x) => x[0]); }
  remember(ids) { ids.forEach((id, i) => { if (!this.said.has(id)) this.said.set(id, i - ids.length - 1e6); }); }

  /** Un échange de la clé, celui qui a été dit il y a le plus longtemps ; fresh : seulement s'il n'a pas été dit depuis longtemps. */
  _pick(key, now, fresh) {
    const [k, voice] = key.split('@'), all = scenesFor(k, this.race), mine = voice ? all.filter((ex) => ex[0].voice === voice) : all;
    const L = (mine.length ? mine : all).map((ex) => ({ ex, t: this.said.has(ex[0].id) ? this.said.get(ex[0].id) : -1e9, r: this.rnd() })).filter((x) => !fresh || now - x.t > REPEAT);
    L.sort((a, b) => a.t - b.t || a.r - b.r);
    return L.length ? L[0].ex : null;
  }

  /** Une clé, ou une liste de clés au choix : l'échange le moins récemment entendu. */
  _any(k, now) {
    if (!Array.isArray(k)) return this._pick(k, now);
    const L = k.map((q) => this._pick(q, now)).filter(Boolean).map((ex) => ({ ex, t: this.said.has(ex[0].id) ? this.said.get(ex[0].id) : -1e9, r: this.rnd() })).sort((a, b) => a.t - b.t || a.r - b.r);
    return L.length ? L[0].ex : null;
  }

  _scene(keys, prio, now, long) {
    const lines = [];
    // deux répliques de suite de la même voix : on garde la première (personne ne se répond à lui-même) ; une description, elle, va jusqu'au bout
    for (const k of keys) { const ex = this._any(k, now); if (ex && (long || !(lines.length && lines[lines.length - 1].voice === ex[0].voice && ex[0].voice !== 'meneur'))) lines.push(...ex); }
    for (const l of lines) this.said.set(l.id, now);
    this.prio = long ? Math.min(prio, 20) : prio; this.last = now; this.wait = 16 + 22 * this.rnd();
    return lines.length ? { lines, prio } : null;
  }

  /** L'histoire d'un des coureurs de tête, une fois par course ; d'abord celle que l'on n'a jamais entendue, et son palmarès dans l'épreuve du jour. */
  _portrait(now, names) {
    const name = names.find((n) => this._pick('coureur|' + n, now, true)); if (!name) return null;
    const t = (ex) => { const l = ex.at(-1).id; return this.said.has(l) ? this.said.get(l) : -1e9; }, ex = scenesFor('coureur|' + name, this.race).sort((a, b) => t(a) - t(b) || (b.races ? 1 : 0) - (a.races ? 1 : 0))[0];
    for (const l of ex) this.said.set(l.id, now);
    this.prio = 10; this.last = now; this.wait = 16 + 22 * this.rnd();
    return { lines: ex, prio: 10, cut: false };
  }

  /** Le savant raconte le lieu où l'on passe : course calme, loin de l'arrivée, et le temps de finir avant d'en sortir ; jamais deux fois la même histoire dans une course. */
  _tale(now, sit, spots) {
    if (sit.ending || sit.top || !(sit.calm > AFTERMATH) || now - this.last < 6 || now - this.taleAt < TALES) return null;
    const L = [];
    for (const p of spots) {
      if (sit.lead > p.s1 || sit.lead + 90 * sit.pace < p.s0) continue;
      for (const ex of scenesFor(p.key, this.race)) {
        if (this.tales.has(ex[0].id)) continue;
        const dur = 2 + ex.reduce((a, l) => a + l.text.length, 0) / 14, t = this.said.has(ex[0].id) ? this.said.get(ex[0].id) : -1e9;
        if (sit.lead + dur * sit.pace <= p.s1) L.push({ p, ex, t, on: sit.lead >= p.s0 });
      }
    }
    // jamais entendue d'abord, puis le lieu avant la région (qui attend si un lieu arrive), puis celui que l'on quitte le plus tôt
    L.sort((a, b) => a.t - b.t || a.p.region - b.p.region || a.p.s1 - b.p.s1 || this.rnd() - 0.5);
    if (!L.length || !L[0].on) return null;
    const { p, ex } = L[0], x = this.rnd(), lead = !p.grave && x < 0.14 ? this._pick('savant.lance', now, true) : null, tail = !p.grave && x > 0.86 ? this._pick('savant.apres', now, true) : null;
    const lines = [...(lead || []), ...ex, ...(tail || [])];
    for (const l of lines) this.said.set(l.id, now);
    this.tales.add(ex[0].id); this.tale = ex.map((l) => l.id); this.taleAt = this.last = now; this.prio = 15; this.wait = 16 + 22 * this.rnd();
    return { lines, prio: 15, cut: false };
  }

  /** À dire maintenant : {lines, prio, cut (couper la parole)} ou null. speaking : quelqu'un parle. */
  next(now, speaking, sit, place) {
    this.race = sit.race || '';
    if (speaking || this.last === null) this.last = now;
    if (this.tale) { if (speaking) this.taleAt = now; else this.tale = null; }
    this.list = this.list.filter((e) => now - e.at <= e.ttl && (!e.ok || e.ok(sit)));
    let best = null;
    for (const e of this.list) if (!best || e.prio > best.prio) best = e;
    if (best && (speaking ? (best.prio >= 90 && this.prio < 90) || (best.prio >= 60 && this.prio <= 20) : now - this.last >= (best.prio >= 60 ? 0 : 1.5))) {
      // le vainqueur est connu : plus rien de ce qui précède n'a d'intérêt, sauf les suites de l'arrivée (photo, écart, podium)
      this.list = this.list.filter((e) => e !== best && (best.prio < 98 || AFTER[e.type]));
      if (best.prio >= 98) this.over = true; else if (best.type === 'depart') this.over = false;
      if (best.type === 'depart') this.tales.clear();
      if (this.tale) { for (const id of this.tale) { this.said.delete(id); this.tales.delete(id); } this.tale = null; }       // histoire coupée : il pourra la reprendre
      const sc = this._scene(best.keys, best.prio, now, best.long);
      return sc && Object.assign(sc, { cut: speaking });
    }
    if (speaking || best || !sit.run || this.over) return null;
    if (place.legend && now - this.last > 1 && SCENES['legende.' + place.legend] && this._pick('legende.' + place.legend, now, true)) return this._scene(['legende.' + place.legend], 20, now);
    const tale = place.spots && this._tale(now, sit, place.spots); if (tale) return tale;
    if (now - this.last < this.wait) return null;
    if (!place.quiet && sit.portraits && sit.portraits.length && this.rnd() < 0.45) { const p = this._portrait(now, sit.portraits); if (p) return p; }
    const keys = (place.quiet || quietKeys(sit, place)).filter((k) => this._pick(k, now, true));
    if (!keys.length) { this.last = now; return null; }
    // ce qu'on a sous les yeux d'abord ; et plutôt un sujet où il reste des choses jamais dites
    const L = keys.map((k, i) => { const ex = this._pick(k, now, true); return { ex, w: (this.said.has(ex[0].id) ? 0.25 : 1) * scenesFor(k, this.race).length ** 0.5 / (1 + 0.35 * i) }; });
    let x = this.rnd() * L.reduce((a, b) => a + b.w, 0), n = 0;
    while (n < L.length - 1 && (x -= L[n].w) > 0) n++;
    const ex = L[n].ex;
    for (const l of ex) this.said.set(l.id, now);
    this.prio = 10; this.last = now; this.wait = 16 + 22 * this.rnd();
    return { lines: ex, prio: 10, cut: false };
  }
}
