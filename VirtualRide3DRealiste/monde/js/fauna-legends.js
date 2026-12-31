/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — vie des dinosaures, sans affichage (tests/realiste-geants.test.js ; js/fauna.js les montre). Ils ont leur territoire dans le paysage, loin de la
   route, et ignorent la course : rien ici ne sait où elle est.
     tyrannosaure : il parcourt son territoire, flaire, guette, mange au sol, rugit pour lui-même ;
     diplodocus : le troupeau se déplace ensemble, broute au sol ou en hauteur ; de temps en temps, l'un se cabre et retombe, ou fait claquer sa queue. */
const TAU = 2 * Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const wrap = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };

/** walk (m/s), turn (rad/s), look : le cou se tourne d'autant (rad), r : demi-longueur du corps, sans la queue (m), hip : hauteur et avancée du bassin (m), roar : durée du cri (s) ;
 *  acts : ce qu'il fait entre deux marches, [état, part, durée (s)]. */
export const GIANTS = {
  trex: { walk: 2.6, turn: 0.7, look: 0.8, r: 6, hip: [5.2, 0], roar: 2.5, acts: [['flaire', 3, 4], ['guette', 3, 6], ['mange', 2.5, 11], ['rugit', 2, 2.5]] },
  diplo: { walk: 1.7, turn: 0.35, look: 0.5, r: 5, hip: [5.6, -2.32], roar: 3, acts: [['broute', 4, 14], ['feuille', 3, 11], ['cabre', 1.2, 6.5], ['fouet', 1.2, 6]] },
};
/** Rayon du territoire d'un groupe (m). */
export const RANGE = 38;

const choose = (G, r) => { let t = r() * G.acts.reduce((a, e) => a + e[1], 0); for (const e of G.acts) if ((t -= e[1]) <= 0) return e; return G.acts[0]; };

/** Le groupe d'un lieu h {kind, n, x, z, seed}. free(x, z) : peut-il se tenir là ? r : tirage 0–1. */
export function pack(h, S, free, r) {
  const one = Math.floor(r() * S.coats.length) % S.coats.length, out = [], a0 = r() * TAU;
  for (let i = 0; i < h.n; i++) {
    let x = h.x, z = h.z;
    for (let k = 0; i && k < 12; k++) { const a = a0 + i * 2.4 + k * 0.7, d = S.gap * (1 - 0.04 * k), u = h.x + Math.sin(a) * d, v = h.z + Math.cos(a) * d; if (free(u, v) && out.every((m) => Math.hypot(m.x - u, m.z - v) > S.gap * 0.7)) { x = u; z = v; break; } }
    if (i && x === h.x) continue;      // pas de place pour lui
    const m = { kind: h.kind, herd: h, i, giant: true, x, z, yaw: a0 + (r() - 0.5) * 1.2, v: 0, size: S.size[0] + (S.size[1] - S.size[0]) * (i ? r() : 1), coat: S.coats[one], seed: r() * 40, head: 0, look: 0, phase: r(), gait: 0, lie: 0,
      state: 'marche', t: 0, T: 0, to: null, pose: [0, 0, 0, 0], call: '', thud: 0 };
    if (r() < 0.6) { const e = choose(GIANTS[h.kind], r); m.state = e[0]; m.T = e[2] * (0.7 + 0.6 * r()); }
    out.push(m);
  }
  return out;
}

// où aller : un point du territoire que l'on rejoint tout droit ; le troupeau suit son premier
function goal(m, S, free, r) {
  const h = m.herd;
  for (let k = 0; k < 10; k++) {
    const a = r() * TAU, lead = m.i && h.to && k < 6 ? h.to : null, d = lead ? S.gap * (0.8 + 0.5 * r()) : RANGE * Math.sqrt(r()), x = (lead || h).x + Math.sin(a) * d, z = (lead || h).z + Math.cos(a) * d, l = Math.hypot(x - m.x, z - m.z);
    if (l < 12 || Math.hypot(x - h.x, z - h.z) > RANGE) continue;
    let ok = true; for (let q = 4; ok && q <= l + 5; q += 5) ok = free(m.x + (x - m.x) * q / l, m.z + (z - m.z) * q / l);
    if (ok) return { x, z };
  }
  return null;
}

/** Fait vivre un dinosaure pendant dt. env.free(x, z) : peut-il se tenir là ? near : les autres du groupe ; r : tirage 0–1. Demande un cri (m.call : 'rugit', 'appel') et un choc au sol (m.thud). */
export function roam(m, S, dt, env, near, r) {
  const G = GIANTS[m.kind], big = m.kind === 'trex', t = m.t += dt; let go = 0, aim = m.yaw, head = -0.05, jaw = 0, pitch = 0, whip = 0, look = 0.35 * G.look * Math.sin(t * 0.5 + m.seed);
  const be = (state, T) => { m.state = state; m.t = 0; m.T = T; m.to = null; }, k = ease(t / 1.2) * ease((m.T - t) / 1.2);

  if (m.state === 'marche') {
    if (!m.to) { m.to = goal(m, S, env.free, r); if (!m.i) m.herd.to = m.to; }
    const l = m.to ? Math.hypot(m.to.x - m.x, m.to.z - m.z) : 0;
    if (!m.to || l < 4 || t > 45 || m.stuck) { m.stuck = false; const e = choose(G, r); be(e[0], e[2] * (0.7 + 0.6 * r())); } else { aim = Math.atan2(m.to.x - m.x, m.to.z - m.z); go = G.walk; }
    head = big ? 0.10 + 0.10 * Math.sin(t * 0.7 + m.seed) : 0.15 + 0.15 * Math.sin(t * 0.35 + m.seed);
  } else if (m.state === 'flaire') { head = 0.6 * k; look = 0.45 * G.look * Math.sin(t * 1.3 + m.seed) * k;      // le nez au sol, d'un côté puis de l'autre
  } else if (m.state === 'guette') { head = -0.16 * k; look = G.look * Math.sin(t * 0.8 + m.seed) * k; jaw = 0.08 + 0.06 * Math.sin(t * 2.2);      // tête haute, il scrute l'horizon
  } else if (m.state === 'mange') {
    // il arrache, relève la tête, mâche
    const q = (t % 3.6) / 3.6, down = q < 0.55 ? 1 : 1 - ease((q - 0.55) / 0.12) * ease((1 - q) / 0.12); head = (0.35 + 0.45 * down + (q < 0.55 ? 0.05 * Math.sin(t * 9) : 0)) * k; jaw = (0.12 + 0.16 * Math.abs(Math.sin(t * (down > 0.5 ? 2.6 : 5)))) * k; look = (q < 0.55 ? 0.12 * Math.sin(t * 5) : 0.1) * k;
  } else if (m.state === 'rugit') {
    // le buste levé, la gueule grande ouverte
    if (t < dt * 1.5) m.call = 'rugit';
    const u = ease(t / 0.45) * ease((G.roar - t) / 0.5); jaw = 0.62 * u; pitch = 0.17 * u; head = -0.28 * u + 0.05 * u * Math.sin(t * 26); look = 0;
    m.T = G.roar;
  } else if (m.state === 'broute') { head = (0.95 + 0.08 * Math.sin(t * 1.6)) * k; look = G.look * Math.sin(t * 0.4 + m.seed) * k; go = t > 3 && t < m.T - 3 && Math.sin(t * 0.9) > 0.3 ? 0.35 : 0;      // il balaie l'herbe, un pas de temps en temps
  } else if (m.state === 'feuille') { head = (-0.22 + 0.05 * Math.sin(t * 1.1)) * k; look = 0.8 * G.look * Math.sin(t * 0.3 + m.seed);      // le cou dressé
  } else if (m.state === 'cabre') {
    // debout sur les pattes arrière, puis il retombe de tout son poids
    const u = t < 3.1 ? ease(t / 1.6) : 1 - ease((t - 3.1) / 0.55) ** 2; pitch = 0.52 * u; head = -0.12 + 0.35 * u; look = 0; m.T = 6.5;
    if (t - dt < 0.4 && t >= 0.4) m.call = 'appel'; if (t >= 3.6 && t - dt < 3.6) m.thud = 1;
  } else if (m.state === 'fouet') { head = 0.1; whip = 0.045 * Math.sin(clamp((t % 3) / 1.4, 0, 1) * TAU); }
  if (m.state !== 'marche' && m.t > m.T) be('marche', 0);

  /* --- le mouvement : il accélère et tourne comme une bête de plusieurs tonnes, en marchant --- */
  const off = wrap(aim - m.yaw); if (Math.abs(off) > 1.1) go *= 0.45;
  m.v += clamp(go - m.v, -3 * dt, (big ? 1.6 : 0.9) * dt); if (m.v < 0.02 && !go) m.v = 0;
  if (go) m.yaw = wrap(m.yaw + clamp(off, -1, 1) * Math.min(1, m.v / G.walk + 0.45) * G.turn * dt);
  if (m.v > 0) {
    const s = Math.sin(m.yaw), c = Math.cos(m.yaw), x = m.x + s * m.v * dt, z = m.z + c * m.v * dt, d = (n) => Math.hypot(n.x - x - s * 4, n.z - z - c * 4);
    if (env.free(x + s * G.r, z + c * G.r) && !near.some((n) => n !== m && d(n) < 9 && d(n) < Math.hypot(n.x - m.x - s * 4, n.z - m.z - c * 4))) { m.x = x; m.z = z; m.moved = true; m.held = 0; }
    else { m.v = Math.max(0, m.v - 5 * dt); m.held = (m.held || 0) + dt; if (m.held > 12) { m.held = 0; m.stuck = true; } }      // l'obstacle est devant : il se détourne, ou renonce
  }
  const step = S.step * clamp(m.v / G.walk, 0, 1);
  m.gait += (step - m.gait) * Math.min(1, dt * 4); m.phase = (m.phase + dt * m.v / (4 * Math.max(0.4 * S.step, m.gait))) % 1;
  const P = m.pose, soft = (x, y, w) => x + (y - x) * (1 - Math.exp(-dt * w));
  m.head = soft(m.head, head, big ? 7 : 1.6);
  P[0] = soft(P[0], look, big ? 4 : 1.4); P[1] = soft(P[1], jaw, 14); P[2] = m.state === 'fouet' ? whip : soft(P[2], 0, 3); P[3] = m.state === 'cabre' ? pitch : soft(P[3], pitch, 5);
  return m;
}
