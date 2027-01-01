/* Virtual Ride 3D Réaliste — les commentateurs : lit la course (js/commentary-core.js), charge les répliques enregistrées (sons/voix/<id>.mp3) au
   moment de les dire et les joue l'une après l'autre sur le bus « voix » ; le reste du mixage s'efface pendant qu'ils parlent (speaking). */
import { RaceReader, Booth, filmKey } from './commentary-core.js';
import { fetchBuffer } from './audio-files.js';
import { FEMININE, SCENES, VOIX, recorded, ready, loadCulture, loadRiders, loadCoach } from './commentary-lines.js';
import { roadbook, spotsOn } from './commentary-course.js';
import { frameOf } from './commentary-places.js';
import { isWheelie } from './celebrations.js';

const HEARD = 'pyr.realiste.commentaires.dits', MEMORY = 1500;   // phrases déjà entendues, gardées d'une course à l'autre pour varier
const KEEP = 40;         // répliques gardées décodées
const STALE = 6;           // s : une phrase d'entraînement qui n'a pas pu être dite à temps est oubliée
const LATE = 8;          // s : au-delà, la phrase arrive après la bataille
const NEAR = 60;         // m : un troupeau dont on parle

export class Commentary {
  constructor(mx) {
    this.mx = mx; this.reader = new RaceReader(); this.booth = new Booth(); this.cache = new Map();
    this.out = mx.ctx.createGain(); this.out.gain.value = 1.15; this.out.connect(mx.bus.voix);
    this.playing = []; this.from = this.until = 0; this.loading = false; this.turn = 0; this.o = {}; this.place = {}; this.q = {}; this.legend = null; this.legendT = 0;
    this.texts = false; this.world = this.book = null; ready.then((ok) => { this.texts = ok; });
    this.mute = true; recorded().then((ok) => { this.mute = !ok; });   // une langue pas encore enregistrée : ils se taisent, sans rien demander au réseau
    try { this.booth.remember(JSON.parse(localStorage.getItem(HEARD) || '[]')); } catch (e) { /* stockage indisponible */ }
  }

  /** Une créature vient de crier, ou de faire son numéro (act : js/fauna-legends.js). */
  creature(kind, act) { this.legend = SCENES[`legende.${kind}.${act}`] ? `${kind}.${act}` : kind; this.legendT = this.mx.ctx.currentTime; }

  /** Une voix se fait entendre (le mixage s'efface) ; busy : elle parle ou elle arrive (on ne choisit rien d'autre). */
  get speaking() { const t = this.mx.ctx.currentTime; return t >= this.from && t < this.until; }
  get busy() { return this.loading || this.speaking; }

  /** Livre de route du monde affiché, lu une fois. */
  _book(W) {
    if (this.world === W) return this.book;
    this.world = W; this.book = null; this.place.spots = null; this.booth.tales.clear();
    const P = W.points || {}, pts = W.course && W.course.points;
    try { if (pts && pts.length > 1) this.book = roadbook({ pts, length: W.pyrLen, toS: (d) => W.toS(d), koms: P.koms, sectors: W.sectors }); if (pts && pts.length > 1) this._spots(W, pts); } catch (e) { console.warn('Parcours non décrit :', e); }
    return this.book;
  }

  /** Les lieux dont le savant peut parler sur ce parcours ; sans eux (hors ligne), il se tait. */
  async _spots(W, pts) {
    try { const L = await loadCulture(frameOf(pts)); if (this.world === W) this.place.spots = spotsOn({ pts, length: W.pyrLen, toS: (d) => W.toS(d) }, L); } catch (e) { console.warn('Lieux indisponibles :', e.message); }
  }

  _read(app, scape) {
    const W = app.world, D = app.driver, o = this.o, P = W.points || {}, F = D.fr, A = W.atmo;
    o.riders = D.list || D.riders || []; o.me = D.me ? D.me.id : null; o.women = o.riders.length > 0 && o.riders.every((r) => r.kind === 'ghost' || r.sex === 'f'); o.k = D.timeK === undefined ? 1 : D.timeK; o.run = o.k > 0; o.t = F ? Number(F.t) || 0 : D.t || 0;
    o.end = W.toS(W.pyrLen); o.s0 = W.toS(0); o.koms = P.koms; o.sprints = P.sprints; o.feeds = P.feeds; o.sectors = W.sectors; o.book = this._book(W); o.race = (W.opts && W.opts.epreuve) || ''; o.sky = A.state; o.wind = A.wind.length();
    let lead = o.s0; for (const r of o.riders) if (!r.fin && r.kind !== 'ghost' && r.s > lead) lead = r.s;
    if (!this.asked && o.riders.length > 1) { this.asked = true; loadRiders().then((m) => { this.known = m; }, (e) => console.warn('Coureurs indisponibles :', e.message)); }
    o.known = this.known || null;
    o.grade = W.path.sample(lead, this.q).grade;
    const p = this.place; p.village = scape.ctxt.village; p.crowd = scape.crowd.x; p.beast = scape.beast && scape.beast.d < NEAR ? scape.beast.kind : app.fauna && app.fauna.seen; o.roue = !!F && isWheelie(F.cel);
    p.legend = this.legend && this.mx.ctx.currentTime - this.legendT < 9 ? this.legend : null;
    return o;
  }

  update(dt, app, scape) {
    if (!this.texts) return;
    const now = this.mx.ctx.currentTime, o = this._read(app, scape), R = this.reader;
    this.booth.push(R.read(dt, o), now);
    if (!R.sit) return;
    const sc = this.booth.next(now, this.busy, R.sit, this.place);
    if (sc) this._tell(sc, o.women);
  }

  _tell(sc, women) { sc.women = women; this._say(sc); try { localStorage.setItem(HEARD, JSON.stringify(this.booth.heard().slice(-MEMORY))); } catch (e) { /* stockage indisponible */ } }

  /** Le film de l'arrivée (js/bridge.js) : une phrase par plan, dès que la précédente est finie ; un plan déjà passé n'est plus commenté. */
  film(D) {
    const F = D.film, now = this.mx.ctx.currentTime;
    if (!this.texts || !F.shot) return;
    const plan = F.shot + (F.slow ? '~' : '');
    if (this.reel !== F) { this.reel = F; this.booth.list = []; this.plan = null; this.told = 0; }
    if (this.plan !== plan) { this.plan = plan; this.planned = false; }
    if (this.planned || this.busy || now < this.until + 0.6) return;
    const key = filmKey({ shot: F.shot, slow: F.slow, first: !this.told, alone: (D.list || []).length < 2, roue: isWheelie(D.fr && D.fr.cel) });
    this.told++; this.planned = this.told > 1;                  // après l'annonce du film, le premier plan a encore sa phrase
    const sc = this.booth._scene([key], 90, now);
    if (sc) this._tell(sc, (D.list || []).length > 0 && D.list.every((r) => r.sex === 'f'));
  }

  /** Une séance d'entraînement (fr.coach, écrit par Commun/js/jeu/coach-voix.js) : ses deux voix parlent à la place des commentateurs. say : la case « Voix de l'entraînement ». */
  coach(c, say) {
    if (!this.coached) { this.stop(); this.coached = true; this.cue = null; loadCoach().catch((e) => console.warn('Voix de l\'entraînement indisponibles :', e.message)); }
    if (!say || !c || !(c.n > 0)) return;
    if (this.cue && this.cue.n === c.n && this.cue.done) return;
    if (!this.cue || this.cue.n !== c.n) this.cue = { n: c.n, done: false };
    if (c.a > STALE) { this.cue.done = true; return; }          // trop tard : le moment est passé
    if (this.loading || (this.speaking && !(c.prio >= 60))) return;
    const now = this.mx.ctx.currentTime, sc = this.booth._scene(c.keys, c.prio, now, true);
    if (!sc) return;                                            // phrases pas encore lues
    this.cue.done = true; this._tell(sc, false);
  }

  _load(id) {
    if (this.mute) return Promise.resolve(null);
    let b = this.cache.get(id);
    if (b) this.cache.delete(id); else b = fetchBuffer(this.mx.ctx, VOIX + id).catch(() => null);
    this.cache.set(id, b);
    if (this.cache.size > KEEP) this.cache.delete(this.cache.keys().next().value);
    return b;
  }

  /** sc : {lines, women (une course de femmes : la version au féminin des répliques qui en ont une)}. */
  async _say(sc) {
    const C = this.mx.ctx, turn = ++this.turn, asked = C.currentTime;
    this.loading = true;
    const bufs = await Promise.all(sc.lines.map((l) => this._load((sc.women && FEMININE.get(l.id) || l).id)));
    if (turn !== this.turn) return;
    this.loading = false;
    if (C.currentTime - asked > LATE || !bufs.some(Boolean)) return;
    // celui que l'on coupe parle jusqu'ici : pas de blanc pendant le chargement
    this._hush(0.12); this.from = C.currentTime;
    let t = C.currentTime + 0.05;
    for (const b of bufs) {
      if (!b) continue;
      const s = C.createBufferSource();
      s.buffer = b; s.connect(this.out); s.start(t); this.playing.push(s); s.onended = () => { this.playing = this.playing.filter((x) => x !== s); };
      t += b.duration + 0.12 + 0.25 * Math.random();
    }
    this.until = t;
  }

  _hush(sec) { const t = this.mx.ctx.currentTime; for (const s of this.playing) { try { s.stop(t + sec); } catch (e) { /* déjà fini */ } } this.playing = []; }

  /** Fait taire les commentateurs (case décochée, autre parcours). */
  stop() { this.turn++; this._hush(0.05); this.from = this.until = 0; this.loading = false; this.reader.reset(); this.booth.list = []; this.booth.over = false; }
}
