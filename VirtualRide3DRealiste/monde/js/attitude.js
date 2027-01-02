/* author : Hugo Joudrier-Faure */
// Cap, inclinaison et chute d'un coureur, dans les coordonnées de la route : tout est > 0 à droite.
// Le vecteur « à droite » de la route est (−tz, tx) : aller à droite fait donc DIMINUER l'angle de lacet de three.js (yaw = yaw0 − steer),
// et pencher à droite est un roulis positif. Sans three.js : testé dans tests/handling-vues.test.js.

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const num = (x, d) => (Number.isFinite(x) ? x : d);
const TAU = 0.08; // s : même lissage que la position le long de la route (bridge.js, follow)

/**
 * Inclinaison à montrer (rad) pour celle que donne la course, b. La route dessinée est lissée : sa courbure dépasse de dk (1/m, > 0 à droite) celle
 * du calcul, et le coureur tourne avec elle. Sans cette différence, il pencherait dans un virage qu'on ne voit pas, ou à l'envers de celui qu'on voit.
 */
export function leanOn(b, v, dk) { return dk ? clamp(Math.atan(Math.tan(b) + v * v * dk / 9.81), Math.min(b, -0.6), Math.max(b, 0.6)) : b; }

/**
 * Déplacement de côté d'un coureur c à cette image, d'après la trame o. dt : temps réel, dtRace : temps de course (s).
 * Avec la physique des virages (o.h), la course donne le cap et l'inclinaison ; sinon (fantôme, joueur d'une ancienne version) l'écart ne change
 * qu'en roulant, et le cap est celui du déplacement : aucun vélo n'avance de travers. dk : voir leanOn.
 */
export function glide(c, o, dt, dtRace, dk = 0) {
  const tgt = num(c.laneT, 0), k = 1 - Math.exp(-dt / TAU), jump = !c.placed || Math.abs(tgt - c.lat) > 2.5;
  c.placed = true;
  if (o && Number.isFinite(o.h)) {
    c.lat = jump ? tgt : c.lat + (tgt - c.lat) * k;
    c.hdg = num(c.hdg, 0) + (o.h - num(c.hdg, 0)) * k;
    c.bank = num(c.bank, 0) + (leanOn(num(o.b, 0), c.v || 0, dk) - num(c.bank, 0)) * k;
    if (o.fl) c.downSide = o.fl;
    c.down = clamp(num(c.down, 0) + (o.fl ? 1 / 0.45 : -1 / 1.2) * dtRace, 0, 1);
    return c;
  }
  c.bank = undefined; c.down = 0;
  if (jump) { c.lat = tgt; c.hdg = 0; return c; }
  const v = Math.max(0, c.v || 0), most = 0.35 * v * dtRace, d = clamp((tgt - c.lat) * (1 - Math.exp(-dt * 5)), -most, most);
  c.lat += d;
  const h = dtRace > 1e-4 && v > 0.1 ? Math.atan2(d / dtRace, v) : 0;
  c.hdg = num(c.hdg, 0) + (h - num(c.hdg, 0)) * (1 - Math.exp(-dt * 8));
  return c;
}

/**
 * Met à jour a.steer (cap par rapport à la route) et a.roll (inclinaison). o : coureur (glide), v (m/s), kappa (courbure de la route, > 0 à GAUCHE :
 * dérivée du lacet), latV (m/s, sans la trame : démonstration). Renvoie {roll, yaw, down, bend} : roulis et lacet ajoutés par la chute, courbure du
 * guidon (> 0 à gauche).
 */
export function attitude(a, o, dt, v, kappa, latV) {
  const before = a.steer;
  if (o.hdg !== undefined) a.steer = o.hdg;
  else a.steer += (Math.atan2(latV, Math.max(2, v)) - a.steer) * (1 - Math.exp(-dt * 4));
  if (o.bank !== undefined) a.roll = o.bank;
  else {
    // on penche du côté où le vélo tourne : la route, et le cap qui change par rapport à elle (se décaler, c'est pencher d'un côté puis de l'autre)
    const turn = dt > 1e-3 ? clamp((a.steer - before) / dt, -0.3, 0.3) : 0, roll = Math.atan(v * (turn - v * kappa) / 9.81);
    a.roll += (clamp(roll, -0.6, 0.6) - a.roll) * (1 - Math.exp(-dt * 6));
  }
  const p = o.down || 0, down = p * p * (3 - 2 * p), side = o.downSide || 1;
  return {
    down, roll: a.roll + (1.42 * side - a.roll) * down, yaw: -0.6 * side * down,
    bend: o.bank !== undefined ? -clamp(Math.tan(o.bank) * 9.81 / Math.max(9, v * v), -0.5, 0.5) : kappa,
  };
}
