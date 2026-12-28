/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — vie des dinosaures, sans affichage (tests/realiste-geants.test.js ; js/fauna.js les montre). Chacun se place dans le repère de la route :
   s (m le long du parcours), lat (m depuis l'axe, toujours > 0), side (de quel côté) et a, sa direction : 0 dans le sens de la course, π/2 face à la route, π à la
   rencontre des coureurs. Il ne se tourne qu'en passant face à la route : sa queue ne la balaie jamais.
     tyrannosaure : il rôde ; la course approche : il vient au bord et rugit, traverse la route devant elle si tout le monde a le temps de passer après lui, puis court à côté des coureurs
       en claquant des mâchoires ;
     diplodocus : le troupeau marche ; l'un tend le cou au-dessus de la route et la course passe dessous, un autre se cabre et retombe, un troisième fait claquer sa queue. */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

/** walk, run (m/s), turn (rad/s), look : le cou se tourne d'autant (rad), r : demi-longueur du corps, sans la queue (m), hip : hauteur et avancée du bassin (m), roar : durée du cri (s). */
export const GIANTS = {
  trex: { walk: 2.6, run: 13.5, turn: 1.25, look: 0.8, r: 6, hip: [5.2, 0], roar: 2.5, width: 1.7 },
  diplo: { walk: 1.7, run: 2.4, turn: 0.55, look: 0.5, r: 5, hip: [5.6, -2.32], roar: 3, width: 2.3 },
};
const SHOW = 200;           // m : la course est annoncée, le spectacle commence
const BERTH = 14;           // m : place laissée aux coureurs, avant et après une traversée

/** Le groupe d'un lieu h {kind, n, s, lat (signé), seed}. r : tirage 0–1. */
export function pack(h, S, r) {
  const side = h.lat < 0 ? -1 : 1, one = Math.floor(r() * S.coats.length) % S.coats.length, out = [];
  for (let i = 0; i < h.n; i++) {
    out.push({ kind: h.kind, herd: h, i, giant: true, side, s: h.s + S.gap * (i % 2 ? 1 : -1) * Math.ceil(i / 2), lat: Math.abs(h.lat) + 4 * (i % 2), a: 0.3 + 0.8 * r(), v: 0, x: 0, z: 0, yaw: 0, size: S.size[0] + (S.size[1] - S.size[0]) * (i ? r() : 1),
      coat: S.coats[one], seed: r() * 40, head: 0, phase: r(), gait: 0, lie: 0, state: 'rode', t: 0, to: null, pose: [0, 0, 0, 0], jaw: 0, snap: 2, whip: 0, rear: 0, met: false, call: '', thud: 0 });
  }
  return out;
}

/** Tout le monde a-t-il le temps de laisser passer une bête qui coupe la route en m.s pendant T secondes ? riders : [{s, v}]. */
export const clearFor = (m, T, riders) => riders.every((q) => { const g = m.s - q.s; return g < -BERTH || g > BERTH + q.v * T; });

/**
 * Fait vivre un dinosaure pendant dt. race : {s, v (m/s le long de la route, tels qu'on les voit), riders [{s, v}]} ; env : {half(s) : demi-chaussée, free(s, lat signé, cross) : peut-il
 * se tenir là ?} ; r : tirage 0–1. Demande un cri (m.call : 'rugit', 'traverse', 'course', 'appel') et un choc au sol (m.thud).
 */
export function roam(m, S, dt, race, env, r) {
  const G = GIANTS[m.kind], edge = env.half(m.s), g = m.s - race.s, near = g < SHOW && g > -15 && race.v > 1;
  m.t += dt;
  if (g > SHOW + 60 || g < -180) m.met = false;
  let go = 0, aim = m.a, head = -0.05, jaw = 0, pitch = 0, watch = near ? 1 : 0, cross = false;
  const be = (state) => { m.state = state; m.t = 0; }, steer = (lat, along) => clamp((m.lat - lat) * 0.22, -0.5, 0.9) * (along ? 0.6 : 1);
  if (near && !m.met) { m.met = true; m.roared = false; m.up = 0; m.cut = r() < 0.65; be(m.kind === 'trex' ? 'guette' : ['arche', 'cabre', 'fouet'][m.i % 3]); }

  if (m.state === 'rode') {
    // d'un point à l'autre, dans une bande au bord de la route ; une halte courte, le nez au sol
    if (!m.to || m.stuck) { m.to = { s: m.herd.s + (m.i % 2 ? 14 : -14) + 34 * (r() - 0.5) * (m.stuck ? 2 : 1), lat: edge + S.clear - 2 + 12 * r() }; m.stuck = false; m.t = 0; }
    const ds = m.to.s - m.s, dl = m.lat - m.to.lat;
    if (Math.hypot(ds, dl) < 4 || m.t > 24) { m.to = null; be('flaire'); } else { go = G.walk; const q = Math.atan2(dl, ds); aim = clamp(q < -Math.PI / 2 ? q + 2 * Math.PI : q, -0.55, Math.PI + 0.55); }
    head = 0.10 + 0.10 * Math.sin(m.t * 0.7 + m.seed); if (m.kind === 'diplo') head = 0.25 + 0.3 * Math.sin(m.t * 0.35 + m.seed);
  } else if (m.state === 'flaire') {
    head = (m.kind === 'trex' ? 0.6 : 1.0) * ease(m.t / 0.9) * ease((3 - m.t) / 0.9); if (m.t > 3) be('rode');
  } else if (m.state === 'rugit') {
    // face à la route, le buste levé, la gueule grande ouverte
    if (m.t < dt * 1.5) m.call = 'rugit';
    const k = ease(m.t / 0.45) * ease((G.roar - m.t) / 0.5); aim = m.aim; jaw = 0.62 * k; pitch = 0.17 * k; head = -0.28 * k + 0.05 * k * Math.sin(m.t * 26);
    if (m.t > G.roar) be(m.next || 'rode');
  } else if (m.state === 'guette') {
    // il vient au bord et marche à la rencontre des coureurs, la tête basse, puis leur rugit au nez ; il ne reste jamais planté là
    const bank = edge + 8.5, T = Math.abs(m.a - Math.PI / 2) / G.turn + (m.lat + edge + 11) / 9 + 1.6, shy = clamp(race.v * 6, 45, 95);
    aim = m.lat > bank + 5 ? 1.7 : clamp(Math.PI - 0.35 - (bank - m.lat) * 0.12, 1.7, Math.PI + 0.3); go = G.walk * (m.lat > bank + 5 ? 1.7 : 1); head = 0.18 + 0.05 * Math.sin(m.t * 1.7); jaw = 0.10 + 0.10 * Math.sin(m.t * 2.6);
    if (m.stuck || (!m.roared && g < shy)) { m.stuck = false; m.roared = true; m.aim = 2.0; m.next = 'tourne'; be('rugit'); }
    if (m.cut && g < BERTH + race.v * T + 30 && env.free(m.s, -m.side * (edge + 11), true) && clearFor(m, T, race.riders)) { be('traverse'); m.call = 'traverse'; }
  } else if (m.state === 'tourne') {
    // il se retourne et part avec eux
    aim = 0.1; go = m.a < 1.2 ? G.run : 1.2; head = 0.1; jaw = 0.25; if (m.a < 0.5 || g < 6) { m.roared = false; be('course'); m.call = 'course'; }
  } else if (m.state === 'traverse') {
    cross = true; aim = m.gone ? -Math.PI / 2 : Math.PI / 2; go = Math.abs(m.a - aim) < 0.35 ? 9 : 1.5; head = 0.16; jaw = 0.3 + 0.2 * Math.sin(m.t * 5); pitch = -0.08;
    if (m.gone && m.lat > edge + 10.5) { m.gone = m.roared = m.cut = false; be(g > 60 ? 'guette' : g > 0 ? 'tourne' : 'rode'); }
  } else if (m.state === 'course') {
    // à hauteur des coureurs, un peu devant, au ras du bas-côté
    aim = steer(edge + 6.5, true); go = clamp(race.v + 0.5 * (9 - g), G.walk, G.run); if (g > 26) go = G.walk;
    head = 0.12; pitch = -0.10 * clamp(m.v / 8, 0, 1); m.snap -= dt; if (m.snap < -0.7) m.snap = 1.1 + 1.6 * r();
    const bite = m.snap < 0 ? Math.sin(Math.min(1, -m.snap / 0.7) * Math.PI) : 0; jaw = 0.16 + 0.42 * bite; head += 0.22 * bite; if (m.snap < 0) watch = 1.6;
    if (m.t > 14 || g < -45 || m.stuck) { m.stuck = false; m.aim = 0.75; m.next = 'rode'; be('rugit'); }
  } else if (m.state === 'arche') {
    // le cou en arche au-dessus de la route : la course passe dessous
    const bank = edge + 5.6, there = m.lat < bank + 1; aim = there || m.lat < bank + 5 ? Math.PI / 2 : 1.2; go = there ? 0 : G.run;
    head = there ? 0.40 + 0.07 * Math.sin(m.t * 0.9) : 0.15; if (there && !m.roared) { m.roared = true; m.call = 'appel'; }
    if (g < -28 || m.stuck) { m.stuck = m.roared = false; be('rode'); }
  } else if (m.state === 'cabre') {
    // debout sur les pattes arrière, puis il retombe de tout son poids
    aim = 1.25; if (g < 120 || m.up) {
      const u = m.up = (m.up || 0) + dt, k = u < 3.1 ? ease(u / 1.6) : 1 - ease((u - 3.1) / 0.55) ** 2; pitch = 0.52 * k; head = -0.12 + 0.35 * k; if (u - dt < 0.4 && u >= 0.4) m.call = 'appel';
      if (u >= 3.6 && u - dt < 3.6) m.thud = 1; if (u > 6.5) m.up = 0;
    } else { go = G.walk; aim = steer(edge + 15); }
    if (g < -25 && !m.up) be('rode');
  } else if (m.state === 'fouet') {
    aim = steer(edge + 17, true); go = G.walk; head = 0.1; m.crack = (m.crack || 0) + dt; m.whip = 0.045 * Math.sin(clamp(m.crack / 1.4, 0, 1) * 2 * Math.PI); if (m.crack > 3.2) m.crack = 0;
    if (g < -25 || m.stuck) { m.stuck = false; be('rode'); }
  }

  return roamEnd(m, S, G, dt, env, edge, g, { go, aim, head, jaw, pitch, watch, cross });
}

function roamEnd(m, S, G, dt, env, edge, g, { go, aim, head, jaw, pitch, watch, cross }) {
  /* --- le mouvement : il accélère et tourne comme une bête de plusieurs tonnes --- */
  m.v += clamp(go - m.v, -6 * dt, (m.kind === 'trex' ? 4.2 : 0.9) * dt); if (m.v < 0.02 && !go) m.v = 0;
  m.a += clamp(aim - m.a, -G.turn * dt, G.turn * dt);
  if (m.v > 0) {
    const s = m.s + m.v * Math.cos(m.a) * dt, l = cross ? m.lat - m.v * Math.sin(m.a) * dt : Math.max(Math.min(m.lat, edge + 5), m.lat - m.v * Math.sin(m.a) * dt), f = G.r * (cross ? 0 : 1);
    if (env.free(s + f * Math.cos(m.a), m.side * Math.max(edge + G.width, l - f * Math.sin(m.a)), cross)) { m.s = s; m.lat = l; m.moved = true; } else { m.v = Math.max(0, m.v - 9 * dt); if (m.v < 0.5) m.stuck = true; }
    // au milieu de la route, il change de côté : même direction, l'autre repère
    if (m.lat < 0) { m.lat = -m.lat; m.side = -m.side; m.a = -m.a; m.gone = true; }
  }
  const run = m.v > G.walk * 1.6, step = S.step * clamp(m.v / G.walk, 0, run ? 1.9 : 1);
  m.gait += (step - m.gait) * Math.min(1, dt * 4); m.phase = (m.phase + dt * m.v / (4 * Math.max(0.4 * S.step, m.gait))) % 1;
  // le regard : vers le coureur suivi, dans la limite du cou
  const want = watch ? clamp((Math.atan2(m.lat, -g) - m.a) * Math.min(1, watch), -G.look, G.look) : 0.35 * G.look * Math.sin(m.t * 0.5 + m.seed), P = m.pose, soft = (x, y, w) => x + (y - x) * (1 - Math.exp(-dt * w));
  m.look = soft(m.look || 0, want, m.kind === 'trex' ? 4 : 1.4); m.head = soft(m.head, head, m.kind === 'trex' ? 7 : 1.6);
  P[0] = m.look; P[1] = soft(P[1], jaw, 14); P[2] = m.state === 'fouet' ? m.whip : soft(P[2], 0, 3); P[3] = m.state === 'cabre' ? pitch : soft(P[3], pitch, 5);
  return m;
}
