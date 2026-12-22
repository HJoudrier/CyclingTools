/* Virtual Ride 3D Réaliste — vagues et courant : la physique de l'eau, sans affichage (testée sous Node).
   - Clapot de lac : le vent n'a que 100 à 300 m d'eau pour lever ses vagues (fetch) ; les lois de croissance JONSWAP donnent 3 à 10 cm
     de creux et 0,5 à 1,5 m de longueur d'onde. C'est pourquoi il n'y a pas de cascade FFT de houle : à cette échelle, quelques
     dizaines d'ondes de Gerstner sommées dans une texture qui se répète suffisent, avec la vraie dispersion de chaque onde.
   - Rivières : la vitesse vient de la pente du lit (Manning), les rapides de la pente et des seuils ; la carte de flux contourne les
     rochers et les piles de pont (écoulement autour d'un cylindre) et garde l'écume dans leur sillage. */

const G = 9.81, TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Pulsation (rad/s) d'une onde de nombre d'onde k (rad/m) en eau profonde : gravité et tension de surface. */
export function dispersion(k) { return Math.sqrt(G * k + 7.4e-5 * k * k * k); }

/** Mer du vent sur un plan d'eau de longueur fetch (m) par un vent U (m/s), lois JONSWAP : hauteur significative et longueur d'onde du pic (m). */
export function fetchSea(U, fetch) {
  U = Math.max(0.5, U);
  const x = G * fetch / (U * U);
  const Hs = 0.0016 * Math.sqrt(x) * U * U / G;
  const Tp = 0.286 * Math.cbrt(x) * U / G;
  return { Hs, Tp, lambda: G * Tp * Tp / TAU };
}

/**
 * Ondes d'une tuile de côté L (m) qui se répète : vecteurs d'onde entiers autour du vent (vers +x ; la direction réelle est donnée par
 * une rotation à la lecture), pente répartie comme l'équilibre de Phillips (même variance de pente par octave) et coupée au-delà du
 * pic. Amplitudes pour une variance totale de pente de 1 (l'échelle selon le vent est un uniforme : clapotSlope).
 * Renvoie [{kx, kz, a, w (rad/s), p (phase)}].
 */
export function clapotWaves(n, L, texels, seed) {
  const rnd = rng(seed), out = [], used = new Set();
  const m0 = 2, m1 = texels / 5;       // de L/2 jusqu'à 5 texels par longueur d'onde
  let sum = 0;
  for (let i = 0; out.length < n && i < n * 40; i++) {
    const m = m0 * Math.pow(m1 / m0, (out.length + rnd()) / n);
    // étalement en cos² autour du vent, plus large pour les rides courtes
    const wide = 0.5 + 0.7 * (out.length / n);
    const a = (rnd() + rnd() - 1) * wide * Math.PI * 0.8;
    const ix = Math.round(Math.cos(a) * m), iz = Math.round(Math.sin(a) * m);
    const key = ix + ',' + iz;
    if ((!ix && !iz) || used.has(key)) continue;
    used.add(key);
    const kx = ix * TAU / L, kz = iz * TAU / L, k = Math.hypot(kx, kz);
    const sea = Math.exp(-0.6 * Math.pow((TAU / 2.2) / k, 2));      // peu d'énergie au-delà de 2,2 m
    const s = Math.pow(sea, 0.5) * (0.7 + 0.6 * rnd());             // pente crête a·k
    sum += 0.5 * s * s;
    out.push({ kx, kz, a: s / k, w: dispersion(k), p: rnd() * TAU });
  }
  const c = 1 / Math.sqrt(sum);
  for (const o of out) o.a *= c;
  return out;
}

/** Écart type de la pente du clapot selon le vent (m/s), d'après Cox et Munk, avec l'abri des rives (vent de surface ≈ 0,6 U). */
export function clapotSlope(U) { return Math.sqrt(0.0008 + 0.00512 * 0.6 * clamp(U, 0, 18)); }

/** Trois ondes longues pour un vent U venant porter vers (dx, dz) : amplitudes de quelques centimètres. */
export function longWaves(U, dx, dz) {
  const s = clamp(U, 0.5, 16) / 16;
  return [[13, 0.35, 0.05], [9, -0.45, 0.04], [6.5, 0.12, 0.035]].map(([lambda, turn, a]) => {
    const c = Math.cos(turn), n = Math.sin(turn), k = TAU / lambda;
    return { dx: dx * c - dz * n, dz: dx * n + dz * c, k, a: a * s, w: dispersion(k), q: 0.8 };
  });
}

/* ---------------------------------------------------------------- rivières */

/** Vitesse moyenne du courant (m/s) selon la pente du lit (Manning, galets, 1 m d'eau). */
export function currentSpeed(slope) { return clamp(Math.sqrt(Math.max(0, slope)) / 0.042, 0.45, 5); }

/** Écoulement plan autour d'un cylindre de rayon a, en (x : aval, y : travers) depuis son centre, pour une vitesse au loin de 1. */
export function aroundRock(x, y, a, out) {
  const r2 = x * x + y * y, a2 = a * a;
  if (r2 <= a2) { out[0] = 0; out[1] = 0; return out; }
  const r4 = r2 * r2;
  out[0] = 1 - a2 * (x * x - y * y) / r4;
  out[1] = -2 * a2 * x * y / r4;
  return out;
}

export const FLUX = { ROWS: 24, PAD: 1, VMAX: 6, UMAX: 3 };

/**
 * Prépare une rivière de Bike3D ({x, z, wl, rw, n}) : distance le long du lit, pente lissée, vitesse, force des rapides (0–1) et
 * rochers, tirés de la graine. piers : [{x, z, r}] (piles de pont, prises comme des rochers sans maillage).
 */
export function planRiver(rv, seed, piers = []) {
  const n = rv.x.length, along = new Float64Array(n), rnd = rng(seed);
  for (let i = 1; i < n; i++) along[i] = along[i - 1] + Math.hypot(rv.x[i] - rv.x[i - 1], rv.z[i] - rv.z[i - 1]);
  const slope = new Float64Array(n), speed = new Float64Array(n), rapid = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
    slope[i] = Math.max(0, (rv.wl[a] - rv.wl[b]) / Math.max(1, along[b] - along[a]));
    // seuils de galets : même sur un lit peu pentu, le courant accélère tous les 60 à 150 m
    const riffle = smooth(0.35, 0.95, Math.sin(along[i] / 27 + seed) * 0.6 + Math.sin(along[i] / 71 + seed * 1.7) * 0.6);
    const g = slope[i] + 0.006 * riffle;
    speed[i] = currentSpeed(g);
    rapid[i] = clamp(smooth(0.004, 0.03, g) + 0.35 * riffle, 0, 1);
  }
  const rocks = [];
  const at = (s) => { let i = 0; while (i < n - 2 && along[i + 1] < s) i++; return { i, t: clamp((s - along[i]) / Math.max(1e-6, along[i + 1] - along[i]), 0, 1) }; };
  const len = along[n - 1];
  for (let s = 6; s < len - 6; s += 5 + rnd() * 9) {
    const p = at(s), rp = rapid[p.i] * (1 - p.t) + rapid[p.i + 1] * p.t;
    const cnt = rnd() < 0.12 + 0.75 * rp ? 1 + Math.floor(rnd() * 3 * rp) : 0;
    for (let k = 0; k < cnt; k++) {
      const rw = rv.rw[p.i];
      // plus nombreux vers les bords
      const e = Math.pow(rnd(), 0.6) * (rnd() < 0.5 ? -1 : 1);
      const r = 0.25 + 0.85 * Math.pow(rnd(), 2.2);
      rocks.push({ s: s + (rnd() - 0.5) * 6, u: e * (rw - 0.3), r, rot: rnd() * TAU, sy: 0.55 + rnd() * 0.35, k: rnd() });
    }
  }
  for (const pr of piers) {
    let best = 1e9, bs = 0, bu = 0;
    for (let i = 0; i < n - 1; i++) {
      const ax = rv.x[i], az = rv.z[i], bx = rv.x[i + 1] - ax, bz = rv.z[i + 1] - az, l2 = bx * bx + bz * bz || 1e-9;
      const t = clamp(((pr.x - ax) * bx + (pr.z - az) * bz) / l2, 0, 1);
      const dx = pr.x - ax - bx * t, dz = pr.z - az - bz * t, d = Math.hypot(dx, dz);
      if (d < best) { best = d; bs = along[i] + (along[i + 1] - along[i]) * t; const l = Math.sqrt(l2); bu = (-dx * bz + dz * bx) / l; }
    }
    if (best < 12) rocks.push({ s: bs, u: bu, r: pr.r, pier: true });
  }
  rocks.sort((a, b) => a.s - b.s);
  return { along, slope, speed, rapid, rocks, len, at };
}

/** Point du monde d'un point de la rivière (s le long, u en travers, vers la gauche du courant : même repère que le ruban d'eau). */
export function riverPoint(rv, plan, s, u, out) {
  const p = plan.at(s), i = p.i, j = i + 1, t = p.t;
  let tx = rv.x[j] - rv.x[i], tz = rv.z[j] - rv.z[i];
  const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
  out.x = rv.x[i] + (rv.x[j] - rv.x[i]) * t - tz * u;
  out.z = rv.z[i] + (rv.z[j] - rv.z[i]) * t + tx * u;
  out.y = rv.wl[i] + (rv.wl[j] - rv.wl[i]) * t;
  out.tx = tx; out.tz = tz;
  return out;
}

/**
 * Carte de flux de toutes les rivières : une bande de FLUX.ROWS lignes par rivière (plus une de garde de chaque côté).
 * RGBA (8 bits) : vitesse en travers (−UMAX…UMAX), vitesse le long (0…VMAX), écume (0–1), force des rapides (0–1).
 * Renvoie {data, w, h, bands: [{dx (m par texel), row0}]}.
 */
export function bakeFlux(rivers, plans, maxW = 4096) {
  const R = FLUX.ROWS + 2 * FLUX.PAD;
  let w = 4;
  const bands = plans.map((p, r) => {
    const dx = Math.max(1, p.len / (maxW - 1));
    w = Math.max(w, Math.ceil(p.len / dx) + 1);
    return { dx, row0: r * R + FLUX.PAD };
  });
  w = Math.min(maxW, w);
  const h = Math.max(1, R * plans.length), data = new Uint8Array(w * h * 4), v = [0, 0];
  plans.forEach((P, r) => {
    const rv = rivers[r], b = bands[r], rocks = P.rocks;
    let first = 0;
    for (let i = 0; i < w; i++) {
      const s = i * b.dx, p = P.at(Math.min(s, P.len)), t = p.t, i1 = p.i + 1;
      const V = P.speed[p.i] * (1 - t) + P.speed[i1] * t, rp = P.rapid[p.i] * (1 - t) + P.rapid[i1] * t, half = rv.rw[p.i] * (1 - t) + rv.rw[i1] * t;
      while (first < rocks.length && rocks[first].s < s - 16) first++;
      for (let j = -FLUX.PAD; j < FLUX.ROWS + FLUX.PAD; j++) {
        const f = clamp((j + 0.5) / FLUX.ROWS, 0, 1) * 2 - 1, u = f * half;
        // profil : plus lent sur les bords et le fond
        let vs = V * (0.25 + 1.05 * (1 - Math.pow(Math.abs(f), 3))), vu = 0, foam = rp * rp * 0.55;
        for (let k = first; k < rocks.length && rocks[k].s < s + 8; k++) {
          const o = rocks[k], x = s - o.s, y = u - o.u;
          if (Math.abs(y) > o.r * 6 + 1.5) continue;
          aroundRock(x, y, o.r, v);
          const vs0 = vs;
          vs = vs0 * v[0]; vu += vs0 * v[1];
          // sillage : ralenti, écumant, il s'élargit vers l'aval ; bourrelet à l'amont
          if (x > 0) { const wd = o.r * 0.9 + x * 0.12, wake = Math.exp(-(y * y) / (wd * wd)) * Math.exp(-x / (2 + o.r * 5)); vs *= 1 - 0.6 * wake; foam += wake * (0.35 + 0.65 * smooth(0.6, 2.5, V)); }
          const ring = Math.hypot(x, y) - o.r;
          foam += 0.7 * Math.exp(-Math.max(0, ring) * 3) * smooth(0.5, 2.2, V) * (x < 0.3 ? 1 : 0.5);
        }
        const q = ((b.row0 + j) * w + i) * 4;
        data[q] = Math.round(clamp(vu / FLUX.UMAX * 0.5 + 0.5, 0, 1) * 255);
        data[q + 1] = Math.round(clamp(vs / FLUX.VMAX, 0, 1) * 255);
        data[q + 2] = Math.round(clamp(foam, 0, 1) * 255);
        data[q + 3] = Math.round(rp * 255);
      }
    }
  });
  return { data, w, h, bands };
}
