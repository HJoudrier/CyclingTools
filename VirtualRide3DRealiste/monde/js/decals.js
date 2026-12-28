/* Virtual Ride 3D Réaliste — décalcomanies de la route : réparations d'enrobé, fissures colmatées au bitume, taches d'huile, traces de
   freinage, plaques d'égout et avaloirs des villages, passages piétons, lignes d'arrivée, de sprint et de sommet, encouragements
   peints par le public dans les montées (mots génériques, cœurs, flèches ; jamais de nom de personne).
   Elles ne sont pas posées sur des maillages transparents : une texture de données range, pour chaque tranche de 8 m de route, les
   décalcomanies qui la touchent (quatre au plus), et le shader de la route les applique à la matière elle-même avant l'éclairage
   (« clustered decals »). Pas de tri, pas de scintillement avec la chaussée, et elles entrent dans le G-buffer : la peinture suit le
   grain, s'use avec lui, reçoit les ombres, la pluie et les reflets.
     placeDecals(monde) : la liste, déterministe d'après la graine ; packDecals(liste, longueur) : la texture ;
     DECALS_GLSL : roadDecals(...) ; decalAtlas() : dessins (r couverture, g teinte, b relief). */
import * as THREE from 'three';

/** Longueur d'une tranche de route (m), décalcomanies au plus par tranche, repli de l'abscisse dans les shaders (m). */
export const CELL = 8, PER_CELL = 4, WRAP = 4000;
export const KIND_D = { PAINT: 0, PATCH: 1, TAR: 2, OIL: 3, IRON: 4, BARS: 5, SKID: 6 };

const A = 1024;   // côté de l'atlas (px)
/** Dessins de l'atlas : rectangle en pixels ; ratio = largeur / hauteur. */
export const ART = {
  allez: [0, 0, 512, 128, 'ALLEZ'], allez2: [512, 0, 512, 128, 'ALLEZ!'],
  hop: [0, 128, 512, 128, 'HOP HOP'], vasy: [512, 128, 512, 128, 'VAS-Y'],
  courage: [0, 256, 512, 128, 'COURAGE'], bravo: [512, 256, 512, 128, 'BRAVO'],
  arrivee: [0, 384, 512, 128, 'ARRIVEE'], plus: [512, 384, 512, 128, 'A FOND!'],
  coeur: [0, 512, 256, 256], etoile: [256, 512, 256, 256], fleche: [512, 512, 256, 256], soleil: [768, 512, 256, 256],
  plaque: [0, 768, 256, 256], avaloir: [256, 768, 256, 256],
};

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Décalcomanies de tout le parcours. world : { seed, route, landscape, points, halfAt(s), surfaceAt(s) }.
 * Chacune : { s, u, hv, hu (demi-dimensions le long et en travers, m), rot, kind, a (force), seed, rect, tint }.
 */
export function placeDecals(world) {
  const { route: R, landscape: L } = world, rnd = mulberry(Math.imul(world.seed ^ 0x51ed27, 2654435761)), out = [];
  const paved = (s) => { const k = world.surfaceAt(s); return k === 'asphalt' || k === 'smooth' || k === 'rough' || k === 'wet'; };
  const idx = (s) => Math.max(0, Math.min(R.n - 1, Math.round(s / R.spacing)));
  const add = (o) => { out.push(Object.assign({ u: 0, rot: 0, a: 1, seed: rnd(), rect: null, tint: [0.62, 0.61, 0.57] }, o)); };
  const T = KIND_D, vill = (s) => (L.villageW ? L.villageW[idx(s)] : 0);
  const s0 = 10, s1 = R.sEnd;
  // réparations, bitume, huile, freinages : au fil de la route, selon son état
  for (let s = s0; s < s1; s += 6 + rnd() * 6) {
    const r = rnd(), k = world.surfaceAt(s), h = world.halfAt(s), side = rnd() < 0.5 ? -1 : 1;
    if (!paved(s) || k === 'smooth') continue;
    const bad = k === 'rough' ? 3.2 : 1;
    if (r < 0.055 * bad) {
      // tranchée en travers, ou rectangle repris dans une trace de roues
      if (rnd() < 0.35) add({ s, u: side * h * 0.45, hv: 0.28 + rnd() * 0.35, hu: h * 0.5, rot: (rnd() - 0.5) * 0.12, kind: T.PATCH, a: 0.6 + rnd() * 0.4 });
      else add({ s, u: side * (0.5 + rnd() * (h - 1.1)), hv: 0.5 + rnd() * 1.6, hu: 0.3 + rnd() * 0.45, rot: (rnd() - 0.5) * 0.1, kind: T.PATCH, a: 0.55 + rnd() * 0.45 });
    } else if (r < 0.24 * Math.min(2.2, bad)) {
      const along = rnd() < 0.6;
      add({ s, u: along ? side * rnd() * h * 0.8 : side * h * 0.4, hv: along ? 1.4 + rnd() * 2.6 : 0.35, hu: along ? 0.3 : h * 0.55, rot: (rnd() - 0.5) * 0.35, kind: T.TAR, a: 0.7 + rnd() * 0.3, tint: [along ? 1 : 0, 0, 0] });
    } else if (r > 0.955) add({ s, u: side * h * 0.5 + (rnd() - 0.5) * 0.5, hv: 0.2 + rnd() * 0.45, hu: 0.15 + rnd() * 0.3, rot: rnd() * 3, kind: T.OIL, a: 0.35 + rnd() * 0.4 });
    const i = idx(s);
    if (R.grade[i] < -0.035 && Math.abs(R.curv[Math.min(R.n - 1, i + 6)]) > 1 / 45 && rnd() < 0.22) add({ s, u: side * h * 0.5, hv: 3 + rnd() * 4, hu: 0.85, rot: (rnd() - 0.5) * 0.04, kind: T.SKID, a: 0.35 + rnd() * 0.35 });
  }
  // villages : regards et avaloirs, passage piéton
  let lastCross = -1e9;
  for (let s = s0; s < s1; s += 22 + rnd() * 18) {
    if (vill(s) < 0.3 || !paved(s) || L.bridgeMask[idx(s)]) continue;
    const h = world.halfAt(s), side = rnd() < 0.5 ? -1 : 1;
    if (vill(s) > 0.7 && s - lastCross > 160 && Math.abs(R.curv[idx(s)]) < 1 / 80) { lastCross = s; add({ s, u: 0, hv: 1.25, hu: h - 0.3, kind: T.BARS, a: 0.85, tint: [0.5, 1, 0] }); }
    else if (rnd() < 0.6) add({ s, u: side * (0.4 + rnd() * (h - 1.2)), hv: 0.36, hu: 0.36, rot: rnd() * 6, kind: T.IRON, a: 1, rect: ART.plaque });
    else add({ s, u: side * (h - 0.42), hv: 0.32, hu: 0.24, kind: T.IRON, a: 1, rect: ART.avaloir });
  }
  // encouragements peints dans les montées classées : plus serrés vers le sommet, lisibles en montant
  const words = [ART.allez, ART.allez, ART.allez2, ART.hop, ART.vasy, ART.courage, ART.bravo, ART.plus], signs = [ART.coeur, ART.coeur, ART.etoile, ART.fleche, ART.soleil];
  const cols = [[0.62, 0.61, 0.57], [0.62, 0.61, 0.57], [0.62, 0.61, 0.57], [0.58, 0.42, 0.06], [0.55, 0.20, 0.05]];
  const koms = (world.points && world.points.koms) || [], ups = koms.length ? koms : (R.climbs || []).map((c) => ({ s0: R.toS(c.d0), s1: R.toS(c.d1), cat: c.cat }));
  for (const c of ups) {
    const len = c.s1 - c.s0;
    if (c.cat > 3 || len < 800) continue;
    for (let s = c.s0 + len * 0.35; s < c.s1 - 25;) {
      const f = (s - c.s0) / len;
      s += (rnd() < 0.35 ? 9 : 40 + 190 * (1 - f)) * (0.6 + 0.8 * rnd());
      if (s >= c.s1 - 25 || !paved(s) || vill(s) > 0.3) continue;
      const h = world.halfAt(s), word = rnd() < 0.72, rect = word ? words[Math.floor(rnd() * words.length)] : signs[Math.floor(rnd() * signs.length)];
      // dans une seule voie, entre la ligne médiane et la rive ; le plus souvent à droite, celle des coureurs
      const free = h - 0.62, hu = word ? Math.min(free / 2, 0.85 + rnd() * 0.45) : 0.4 + rnd() * 0.35, side = rnd() < 0.72 ? 1 : -1;
      add({ s, u: side * (0.14 + hu + rnd() * Math.max(0, free - 2 * hu)), hv: word ? hu * (0.46 + rnd() * 0.2) : hu * (1.1 + rnd() * 0.4), hu, rot: (rnd() - 0.5) * 0.06, kind: T.PAINT, a: 0.35 + rnd() * 0.45, rect, tint: cols[Math.floor(rnd() * cols.length)] });
    }
  }
  // lignes de la course
  const line = (s, hv, mode, a) => { if (s > 0 && s < s1 && paved(s)) add({ s, hv, hu: world.halfAt(s) - 0.05, kind: T.BARS, a, tint: [mode, 0, 0] }); };
  const P = world.points || {};
  for (const s of P.sprints || []) line(s, 0.2, 2, 0.95);
  for (const k of koms) line(k.s1, 0.2, 2, 0.95);
  const fin = R.toS ? R.toS(R.length) : s1 - 1;
  line(fin, 0.5, 3, 1);
  if (paved(fin - 9)) for (const side of [-1, 1]) { const w = (world.halfAt(fin) - 0.62) / 2; add({ s: fin - 9, u: side * (0.14 + w), hv: 0.7, hu: w, kind: T.PAINT, a: 0.95, rect: ART.arrivee }); }
  return out.sort((a, b) => a.s - b.s);
}

/** Range les décalcomanies dans une texture flottante : 4 pixels chacune, puis une ligne d'indices par tranche de route. */
export function packDecals(list, length) {
  const W = 1024, nc = Math.ceil(length / CELL) + 1, rows = Math.ceil(Math.max(1, list.length) * 4 / W), H = rows + Math.ceil(nc / W);
  const data = new Float32Array(W * H * 4), cells = rows * W * 4;
  data.fill(-1, cells);
  let dropped = 0;
  list.forEach((d, i) => {
    const r = d.rect, v = d.s % WRAP;
    data.set([v, d.u, d.hv, d.hu, d.rot, d.kind, d.a, d.seed, r ? r[0] / A : 0, r ? r[1] / A : 0, r ? r[2] / A : 0, r ? r[3] / A : 0, d.tint[0], d.tint[1], d.tint[2], 0], i * 16);
    const e = Math.abs(d.hv * Math.cos(d.rot)) + Math.abs(d.hu * Math.sin(d.rot)) + 0.1;
    for (let c = Math.max(0, Math.floor((d.s - e) / CELL)); c <= Math.min(nc - 1, Math.floor((d.s + e) / CELL)); c++) {
      let k = 0;
      while (k < PER_CELL && data[cells + c * 4 + k] >= 0) k++;
      if (k < PER_CELL) data[cells + c * 4 + k] = i; else dropped++;
    }
  });
  return { data, width: W, height: H, cellRow: rows, dropped };
}

/* ---------------------------------------------------------------- dessins */

// lettres tracées au rouleau, dans une case de 4 × 6 : une suite de traits (x, y)
const GLYPH = {
  A: [[0, 6, 2, 0, 4, 6], [0.8, 4, 3.2, 4]], B: [[0, 0, 0, 6, 3, 6, 4, 4.6, 3, 3, 0, 3], [0, 0, 2.8, 0, 3.6, 1.5, 3, 3]], C: [[4, 0.8, 2.8, 0, 1, 0, 0, 1.5, 0, 4.5, 1, 6, 2.8, 6, 4, 5.2]],
  D: [[0, 0, 0, 6, 2.6, 6, 4, 4.4, 4, 1.6, 2.6, 0, 0, 0]], E: [[4, 0, 0, 0, 0, 6, 4, 6], [0, 3, 3.2, 3]], F: [[4, 0, 0, 0, 0, 6], [0, 3, 3.2, 3]], G: [[4, 0.8, 2.8, 0, 1, 0, 0, 1.5, 0, 4.5, 1, 6, 3, 6, 4, 5, 4, 3.3, 2.4, 3.3]],
  H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]], I: [[2, 0, 2, 6]], L: [[0, 0, 0, 6, 4, 6]], N: [[0, 6, 0, 0, 4, 6, 4, 0]], O: [[1.2, 0, 0, 1.5, 0, 4.5, 1.2, 6, 2.8, 6, 4, 4.5, 4, 1.5, 2.8, 0, 1.2, 0]],
  P: [[0, 6, 0, 0, 3, 0, 4, 1.4, 3, 3, 0, 3]], R: [[0, 6, 0, 0, 3, 0, 4, 1.4, 3, 3, 0, 3], [1.8, 3, 4, 6]], S: [[4, 0.8, 2.8, 0, 1.2, 0, 0, 1.4, 1, 2.8, 3, 3.2, 4, 4.6, 2.8, 6, 1.2, 6, 0, 5.2]], U: [[0, 0, 0, 4.6, 1.2, 6, 2.8, 6, 4, 4.6, 4, 0]],
  V: [[0, 0, 2, 6, 4, 0]], Y: [[0, 0, 2, 3, 4, 0], [2, 3, 2, 6]], Z: [[0, 0, 4, 0, 0, 6, 4, 6]], '-': [[0.8, 3, 3.2, 3]], '!': [[2, 0, 2, 4.2], [2, 5.7, 2, 6]], ' ': [],
};

/** Atlas dessiné dans un canevas : r couverture, g teinte (gris moyen), b relief. */
export function decalAtlas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = A;
  const c = cv.getContext('2d'), rnd = mulberry(77), PI2 = Math.PI * 2;
  c.fillStyle = '#008000'; c.fillRect(0, 0, A, A);
  c.lineJoin = 'round'; c.lineCap = 'butt';
  const paint = '#ff8080';
  for (const [x, y, w, h, text] of Object.values(ART)) {
    if (!text) continue;
    const m = 14, cw = (w - 2 * m) / (text.length * 1.32 - 0.32), ch = h - 2 * m - 6;
    c.strokeStyle = paint; c.lineWidth = Math.min(19, cw * 0.27);
    [...text].forEach((l, i) => {
      const ox = x + m + i * cw * 1.32 + c.lineWidth * 0.3, oy = y + m + 3 + (rnd() - 0.5) * 6, kx = (cw - c.lineWidth * 0.6) / 4, ky = ch / 6, sk = (rnd() - 0.5) * 0.5;
      for (const st of GLYPH[l] || []) {
        c.beginPath();
        for (let k = 0; k < st.length; k += 2) c.lineTo(ox + (st[k] + sk * (st[k + 1] / 6 - 0.5) + (rnd() - 0.5) * 0.16) * kx, oy + (st[k + 1] + (rnd() - 0.5) * 0.16) * ky);
        c.stroke();
      }
    });
  }
  const at = (r, f) => { c.save(); c.translate(r[0] + r[2] / 2, r[1] + r[3] / 2); f(); c.restore(); };
  c.fillStyle = paint; c.strokeStyle = paint;
  at(ART.coeur, () => { c.beginPath(); c.moveTo(0, 95); c.bezierCurveTo(-140, -10, -95, -115, 0, -50); c.bezierCurveTo(95, -115, 140, -10, 0, 95); c.fill(); });
  at(ART.etoile, () => { c.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 44 : 108, a = k * Math.PI / 5 - Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); });
  at(ART.fleche, () => { c.beginPath(); for (const [px, py] of [[0, -110], [85, -15], [32, -15], [32, 108], [-32, 108], [-32, -15], [-85, -15]]) c.lineTo(px, py); c.closePath(); c.fill(); });
  at(ART.soleil, () => { c.lineWidth = 16; c.beginPath(); c.arc(0, 0, 46, 0, PI2); c.stroke(); for (let k = 0; k < 9; k++) { const a = k * PI2 / 9; c.beginPath(); c.moveTo(Math.cos(a) * 66, Math.sin(a) * 66); c.lineTo(Math.cos(a) * 106, Math.sin(a) * 106); c.stroke(); } });
  // plaque de regard : cadre, tampon à relief en damier, trous de levage
  at(ART.plaque, () => {
    const disc = (r, col) => { c.fillStyle = col; c.beginPath(); c.arc(0, 0, r, 0, PI2); c.fill(); };
    disc(124, '#ff4830'); disc(116, '#ff7890'); disc(102, '#ff2800'); disc(97, '#ff6470');
    c.save(); c.beginPath(); c.arc(0, 0, 92, 0, PI2); c.clip(); c.fillStyle = '#ff90c0';
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) c.fillRect(i * 16 - 5 + (j & 1) * 8, j * 14 - 4, 10, 7);
    c.restore();
    c.fillStyle = '#ff1800'; for (const a of [0.6, 0.6 + Math.PI]) { c.beginPath(); c.arc(Math.cos(a) * 78, Math.sin(a) * 78, 8, 0, PI2); c.fill(); }
  });
  at(ART.avaloir, () => { c.fillStyle = '#ff7080'; c.fillRect(-120, -120, 240, 240); c.fillStyle = '#ff1000'; for (let k = -4; k <= 4; k++) c.fillRect(-98, k * 23 - 7, 196, 13); });
  const t = new THREE.CanvasTexture(cv);
  Object.assign(t, { colorSpace: THREE.NoColorSpace, flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 });
  return t;
}

/** Uniformes du shader de la route pour ces décalcomanies. */
export function decalUniforms(world) {
  const list = placeDecals(world), p = packDecals(list, (world.route.n - 1) * world.route.spacing);
  const tex = new THREE.DataTexture(p.data, p.width, p.height, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return { count: list.length, uniforms: { uDecD: { value: tex }, uDecA: { value: decalAtlas() }, uDecRow: { value: p.cellRow } } };
}

/**
 * GLSL : roadDecals modifie la matière (réparations, bitume, huile, fonte) et renvoie dans pc / pa la peinture à poser ensuite.
 * uv2 : (u, v) en m ; cellF : abscisse / 8 m ; g1, g2 : dérivées de uv2 ; h : hauteur de l'enrobé ; tn : normale (repère u, v).
 */
export const DECALS_GLSL = /* glsl */`
uniform highp sampler2D uDecD;
uniform sampler2D uDecA;
uniform float uDecRow;
vec4 decFetch(float i) { return texelFetch(uDecD, ivec2(int(mod(i, 1024.0)), int(floor(i / 1024.0))), 0); }
void roadDecals(vec2 uv2, float cellF, vec2 g1, vec2 g2, float px, inout vec3 alb, inout float rough, inout vec3 tn, inout float ao, inout float metal, inout float h, out vec3 pc, out float pa) {
  pc = vec3(0.62); pa = 0.0;
  vec4 ids = decFetch(uDecRow * 1024.0 + floor(cellF));
  for (int k = 0; k < ${PER_CELL}; k++) {
    if (ids[k] < 0.0) break;
    vec4 D0 = decFetch(ids[k] * 4.0), D1 = decFetch(ids[k] * 4.0 + 1.0);
    vec2 d = uv2 - D0.yx; d.y -= ${WRAP.toFixed(1)} * floor(d.y / ${WRAP.toFixed(1)} + 0.5);
    float c = cos(D1.x), s = sin(D1.x);
    vec2 q = vec2(c * d.x + s * d.y, -s * d.x + c * d.y), hs = D0.wz;     // repère de la décalcomanie (m) : x en travers, y en long
    if (abs(q.x) > hs.x + 0.12 || abs(q.y) > hs.y + 0.12) continue;
    float kd = D1.y, a = D1.z, sd = D1.w;
    vec4 D3 = decFetch(ids[k] * 4.0 + 3.0);
    if (kd < 0.5 || (kd > 3.5 && kd < 4.5)) {
      // dessin de l'atlas
      vec4 D2 = decFetch(ids[k] * 4.0 + 2.0);
      vec2 t = vec2(q.x / hs.x, -q.y / hs.y) * 0.5 + 0.5;
      if (min(t.x, t.y) < 0.0 || max(t.x, t.y) > 1.0) continue;
      mat2 M = mat2(c, -s, s, c); vec2 sc = vec2(0.5, -0.5) / hs * D2.zw;
      vec2 st = D2.xy + clamp(t, 0.004, 0.996) * D2.zw, e1 = (M * g1) * sc, e2 = (M * g2) * sc;
      vec4 T = textureGrad(uDecA, st, e1, e2);
      if (kd < 0.5) {
        // peinture au rouleau : traînées, manques sur les sommets du grain
        float roll = vnoise(vec2(q.x * 3.0, q.y * 22.0) + sd * 90.0), cv = smoothstep(0.45, 0.62, T.r + 0.10 * (roll - 0.5));
        cv *= smoothstep(1.05 - a, 1.45 - a, 1.0 - h * 0.65 + 0.35 * roll);
        pc = mix(pc, D3.rgb, step(pa, cv)); pa = max(pa, cv);
      } else {
        float hx = textureGrad(uDecA, st + vec2(0.0016, 0.0), e1, e2).b - T.b, hy = textureGrad(uDecA, st + vec2(0.0, 0.0016), e1, e2).b - T.b;
        float m = smoothstep(0.4, 0.6, T.r);
        alb = mix(alb, vec3(0.115, 0.105, 0.098) * (0.25 + 1.5 * T.g), m); rough = mix(rough, 0.55 - 0.18 * T.b, m); metal = m * 0.85 * step(0.2, T.g);
        vec2 nn = vec2(-hx, hy) * 1.8; tn = normalize(mix(tn, vec3(c * nn.x - s * nn.y, s * nn.x + c * nn.y, 1.0), m));
        ao = mix(ao, 0.35 + 0.65 * smoothstep(0.05, 0.35, T.g), m); h = mix(h, T.b, m);
      }
    } else if (kd < 1.5) {
      // réparation : enrobé plus récent, bord scellé d'un cordon de bitume, à peine plus haut que la route
      vec2 e = hs - abs(q); float wob = 0.05 * (vnoise(q * 5.0 + sd * 70.0) - 0.5), b = min(e.x, e.y) + wob, w = max(0.006, px);
      float in1 = smoothstep(-w, w, b), rim = in1 * (1.0 - smoothstep(0.035 - w, 0.035 + w, b));
      vec3 neuf = alb * mix(0.60, 0.88, sd) * vec3(1.0, 1.0, 1.02);
      alb = mix(alb, neuf, in1 * a); alb = mix(alb, vec3(0.022), rim * 0.75 * a); rough = mix(rough, 0.62, rim * a);
      tn = normalize(tn + vec3(-sign(q.x) * step(e.x, e.y), -sign(q.y) * step(e.y, e.x), 0.0) * -0.25 * rim * (1.0 - smoothstep(0.02, 0.06, px)));
    } else if (kd < 2.5) {
      // fissure colmatée : ruban de bitume qui serpente
      float al = D3.r > 0.5 ? q.y : q.x, ac = D3.r > 0.5 ? q.x : q.y, L = D3.r > 0.5 ? hs.y : hs.x;
      float path = 0.34 * (vnoise(vec2(al * 0.9, sd * 50.0)) - 0.5) + 0.12 * (vnoise(vec2(al * 4.1, sd * 80.0)) - 0.5);
      float hw = 0.030 + 0.016 * vnoise(vec2(al * 7.0, sd * 30.0)), w = max(0.004, px * 0.8);
      float m = smoothstep(hw + w, hw - w, abs(ac - path)) * smoothstep(L, L - 0.25, abs(al)) * min(1.0, hw / w);
      alb = mix(alb, vec3(0.020, 0.020, 0.021), m * a * 0.9); rough = mix(rough, 0.62, m * a); tn = normalize(mix(tn, vec3(0.0, 0.0, 1.0), m * 0.7));
      h = mix(h, 0.75, m);
    } else if (kd < 3.5) {
      // tache d'huile
      float r = length(q / hs) + 0.5 * (vnoise(q * 6.0 + sd * 40.0) - 0.5), m = smoothstep(1.0, 0.35, r) * a;
      alb *= 1.0 - 0.62 * m; rough = mix(rough, 0.45, m * 0.8);
    } else if (kd < 5.5) {
      // bandes peintes : 0,5 passage piéton (bandes de 50 cm), 2 ligne simple, 3 arrivée (blanc bordé de damier)
      vec2 e = hs - abs(q); float w = max(0.004, px * 0.7), m = smoothstep(-w, w, min(e.x, e.y));
      vec3 col = vec3(0.64, 0.635, 0.61);
      if (D3.r < 1.0) { float p = abs(fract(q.x + 0.5 * step(0.5, fract(hs.x))) - 0.5); m *= smoothstep(0.25 + w, 0.25 - w, p); }
      else if (D3.r > 2.5) { vec2 g = floor(q / 0.25); col = abs(q.y) > hs.y - 0.25 && mod(g.x + g.y, 2.0) < 0.5 ? vec3(0.02) : col; }
      float worn = smoothstep(0.2, 0.75, vnoise(q * vec2(5.0, 1.1) + sd * 60.0)) * 0.5 + 0.5;
      m *= smoothstep(1.0 - a, 1.3 - a, 1.0 - h * 0.5 + 0.2 * worn);
      pc = mix(pc, col * (0.85 + 0.15 * worn), step(pa, m)); pa = max(pa, m);
    } else {
      // freinage : deux traces de gomme
      float w = max(0.02, px), t1 = smoothstep(0.085 + w, 0.085 - w, abs(abs(q.x) - 0.72)), m = t1 * smoothstep(hs.y, hs.y * 0.5, abs(q.y)) * (0.7 + 0.3 * vnoise(vec2(q.x * 40.0, q.y * 0.6)));
      alb *= 1.0 - 0.5 * m * a; rough -= 0.12 * m * a;
    }
  }
}
`;
