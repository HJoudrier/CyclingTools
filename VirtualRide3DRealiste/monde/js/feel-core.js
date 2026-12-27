/* Virtual Ride 3D Réaliste — sensations, partie calcul (testée sous Node) : courbes d'interpolation, événements de course déduits du
   mouvement du joueur, mélange des vibrations. */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Courbes d'interpolation (0–1 → 0–1). */
export const EASE = {
  outCubic: (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3),
  inOutCubic: (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
};

/** Enveloppe d'un à-coup : montée en `a` secondes, retombée douce jusqu'à `d` secondes. */
export function pulse(t, a, d) { return t < 0 || t >= d ? 0 : t < a ? EASE.outCubic(t / a) : 1 - EASE.inOutCubic((t - a) / (d - a)); }

/** Ressort amorti critique : x suit sa cible sans dépasser ; état {x, v}. */
export function spring(st, target, omega, dt) {
  const e = Math.exp(-omega * dt), d = st.x - target, c = st.v + omega * d;
  st.x = target + (d + c * dt) * e;
  st.v = (st.v - omega * c * dt) * e;
  return st.x;
}

/** Rugosité ressentie de chaque revêtement : secousse (0–1,6) et vibration de la manette (0–1). */
export const ROUGH = {
  asphalt: [0, 0], smooth: [0, 0], wet: [0, 0], rough: [0.3, 0.10], cobbles: [1, 0.55], cobbles_hard: [1.6, 0.85],
  gravel_hard: [0.35, 0.16], gravel_loose: [0.6, 0.28], dirt: [0.5, 0.24], grass: [0.45, 0.20],
};

/** Traits de vitesse du style animé (0 à 1) : un sprint lancé, ou une descente au-delà de 50 km/h, à plein vers 80. v : m/s ; effort : part de la puissance critique. */
export function speedLines(v, sprinting, effort) {
  const down = clamp((v - 14) / 8, 0, 1);
  return Math.max(down, sprinting ? clamp((effort - 1.0) / 0.8, 0.35, 1) * clamp((v - 5) / 6, 0, 1) : 0);
}

/**
 * Événements déduits de la course, une image après l'autre. update() remplit `events` (vidé à chaque appel) :
 *   sprint {force} · releve (fin du sprint) · frein {force} · depasse {sens : 1 je passe, −1 on me passe, cote} · sommet {montee (m)} ·
 *   revetement {de, vers} · col {cat} · arrivee
 * `effort` : puissance rapportée à la puissance critique, lissée ; `sprinting` ; `braking` (0–1).
 */
export class RaceEvents {
  constructor() { this.events = []; this.side = new Map(); this.reset(); }

  reset() {
    this.s = null; this.surf = null; this.effort = 0; this.base = 0; this.sprinting = false; this.braking = 0; this.acc = 0; this.vPrev = null;
    this.climbY0 = null; this.climbing = false; this.fin = false; this.side.clear(); this.t = 0; this.cool = 0; this.passT = 0;
  }

  /** me : {id, s, lat, v, P, fin} ; list : coureurs ; road : {surf, y, grade} au joueur ; koms : [{s1, cat}] ; end : abscisse de l'arrivée. */
  update(dt, me, list, cp, road, koms, end) {
    const E = this.events; E.length = 0;
    if (!me) return E;
    if (this.s === null || Math.abs(me.s - this.s) > 40) { this.reset(); this.s = me.s; this.surf = road.surf; this.vPrev = me.v; this.fin = !!me.fin; this.climbY0 = road.y; }
    this.t += dt; this.cool -= dt; this.passT -= dt;
    // effort et sprint : nettement au-dessus de la puissance critique et de l'effort des dernières secondes
    const e = (me.P || 0) / Math.max(120, cp || 280);
    this.effort += (e - this.effort) * (1 - Math.exp(-dt * 4));
    this.base += (e - this.base) * (1 - Math.exp(-dt * 0.35));
    if (!this.sprinting && this.effort > 1.35 && this.effort > this.base + 0.18 && me.v > 4) { this.sprinting = true; E.push({ type: 'sprint', force: clamp((this.effort - 1.1) / 1.4, 0.3, 1) }); }
    else if (this.sprinting && this.effort < 1.12) { this.sprinting = false; E.push({ type: 'releve' }); }
    // freinage : décélération franche, que la pente n'explique pas
    if (dt > 0) this.acc += ((me.v - this.vPrev) / dt - this.acc) * (1 - Math.exp(-dt * 6));
    this.vPrev = me.v;
    const bk = clamp((-this.acc - 0.8 - Math.max(0, road.grade) * 9.81) / 3, 0, 1);
    if (bk > 0.25 && this.braking <= 0.25 && this.cool <= 0) { this.cool = 1.2; E.push({ type: 'frein', force: bk }); }
    this.braking = bk;
    // dépassements au contact (moins de 2,2 m de côté)
    for (const o of list || []) {
      if (o === me || o.id === me.id) continue;
      const d = o.s - me.s, was = this.side.get(o.id), now = d > 0.6 ? 1 : d < -0.6 ? -1 : 0;
      if (Math.abs(d) > 12) { if (was !== undefined) this.side.delete(o.id); continue; }
      if (now === 0) continue;
      if (was !== undefined && was !== now && Math.abs((o.lat || 0) - (me.lat || 0)) < 2.2 && this.passT <= 0) { this.passT = 0.35; E.push({ type: 'depasse', sens: -now, cote: Math.sign((o.lat || 0) - (me.lat || 0)) || 1, v: Math.abs((o.v || 0) - me.v) }); }
      this.side.set(o.id, now);
    }
    // sommet : la pente se retourne après au moins 25 m d'ascension
    if (road.grade > 0.025) { if (!this.climbing) { this.climbing = true; this.climbY0 = road.y; } }
    else if (this.climbing && road.grade < 0.004) { const up = road.y - this.climbY0; this.climbing = false; if (up > 25) E.push({ type: 'sommet', montee: up }); }
    for (const k of koms || []) if (this.s < k.s1 && me.s >= k.s1) E.push({ type: 'col', cat: k.cat });
    if (road.surf !== this.surf) { E.push({ type: 'revetement', de: this.surf, vers: road.surf }); this.surf = road.surf; }
    const fin = !!me.fin || (end > 0 && me.s >= end);
    if (fin && !this.fin) E.push({ type: 'arrivee' });
    this.fin = fin;
    this.s = me.s;
    return E;
  }
}

/** Mélange des vibrations : un fond continu (revêtement) et des à-coups ; sample(t) donne les deux moteurs (0–1), sans jamais saturer. */
export class HapticMix {
  constructor() { this.shots = Array.from({ length: 6 }, () => ({ t0: -9, d: 0, a: 0, strong: 0, weak: 0 })); this.i = 0; this.strong = 0; this.weak = 0; this.bs = 0; this.bw = 0; }

  /** Fond : moteur lent (fort) et moteur rapide (faible). */
  bed(strong, weak) { this.bs = strong; this.bw = weak; }

  shot(t, strong, weak, dur, attack = 0.02) { const o = this.shots[this.i]; this.i = (this.i + 1) % this.shots.length; o.t0 = t; o.d = dur; o.a = attack; o.strong = strong; o.weak = weak; }

  sample(t) {
    let s = this.bs, w = this.bw;
    for (const o of this.shots) { const k = pulse(t - o.t0, o.a, o.d); s = Math.max(s, o.strong * k); w = Math.max(w, o.weak * k); }
    this.strong = clamp(s, 0, 1); this.weak = clamp(w, 0, 1);
    return this;
  }
}
