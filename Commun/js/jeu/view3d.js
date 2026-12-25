/* author : Hugo Joudrier-Faure */
/* PaceYourRide — vue 3D du jeu : le paysage cartoon de Bike3D (VirtualRide3D/univers/) à la place du fond de carte, sur l'écran de course
 * VirtualRide3D/course.html (body[data-display="3d"]) ; l'écran VirtualRide2D/course.html garde la carte, et peut ouvrir la vue dans une autre fenêtre.
 *
 * La simulation reste ici (physiologie, météo, aspiration, coureurs virtuels, joueurs en direct) ; Bike3D ne fait que montrer la
 * course. Il est ouvert dans un cadre par-dessus la carte de l'écran de course en 3D, ou dans une fenêtre à part
 * (bouton ⧉ : second écran, devant le home-trainer). Les deux échangent des messages (postMessage, champ pyr3d: 1) :
 *   - Bike3D annonce qu'il est prêt (hello) : on lui envoie le parcours (course) ; il construit le paysage autour ;
 *   - à chaque image du mode jeu, la position de chacun (frame) : joueur, coureurs virtuels, fantômes, autres joueurs en
 *     direct (avatars, home-trainers, cyclistes sur la vraie route), avec la météo lue à la position et à l'heure du joueur ;
 *   - l'équipement du joueur (me.gear dans le parcours, puis gear quand il change : achat au magasin) : son vélo, ses roues et sa
 *     position, les mêmes que dans la vitrine 3D du magasin (gear-art.js, gear3d) ;
 *   - Bike3D renvoie les touches pressées quand il a le focus (key), elles pilotent le jeu comme d'habitude.
 * La graine du paysage vient de l'empreinte du parcours : tous les joueurs d'une course en direct ont le même monde.
 * Le détail du protocole est en tête de js/bridge.js côté Bike3D. Deux vues parlent ce même protocole : l'univers cartoon de Bike3D
 * (VirtualRide3D/univers/index.html, application jeu3d) et le monde réaliste (VirtualRide3DRealiste/monde/index.html, application jeu3dr,
 * qualité selon l'appareil, du téléphone au PC). Une autre adresse peut être enregistrée par localStorage.setItem('pyr.view3d', 'https://…/index.html')
 * (univers cartoon) ou localStorage.setItem('pyr.view3d.realiste', …) (monde réaliste). */
(function (PYR) {
  'use strict';

  // le module se charge aussi dans Node (tests des messages) : le DOM et l'état ne servent qu'à l'affichage
  const U = PYR.util, D = PYR.dom || {};
  const h = (...a) => D.h(...a), $ = (q) => D.$(q);
  const st = () => PYR.store.state;
  const V = 1;
  // vue de chaque application, depuis la racine du site (PYR.root, posé par js/boot.js), et la clé du stockage local qui peut la remplacer
  const UNIVERSES = {
    jeu3d: { url: 'VirtualRide3D/univers/index.html', key: 'pyr.view3d', name: 'univers 3D' },
    jeu3dr: { url: 'VirtualRide3DRealiste/monde/index.html', key: 'pyr.view3d.realiste', name: 'monde 3D réaliste' },
  };
  /** La vue 3D de l'application en cours (l'univers cartoon par défaut : VirtualRide2D ouvre aussi celui-là dans une autre fenêtre). */
  const universe = () => UNIVERSES[PYR.appId] || UNIVERSES.jeu3d;
  const ME_COLOR = '#eb6834';

  let frameEl = null;      // cadre par-dessus la carte
  let win = null;          // fenêtre à part
  let stage = false;       // la page de jeu est affichée
  let courseRef = null, courseMsg = null; // dernier parcours envoyé (et l'objet de simulation dont il vient)
  let last = null;         // dernière image, renvoyée à une vue qui vient de s'ouvrir
  let gearKey = null;
  let skyKey = null;       // réglages du ciel déjà envoyés      // équipement du joueur déjà envoyé
  let sound = false;
  const btn = {};
  const status = new Map(); // fenêtre → dernier état annoncé ('building', 'ready', 'error')
  let vrOk = false;         // la vue de la page a un casque de réalité virtuelle (WebXR)

  /** L'écran de course montre-t-il la 3D ? C'est la page qui le dit (VirtualRide3D : oui, VirtualRide2D : la carte). */
  const on = () => typeof document !== 'undefined' && !!document.body && document.body.dataset.display === '3d';

  function baseUrl() {
    const U3 = universe();
    let u = null;
    try { u = localStorage.getItem(U3.key); } catch (e) { /* stockage indisponible */ }
    return u && /^(https?:|\.{0,2}\/|[\w.-]+\.html)/.test(u) ? u : (PYR.root || '') + U3.url;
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
   * Message « course » pour Bike3D : points du parcours (degrés arrondis au millionième, altitude au décimètre), points de passage,
   * zones de ravitaillement, joueur. La graine du paysage est tirée de l'empreinte : même parcours, même monde pour tous.
   */
  const QUALITIES = ['low', 'medium', 'high'], DETAILS = ['auto', 'simple', 'detailed', 'realistic'], RELIEFS = ['procedural', 'real'];
  /** Qualité du parcours, niveau de détail des cyclistes et relief (inventé ou réel) choisis sur la page Jeu (VirtualRide3D). */
  function viewOptions() {
    const g = (PYR.store && PYR.store.state && PYR.store.state.game) || {};
    return {
      quality: QUALITIES.includes(g.view3dQuality) ? g.view3dQuality : 'medium',
      detail: DETAILS.includes(g.view3dDetail) ? g.view3dDetail : 'auto',
      relief: RELIEFS.includes(g.view3dRelief) ? g.view3dRelief : 'procedural',
    };
  }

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
      type: 'course', seed: seed % 1000000, name: (PYR.store && st().route && st().route.name) || 'Parcours Wattlas',
      lat, lng, ele, length: course.length,
      cps: (cps || []).map((c) => ({ type: c.type, s: c.s, start: c.start, cat: c.cat })),
      feed: (feed || []).map((z) => ({ s: z.s, end: z.end })),
      surfaces: surfacesOf(course), roadW: course.roadWidth,
      me: { name: me.name, color: me.color || ME_COLOR }, cp: me.cp,
    };
    const vo = viewOptions();
    msg.quality = vo.quality; msg.detail = vo.detail; msg.relief = vo.relief; // réglages de la vue : changent l'empreinte (la vue se reconstruit)
    if (me.gear && typeof me.gear === 'object') msg.me.gear = me.gear; // vélo, roues, position, tenue (n'entre pas dans l'empreinte)
    // épreuve World Tour avec sa météo : le paysage est celui de la saison où elle s'est courue (sinon il est tiré de la graine)
    const w = course.weather, wt = PYR.worldTour;
    if (w && Number.isFinite(w.start) && Number.isFinite(w.off) && wt && wt.onRaceDay()) { msg.doy = dayOfYear(w); msg.amb = ambianceOf(msg.doy, lat[0]); }
    // empreinte complète (la vue ne se reconstruit que si elle change) : tracé, revêtements, points de passage, ravitaillements
    let x = 2166136261;
    const extra = JSON.stringify([msg.surfaces, msg.roadW, msg.cps, msg.feed]);
    for (let i = 0; i < extra.length; i++) { x ^= extra.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; }
    msg.key = geo + '.' + (x >>> 0).toString(36) + '.' + vo.quality + '.' + vo.detail + '.' + vo.relief + (msg.amb ? '.' + msg.doy : '');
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

  /* ---------- ciel et météo de Virtual Ride 3D ---------- */

  /**
   * Réglages « Ciel et Météo » de la page Jeu de Virtual Ride 3D (état de l'application), pour la vue : { mode ('course' : la météo enregistrée avec le
   * parcours, 'real' : les prévisions Open-Meteo, 'game' : le ciel du jeu), weather (soleil, nuageux, pluie, orage, neige ou aléatoire), wind (calme, brise,
   * fort, tempête ou aléatoire), flow (vitesse du temps du ciel : secondes de ciel par seconde de course, 0 : figé), startAt (date et heure locales de
   * départ), off (décalage horaire du lieu, en heures) }. null pour les autres applications (leur vue garde son propre ciel).
   */
  function skySettings(state) {
    if (!state || (PYR.appId && PYR.appId !== 'jeu3d')) return null;
    const g = state.game || {}, w = state.weather || {};
    const flow = Number(g.skyFlow);
    return {
      // sans météo utilisable (rien d'enregistré avec le parcours, prévisions pas récupérées), le ciel du jeu
      mode: ['course', 'real'].includes(g.skyMode) && w.enabled && w.snapshot ? g.skyMode : 'game',
      weather: g.skyWeather || 'random', wind: g.skyWind || 'random',
      flow: Number.isFinite(flow) && flow >= 0 ? flow : 1,
      startAt: typeof w.startAt === 'string' ? w.startAt : '',
      off: Number.isFinite(w.utcOffset) && w.snapshot ? w.utcOffset / 3600 : null,
    };
  }

  /** Heure locale (0–24) et jour de l'année (1–366) à t secondes de ciel après le départ « AAAA-MM-JJThh:mm » ; null si le départ est illisible. */
  function clockAt(startAt, t) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(startAt || ''));
    if (!m) return null;
    const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + t * 1000, d = new Date(ms);
    return {
      hour: d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600,
      doy: Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1,
    };
  }

  /**
   * Conditions du ciel envoyées avec chaque image : la météo du jeu ne donne que l'heure et le jour (la vue tire le temps et le vent elle-même) ;
   * la météo du parcours et les prévisions réelles y ajoutent pluie, vent et température lus à la position du joueur, à l'heure du ciel
   * (t × vitesse du temps). Sans réglage (autres applications), la météo de la simulation à l'heure de course.
   */
  function skyEnv(course, s, t, sky) {
    if (!sky) return course ? envAt(course, s, t) : {};
    const tv = t * sky.flow, clock = clockAt(sky.startAt, tv);
    const env = sky.mode !== 'game' && course ? envAt(course, s, tv) : {};
    if (clock) { env.hour = clock.hour; env.doy = clock.doy; }
    return env;
  }

  /* ---------- images ---------- */

  /**
   * Image de la course pour la vue. o : {course, cps, feed, t (temps de course), k (secondes de course par seconde réelle), run,
   * me : {id, name, color, kind, s, y, v, P, w, dr, st, fin, cp, hr, e, own, h, b, fl, free}, others : [{id, name, color, kind, s, y, v, P, st, fin, own, e, w, h, b, fl, free}],
   * fx : réglages d'immersion de Course 3D {mk (marqueurs des coéquipiers), br (respiration)}, guide : aide à la trajectoire (steer.guide)}. own : coureur de ton équipe ; e : aérobie
   * (glycogène, 0 à 1) ; w : anaérobie (W′, 0 à 1) ; hr : FC (bpm).
   * Fonction pure (testée) : rien n'est envoyé.
   */
  function frameMessage(o) {
    const r2 = (x) => Math.round(x * 100) / 100;
    const rider = (x) => {
      const e = { id: String(x.id), name: String(x.name || 'Cycliste'), color: x.color || '#6f6d66', kind: x.kind || 'bot', s: r2(Number(x.s) || 0), v: r2(Number(x.v) || 0) };
      if (Number.isFinite(x.y)) e.y = r2(x.y);
      // physique des virages : cap par rapport à la route et inclinaison (rad, > 0 à droite), chute (côté), hors de la chaussée
      if (Number.isFinite(x.h)) e.h = Math.round(x.h * 1000) / 1000;
      if (Number.isFinite(x.b)) e.b = Math.round(x.b * 1000) / 1000;
      if (x.fl) e.fl = x.fl > 0 ? 1 : -1;
      if (x.free) e.free = 1;
      if (Number.isFinite(x.P)) e.P = Math.round(x.P);
      if (Number.isFinite(x.w)) e.w = r2(x.w);
      if (Number.isFinite(x.dr)) e.dr = r2(x.dr);
      if (x.st) e.st = true;
      if (x.fin) e.fin = true;
      if (x.own) e.own = 1;
      if (Number.isFinite(x.e)) e.e = r2(x.e);
      if (Number.isFinite(x.hr)) e.hr = Math.round(x.hr);
      return e;
    };
    const riders = [rider(o.me)].concat((o.others || []).map(rider));
    const msg = { type: 'frame', t: r2(o.t || 0), k: o.k || 1, run: !!o.run, me: String(o.me.id), riders, env: o.sky ? skyEnv(o.course, o.me.s || 0, o.t || 0, o.sky) : o.course ? envAt(o.course, o.me.s || 0, o.t || 0) : {} };
    if (o.fx) msg.fx = { mk: o.fx.mk ? 1 : 0, br: o.fx.br ? 1 : 0 };
    // aide à la trajectoire : s0 (distance du coureur au calcul), points [d, y, v], virage annoncé [d, v]
    if (o.guide && Array.isArray(o.guide.pts) && o.guide.pts.length) {
      const p0 = o.guide.pts[0];
      msg.guide = { s0: r2(p0.s - p0.d), pts: o.guide.pts.map((p) => [r2(p.d), r2(p.y), r2(p.v)]), corner: o.guide.corner ? [r2(o.guide.corner.d), r2(o.guide.corner.v)] : null };
    }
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
    const fm = frameMessage(o);
    // réglages du ciel : envoyés avec la première image et à chaque changement (pas à chaque image)
    const sk = JSON.stringify(o.sky || null);
    if (o.sky && sk !== skyKey) { skyKey = sk; fm.sky = o.sky; }
    broadcast(fm);
  }

  /* ---------- messages de la vue ---------- */

  function onMessage(e) {
    const m = e.data;
    if (!m || m.pyr3d !== V || typeof m.type !== 'string') return;
    const src = targets().find((w) => w === e.source);
    if (!src) return;
    if (m.type === 'hello') {
      // une vue qui s'ouvre (ou se recharge) : le parcours, puis la dernière image
      if (PYR.hud3d) PYR.hud3d.worldSettings(false);   // rechargée depuis ses réglages : le HUD revient
      if (last && last.course) {
        courseRef = last.course;
        courseMsg = courseMessage(last.course, last.cps, last.feed, last.me);
        gearKey = JSON.stringify(last.me.gear || null);
        post(src, courseMsg);
        post(src, Object.assign(frameMessage(last), last.sky ? { sky: last.sky } : {}));
      }
      post(src, { type: 'cmd', cmd: 'sound', on: src === win ? true : sound });
    } else if (m.type === 'status') {
      status.set(src, String(m.state || ''));
      if (frameEl && src === frameEl.contentWindow) vrOk = !!m.vr;
      if (m.state === 'error' && m.text) D.toast(`Vue 3D : ${String(m.text).slice(0, 160)}`, 'error');
      if (src !== win && typeof m.sound === 'boolean') sound = m.sound;
      render();
    } else if (m.type === 'settings') {
      if (!m.open && PYR.hud3d) PYR.hud3d.worldSettings(false);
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
    } else if (m.type === 'pick') {
      // marqueur d'un coéquipier touché dans la vue (Course 3D, mode équipe) : on pilote ce coureur
      const G = PYR.tabGame && PYR.tabGame.state;
      const r = G && G.team && typeof m.id === 'string' ? G.team.own.find((x) => String(x.id) === m.id) : null;
      if (r && PYR.tabGame.switchRider(r.id) !== false && PYR.hud3d) PYR.hud3d.refresh();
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
      class: 'v3d-frame', title: 'Vue 3D de la course', src: urlOf(false), hidden: true,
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
    const any = visible || !!(win && !win.closed);
    if (btn.cam) {
      btn.cam.hidden = !any;
      btn.sound.hidden = !visible;
      btn.sound.textContent = sound ? '🔊' : '🔇';
      btn.sound.setAttribute('aria-pressed', String(sound));
      btn.win.setAttribute('aria-pressed', String(!!(win && !win.closed)));
    }
  }

  /** Fenêtre à part (second écran) : la vue avec son propre compteur, le son allumé. */
  function openWindow() {
    if (win && !win.closed) { win.focus(); return; }
    win = window.open(urlOf(true), 'pyr3d', 'popup=yes,width=1280,height=720');
    if (!win) { D.toast('La fenêtre de la vue 3D a été bloquée par le navigateur : autorise les fenêtres surgissantes pour cette page.', 'error'); return; }
    const watch = setInterval(() => { if (!win || win.closed) { clearInterval(watch); win = null; render(); } }, 1000);
    render();
  }

  function command(cmd, extra) { broadcast(Object.assign({ type: 'cmd', cmd }, extra || {})); }

  /** Boutons de la colonne de l'écran de course (game-mobile.js les place) : caméra, son, fenêtre à part. Carte ou 3D : c'est l'écran
   * choisi sur la page Jeu (VirtualRide2D ou VirtualRide3D) qui le fixe. */
  function buttons() {
    if (btn.cam) return [btn.cam, btn.sound, btn.win];
    // sur téléphone, toucher la vue change de caméra : le bouton n'est que sur grand écran
    btn.cam = h('button', { class: 'rm-sq rm-card wide-only', type: 'button', hidden: true, 'aria-label': 'Changer de caméra (vue 3D)', title: 'Changer de caméra : poursuite, large, TV, vue cycliste, drone (touche C ou clic dans la vue)', onclick: () => command('camera') }, '🎥');
    btn.sound = h('button', {
      class: 'rm-sq rm-card', type: 'button', hidden: true, 'aria-pressed': 'false', 'aria-label': 'Son de la vue 3D', title: 'Son de la vue 3D (vent, roues, public…)',
      onclick: () => { sound = !sound; if (frameEl) post(frameEl.contentWindow, { type: 'cmd', cmd: 'sound', on: sound }); render(); },
    }, '🔇');
    btn.win = h('button', {
      class: 'rm-sq rm-card wide-only', type: 'button', 'aria-pressed': 'false', 'aria-label': 'Vue 3D dans une autre fenêtre',
      title: 'Vue 3D dans une autre fenêtre (second écran, téléviseur devant le home-trainer)', onclick: openWindow,
    }, '⧉');
    render();
    return [btn.cam, btn.sound, btn.win];
  }

  /** La page de jeu s'affiche (vrai) ou se ferme : le cadre ne se montre que sur elle. */
  function setStage(v) {
    stage = !!v;
    render();
    if (stage && on() && last) publish(last);
  }

  if (typeof window !== 'undefined') window.addEventListener('message', onMessage);

  /** La vue 3D de la page est-elle construite et prête ('ready') ? Faux tant qu'elle se construit ; vrai aussi si elle a échoué (rien à attendre). */
  function isReady() {
    if (!on() || !frameEl || !frameEl.contentWindow) return true;
    const s = status.get(frameEl.contentWindow);
    return s === 'ready' || s === 'error';
  }

  /** La vue 3D couvre-t-elle toute la carte ? Ce qui est dessous n'a alors pas à être redessiné. */
  const covers = () => !!frameEl && !frameEl.hidden;

  /** Casque de réalité virtuelle : la vue de la page en a-t-elle un (WebXR), et l'y faire passer (Course 3D : menu, onglet Affichage). */
  const vrSupported = () => vrOk && on() && stage;
  function enterVR() { if (frameEl && frameEl.contentWindow) post(frameEl.contentWindow, { type: 'cmd', cmd: 'vr' }); }

  PYR.view3d = { isReady, covers, vrSupported, enterVR, V, UNIVERSES, universe, urlOf, courseKey, courseMessage, ambianceOf, surfaceKind, surfacesOf, frameMessage, envAt, skySettings, skyEnv, clockAt, publish, buttons, setStage, openWindow, command, get on() { return on(); } };
})(globalThis.PYR = globalThis.PYR || {});
