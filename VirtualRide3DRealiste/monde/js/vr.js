/* Virtual Ride 3D Réaliste — casque de réalité virtuelle (WebXR), dans les styles Réaliste et Animé.
   Une « nacelle » suit le vélo : vue cycliste (à la place des yeux) ou poursuite ; le casque y ajoute les mouvements de la tête. L'horizon reste
   droit : ni roulis, ni secousses, ni changement de focale. Le moteur léger (js/lite.js) dessine la scène des deux yeux en une passe
   quand le navigateur le permet (js/multiview.js), sinon une fois par œil ; les ombres, une seule fois pour les deux ; le moteur complet, qui garde l'historique de l'image, n'a pas de casque (js/quality.js, headsetQuality).
   Compteur, annonces et effet tunnel sont posés dans la nacelle et dessinés après l'image finale, à leur vraie couleur.
   Les manettes sont relayées à Wattlas (bridge.vrPad) : R3 change de vue ; sans manette, un
   pincement des doigts fait de même. */
import { trad } from './langue.js';
import * as THREE from 'three';
import { Journal, needSafe, readJournal } from './vr-journal.js';
import { readDevice } from './quality.js';
import { STYLE } from './style.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';
const RATE = 72;         // images par seconde demandées au casque
const FAR = 30000;
const CURTAIN = 40;      // premières images : une couleur unie, avant le monde (le casque reçoit tout de suite quelque chose)
/** Tampons d'image demandés au casque, du plus sûr au plus sobre ; le suivant sert si rien ne s'y dessine. D'abord les réglages par défaut : le Quest refuse
 *  tout dessin (erreur 1286) dans un tampon demandé sans alpha ni profondeur. */
export const LAYERS = [{}, { alpha: true, antialias: false }, { alpha: true, antialias: false, depth: false }];
const STEADY = 150;      // images du monde dessinées avant de juger que le passage a réussi
const FAULTS = 20;       // images de suite en erreur avant de ressortir du casque

/** Adresse où recharger la vue quand la carte graphique a été reprise au passage en VR (vr=1 : contexte prévu pour le casque ; casque=1 : la carte
 *  « Touche ici » revient d'elle-même) ; null si on l'a déjà fait. */
export function againUrl(href) {
  const u = new URL(href);
  if (u.searchParams.get('casque') === '1') return null;
  u.searchParams.set('vr', '1'); u.searchParams.set('casque', '1');
  return u.href;
}

/** Demi-angles (tangentes) qui contiennent les deux yeux : projections WebXR (seize nombres, en colonnes) ; marge : écart des yeux et écrans inclinés. */
export function unionTan(projections, margin = 1.05) {
  let x = 0, y = 0;
  for (const e of projections) { x = Math.max(x, (1 + Math.abs(e[8])) / e[0]); y = Math.max(y, (1 + Math.abs(e[9])) / e[5]); }
  return { x: x * margin, y: y * margin };
}

/** Vide la liste des erreurs WebGL ; rend leurs numéros. */
function drain(gl) { const e = []; for (let x; e.length < 5 && (x = gl.getError());) e.push(x); return e.join(' '); }

/** Taille du rendu d'un œil : celle de l'écran du casque, plafonnée à px points. */
export function eyeSize(w, h, px) {
  const k = Math.min(1, Math.sqrt(px / (w * h)));
  return { w: Math.max(2, Math.round(w * k)), h: Math.max(2, Math.round(h * k)) };
}

/** Force de l'effet tunnel (0 à 0,9) : virage (rad/s) et grande vitesse (m/s). */
export const tunnel = (yawRate, v) => clamp(clamp((yawRate - 0.12) / 0.5, 0, 1) * 0.85 + clamp((v - 13) / 10, 0, 1) * 0.25, 0, 0.9);

function canvasPanel(w, h, mw, mh) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const map = new THREE.CanvasTexture(canvas);      // sans espace de couleur : la toile est recopiée telle quelle
  map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  mesh.renderOrder = 20; mesh.visible = false; mesh.frustumCulled = false;
  return { canvas, ctx: canvas.getContext('2d'), map, mesh };
}

function tunnelMesh() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK; varying vec3 vP;
      void main() { float c = -normalize(vP).z, i = mix(0.92, 0.55, uK), a = (1.0 - smoothstep(i - 0.3, i, c)) * uK; if (a < 0.003) discard; gl_FragColor = vec4(0.03, 0.03, 0.04, a); }`,
    side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), m);
  s.renderOrder = 10; s.frustumCulled = false; s.visible = false;
  return s;
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _a = {}, _b = {};

export class VRView {
  constructor(app) {
    this.app = app;
    this.engine = app.engine;
    this.supported = false;
    this.session = null;
    this.entering = false;                            // passage en VR en cours
    this.view = 'rider';                              // 'rider' (vue cycliste) ou 'chase' (poursuite)
    this.comfort = true;
    this.rig = new THREE.Group();
    this.scene = new THREE.Scene();                   // compteur, annonces, effet tunnel : dessinés par-dessus l'image finale
    this.scene.add(this.rig);
    this.head = new THREE.Group();
    this.rig.add(this.head);
    this.anchor = new THREE.Vector3(); this.road = new THREE.Vector3();
    this.yaw = 0; this.fresh = true; this.yawRate = 0; this.pack = 0;
    this.eyes = [];
    this.home = null;                                 // place et cap de la tête au départ : l'origine de la nacelle
    const X = navigator.xr;
    if (X && X.isSessionSupported && this.engine.Q.lite) {
      const ask = () => X.isSessionSupported('immersive-vr').then((ok) => this._found(!!ok), () => this._found(false));
      ask();
      if (X.addEventListener) X.addEventListener('devicechange', ask);
      // vue rechargée au passage en VR (againUrl), ou ouverte par casque.html : la carte vient dès que le monde est prêt
      if (globalThis.location && /[?&]casque=1/.test(location.search)) { const w = setInterval(() => { if (app.ready && this.supported) { clearInterval(w); this.arm(true); } }, 300); }
    }
  }

  /** Carte « Touche ici pour passer dans le casque » : le navigateur ne le lance que d'un geste fait dans cette vue. */
  arm(on) {
    let c = document.getElementById('casque');
    if (!c && on) {
      c = document.createElement('div');
      c.id = 'casque'; c.className = 'casque';
      const go = document.createElement('button'), no = document.createElement('button');
      go.type = no.type = 'button'; go.textContent = trad('Touche ici pour passer dans le casque'); no.textContent = trad('Annuler');
      go.addEventListener('click', () => { this.arm(false); this.enter(); });
      no.addEventListener('click', () => this.arm(false));
      c.append(go, no);
      document.body.appendChild(c);
    }
    if (c) c.hidden = !on;
  }

  get on() { return !!this.session; }

  _found(ok) {
    if (ok === this.supported) return;
    this.supported = ok;
    if (this.app.driver && this.app.driver.status) this.app.driver.status();
  }

  /** Passe dans le casque ; à appeler depuis un geste. quiet : pas d'annonce en cas de refus. Résout à vrai si l'image y est. */
  async enter(o) {
    if (this.session || this.entering || !this.supported || !this.app.ready) return false;
    const E = this.engine, gl = E.gl;
    let s = null;
    this.entering = true;
    this.safe = needSafe(readJournal());
    const L = this._journal();
    try {
      s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      L.step(trad('casque accordé'));
      if (gl.makeXRCompatible) await gl.makeXRCompatible();
      // sur un PC à deux cartes graphiques, le navigateur peut refaire le contexte sur celle du casque : il revient vide, plus rien ne s'y dessine
      if (gl.isContextLost() || !this.app.ready) throw new Error(trad('La carte graphique a été reprise par le casque.'));
      this._layer(s, 0);
      this.space = await s.requestReferenceSpace('local');          // assis : l'origine est la tête au lancement
    } catch (e) {
      L.data.err = String(e.message || e); L.step('refus');
      if (s) s.end().catch(() => {});
      if (!(o && o.quiet)) this.app.toast(trad('Impossible de passer dans le casque<small>') + String(e.message || e).replace(/</g, '') + '</small>', 4000);
      return false;
    } finally { this.entering = false; }
    this.session = s; this.faults = 0; this.why = '';
    this.rate = RATE;
    if (s.updateTargetFrameRate && s.supportedFrameRates && Array.from(s.supportedFrameRates).includes(RATE)) s.updateTargetFrameRate(RATE).catch(() => {});
    else if (s.frameRate) this.rate = s.frameRate;
    s.addEventListener('end', () => this._end());
    // sans manette (les mains sont sur le guidon du home trainer) : un pincement des doigts change de vue
    s.addEventListener('select', (e) => { if (!e.inputSource || !e.inputSource.gamepad) this.next(); });
    if (this.space.addEventListener) this.space.addEventListener('reset', () => { this.home = null; });   // recentrage du casque
    s.addEventListener('visibilitychange', () => L.step(trad('visibilité : ') + s.visibilityState));
    L.step(trad('prêt, attend les images'));
    this._panels();
    this.home = null; this.fresh = true; this.last = 0; this.msg = null;
    this.app.sound.hush(false);
    this._tell(true);
    { const how = this.manual(); this.toast(trad('Dans la course'), how, how.includes(' | ') ? 12000 : 0); }
    s.requestAnimationFrame((t, f) => this._frame(t, f));
    return true;
  }

  /** Donne au casque le tampon n° k (LAYERS) ; il sert à partir de l'image suivante. */
  _layer(s, k) {
    const E = this.engine, layer = new XRWebGLLayer(s, E.gl, LAYERS[k]);
    s.updateRenderState({ baseLayer: layer, depthNear: 0.12, depthFar: FAR });
    this.layer = layer; this.layerN = k; this.curtain = 0; this.sure = false;
    this.target = new THREE.WebGLRenderTarget(layer.framebufferWidth, layer.framebufferHeight, { depthBuffer: false });
    E.renderer.setRenderTargetFramebuffer(this.target, layer.framebuffer);
    this.log.data.size = `${layer.framebufferWidth} × ${layer.framebufferHeight}`;
  }

  /** Le tampon du casque reçoit-il ce qu'on y dessine ? Un bleu y est posé, puis relu. Sinon, tampon suivant ; après le dernier, sortie avec la raison. */
  _sound() {
    const gl = this.engine.gl, L = this.log, px = new Uint8Array(4), name = JSON.stringify(LAYERS[this.layerN]).replace(/"/g, '');
    if (!gl.checkFramebufferStatus) return true;
    drain(gl);
    this._plain();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.framebuffer);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.readPixels(this.layer.framebufferWidth >> 2, this.layer.framebufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const e = drain(gl), ok = st === gl.FRAMEBUFFER_COMPLETE && px[2] > 60;
    this.engine.renderer.resetState();
    L.step(trad`tampon ${this.layerN + 1} ${name} : ${ok ? trad('bon') : trad`refusé (état ${st}, erreurs ${e || trad('aucune')}, lu ${Array.from(px).join(' ')})`}`);
    if (ok) return true;
    if (this.layerN + 1 < LAYERS.length) { try { this._layer(this.session, this.layerN + 1); return false; } catch (x) { L.data.err = String(x.message || x); } }
    this._quit(trad('Le casque refuse l\'image du jeu.'));
    return false;
  }

  _quit(why) { if (!this.why) { this.why = why; this.log.data.err = why; this.exit(); } }

  /** Après chaque passe des premières images (js/lite.js) : note l'état de la cible qui vient d'être dessinée. */
  check(name) {
    const D = this.log.data, gl = this.engine.gl;
    if (D.drawn > 1) return;
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER), e = drain(gl);
    if (st === gl.FRAMEBUFFER_COMPLETE && !e) return;
    D.bad = (D.bad ? D.bad + ' ; ' : '') + trad`${name} (état ${st}, erreurs ${e || trad('aucune')})`;
    if (name === 'scène') this.rough = true;               // la cible antialiasée est refusée : sans antialiasage dès l'image suivante
  }

  _journal() {
    let gpu = ''; try { gpu = readDevice(this.engine.gl).gpu; } catch (e) { /* inconnue */ }
    let deep = 0; try { for (let w = window; w.parent !== w; w = w.parent) deep++; } catch (e) { /* hors navigateur */ }
    const L = this.log = new Journal({ ua: navigator.userAgent || '', gpu, q: this.engine.qName, style: STYLE, safe: this.safe, where: deep ? trad`dans ${deep} cadre${deep > 1 ? 's' : ''}` : trad('seule') });
    L.step('demande');
    return L;
  }

  exit() { if (this.session) this.session.end().catch(() => {}); }

  /** Rappel des commandes, dans le casque. */
  manual() { if (this.app.driver && this.app.driver.vrManual) return this.app.driver.vrManual(); return this.app.driver && this.app.driver.vrPad ? trad('Stick gauche : tourner · Gâchette gauche : freiner | Gâchette droite : puissance · Boutons de côté : consigne ±5 % | B maintenu : dans la roue · A à répétition : sprint | X : manger · Y : trajectoire auto · Stick droit appuyé : vue') : trad('Pince les doigts pour changer de vue'); }

  _tell(on) { const d = this.app.driver; if (d && d.post) d.post({ type: 'vr', on }); }

  _end() {
    const E = this.engine;
    this.log.step(this.app.ready ? 'fin' : trad('fin : carte graphique perdue'));
    this.session = null; this.eyes.length = 0;
    // la toile du casque n'appartient pas à three.js : on oublie la cible sans détruire son tampon
    this.target = null; this.layer = null;
    E.setStereo(null);
    if (this.app.director) this.app.director._cut();
    this.app.last = 0;
    this._tell(false);
    if (this.why) this.app.toast(trad('Sortie du casque<small>') + this.why.replace(/</g, '') + '</small>', 6000);
  }

  next() {
    this.view = this.view === 'rider' ? 'chase' : 'rider';
    this.fresh = true;
    this.toast(this.name(), '', 1200);
  }
  name() { return this.view === 'rider' ? trad('Vue cycliste') : trad('Poursuite'); }

  /* ---------- une image ---------- */

  _frame(t, frame) {
    const s = this.session;
    if (!s) return;
    s.requestAnimationFrame((a, b) => this._frame(a, b));
    const L = this.log, D = L.data, pose = frame.getViewerPose(this.space);
    if (!D.frames++) L.step(trad('première image'));
    if (!pose || !pose.views.length) { if (!D.noPose++) L.step(trad('pas de position de la tête')); this._plain(); return; }      // casque posé, suivi perdu
    if (!this.sure) { this.sure = this._sound(); return; }
    if (++this.curtain <= CURTAIN) { this._plain(); return; }
    const dt = clamp((t - (this.last || t - 14)) / 1000, 0.0005, 0.1);
    this.last = t;
    this.pose = pose;
    this._size(pose);
    this._pads();
    // une image en erreur n'arrive pas jusqu'au casque, qui montre alors du noir : si cela dure, on rend la main avec la raison
    if (D.drawn < 3) L.step(trad`dessine le monde, image ${D.drawn + 1}`);
    try { this.app.step(dt); this.faults = 0; this._drawnOk(); } catch (e) {
      D.err = String((e && e.stack) || e).slice(0, 400);
      if (!this.faults++) console.error(e);
      if (this.faults >= FAULTS && !this.why) { this.why = String((e && e.message) || e); this.exit(); }
    }
  }

  /** Tout le casque d'une couleur unie, sans three.js : un bleu, jamais le noir d'une panne. */
  _plain() {
    const E = this.engine, gl = E.gl, r = E.renderer;
    if (!gl.clearColor) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.framebuffer);
    gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.clearColor(0.16, 0.33, 0.52, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    r.resetState();                                       // three.js ne sait rien de ce qui vient d'être lié
  }

  /** Le monde vient d'être dessiné : journal, et contrôle de ce que le casque a reçu, aux premières images seulement. */
  _drawnOk() {
    const D = this.log.data, gl = this.engine.gl, n = ++D.drawn;
    if (this.rough) { this.rough = false; const T = this.engine.rtScene; if (T.samples) { T.samples = 0; T.dispose(); this.log.step(trad('sans antialiasage')); } }
    if ((n <= 3 || n === 10) && gl.getError) { const e = drain(gl); if (e) { D.gl = (D.gl ? D.gl + ' ' : '') + e; if (n === 10) { this._quit(trad('Le casque refuse l\'image du jeu (') + e + ').'); return; } } }
    if (n === 5 && gl.readPixels) {
      const px = new Uint8Array(8 * 8 * 4), v = this.eyes[0] && this.eyes[0].rect, t = [0, 0, 0];
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.framebuffer);
      if (v) gl.readPixels(v.x + (v.width >> 1), v.y + (v.height >> 1), 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, px);
      this.engine.renderer.resetState();
      for (let i = 0; i < 64; i++) for (let k = 0; k < 3; k++) t[k] += px[i * 4 + k] / 64;
      D.pixel = t.map(Math.round).join(', '); this.log.step(trad('image contrôlée'));
    }
    if (n === STEADY) { D.ok = true; this.log.step(trad`${STEADY} images du monde`); } else if (n % 300 === 0) this.log.save();
  }

  /** Taille de rendu : d'après la fenêtre d'un œil. */
  _size(pose) {
    const E = this.engine, vp = this.layer.getViewport(pose.views[0]);
    if (!vp || !vp.width || (E.stereo && this._w === vp.width && this._h === vp.height)) return;
    this._w = vp.width; this._h = vp.height;
    const z = eyeSize(vp.width, vp.height, E.Q.vrPx);
    E.setStereo({ w: z.w, h: z.h, px: E.Q.vrPx, rate: this.rate, view: this, safe: this.safe });
  }

  _pads() {
    const P = { left: null, right: null };
    for (const i of this.session.inputSources || []) if (i && i.gamepad && (i.handedness === 'left' || i.handedness === 'right')) P[i.handedness] = i.gamepad;
    if (this.app.driver && this.app.driver.vrPad && (P.left || P.right)) this.app.driver.vrPad(P);
  }

  /**
   * Place la nacelle, les yeux et la caméra du monde (celle qui choisit ce qui est dessiné : elle voit ce que voient les deux yeux).
   * f : le coureur suivi (bridge.focus). Renvoie le nom de la caméra pour les coureurs : dans la vue cycliste, sa propre tête est cachée.
   */
  place(dt, f) {
    const E = this.engine, W = this.app.world, P = W.path, pose = this.pose, rider = this.view === 'rider';
    const q = P.sample(f.s, _a), grade = q.grade, px = q.x + q.rx * f.lat, py = q.y + 0.04 + (W.hall || W.anneau ? W.roadLift(f.s, f.lat) : 0), pz = q.z + q.rz * f.lat;
    let heading;
    if (rider) {
      // les yeux du coureur (body.js : tête à 1,40 m de haut et 20 cm en avant de l'axe du vélo, les yeux 10 cm devant ; 7 cm de plus en
      // hauteur éloignent les épaules quand on tourne la tête : trop près, elles gênent la vue)
      const head = f.head || 1.55, cg = 1 / Math.hypot(1, grade), sg = grade * cg, ahead = 0.3 + 0.1 * (f.stand || 0), fwd = ahead * cg - head * sg, lat = Math.sin(f.lean || 0) * head;
      _p.set(px + q.tx * fwd + q.rx * lat, py + (head * cg + ahead * sg) * Math.cos(f.lean || 0), pz + q.tz * fwd + q.rz * lat);
      const b = P.sample(f.s + 3 + f.v * 0.25, _b);               // le cap va chercher le virage, un peu
      heading = Math.atan2(-(b.x + b.rx * f.lat - px), -(b.z + b.rz * f.lat - pz));
    } else {
      // des coureurs juste derrière : la nacelle monte et recule pour voir par-dessus
      let n = 0;
      for (const o of (this.app.driver && this.app.driver.list) || []) { const ds = f.s - o.s; if (ds > 0.3 && ds < 7 && Math.abs(o.lat - f.lat) < 2.2) n++; }
      this.pack += (Math.min(1, n / 2) - this.pack) * (1 - Math.exp(-dt * 1.2));
      const back = 4.6 + 2 * this.pack, b = P.sample(f.s - back, _b);
      _p.set(b.x + b.rx * f.lat * 0.6, Math.max(b.y + (W.hall || W.anneau ? W.roadLift(f.s - back, f.lat) : 0), py - back * 0.15) + 2.2 + 1.6 * this.pack, b.z + b.rz * f.lat * 0.6);
      const g = W.terrain.heightAt(_p.x, _p.z);
      if (g !== null) _p.y = Math.max(_p.y, g + 1.2);
      heading = Math.atan2(-(px - _p.x), -(pz - _p.z));
    }
    if (this.fresh) { this.anchor.copy(_p); this.yaw = heading; this.yawRate = 0; E.cut = true; }
    // la nacelle avance avec le vélo, sans retard ; seuls ses écarts (danseuse, changement de ligne, bosses) sont adoucis
    else this.anchor.add(_s.set(q.x, q.y, q.z).sub(this.road));
    this.road.set(q.x, q.y, q.z);
    const before = this.yaw;
    this.anchor.lerp(_p, this.fresh ? 1 : 1 - Math.exp(-dt * (rider ? 30 : 6)));
    this.yaw = wrap(before + wrap(heading - before) * (1 - Math.exp(-dt * (rider ? 6 : 3))));
    this.yawRate += (Math.abs(wrap(this.yaw - before)) / dt - this.yawRate) * (1 - Math.exp(-dt * 4));
    this.fresh = false;

    // la tête du départ est l'origine de la nacelle : on y retranche sa place et son cap
    const T = pose.transform, o = T.orientation;
    if (!this.home) {
      _q.set(o.x, o.y, o.z, o.w); _p.set(0, 0, -1).applyQuaternion(_q);
      this.home = { p: new THREE.Vector3(T.position.x, T.position.y, T.position.z), yaw: Math.atan2(-_p.x, -_p.z) };
    }
    const R = this.rig;
    R.quaternion.setFromAxisAngle(_up, this.yaw);
    R.position.copy(this.anchor);
    R.updateMatrixWorld(true);
    const base = this._base || (this._base = new THREE.Matrix4());
    base.copy(R.matrixWorld).multiply(_m.makeRotationY(-this.home.yaw)).multiply(_m.makeTranslation(-this.home.p.x, -this.home.p.y, -this.home.p.z));

    // les yeux
    const cam = E.camera, V = pose.views;
    this.eyes.length = V.length;
    for (let i = 0; i < V.length; i++) {
      const e = this.eyes[i] || (this.eyes[i] = { cam: new THREE.PerspectiveCamera(), rect: null }), c = e.cam;
      _m.multiplyMatrices(base, _m.fromArray(V[i].transform.matrix));
      _m.decompose(c.position, c.quaternion, _s);
      c.projectionMatrix.fromArray(V[i].projectionMatrix);
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      c.near = 0.12; c.far = FAR;
      c.updateMatrixWorld();
      e.rect = this.layer.getViewport(V[i]);
    }
    // la caméra du monde
    _m.compose(_p.set(T.position.x, T.position.y, T.position.z), _q.set(o.x, o.y, o.z, o.w), _s.set(1, 1, 1)).premultiply(base);
    _m.decompose(cam.position, cam.quaternion, _s);
    const t = unionTan(V.map((v) => v.projectionMatrix)), fov = 2 * Math.atan(t.y) * 180 / Math.PI, aspect = t.x / t.y;
    if (Math.abs(cam.fov - fov) > 0.01 || Math.abs(cam.aspect - aspect) > 0.001 || cam.near !== 0.12) { cam.fov = fov; cam.aspect = aspect; cam.near = 0.12; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    if (E.photo) E.photo.focus = rider ? 3 : 5;                   // les ombres fines entourent le coureur (js/shadows.js)

    // affichages, dans la nacelle
    this.head.position.copy(cam.position).sub(R.position).applyQuaternion(_q.copy(R.quaternion).invert());
    this.head.quaternion.copy(_q).multiply(cam.quaternion);
    const u = this.tunnelM.material.uniforms.uK, want = this.comfort ? tunnel(this.yawRate, f.v || 0) * (W.hall ? 0.5 : 1) : 0;
    u.value += (want - u.value) * (1 - Math.exp(-dt * 5));
    this.tunnelM.visible = u.value > 0.01;
    this._hud(rider);
    return rider ? 'headset' : 'chase';
  }

  /* ---------- compteur et annonces ---------- */

  _panels() {
    if (this.dash) return;
    this.dash = canvasPanel(768, 384, 0.62, 0.31);
    this.panel = canvasPanel(1024, 320, 1.5, 0.47);
    this.panel.mesh.position.set(0, 0.36, -1.9);                 // au-dessus de l'horizon : la route reste dégagée
    this.panel.mesh.rotation.x = 0.12;
    this.rig.add(this.dash.mesh, this.panel.mesh);
    this.tunnelM = tunnelMesh();
    this.head.add(this.tunnelM);
  }

  _hud(rider) {
    const now = performance.now(), M = this.dash.mesh, D = this.app.driver && this.app.driver.vrData ? this.app.driver.vrData() : null;
    // vue cycliste : au-dessus du guidon, comme un compteur ; poursuite : plus bas et plus loin
    if (rider) { M.position.set(0, -0.6, -0.8); M.rotation.x = -0.72; } else { M.position.set(0, -0.92, -1.15); M.rotation.x = -0.72; }
    M.scale.setScalar(rider ? 0.75 : 1.15);
    M.visible = !!D;
    if (D && now - (this._drawn || 0) > 120) { this._drawn = now; this._draw(D); }
    if (this.msg && now > this.msg.until) { this.msg = null; this.panel.mesh.visible = false; }
  }

  /** Annonce au-dessus de la route : titre, précision ; « | » y sépare jusqu'à quatre lignes, plus petites. */
  toast(title, sub, ms) {
    if (!this.panel) return;
    this.msg = { until: performance.now() + (ms || 4500) };
    const { ctx: c, canvas, map, mesh } = this.panel, W = canvas.width, H = canvas.height;
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(14, 16, 20, 0.86)'; c.beginPath(); c.roundRect(12, sub ? 12 : 60, W - 24, sub ? H - 24 : H - 120, 36); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffffff';
    const line = (t, y, size, weight, min) => { c.font = `${weight} ${size}px ${FONT}`; while (c.measureText(t).width > W - 110 && size > min) { size -= 2; c.font = `${weight} ${size}px ${FONT}`; } c.fillText(t, W / 2, y); };
    const list = sub && sub.includes(' | ') ? sub.split(' | ').slice(0, 4) : null;
    line(title, list ? 58 : sub ? 92 : H / 2, list ? 52 : 76, 700, 36);
    if (list) list.forEach((t, i) => line(t, 118 + i * 52, 36, 500, 22));
    else if (sub) {
      // deux lignes au plus, coupées à un mot
      c.font = `500 42px ${FONT}`;
      const words = sub.split(' '), L = [''];
      for (const w of words) { const t = L[L.length - 1] ? L[L.length - 1] + ' ' + w : w; if (c.measureText(t).width > W - 110 && L.length < 2) L.push(w); else L[L.length - 1] = t; }
      L.forEach((t, i) => line(t, (L.length > 1 ? 182 : 208) + i * 62, 42, 500, 22));
    }
    map.needsUpdate = true;
    mesh.visible = true;
  }

  /** Compteur : puissance, vitesse, pente ; réserve ; temps, distance restante, place. */
  _draw(D) {
    const { ctx: c, canvas, map } = this.dash, W = canvas.width, H = canvas.height, fr = (x, n) => trad.virgule(x.toFixed(n));
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(14, 16, 20, 0.82)'; c.beginPath(); c.roundRect(6, 6, W - 12, H - 12, 44); c.fill();
    c.textBaseline = 'alphabetic';
    const big = (x, t, unit, size) => {
      c.textAlign = 'left'; c.fillStyle = '#ffffff'; c.font = `700 ${size}px ${FONT}`; c.fillText(t, x, 138);
      const w = c.measureText(t).width; c.font = `600 34px ${FONT}`; c.fillStyle = '#d6d3cc'; c.fillText(unit, x + w + 10, 138);
    };
    big(40, String(Math.round(D.P)), 'W', 118);
    big(400, fr(D.v * 3.6, 0), 'km/h', 118);
    c.font = `600 44px ${FONT}`; c.fillStyle = '#ffffff';
    c.textAlign = 'left'; c.fillText(D.piste ? D.a : trad`${D.grade < 0 ? '−' : ''}${fr(Math.abs(D.grade * 100), 1)} %`, 40, 214);
    c.textAlign = 'right'; c.fillText(D.piste ? D.b : `${fr(D.left / 1000, 1)} km`, W - 40, 214);
    // réserve au-dessus du seuil (W′)
    if (D.w !== null) {
      const x = 40, w = W - 80, y = 242;
      c.fillStyle = 'rgba(255, 255, 255, 0.2)'; c.beginPath(); c.roundRect(x, y, w, 26, 13); c.fill();
      if (D.w > 0.02) { c.fillStyle = D.w > 0.5 ? '#5bd17a' : D.w > 0.2 ? '#ffb340' : '#ff5a4a'; c.beginPath(); c.roundRect(x, y, Math.max(26, w * D.w), 26, 13); c.fill(); }
    }
    c.fillStyle = '#ffffff'; c.font = `600 44px ${FONT}`;
    c.textAlign = 'left'; c.fillText(D.time, 40, 334);
    const rank = D.total > 1 ? trad`${D.rank}${trad.rang(D.rank)} sur ${D.total}` : '';
    c.textAlign = 'right'; c.fillText(rank, W - 40, 334);
    // la commande du moment (bridge.vrData, note) : consigne, dans la roue, sprint ; dans la place qui reste entre le temps et le rang
    if (D.note) {
      const x0 = 40 + c.measureText(D.time).width, x1 = W - 40 - c.measureText(rank).width;
      let px = 42;
      do { px -= 2; c.font = `600 ${px}px ${FONT}`; } while (c.measureText(D.note).width > x1 - x0 - 44 && px > 20);
      c.textAlign = 'center'; c.fillStyle = '#ffd24a'; c.fillText(D.note, (x0 + x1) / 2, 332);
    }
    map.needsUpdate = true;
  }
}
