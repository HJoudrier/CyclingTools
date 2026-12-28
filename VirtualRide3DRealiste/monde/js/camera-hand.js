/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — la caméra réglée à la main. Le plan reste celui de la caméra choisie (js/cameras.js, js/velodrome-camera.js) ; le joueur y ajoute
   son angle et sa distance :
     un doigt (ou la souris)            tourne autour du coureur ; pour une caméra posée et pour la vue cycliste, tourne l'objectif ;
     deux doigts écartés ou pincés      rapprochent ou éloignent (ou la molette) ; pour une caméra posée et la vue cycliste, c'est le zoom.
   Chaque caméra garde son réglage. Verrouillé, plus aucun geste n'y touche. Les plans choisis par la réalisation ou par la course (arrivée) se règlent aussi, mais
   le réglage s'oublie au plan suivant. Sans DOM, sauf `gestures`. */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const PASSING = new Set(['auto', 'scene']);                       // réglages oubliés à la coupe
const TURNED = new Set(['rider', 'roadside', 'infield', 'stands', 'line']);   // l'objectif tourne, la caméra ne bouge pas
const LOW = -0.12, HIGH = 1.45;                                   // site de la caméra vue du coureur (rad)
const num = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const still = () => ({ yaw: 0, pitch: 0, zoom: 1 });

export class Hand {
  constructor() {
    this.views = {};                       // réglage voulu, par caméra : angle (rad), hauteur (rad), distance (facteur)
    this.now = still();                    // ce que l'image montre : il rejoint le réglage en un dixième de seconde
    this.locked = false;
    this.key = ''; this.mode = 'chase';
    this.site = 0.3; this.range = [0.3, 5]; this.fov = 50;        // du dernier plan : ce que les gestes peuvent encore changer
    this.store = null;
  }

  /** Mémoire de l'appareil : {read(), write(objet)}. Rend la caméra retenue. */
  keep(store) {
    this.store = store;
    const m = store.read() || {};
    this.locked = !!m.lock;
    for (const id in m.views || {}) { const v = m.views[id] || {}; if (!PASSING.has(id)) this.views[id] = { yaw: num(v.yaw, 0), pitch: num(v.pitch, 0), zoom: clamp(num(v.zoom, 1), 0.02, 20) }; }
    return typeof m.cam === 'string' ? m.cam : '';
  }
  save(cam) {
    if (cam) this.cam = cam;
    if (!this.store) return;
    const views = {}, r = (x) => Math.round(x * 1000) / 1000;
    for (const id in this.views) { const v = this.views[id]; if (!PASSING.has(id) && this._off(v)) views[id] = { yaw: r(Math.atan2(Math.sin(v.yaw), Math.cos(v.yaw))), pitch: r(v.pitch), zoom: r(v.zoom) }; }
    this.store.write({ cam: this.cam, lock: this.locked, views });
  }

  _off(v) { return Math.abs(v.yaw) > 0.005 || Math.abs(v.pitch) > 0.005 || Math.abs(v.zoom - 1) > 0.005; }
  /** Le plan en cours a-t-il été réglé ? */
  get moved() { const v = this.views[this.key]; return !!v && this._off(v); }
  get turned() { return TURNED.has(this.mode); }
  get _v() { return this.views[this.key] || (this.views[this.key] = still()); }

  reset() { delete this.views[this.key]; }
  /** Coupe : les plans de passage oublient leur réglage. */
  cut() { for (const id of PASSING) delete this.views[id]; }

  /** Un doigt a glissé de dx, dy ; w, h : taille de l'image (mêmes unités). L'image suit le doigt. */
  drag(dx, dy, w, h) {
    if (this.locked || !this.key) return;
    const v = this._v;
    if (this.turned) {
      const k = this.fov * Math.PI / 180 / h, wide = this.mode === 'rider' ? 1.75 : 1.2;
      v.yaw = clamp(v.yaw + dx * k, -wide, wide); v.pitch = clamp(v.pitch + dy * k, -0.9, 0.9);
    } else {
      v.yaw -= dx * 3.8 / w; v.pitch = clamp(v.pitch + dy * 2.4 / h, LOW - this.site, HIGH - this.site);
    }
  }
  /** Les doigts s'écartent (k > 1) : on se rapproche. */
  pinch(k) {
    if (this.locked || !this.key || !(k > 0)) return;
    const v = this._v; v.zoom = clamp(v.zoom / k, this.range[0], this.range[1]);
  }

  /** Début d'une image : la caméra filmée, et le réglage en cours qui rejoint le réglage voulu. */
  step(key, mode, fresh, dt) {
    const v = this.views[key] || still(), n = this.now, k = fresh || key !== this.key ? 1 : 1 - Math.exp(-20 * dt);
    this.key = key; this.mode = mode;
    if (k === 1) n.yaw = v.yaw; else n.yaw += Math.atan2(Math.sin(v.yaw - n.yaw), Math.cos(v.yaw - n.yaw)) * k;
    n.pitch += (v.pitch - n.pitch) * k;
    n.zoom *= Math.pow(v.zoom / n.zoom, k);
    return this._off(n);
  }

  /**
   * Applique le réglage au plan : pos (caméra) et look (point visé) sont déplacés, à partir de sub, le coureur (x, y, z). mm : focale. Rend la focale.
   * Plus on s'écarte du plan d'origine, plus la caméra vise le coureur lui-même : il ne sort jamais de l'image.
   */
  apply(pos, look, sub, mm) {
    const n = this.now, c = Math.cos(n.yaw), s = Math.sin(n.yaw), off = this._off(n);
    if (this.turned) {
      this.range = [Math.max(0.2, mm / 200), Math.min(2.5, mm / 10)];
      if (!off) return mm;
      const x = look.x - pos.x, y = look.y - pos.y, z = look.z - pos.z, flat = Math.hypot(x, z), l = Math.hypot(flat, y) || 1, e = clamp(Math.atan2(y, flat) + n.pitch, -1.4, 1.4), f = Math.cos(e) * l / (flat || 1);
      look.set(pos.x + (x * c + z * s) * f, pos.y + Math.sin(e) * l, pos.z + (z * c - x * s) * f);
      return mm / clamp(n.zoom, this.range[0], this.range[1]);
    }
    const x = pos.x - sub.x, y = pos.y - sub.y, z = pos.z - sub.z, flat = Math.hypot(x, z) || 1e-3, r = Math.hypot(flat, y);
    this.site = Math.atan2(y, flat);
    this.range = [Math.min(1, Math.max(1.6, 0.05 * mm) / r), Math.max(1, Math.min(5, 400 / r))];     // de près, il tient encore dans l'image
    if (!off) return mm;
    const d = r * clamp(n.zoom, this.range[0], this.range[1]), e = clamp(this.site + n.pitch, Math.min(this.site, LOW), Math.max(this.site, HIGH)), f = Math.cos(e) * d / flat;
    pos.set(sub.x + (x * c + z * s) * f, sub.y + Math.sin(e) * d, sub.z + (z * c - x * s) * f);
    const w = clamp(Math.hypot(Math.sin(n.yaw / 2) * 2, n.pitch, Math.log(d / r) * 0.8) / 0.6, 0, 1), near = 1 - w * w * (3 - 2 * w), lx = look.x - sub.x, lz = look.z - sub.z;
    look.set(sub.x + (lx * c + lz * s) * near, sub.y + (look.y - sub.y) * near, sub.z + (lz * c - lx * s) * near);
    return mm;
  }
}

/** Mémoire dans le stockage du navigateur ; muette s'il est indisponible. */
export const memory = (key) => ({
  read() { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } },
  write(m) { try { localStorage.setItem(key, JSON.stringify(m)); } catch (e) { /* stockage indisponible */ } },
});

/** Gestes sur la vue : on.drag(dx, dy, w, h), on.pinch(k), on.end() quand le dernier doigt se lève après avoir réglé quelque chose. Un simple toucher ne fait rien. */
export function gestures(el, on) {
  const P = new Map(); let used = false, far = 0, gap = 0, wheelT = 0;
  const span = () => { const [a, b] = [...P.values()]; return Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)); };
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || P.size > 1) return;
    P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { el.setPointerCapture(e.pointerId); } catch (x) { /* pointeur déjà parti */ }
    if (P.size === 1) { used = false; far = 0; } else gap = span();
  });
  el.addEventListener('pointermove', (e) => {
    const p = P.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    // un doigt posé tremble : rien ne bouge avant six pixels
    if (P.size === 1 && !used && (far = Math.hypot(dx, dy)) < 6) return;
    p.x = e.clientX; p.y = e.clientY; used = true;
    on.drag(dx / P.size, dy / P.size, el.clientWidth || 1, el.clientHeight || 1);       // à deux doigts : leur milieu
    if (P.size === 2) { const g = span(); on.pinch(g / gap); gap = g; }
  });
  const up = (e) => { if (P.delete(e.pointerId) && !P.size && used) { used = false; on.end(); } };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    on.pinch(Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -120, 120) * 0.0016));
    clearTimeout(wheelT); wheelT = setTimeout(() => on.end(), 250);
  }, { passive: false });
}
