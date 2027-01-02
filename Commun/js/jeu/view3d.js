/* author : Hugo Joudrier-Faure */
/* PaceYourRide — vue 3D du jeu : le monde de VirtualRide3DRealiste/monde/ (animé ou réaliste, qualité selon l'appareil) par-dessus la carte de l'écran de
 * course VirtualRide3DRealiste/course.html (body[data-display="3d"]).
 *
 * La simulation reste ici (physiologie, météo, aspiration, coureurs virtuels, joueurs en direct) ; la vue ne fait que montrer la course. Elle est ouverte
 * dans un cadre, ou dans une fenêtre à part (bouton ⧉ : second écran, devant le home-trainer). Les deux échangent des messages (postMessage, champ pyr3d: 1) :
 *   - la vue annonce qu'elle est prête (hello) : on lui envoie le parcours (course) ; elle construit le paysage autour ;
 *   - trente fois par seconde environ, la position de chacun (frame) : joueur, coureurs virtuels, fantômes, autres joueurs en
 *     direct (avatars, home-trainers, cyclistes sur la vraie route), avec la météo lue à la position et à l'heure du joueur ;
 *   - l'équipement du joueur (me.gear dans le parcours, puis gear quand il change : achat au magasin) : son vélo, ses roues et sa
 *     position, les mêmes que dans la vitrine 3D du magasin (gear-art.js, gear3d) ;
 *   - la vue renvoie les touches pressées quand elle a le focus (key), elles pilotent le jeu comme d'habitude.
 * La graine du paysage vient de l'empreinte du parcours : tous les joueurs d'une course en direct ont le même monde.
 * Côté vue, le protocole est dans VirtualRide3DRealiste/monde/js/bridge.js. Une autre adresse peut être enregistrée par
 * localStorage.setItem('pyr.view3d.realiste', 'https://…/index.html'). */
(function (PYR) {
  'use strict';

  // le module se charge aussi dans Node (tests des messages) : le DOM et l'état ne servent qu'à l'affichage
  const U = PYR.util, D = PYR.dom || {};
  const h = (...a) => D.h(...a), $ = (q) => D.$(q);
  const st = () => PYR.store.state;
  const V = 1;
  // la vue 3D, depuis la racine du site (PYR.root, posé par js/boot.js), et la clé du stockage local qui peut la remplacer
  const VIEW = { url: 'VirtualRide3DRealiste/monde/index.html', key: 'pyr.view3d.realiste' };
  const ME_COLOR = '#eb6834';

  let frameEl = null;      // cadre par-dessus la carte
  let win = null;          // fenêtre à part
  let stage = false;       // la page de jeu est affichée
  let courseRef = null, courseMsg = null; // dernier parcours envoyé (et l'objet de simulation dont il vient)
  let last = null;         // dernière image, renvoyée à une vue qui vient de s'ouvrir
  let gearKey = null;      // équipement du joueur déjà envoyé
  // le son est allumé d'office ; seul le choix de le couper est retenu, sur cet appareil
  const SOUND_KEY = 'pyr.view3d.muet';
  let sound = readSound();
  let winPlays = false;     // le son sort de la fenêtre à part : le cadre se tait, sinon tout s'entendrait en double
  const status = new Map(); // fenêtre → dernier état annoncé ('building', 'ready', 'error')
  let cam = null;           // les caméras de la vue de la page, celle qu'elle montre, l'angle verrouillé ou non (cam-menu.js)
  let world = {};           // ce que la vue dit d'elle : la carte graphique se mesure (bench), le paysage est réel (real)
  let loading = false;      // la vue de la page se recharge : ce que disait l'ancienne ne compte plus
  let vrOk = false;         // la vue de la page a un casque de réalité virtuelle (WebXR)

  function readSound() { try { return localStorage.getItem(SOUND_KEY) !== '1'; } catch (e) { return true; } }
  function saveSound() { try { if (sound) localStorage.removeItem(SOUND_KEY); else localStorage.setItem(SOUND_KEY, '1'); } catch (e) { /* stockage indisponible */ } }
  const sendSound = (w) => post(w, { type: 'cmd', cmd: 'sound', on: sound && !(winPlays && frameEl && w === frameEl.contentWindow) });

  /** Est-ce l'écran de course ? C'est la page qui le dit. */
  const on = () => typeof document !== 'undefined' && !!document.body && document.body.dataset.display === '3d';

  function baseUrl() {
    let u = null;
    try { u = localStorage.getItem(VIEW.key); } catch (e) { /* stockage indisponible */ }
    return u && /^(https?:|\.{0,2}\/|[\w.-]+\.html)/.test(u) ? u : (PYR.root || '') + VIEW.url;
  }
  /** hud : fenêtre à part, avec son compteur. vr=1 : partie au casque (le monde réaliste choisit alors son moteur léger, le seul qui en a un). */
  function urlOf(hud) {
    const b = baseUrl(), vr = !hud && PYR.partie && PYR.partie.known() && PYR.partie.read().vr;
    return b + (b.includes('?') ? '&' : '?') + 'pyr' + (hud ? '&hud=1' : '') + (vr ? '&vr=1' : '');
  }

  /** Fenêtres de vue ouvertes (cadre, fenêtre à part). */
  function targets() {
    const out = [];
    if (frameEl && frameEl.contentWindow) out.push(frameEl.contentWindow);
    if (win && !win.closed) out.push(win); else win = null;
    return out;
  }

  function post(w, msg) {
    try { w.postMessage(Object.assign({ pyr3d: V }, msg), '*'); } catch (e) { /* fenêtre fermée */ }
  }
  function broadcast(msg) { for (const w of targets()) post(w, msg); }

  /* ---------- parcours ---------- */

  /** Empreinte d'un parcours de simulation (points, longueur) : la vue ne se reconstruit que si elle change. */
  function courseKey(c) {
    let x = 2166136261;
    const mix = (v) => { x ^= Math.round(v * 1e5) | 0; x = Math.imul(x, 16777619) >>> 0; };
    mix(c.n); mix(c.length);
    const k = Math.max(1, Math.floor(c.lat.length / 400));
    for (let i = 0; i < c.lat.length; i += k) { mix(c.lat[i]); mix(c.lng[i]); mix(c.ele[i] / 100); }
    return (x >>> 0).toString(36) + '-' + Math.round(c.length);
  }

  /**
   * Aspect d'une portion de revêtement dans la vue : les revêtements de physics.SURFACES, et pour un coefficient personnalisé, le
   * revêtement dont le roulement s'en approche (lisse, dégradé, gravier, terre, herbe).
   */
  function surfaceKind(run) {
    if (run.surface !== 'custom') return run.surface;
    const f = Number(run.factor) || 1;
    return f < 0.95 ? 'smooth' : f < 1.2 ? 'asphalt' : f < 1.7 ? 'rough' : f < 2.6 ? 'gravel_hard' : f < 4.5 ? 'dirt' : 'grass';
  }

  /** Portions de revêtement pour la vue : [{s, end, kind, w (largeur, m)}] (course.surfaceRuns). */
  function surfacesOf(course) {
    const runs = PYR.course && PYR.course.surfaceRuns ? PYR.course.surfaceRuns(course) : [];
    return runs.map((r) => ({ s: Math.round(r.s * 10) / 10, end: Math.round(r.end * 10) / 10, kind: surfaceKind(r), w: Math.round(r.width * 100) / 100 }));
  }

  /**
   * Message « course » pour la vue : points du parcours (degrés arrondis au millionième, altitude au décimètre), points de passage,
   * zones de ravitaillement, joueur. La graine du paysage est tirée de l'empreinte : même parcours, même monde pour tous.
   */
  const dayOfYear = (w, t) => {
    const d = new Date((w.start + w.off + (t || 0)) * 1000);
    return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1;
  };

  /**
   * Paysage d'un jour de l'année (B3D.ambiances) : printemps, été ou automne, six mois plus tard dans l'hémisphère sud, l'été près des
   * tropiques. Jamais l'hiver enneigé : les courses sur route de février se courent sur des routes sans neige.
   */
  function ambianceOf(doy, lat) {
    const d = lat < 0 ? (doy + 182) % 365 : doy;
    return Math.abs(lat) < 30 || (d >= 152 && d < 262) ? 'ete' : d >= 262 && d < 335 ? 'automne' : 'printemps';
  }

  function courseMessage(course, cps, feed, me) {
    const n = Math.min(course.lat.length, course.lng.length, course.ele.length);
    const lat = new Array(n), lng = new Array(n), ele = new Array(n);
    for (let i = 0; i < n; i++) {
      lat[i] = Math.round(course.lat[i] * 1e6) / 1e6;
      lng[i] = Math.round(course.lng[i] * 1e6) / 1e6;
      ele[i] = Math.round(course.ele[i] * 10) / 10;
    }
    // la graine vient du tracé seul : changer une portion ou un point de passage redessine la route, pas le paysage
    const geo = courseKey(course);
    let seed = 0;
    for (let i = 0; i < geo.length; i++) seed = (Math.imul(seed, 31) + geo.charCodeAt(i)) >>> 0;
    const msg = {
      type: 'course', seed: seed % 1000000, name: (PYR.store && st().route && st().route.name) || trad('Parcours Wattlas'),
      lat, lng, ele, length: course.length,
      cps: (cps || []).map((c) => ({ type: c.type, s: c.s, start: c.start, cat: c.cat })),
      feed: (feed || []).map((z) => ({ s: z.s, end: z.end })),
      surfaces: surfacesOf(course), roadW: course.roadWidth,
      me: { name: me.name, color: me.color || ME_COLOR }, cp: me.cp,
    };
    if (me.gear && typeof me.gear === 'object') msg.me.gear = me.gear; // vélo, roues, position, tenue (n'entre pas dans l'empreinte)
    // épreuve World Tour avec sa météo : le paysage est celui de la saison où elle s'est courue (sinon il est tiré de la graine)
    const w = course.weather, wt = PYR.worldTour;
    if (w && Number.isFinite(w.start) && Number.isFinite(w.off) && wt && wt.onRaceDay()) { msg.doy = dayOfYear(w); msg.amb = ambianceOf(msg.doy, lat[0]); }
    const race = wt && wt.raceId();
    if (race) { msg.epreuve = race; if (wt.stageId) msg.paysage = wt.stageId(); }           // ses couleurs (VirtualRide3DRealiste/monde/js/tons.js) et son paysage réel, s'il a été relevé (js/world.js)
    // empreinte complète (la vue ne se reconstruit que si elle change) : tracé, revêtements, points de passage, ravitaillements
    let x = 2166136261;
    const extra = JSON.stringify([msg.surfaces, msg.roadW, msg.cps, msg.feed]);
    for (let i = 0; i < extra.length; i++) { x ^= extra.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; }
    msg.key = geo + '.' + (x >>> 0).toString(36) + (msg.amb ? '.' + msg.doy : '');
    return msg;
  }

  /* ---------- météo à la position et à l'heure du joueur ---------- */

  /**
   * Conditions envoyées à la vue : {hour (heure locale, avec une météo datée), doy (jour de l'année, idem), T, rain (mm/h), ws (m/s à 10 m),
   * wd (° d'où vient le vent), gust, rh, wet}. Sans météo, le vent saisi à la main (portions) et la température de la page Pacing optimal.
   */
  function envAt(course, s, t) {
    const w = course.weather;
    if (w && PYR.weather) {
      const o = PYR.weather.at(w, s, (Number(w.start) || 0) + t);
      const env = { T: o.T, rain: o.rain, ws: o.ws, wd: o.wd, gust: o.gust, rh: o.rh, wet: o.wet };
      if (Number.isFinite(w.start) && Number.isFinite(w.off)) {
        env.hour = ((((w.start + w.off + t) / 3600) % 24) + 24) % 24;
        // jour de l'année (1–366, heure locale du parcours) : la course du soleil et la saison de la vue réaliste
        env.doy = dayOfYear(w, t);
      }
      return env;
    }
    const env = { T: course.temperature };
    const i = U.clamp(Math.floor(s / course.step), 0, course.n - 1);
    if (course.hasWind && course.wMean && course.wMean[i] > 0) { env.ws = course.wMean[i] / ((PYR.weather && PYR.weather.WIND_K) || 0.7); env.wd = course.windDir[i]; }
    return env;
  }

  /* ---------- images ---------- */

  /**
   * Image de la course pour la vue. o : {course, cps, feed, t (temps du joueur), rt (horloge de la course), k (secondes de course par seconde réelle), run,
   * me : {id, name, color, kind, s, y, v, P, w, dr, st, fin, cp, hr, e, own, h, b, c, fl, free}, others : [{id, name, color, kind, sex, s, y, v, P, st, fin, own, e, w, h, b, c, fl, free}]}. own : coureur de ton équipe ; e : aérobie
   * (glycogène, 0 à 1) ; w : anaérobie (W′, 0 à 1) ; hr : FC (bpm).
   * Fonction pure (testée) : rien n'est envoyé.
   */
  function frameMessage(o) {
    const r2 = (x) => Math.round(x * 100) / 100;
    const rider = (x) => {
      const e = { id: String(x.id), name: String(x.name || trad('Cycliste')), color: x.color || '#6f6d66', kind: x.kind || 'bot', s: r2(Number(x.s) || 0), v: r2(Number(x.v) || 0) };
      if (x.bc) e.bc = String(x.bc);      // peinture du cadre du joueur
      if (x.kit) e.kit = String(x.kit);   // maillot d'équipe qu'il a choisi (engine/maillots.js)
      if (Number.isFinite(x.y)) e.y = r2(x.y);
      // physique des virages : cap par rapport à la route et inclinaison (rad, > 0 à droite), chute (côté), hors de la chaussée
      if (Number.isFinite(x.h)) e.h = Math.round(x.h * 1000) / 1000;
      if (Number.isFinite(x.b)) e.b = Math.round(x.b * 1000) / 1000;
      if (Number.isFinite(x.c)) e.c = Math.round(x.c * 1e5) / 1e5;       // courbure de la route du calcul : la route dessinée est lissée (attitude.js, leanOn)
      if (x.fl) e.fl = x.fl > 0 ? 1 : -1;
      if (x.free) e.free = 1;
      if (Number.isFinite(x.P)) e.P = Math.round(x.P);
      if (Number.isFinite(x.w)) e.w = r2(x.w);
      if (Number.isFinite(x.dr)) e.dr = r2(x.dr);
      if (x.sex) e.sex = x.sex === 'f' ? 'f' : 'm';
      if (x.po) e.po = String(x.po);        // position en course (posture.js) ; sans elle, la vue la déduit de l'allure
      if (x.st) e.st = true;
      if (x.fin) e.fin = true;
      if (x.fin && Number.isFinite(x.ft)) e.ft = Math.round(x.ft * 1000) / 1000;      // heure de passage sur la ligne : le film de l'arrivée la respecte
      if (x.pl > 0) e.pl = x.pl;            // place des trois premiers : ils célèbrent (monde/js/celebrations.js)
      if (x.pl > 1 && x.al) e.al = 1;       // … ou, le 2ᵉ et le 3ᵉ, sont déçus si le gagnant n'est pas de leur équipe
      if (x.own) e.own = 1;
      if (Number.isFinite(x.e)) e.e = r2(x.e);
      if (Number.isFinite(x.hr)) e.hr = Math.round(x.hr);
      return e;
    };
    const riders = [rider(o.me)].concat((o.others || []).map(rider));
    const msg = { type: 'frame', t: r2(o.t || 0), k: o.k || 1, run: !!o.run, me: String(o.me.id), riders, env: o.course ? envAt(o.course, o.me.s || 0, o.t || 0) : {} };
    if (Number.isInteger(o.cel)) msg.cel = o.cel;
    if (o.note) msg.note = o.note;
    if (o.coach) msg.coach = o.coach;        // une séance d'entraînement : ses voix remplacent les commentateurs (coach-voix.js)
    if (Number.isFinite(o.rt)) msg.rt = Math.round(o.rt * 1000) / 1000;      // horloge de la course : t s'arrête avec le joueur
    return msg;
  }

  /**
   * Appelée à chaque image du mode jeu (tab-game.js, render). Envoie le parcours s'il a changé, puis l'image.
   */
  function publish(o) {
    if (!targets().length) { last = o; return; }
    if (o.course !== courseRef) {
      courseRef = o.course;
      const msg = courseMessage(o.course, o.cps, o.feed, o.me);
      if (!courseMsg || msg.key !== courseMsg.key) { courseMsg = msg; gearKey = JSON.stringify(o.me.gear || null); broadcast(courseMsg); }
    }
    // nouvel équipement (magasin) : la vue change le vélo du joueur sans reconstruire le paysage
    const gk = JSON.stringify(o.me.gear || null);
    if (gk !== gearKey) { gearKey = gk; if (o.me.gear) broadcast({ type: 'gear', gear: o.me.gear }); }
    last = o;
    broadcast(frameMessage(o));
  }

  /* ---------- messages de la vue ---------- */

  function onMessage(e) {
    const m = e.data;
    if (!m || m.pyr3d !== V || typeof m.type !== 'string') return;
    const src = targets().find((w) => w === e.source);
    if (!src) return;
    if (m.type === 'hello') {
      // une vue qui s'ouvre (ou se recharge) : le parcours, puis la dernière image
      if (frameEl && src === frameEl.contentWindow) { loading = false; status.delete(src); }
      if (last && last.course) {
        courseRef = last.course;
        courseMsg = courseMessage(last.course, last.cps, last.feed, last.me);
        gearKey = JSON.stringify(last.me.gear || null);
        post(src, courseMsg);
        post(src, frameMessage(last));
      }
      sendSound(src);
    } else if (m.type === 'status') {
      if (loading && frameEl && src === frameEl.contentWindow) return;
      status.set(src, String(m.state || ''));
      if (frameEl && src === frameEl.contentWindow) { vrOk = !!m.vr; world = { bench: !!m.bench, real: !!m.real }; cam = PYR.camMenu ? PYR.camMenu.read(m) : null; if (PYR.hud3d && PYR.hud3d.cam) PYR.hud3d.cam(); }
      if (m.state === 'error' && film) film.message({ on: false });
      if (m.state === 'error' && m.text) D.toast(trad`Vue 3D : ${String(m.text).slice(0, 160)}`, 'error');
      if (src === win && !!m.playing !== winPlays) { winPlays = !!m.playing; if (frameEl) sendSound(frameEl.contentWindow); }
      render();
    } else if (m.type === 'toast') {
      // message de la vue (caméra, secteur, arrivée) : dans la colonne des messages du jeu, sur le côté
      if (typeof m.text === 'string') D.toast(m.sub ? `${m.text.slice(0, 120)} · ${String(m.sub).slice(0, 160)}` : m.text.slice(0, 120), null, U.clamp(Number(m.ms) || 2000, 800, 8000));
    } else if (m.type === 'film') {
      if (frameEl && src === frameEl.contentWindow && film) film.message(m);
    } else if (m.type === 'settings') {
      if (!m.open && PYR.hud3d) PYR.hud3d.benchDone();      // la mesure de la carte graphique est lue : retour au menu
    } else if (m.type === 'key') {
      // touches pressées dans la vue : elles pilotent le jeu comme si la page avait le focus
      if (!PYR.tabGame || typeof m.key !== 'string' || m.key.length > 20) return;
      PYR.tabGame.onKey({
        key: m.key, code: String(m.code || ''), shiftKey: !!m.shift, ctrlKey: !!m.ctrl, altKey: !!m.alt, metaKey: !!m.meta,
        target: document.body, preventDefault() {},
      });
    } else if (m.type === 'keyup') {
      // touche relâchée dans la vue (trajectoire manuelle : ← → et F se tiennent enfoncées)
      if (PYR.steerInput && typeof m.key === 'string' && m.key.length <= 20) PYR.steerInput.key(m.key, String(m.code || ''), false);
    } else if (m.type === 'pad') {
      // manette (la vue a le focus) ou contrôleurs VR, dans la disposition standard
      if (PYR.steerInput) PYR.steerInput.padState(m);
    } else if (m.type === 'touch') {
      // un toucher dans la vue : le geste vaut aussi pour la page (plein écran sur téléphone)
      if (PYR.hud3d && PYR.hud3d.gesture) PYR.hud3d.gesture();
    } else if (m.type === 'vr') {
      // casque mis ou retiré : la course continue même si le navigateur suspend les images de la page
      if (PYR.tabGame && PYR.tabGame.setVrLoop) PYR.tabGame.setVrLoop(!!m.on);
      if (PYR.steerInput) PYR.steerInput.vrOn = !!m.on;
    }
  }

  /* ---------- cadre, fenêtre, boutons ---------- */

  function ensureFrame() {
    if (frameEl) return frameEl;
    frameEl = h('iframe', {
      class: 'v3d-frame', title: trad('Vue 3D de la course'), src: urlOf(false), hidden: true,
      allow: 'autoplay; fullscreen; xr-spatial-tracking; gamepad',
    });
    $('.map-wrap').append(frameEl);
    return frameEl;
  }

  function render() {
    const visible = on() && stage;
    if (visible) ensureFrame();
    if (frameEl) frameEl.hidden = !visible;
    const wrap = $('.map-wrap');
    if (wrap) wrap.classList.toggle('v3d-on', visible);
  }

  /** Fenêtre à part (second écran) : la vue avec son propre compteur. Dès que le son en sort, le cadre se tait ; il reprend quand on la ferme. */
  function openWindow() {
    if (win && !win.closed) { win.focus(); return; }
    win = window.open(urlOf(true), 'pyr3d', 'popup=yes,width=1280,height=720');
    if (!win) { D.toast(trad('La fenêtre de la vue 3D a été bloquée par le navigateur : autorise les fenêtres surgissantes pour cette page.'), 'error'); return; }
    const watch = setInterval(() => { if (!win || win.closed) { clearInterval(watch); win = null; winPlays = false; if (frameEl) sendSound(frameEl.contentWindow); render(); } }, 1000);
    render();
  }

  /** Le film de l'arrivée (film.js), dans toutes les vues ouvertes ; c'est celle de la page qui dit quand il finit. */
  const film = PYR.arrivalFilm ? PYR.arrivalFilm((on) => command('film', { on })) : null;

  function command(cmd, extra) { broadcast(Object.assign({ type: 'cmd', cmd }, extra || {})); }

  /** Son de la vue 3D (vent, roues, public, commentateurs…) : coupé ou remis, depuis le menu du HUD. Le choix est retenu. */
  function toggleSound() {
    sound = !sound;
    saveSound();
    targets().forEach(sendSound);
  }

  /** Un geste sur la page (bouton du HUD, touche) : la vue en profite pour ouvrir le son, que le navigateur retient jusque-là. */
  function wakeSound() {
    if (!sound || winPlays || !frameEl) return;
    try { const A = frameEl.contentWindow.VR3R; if (A && A.driver && A.driver.wakeSound) A.driver.wakeSound(); } catch (e) { /* vue d'un autre site : elle attend un geste chez elle */ }
  }

  /** La page de jeu s'affiche (vrai) ou se ferme : le cadre ne se montre que sur elle. */
  function setStage(v) {
    stage = !!v;
    render();
    if (stage && on() && last) publish(last);
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('message', onMessage);
    for (const t of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(t, wakeSound, true);
  }

  /** La vue 3D de la page est-elle construite et prête ('ready') ? Faux tant qu'elle se construit ; vrai aussi si elle a échoué (rien à attendre). */
  function isReady() {
    if (!on() || !frameEl || !frameEl.contentWindow) return true;
    const s = loading ? '' : status.get(frameEl.contentWindow);
    return s === 'ready' || s === 'error';
  }

  /** Recharge le monde : le style, la qualité et le moteur du casque sont lus au chargement. La course, elle, ne bouge pas : la vue redemande le parcours en arrivant. */
  function reload() {
    vrOk = false; world = {};
    if (frameEl) { loading = true; status.delete(frameEl.contentWindow); frameEl.contentWindow.location.replace(urlOf(false)); }
    if (win && !win.closed) { status.delete(win); win.location.replace(urlOf(true)); }
  }

  /** La vue 3D couvre-t-elle toute la carte ? Ce qui est dessous n'a alors pas à être redessiné. */
  const covers = () => !!frameEl && !frameEl.hidden;

  /** Casque de réalité virtuelle : la vue de la page en a-t-elle un (WebXR), et l'y faire passer (« Pause et réglages », Affichage). */
  const vrSupported = () => vrOk && on() && stage;
  function enterVR() { if (frameEl && frameEl.contentWindow) post(frameEl.contentWindow, { type: 'cmd', cmd: 'vr' }); }

  PYR.view3d = { isReady, reload, covers, vrSupported, enterVR, V, urlOf, courseKey, courseMessage, ambianceOf, surfaceKind, surfacesOf, frameMessage, envAt, publish, toggleSound, setStage, openWindow, command, film, get cam() { return cam; }, get world() { return world; }, get sound() { return sound; }, get on() { return on(); } };
})(globalThis.PYR = globalThis.PYR || {});
