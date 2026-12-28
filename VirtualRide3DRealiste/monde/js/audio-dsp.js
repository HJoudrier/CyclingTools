/* Virtual Ride 3D Réaliste — son, partie calcul (testée sous Node, sans Web Audio) : timbre des pneus selon le revêtement, roue libre,
   vent aux oreilles, battements de cœur, effet Doppler, placement dans l'espace, occlusion par le relief, zones de réverbération, humeur du public, mixage. */

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const SOUND_SPEED = 340;

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ---------------------------------------------------------------- vélo */

// souffle : bruit de roulement (gain à 10 m/s, fréquence de base, Hz par m/s) ; grave : grondement ; crisse : grains
const TYRES = {
  asphalt: { roll: 0.16, f: 420, df: 34, rumble: 0, crunch: 0 },
  smooth: { roll: 0.11, f: 520, df: 36, rumble: 0, crunch: 0 },
  rough: { roll: 0.21, f: 340, df: 28, rumble: 0.12, crunch: 0.01 },
  wet: { roll: 0.20, f: 700, df: 60, rumble: 0, crunch: 0 },
  cobbles: { roll: 0.13, f: 260, df: 20, rumble: 0.55, crunch: 0.02 },
  cobbles_hard: { roll: 0.13, f: 220, df: 18, rumble: 0.8, crunch: 0.03 },
  gravel_hard: { roll: 0.13, f: 380, df: 30, rumble: 0.08, crunch: 0.10 },
  gravel_loose: { roll: 0.12, f: 340, df: 26, rumble: 0.12, crunch: 0.20 },
  dirt: { roll: 0.11, f: 260, df: 20, rumble: 0.12, crunch: 0.06 },
  grass: { roll: 0.10, f: 230, df: 16, rumble: 0.08, crunch: 0.03 },
};

/** Son des pneus : {roll, freq, rumble, rumbleHz (chocs par seconde), crunch, hiss (projection d'eau)}. */
export function tyreTone(surf, v, wet, out = {}) {
  const T = TYRES[surf] || TYRES.asphalt, k = clamp(v / 10, 0, 1.8);
  out.roll = T.roll * Math.pow(k, 1.2);
  out.freq = T.f + T.df * v;
  out.rumble = T.rumble * Math.min(1, Math.pow(k, 0.8));
  out.rumbleHz = clamp(v / 0.14, 4, 90);              // un pavé tous les 14 cm
  out.crunch = T.crunch * Math.min(1.2, k);
  out.hiss = surf === 'wet' || wet > 0.3 ? 0.13 * smooth(0.2, 0.9, surf === 'wet' ? 0.9 : wet) * Math.min(1.4, k * k) : 0;
  return out;
}

export const WHEEL = 2.1;                              // m par tour de roue
/** Cliquets de la roue libre par seconde (moyeu à n dents). */
export function freewheelRate(v, n = 24) { return Math.max(0, v) / WHEEL * n; }

/** Vent aux oreilles : vitesse de l'air ressentie (m/s), avec l'abri des roues (dr 0–1). {gain, freq}. */
export function windTone(v, windAlong, draft, out = {}) {
  const u = Math.max(0, v - windAlong) * (1 - 0.65 * clamp(draft, 0, 0.6) / 0.6);
  out.air = u;
  out.gain = clamp(Math.pow(u / 16, 2) * 0.55, 0, 0.75);
  out.freq = 220 + 42 * u;
  return out;
}

/**
 * Cœur du joueur à haute intensité : muet tant que la réserve anaérobie w (0–1) reste au-dessus de 40 % (comme le bord rouge de l'écran) et que
 * l'effort (puissance / puissance critique, lissé) reste sous la puissance critique. {gain, bpm} ; hr : FC du jeu, sinon estimée.
 */
export function heartTone(w, effort, hr, out = {}) {
  const low = Number.isFinite(w) ? 1 - smooth(0.05, 0.4, w) : 0, k = Math.max(low, 0.8 * smooth(1.02, 1.35, effort || 0));
  out.gain = 0.55 * k;
  out.bpm = clamp(hr > 30 ? hr : 140 + 45 * k, 50, 220);
  return out;
}

/* ---------------------------------------------------------------- espace */

/**
 * Ce que l'oreille ear ({x, y, z, rx, rz : direction de sa droite}) reçoit d'une source en p : {gain, pan, freq, d}. ref : distance (m) à laquelle elle
 * est à son niveau ; roll : vitesse à laquelle elle baisse ensuite ; occ : relief entre les deux (0–1). Tout près, le son est au centre.
 */
export function hear(ear, p, ref = 3, roll = 1, occ = 0, out = {}) {
  const dx = p.x - ear.x, dy = p.y - ear.y, dz = p.z - ear.z, d = out.d = Math.hypot(dx, dy, dz);
  muffle(d, occ, out);
  out.gain *= ref / (ref + roll * Math.max(0, d - ref));
  out.pan = clamp(0.85 * (dx * ear.rx + dz * ear.rz) / (d + 0.25 * ref), -0.85, 0.85);
  return out;
}

/** Facteur de hauteur d'une source : vs, vl = vitesses de la source et de l'auditeur vers l'autre (m/s, + s'ils se rapprochent). */
export function doppler(vs, vl) { return clamp((SOUND_SPEED + clamp(vl, -60, 60)) / (SOUND_SPEED - clamp(vs, -60, 60)), 0.75, 1.33); }

/**
 * Occlusion par le relief entre l'auditeur a et la source b ({x, y, z}) : 0 dégagé, 1 masqué. ground(x, z) : hauteur du sol ou null.
 * Mesure de combien le sol dépasse la ligne droite, rapporté à la distance (diffraction : une bosse légère n'étouffe qu'un peu).
 */
export function occlusion(a, b, ground, n = 8) {
  const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  let m = 0;
  for (let i = 1; i < n; i++) {
    const t = i / n, h = ground(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
    if (h !== null) m = Math.max(m, h - (a.y + (b.y - a.y) * t));
  }
  return clamp(m / (1 + 0.04 * d), 0, 1);
}
/** Filtre d'une source : l'air mange les aigus avec la distance (m), le relief bien davantage. */
export function muffle(dist, occ, out = {}) {
  out.freq = clamp(18000 / (1 + dist / 90) * Math.pow(0.055, occ), 220, 18000);
  out.gain = 1 - 0.72 * occ;
  return out;
}

/** Zones de réverbération (wet 0 : aucune, rien n'est calculé) : durée (s) à −60 dB, premier retard (s), échos francs [(retard, gain)], amortissement des aigus, densité. */
export const ZONES = {
  ouvert: { rt: 0.5, pre: 0.008, echoes: [], damp: 0.75, dens: 0.5, wet: 0 },
  vallee: { rt: 1.6, pre: 0.11, echoes: [[0.42, 0.5], [0.71, 0.34], [1.12, 0.22]], damp: 0.88, dens: 0.35, wet: 0.16 },
  village: { rt: 0.95, pre: 0.012, echoes: [[0.021, 0.8], [0.034, 0.7], [0.055, 0.5], [0.083, 0.35]], damp: 0.55, dens: 1, wet: 0.22 },
  foret: { rt: 0.8, pre: 0.02, echoes: [], damp: 0.9, dens: 0.7, wet: 0.12 },
  salle: { rt: 2.3, pre: 0.03, echoes: [[0.11, 0.5], [0.19, 0.4], [0.31, 0.25]], damp: 0.7, dens: 1, wet: 0.30 },      // vélodrome couvert
  pont: { rt: 1.5, pre: 0.006, echoes: [[0.014, 0.9], [0.023, 0.8], [0.041, 0.6]], damp: 0.35, dens: 1, wet: 0.30 },
};

/** Réponse impulsionnelle stéréo d'une zone, d'énergie 1 : [gauche, droite] (Float32Array). */
export function impulseResponse(zone, rate, seed = 1) {
  const Z = ZONES[zone], n = Math.ceil((Z.pre + Z.rt * 1.1) * rate), out = [];
  for (let c = 0; c < 2; c++) {
    const d = new Float32Array(n), R = rng(seed * 7919 + c * 104729), p0 = Math.floor(Z.pre * rate);
    let lp = 0;
    for (let i = p0; i < n; i++) {
      const t = (i - p0) / rate, env = Math.pow(10, -3 * t / Z.rt) * (1 - Math.exp(-t * 90));
      // les aigus meurent plus vite : passe-bas qui se ferme
      const a = clamp(1 - Z.damp * (0.35 + 0.65 * Math.min(1, t / Z.rt * 2)), 0.03, 1);
      const x = R() < Z.dens ? R() * 2 - 1 : 0;
      lp += a * (x - lp);
      d[i] = lp * env / Math.sqrt(a);
    }
    for (const [t, g] of Z.echoes) {
      // un écho est diffus : une petite gerbe, décalée d'un canal à l'autre
      const i0 = Math.floor((t * (1 + 0.06 * (c ? R() : -R()))) * rate), w = Math.floor((0.0015 + 0.05 * t) * rate);
      let l = 0;
      for (let i = 0; i < w && i0 + i < n; i++) { l += (1 - Z.damp * 0.8) * ((R() * 2 - 1) - l); d[i0 + i] += l * g * 1.4 * Math.sin(Math.PI * i / w); }
    }
    let e = 0;
    for (let i = 0; i < n; i++) e += d[i] * d[i];
    const k = 1 / Math.sqrt(e || 1);
    for (let i = 0; i < n; i++) d[i] *= k;
    out.push(d);
  }
  return out;
}

/** Zone dominante selon les lieux : {bridge, village, forest, relief} de 0 à 1. */
export function zoneOf(c) {
  if (c.bridge > 0.5) return 'pont';
  if (c.village > 0.4) return 'village';
  if (c.forest > 0.5) return 'foret';
  return c.relief > 0.35 ? 'vallee' : 'ouvert';
}

/* ---------------------------------------------------------------- public, mixage */

/** Ferveur du public (0–1) : monte vite quand la course arrive, retombe lentement. st : {x}. */
export function cheer(st, target, dt) { const k = target > st.x ? 1.8 : 0.35; st.x += (target - st.x) * (1 - Math.exp(-dt * k)); return st.x; }

/**
 * Gains des bus selon la situation (mixage dynamique) : cam (nom du plan), effort (0–1,2), crowd (0–1), thunder (0–1, tonnerre en cours).
 * Renvoie {velo, peloton, monde, public, meteo, voix} dans out.
 */
export function mixTargets(st, out = {}) {
  const near = st.cam === 'chase' || st.cam === 'rider' ? 1 : st.cam === 'tv' || st.cam === 'roadside' ? 0.5 : 0.12;
  const duck = 1 - 0.45 * clamp(st.thunder || 0, 0, 1), c = clamp(st.crowd || 0, 0, 1);
  out.velo = near * duck * (1 - 0.35 * c);
  out.peloton = (st.cam === 'heli' ? 0.4 : 1) * duck * (1 - 0.25 * c);
  out.monde = duck * (1 - 0.5 * c) * (1 - 0.25 * clamp((st.effort || 0) - 0.8, 0, 0.4) / 0.4);
  out.public = 1;
  out.meteo = 1;
  out.voix = 1;
  return out;
}

/**
 * Le fil audio suit-il ? Débordé, il ne sort plus que du silence, sans que le navigateur le dise ; mais son horloge prend du retard sur la vraie.
 * audio, real : les deux horloges (s) ; vrai quand le retard dépasse 5 % pendant deux fenêtres de 2 s de suite.
 */
export function overrun(st, audio, real) {
  if (st.r === undefined || real - st.r > 6 || audio < st.a) { st.a = audio; st.r = real; st.n = 0; return false; }     // départ, ou page restée figée
  if (real - st.r < 2) return false;
  const late = (audio - st.a) / (real - st.r) < 0.95; st.a = audio; st.r = real; st.n = late ? st.n + 1 : 0;
  if (st.n < 2) return false;
  st.n = 0; return true;
}

/** L'ambiance ne disparaît jamais : gain (1 à 5) qui la remonte lentement quand elle passe sous −31 dBFS (montée lente, plan éloigné, campagne
 *  vide) et la relâche vite dès que la course fait du bruit. st : {x} ; level : valeur efficace mesurée avant ce gain. */
export function leveler(st, level, dt) {
  if (!(level >= 0)) return st.x;
  const want = clamp(0.028 / Math.max(level, 1e-6), 1, 5);
  st.x += (want - st.x) * (1 - Math.exp(-dt * (want > st.x ? 0.35 : 3)));
  return st.x;
}

const MICRO = { heli: 14, drone: 14, roadside: 30 };
/** Où l'on écoute : à la caméra, mais jamais à plus de quelques mètres de la course dans les plans éloignés (comme les micros des motos à la télévision). */
export function micro(mode, cam, focus, out = {}) {
  const dx = cam.x - focus.x, dy = cam.y - focus.y, dz = cam.z - focus.z, k = Math.min(1, (MICRO[mode] || Infinity) / Math.max(0.01, Math.hypot(dx, dy, dz)));
  out.x = focus.x + dx * k; out.y = focus.y + dy * k; out.z = focus.z + dz * k;
  return out;
}

/** Paysage sonore : {birds, crickets, bells, leaves, owl} de 0 à 1 selon l'heure du soleil (y : sinus de sa hauteur), la saison et le temps. */
export function soundscape(c, out = {}) {
  const calm = 1 - smooth(0.05, 0.3, c.rain || 0), warm = smooth(8, 16, c.T), day = smooth(-0.05, 0.08, c.sunY), dawn = Math.exp(-Math.pow((c.sunY - 0.05) / 0.16, 2)) * (c.hour < 12 ? 1 : 0.5);
  out.birds = calm * (1 - c.snow) * clamp(0.35 * day + 0.65 * dawn, 0, 1) * smooth(-2, 8, c.T) * (0.45 + 0.55 * c.forest);
  out.crickets = calm * warm * (1 - smooth(-0.02, 0.16, c.sunY)) * (1 - 0.5 * c.forest);
  out.cicadas = calm * smooth(23, 28, c.T) * smooth(0.45, 0.7, c.sunY) * (c.south ? 1 : 0) * (0.4 + 0.6 * c.forest);
  out.bells = calm * (1 - c.snow) * day * smooth(500, 900, c.alt) * (1 - smooth(2300, 2600, c.alt)) * (1 - c.village) * (1 - c.forest) * smooth(2, 8, c.T);
  out.leaves = smooth(1, 11, c.wind) * (0.25 + 0.75 * c.forest) * (1 - 0.7 * c.snow);
  out.owl = calm * (1 - smooth(-0.2, -0.08, c.sunY)) * c.forest;
  return out;
}
