/* author : Hugo Joudrier-Faure */
/* Wattlas — physique des virages (règle de course `grip`) : un vélo à une trace, incliné, dont les pneus ont une adhérence limitée.
 *
 * Coordonnées de la route : y (m) écart à l'axe, psi (rad) cap par rapport à la route, phi (rad) inclinaison ; tous > 0 à droite, comme la
 * courbure course.kappa. Le vélo avance toujours dans l'axe de ses roues : y′ = v·sin ψ. Il n'y a pas de déplacement de côté.
 *   - penché de φ, il décrit un arc : v²/R = g·tan φ (aux très basses vitesses, le guidon borne le rayon : R_MIN) ;
 *   - la route tourne sous lui : sans inclinaison, il file tout droit et sort du virage ;
 *   - l'adhérence μ·g se partage entre tourner et freiner (cercle d'adhérence). Demander plus fait glisser : l'arc s'élargit, `slip` monte
 *     (d'autant plus vite que l'excès est grand) ; à 1, c'est la chute. Relâcher à temps rattrape la glissade.
 *
 * step() avance le vélo pour une inclinaison demandée ; follow() le conduit vers une voie (coureurs virtuels, trajectoire automatique) ;
 * line() est la trajectoire de moindre courbure (large, corde, large) et speedLimit() la vitesse de passage selon le revêtement.
 *
 * Adhérences : des ordres de grandeur, pas des mesures. Repères publiés : 0,7 sur asphalte sec dans les manuels, 0,5 à 0,7 sur mouillé
 * (National Bureau of Standards, NBSIR 77-1416, 1977) ; l'eau enlève 20 à 30 % au caoutchouc (Persson et coll.) ; les autres revêtements et
 * les pneus sont estimés autour. Sans DOM : testé dans tests/handling.test.js. */
(function (PYR) {
  'use strict';

  const G = 9.81;
  const TAU = 0.18, RATE = 1.7;       // s, rad/s : le cycliste met le vélo sur l'angle (contre-braquage) ; ≈ 100°/s au plus
  const R_MIN = 1.6;                  // m : rayon le plus court, guidon tourné, presque à l'arrêt
  const PSI_MAX = 1.3;                // rad : au-delà, le coureur aurait fait demi-tour
  const X_MAX = 0.6;                  // borne de y·κ (on ne divise jamais par presque zéro)
  const SLIP_K = 5, SLIP_FREE = 0.04; // la glissade monte de 5 par seconde et par unité d'excès, au-delà de 4 % (on sent le pneu avant)
  const SLIP_BACK = 2.5;              // … et retombe à cette vitesse dès que l'adhérence suffit
  const V_FOOT = 2.5;                 // m/s : plus lentement, on pose le pied au lieu de tomber
  const K_VY = 4, A_SIDE = 3;         // conduite automatique : rappel de la vitesse latérale (1/s), accélération latérale en plus du virage (m/s²)
  const SAFE = 0.92;                  // part de l'adhérence qu'un coureur appliqué s'autorise à la corde
  const YAW = 1;                      // rad/s : le guidon du joueur ne demande pas de tourner plus vite (basses vitesses)
  const PASS = 0.8, BRAKE = 0.64;     // … à laquelle il choisit sa vitesse de passage, et son freinage

  // adhérence sur sec et part que l'eau enlève, par revêtement (physics.js, SURFACES)
  const DRY = { smooth: 0.8, asphalt: 0.8, rough: 0.78, cobbles: 0.65, cobbles_hard: 0.6, gravel_hard: 0.55, gravel_loose: 0.42, dirt: 0.55, wet: 0.56, grass: 0.4, custom: 0.7 };
  const WET = { smooth: 0.35, asphalt: 0.3, rough: 0.25, cobbles: 0.4, cobbles_hard: 0.4, gravel_hard: 0.12, gravel_loose: 0.08, dirt: 0.35, wet: 0, grass: 0.3, custom: 0.3 };
  // pneu, par terrain : route, pavés, gravier, chemins (course.punctT)
  const TIRE = {
    race: [1.05, 1, 0.92, 0.88], tubeless: [1.03, 1.04, 0.97, 0.93], road: [1, 1, 1, 1], training: [0.93, 0.97, 1, 1],
    gravel: [0.96, 1.08, 1.15, 1.15], mtb: [0.92, 1.1, 1.22, 1.3],
  };
  const MU_VERGE = 0.42;              // bas-côté : herbe et gravillons
  const MU_REF = DRY.asphalt;

  // ligne de course
  const LINE_M = 0.6;                 // m : elle reste à cette distance du bord (centre du coureur)
  const LINE_BACK = 45;               // m : longueur sur laquelle on revient au milieu de la route
  const LINE_KAPPA = 1 / 300;         // 1/m : en deçà, la route est droite

  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const cell = (C, s) => clamp((s / C.step) | 0, 0, C.n - 1);
  const surfId = (C, i) => (C.surf && C.surf[i] > 0 && PYR.physics ? PYR.physics.SURFACES[C.surf[i] - 1].id : 'asphalt');

  /** Un vélo droit, dans le sens de la route, à l'écart y. */
  function create(y) { return { y: y || 0, psi: 0, phi: 0, slip: 0, fall: false, wide: 0 }; }

  /** Part de l'adhérence qui reste sous la pluie et par le gel, pour un revêtement. */
  function wetK(id, cond) {
    if (!cond) return 1;
    const w = clamp(cond.wet || 0, 0, 1), k = 1 - WET[id] * w;
    if (cond.T <= 1 && cond.T >= -5 && (w > 0.2 || cond.rh > 85)) return k * (w > 0.2 ? 0.55 : 0.75); // verglas, givre (mêmes seuils que weather.roadEffects)
    return k;
  }

  /** Adhérence du pneu à la cellule i du parcours : {wet, T, rh} du moment, matériel (setup.tire). verge : sur le bas-côté. */
  function mu(C, i, cond, setup, verge) {
    const id = verge ? 'grass' : surfId(C, i), tr = TIRE[setup && setup.tire] || TIRE.road;
    return (verge ? MU_VERGE : DRY[id]) * wetK(id, cond) * tr[verge ? 3 : C.punctT ? C.punctT[i] : 0];
  }

  /** Courbure (1/m) à la distance s, continue (interpolée entre les milieux des cellules). */
  function kappaAt(C, s) {
    if (!C || !C.kappa) return 0;
    const x = s / C.step - 0.5, i = Math.floor(x), k = C.kappa, n = C.n;
    const a = k[clamp(i, 0, n - 1)] || 0, b = k[clamp(i + 1, 0, n - 1)] || 0;
    return a + (b - a) * clamp(x - i, 0, 1);
  }

  /**
   * Avance le vélo B de h secondes. o : v (m/s), kappa (route, 1/m), phiCmd (inclinaison demandée, rad), mu, brake (freinage demandé, m/s²).
   * Renvoie B. B.wide : accélération qui manque pour tenir l'inclinaison demandée (m/s²), 0 tant que ça accroche.
   */
  function step(B, h, o) {
    const v = Math.max(0, o.v), cap = Math.max(0.05, o.mu) * G, ab = Math.max(0, o.brake || 0);
    const aSteer = v * v / R_MIN;     // ce que le guidon permet à cette vitesse
    const lim = Math.atan(aSteer / G), cmd = clamp(o.phiCmd || 0, -lim, lim);
    B.phi += clamp((cmd - B.phi) * (1 - Math.exp(-h / TAU)), -RATE * h, RATE * h);
    const need = Math.min(G * Math.tan(Math.abs(B.phi)), aSteer);
    const left = Math.sqrt(Math.max(0, cap * cap - Math.min(ab, cap) * Math.min(ab, cap)));
    // tourner et freiner se partagent l'adhérence ; tout droit, une roue qui bloque ne fait pas tomber
    const over = need > 0.5 ? Math.hypot(need, ab) / cap - 1 : 0;
    if (over > SLIP_FREE) B.slip += SLIP_K * (over - SLIP_FREE) * h; else B.slip = Math.max(0, B.slip - SLIP_BACK * h);
    if (B.slip >= 1) { B.slip = 1; if (v > V_FOOT) B.fall = true; }
    const a = Math.min(need, over > 0 ? left : Infinity);
    B.wide = need - a;
    const y0 = B.y, kr = o.kappa / (1 - clamp(y0 * o.kappa, -X_MAX, X_MAX));
    if (v > 0) {
      const psi0 = B.psi;
      B.psi = clamp(psi0 + (Math.sign(B.phi) * a / v - v * Math.cos(psi0) * kr) * h, -PSI_MAX, PSI_MAX);
      B.y = y0 + v * Math.sin(B.psi) * h;
    }
    return B;
  }

  /**
   * Conduit le vélo vers l'écart `target` (m), qui se déplace à targetV (m/s). o : v, kappa, kappaAhead (courbure un peu plus loin : le temps de
   * mettre le vélo sur l'angle), vyMax (m/s), mu, brake, over (> 1 : le coureur s'est trompé, il demande plus que l'adhérence).
   */
  function follow(B, h, o) {
    const v = Math.max(0, o.v), kr = (o.kappaAhead === undefined ? o.kappa : o.kappaAhead) / (1 - clamp(B.y * o.kappa, -X_MAX, X_MAX));
    const vm = Math.min(o.vyMax || 0.6, 0.35 * v), vT = o.targetV || 0;
    const vy = clamp(vT + (K_VY / 4) * (o.target - B.y), Math.min(-vm, vT), Math.max(vm, vT));
    const a = v * v * Math.cos(B.psi) * kr + clamp(K_VY * (vy - v * Math.sin(B.psi)), -A_SIDE, A_SIDE);
    const sure = SAFE * o.mu * G, most = o.over > 1 ? o.over * o.mu * G : sure;
    // un coureur appliqué garde de l'adhérence pour tourner : il relâche les freins ce qu'il faut
    const aMax = clamp(a, -most, most), ab = o.over > 1 ? o.brake || 0 : Math.min(o.brake || 0, Math.sqrt(Math.max(0, sure * sure - aMax * aMax)));
    return step(B, h, { v, kappa: o.kappa, phiCmd: Math.atan(aMax / G), mu: o.mu, brake: ab });
  }

  /* ---------- ligne de course ---------- */

  const lines = new WeakMap(), limits = new WeakMap();

  /**
   * Écart à l'axe (m) de la trajectoire de moindre courbure, à chaque cellule : on minimise Σ (κ + y″)² + y² / LINE_BACK⁴ sur la largeur de la
   * route, autour des virages. Elle entre large, passe à la corde et ressort large ; deux virages proches s'enchaînent.
   */
  function line(C) {
    let e = lines.get(C);
    if (e) return e;
    const n = C.n, k = C.kappa, d2 = 1 / (C.step * C.step), lam = Math.pow(LINE_BACK, -4), pad = Math.ceil(120 / C.step);
    e = new Float64Array(n);
    lines.set(C, e);
    if (!k || n < 8) return e;
    const lim = (i) => Math.max(0, Math.min(C.width ? C.width[i] / 2 : 3, 3) - LINE_M);
    const curv = (i) => k[i] + (e[i - 1] - 2 * e[i] + e[i + 1]) * d2;
    for (let i = 0; i < n;) {
      if (Math.abs(k[i]) < LINE_KAPPA) { i++; continue; }
      let last = i, j = i;            // un tronçon : les virages à moins de deux marges l'un de l'autre se règlent ensemble
      while (j < n && j - last <= 2 * pad) { if (Math.abs(k[j]) >= LINE_KAPPA) last = j; j++; }
      const a = Math.max(2, i - pad), b = Math.min(n - 3, last + pad);
      for (let it = 0; it < 90; it++) {
        for (let q = a; q <= b; q++) {
          const g = (curv(q - 1) - 2 * curv(q) + curv(q + 1)) * d2 + lam * e[q], m = lim(q);
          e[q] = clamp(e[q] - g / (6 * d2 * d2 + lam), -m, m);
        }
      }
      i = last + 1;
    }
    return e;
  }

  /** Ligne de course à la distance s : {y (m), dy (pente, m par m)}. */
  function lineAt(C, s) {
    if (!C || !C.kappa) return { y: 0, dy: 0 };
    const e = line(C), n = C.n, x = clamp(s / C.step - 0.5, 0, n - 1.001), i = Math.floor(x), f = x - i;
    const p = (j) => e[clamp(j, 0, n - 1)], y0 = p(i), y1 = p(i + 1);
    const H = hermite(y0, (y1 - p(i - 1)) / 2, y1, (p(i + 2) - y0) / 2, f);
    return { y: H.y, dy: H.vy / C.step };
  }

  /** Vitesse de passage (m/s, sur sec) à chaque cellule : celle du parcours, abaissée là où le revêtement accroche moins, freinage compris. */
  function speedLimit(C) {
    let v = limits.get(C);
    if (v) return v;
    const n = C.n, raw = Float32Array.from(C.vLim), m = (i) => DRY[surfId(C, i)] * G;
    for (let i = 0; i < n; i++) {
      const R = C.kappa ? 1 / Math.max(1e-6, Math.abs(C.kappa[i])) : Infinity, vc = Math.sqrt(PASS * m(i) * R);
      for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) if (vc < raw[j]) raw[j] = vc;
    }
    v = raw;
    for (let i = n - 2; i >= 0; i--) { const vb = Math.sqrt(v[i + 1] * v[i + 1] + 2 * Math.min(C.aBrake || 3.5, BRAKE * m(i)) * C.step); if (vb < v[i]) v[i] = vb; }
    limits.set(C, v);
    return v;
  }

  /** Position et vitesse de côté à la fraction f d'une seconde, connaissant celles des deux bouts (courbe d'Hermite : pas de cassure de cap). */
  function hermite(p0, v0, p1, v1, f) {
    const f2 = f * f, f3 = f2 * f;
    return {
      y: (2 * f3 - 3 * f2 + 1) * p0 + (f3 - 2 * f2 + f) * v0 + (3 * f2 - 2 * f3) * p1 + (f3 - f2) * v1,
      vy: (6 * f2 - 6 * f) * (p0 - p1) + (3 * f2 - 4 * f + 1) * v0 + (3 * f2 - 2 * f) * v1,
    };
  }

  /* ---------- pilotage du joueur ---------- */

  const EDGE_M = 0.4, EDGE_K = 1.2;   // « Rester sur la route » : distance gardée au bord (m), vitesse d'approche permise par mètre restant (1/s)

  /** Aides au pilotage (trajectoire manuelle, réglage game.steerAid). */
  const AIDS = [
    { id: 'none', label: trad('Aucune'), help: trad('Direction lâchée, le vélo file tout droit ; c\'est toi qui doses l\'angle et les freins') },
    { id: 'light', label: trad('Légère'), help: trad('Le vélo suit une partie du virage et ne se penche pas au-delà de l\'adhérence ; freiner fort dans un virage fait encore glisser') },
    { id: 'full', label: trad('Complète'), help: trad('Le vélo suit la route et garde son adhérence ; pris trop vite, un virage te fait quand même sortir de la route') },
  ];

  /**
   * Une image du pilotage à la main : commande u (−1 à 1, > 0 à droite). Sans aide, u donne l'inclinaison (à fond : la limite de l'asphalte
   * sec, donc trop sur route mouillée). o : v, kappa, mu, brake (m/s²), aid ; edge (m, facultatif) : l'aide « Rester sur la route » est active, le vélo ne
   * s'approche pas du bord plus vite qu'il ne peut se redresser, quelle que soit la commande ; kappaAhead : la courbure un peu plus loin.
   */
  function manual(B, h, u, o) {
    const n = Math.max(1, Math.ceil(h / 0.05 - 1e-9)), dt = h / n, v = Math.max(0, o.v), cap = SAFE * o.mu * G;
    const full = Math.min(SAFE * MU_REF * G, YAW * v);
    for (let k = 0; k < n; k++) {
      const turn = v * v * o.kappa * Math.cos(B.psi) / (1 - clamp(B.y * o.kappa, -X_MAX, X_MAX)), side = v * Math.sin(B.psi);
      let a, ab = o.brake || 0;
      if (o.aid === 'full') {
        a = turn + clamp(K_VY * (u * Math.min(1.8, 0.35 * v) - side), -A_SIDE, A_SIDE);
        a = clamp(a, -cap, cap);
        ab = Math.min(ab, Math.sqrt(Math.max(0, cap * cap - a * a)));
      } else if (o.aid === 'light') a = clamp(0.6 * turn - 1.2 * side + 0.75 * u * full, -cap, cap);
      else a = u * full;
      if (o.edge > 0) {
        const lim = Math.max(0, o.edge - EDGE_M), ahead = o.kappaAhead === undefined ? turn : v * v * o.kappaAhead * Math.cos(B.psi) / (1 - clamp(B.y * o.kappaAhead, -X_MAX, X_MAX));
        // vitesse de côté permise : nulle au bord, plus grande à mesure qu'on s'en éloigne ; au-delà du bord, on revient
        const lo = ahead + K_VY * (EDGE_K * (-lim - B.y) - side), hi = ahead + K_VY * (EDGE_K * (lim - B.y) - side);
        a = clamp(clamp(a, lo, hi), -cap, cap);
        ab = Math.min(ab, Math.sqrt(Math.max(0, cap * cap - a * a)));
      }
      step(B, dt, { v, kappa: o.kappa, phiCmd: Math.atan(a / G), mu: o.mu, brake: ab });
      if (o.edge > 0 && Math.abs(B.y) > o.edge) { B.y = Math.sign(B.y) * o.edge; if (B.y * B.psi > 0) B.psi = 0; }
    }
    return B;
  }

  PYR.handling = { G, SAFE, PASS, MU_REF, DRY, WET, TIRE, AIDS, create, mu, wetK, kappaAt, step, follow, manual, line, lineAt, speedLimit, hermite };
})(globalThis.PYR = globalThis.PYR || {});
