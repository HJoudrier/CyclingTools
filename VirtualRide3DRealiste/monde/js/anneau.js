/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — le vélodrome en plein air d'une arrivée (Roubaix) : la piste en béton et ses lignes, la terrasse du bord haut, les
   panneaux et rambardes, la tribune, la pelouse, le portique, le podium et le public. Forme : Commun/js/monde/anneau.js (relevé), la même que celle que
   suivent la route et le terrain. Le portique et les barrières de l'accès s'ajoutent à ceux de js/roadside.js. */
import * as THREE from 'three';
import { drawn, named, canvasTexture, fit } from './velodrome-track.js';
import { M, hash2 } from './build-kit.js';
import { TEX } from './build-textures.js';

const RAIL = 1.05, GAP = 4.6;                                    // m : rambarde ; demi-ouverture de l'accès
const MARCHE = 0.22, RANGS = [0.6, 1.9, 3.1];                    // terrasse : marches, rangs de public (m du bord haut)
const GRADINS = 8, HAUT = 0.38, PROF = 0.95;                     // tribune
const ADS = [['ROUBAIX', '#f3f1ea', '#13233f'], ['WATTLAS', '#0f2f86', '#ffffff'], ["L'ENFER DU NORD", '#17181d', '#f4c31a'], ['ALLEZ !', '#b3121f', '#ffffff'], ['LES PAVÉS', '#f4c31a', '#15161a'], ['WATTLAS', '#ffffff', '#0f2f86']];

const NOISE = /* glsl */`
float aN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(vh2(i), vh2(i + vec2(1.0, 0.0)), f.x), mix(vh2(i + vec2(0.0, 1.0)), vh2(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
const BETON = (W) => /* glsl */`
{
  vec2 q = vTrk; float px = max(length(vec2(dFdx(q.y), dFdy(q.y))), 1e-4), ps = max(length(vec2(dFdx(q.x), dFdy(q.x))), 1e-4), w = max(px * 0.7, 0.004), ws = max(ps * 0.7, 0.004);
  // dalles de béton coulées en place : teinte de chacune, joints, coulures vers la corde, traces de gomme
  float slab = vh2(vec2(floor(q.x / 5.0), floor(q.y / ${(W / 2).toFixed(3)}))), n = aN(q * vec2(0.35, 1.1)), f = aN(q * vec2(2.6, 9.0));
  vec3 c = vec3(0.415, 0.395, 0.365) * (0.90 + 0.12 * slab + 0.16 * (n - 0.5) + 0.07 * (f - 0.5));
  float jx = abs(fract(q.x / 5.0) - 0.5) * 5.0, jy = abs(q.y - ${(W / 2).toFixed(3)});
  c *= 1.0 - 0.45 * (1.0 - smoothstep(0.012, 0.012 + ws, 2.5 - jx)) / (1.0 + ps * 18.0) - 0.35 * (1.0 - smoothstep(0.012, 0.012 + w, jy)) / (1.0 + px * 18.0);
  c *= 1.0 - 0.14 * exp(-pow((q.y - 1.1) / 0.8, 2.0)) * (0.6 + 0.4 * aN(vec2(q.x * 0.08, q.y * 3.0)));
  float rgh = 0.84;
  if (q.y < 0.0) {
    c = vec3(0.235, 0.225, 0.215) * (0.86 + 0.22 * n + 0.10 * f);                                      // bande plate, en enrobé
    c = mix(c, vec3(0.055, 0.205, 0.420) * (0.86 + 0.2 * n), vLine(q.y, -0.85, -0.02, w));                // côte d'azur
  }
  c = mix(c, vec3(0.025), vLine(q.y, 0.17, 0.23, w));
  c = mix(c, vec3(0.500, 0.035, 0.030), vLine(q.y, 0.87, 0.93, w));
  c = mix(c, vec3(0.035, 0.100, 0.400), vLine(q.y, 2.57, 2.63, w));
  // ligne d'arrivée : blanc bordé de damier ; nom de la ville peint dans les deux lignes droites, lu depuis la pelouse
  float on = step(-0.9, q.y), l = vLine(q.x, -0.5, 0.5, ws) * on; vec2 k = floor(vec2(q.x, q.y) / 0.25);
  vec3 band = abs(q.x) > 0.25 ? vec3(mod(k.x + k.y, 2.0) < 0.5 ? 0.70 : 0.02) : vec3(0.74); c = mix(c, band, l);
  for (int i = 0; i < 2; i++) { vec2 u = vec2((uMot[i] - q.x) / 21.0, (q.y - 3.35) / 2.7); if (u.x > 0.0 && u.x < 1.0 && u.y > 0.0 && u.y < 1.0) c = mix(c, vec3(0.68, 0.67, 0.63), texture2D(uWord, u).r * (0.72 + 0.2 * n)); }
  diffuseColor.rgb = c; hRough = rgh;
}
`;
const TERRE = /* glsl */`
{ vec2 q = vTrk; float n = aN(q * vec2(0.5, 1.4)), f = aN(q * vec2(4.0, 11.0));
  vec3 b = vec3(0.330, 0.320, 0.295) * (0.80 + 0.26 * n + 0.12 * f), g = vec3(0.088, 0.108, 0.036) * (0.72 + 0.6 * f);
  diffuseColor.rgb = mix(b, g, uHerbe * smoothstep(3.5, 6.0, abs(q.x - uPorte)) * smoothstep(0.30, 0.62, n * 0.6 + f * 0.4)); hRough = 0.92; }
`;
const PANNEAU = '{ vec2 u = vec2((gl_FrontFacing ? 1.0 : -1.0) * uSens * vTrk.x / uPas, vTrk.y); diffuseColor.rgb = texture2D(uAds, u).rgb * 0.80; hRough = 0.5; }';

export class OpenTrack {
  /** road : js/roadside.js (outils de pose, public). */
  constructor(world, road) {
    this.world = world; this.road = road; this.decor = road.decor;
    const O = this.ring = world.route.piste.ring, E = world.engine;
    this.group = new THREE.Group(); this.group.name = 'vélodrome'; road.group.add(this.group);
    this.cx = (O.box.x0 + O.box.x1) / 2; this.cz = (O.box.z0 + O.box.z1) / 2; this._q = {}; this._p = {};
    this.lod = E.Q.lite === 1 ? 0 : 1;
    this.fan = (i, k) => hash2(i, world.seed + 977 + k);
    // la tribune, le long de la ligne droite : de s0 à s1 (m après la ligne), façade à e0 m de la corde
    const t = O.tribune; this.stand = null;
    if (t) { const a = [-1, 1].map((k) => { const q = O.find(t.x + t.nz * k * t.w / 2 + t.nx * t.d / 2, t.z - t.nx * k * t.w / 2 + t.nz * t.d / 2, 60, {}); return [this.s(q.u), q.e]; }).sort((p, q) => p[0] - q[0]); this.stand = { s0: a[0][0], s1: a[1][0], e0: Math.min(a[0][1], a[1][1]) }; }
    this.door = this.s(O.entree);
    this._track(); this._rails(); if (t) this._tribune(t); this._place(); this._people();
  }

  /** Abscisse de la corde comptée depuis la ligne d'arrivée, de −L/2 à L/2, et retour. */
  s(u) { const L = this.ring.L, v = (((u - this.ring.fin) % L) + L) % L; return v > L / 2 ? v - L : v; }
  at(s, e, o) { return this.ring.at(this.ring.fin + s, e, o); }

  /** Hauteur des roues à lat m de l'axe, au-dessus de la route (moins les 4 cm que les coureurs ajoutent) ; NaN hors du vélodrome. */
  lift(s, lat) { const q = this.world.path.sample(s, this._q); return this.ring.top(q.x + q.rx * lat, q.z + q.rz * lat) - q.y - 0.03; }
  /** Altitude du sol fini : piste, terrasse, pelouse. */
  ground(x, z) { const y = this.ring.top(x, z); return y === y ? y : this.decor.site.ground(x, z); }
  /** Portique au-dessus de la ligne : il enjambe toute la largeur de la piste. */
  gate() { const p = this.at(0, this.ring.W / 2, {}); return { p: { x: p.x, y: this.ring.y0, z: p.z, tx: p.tx, tz: p.tz }, half: this.ring.W / 2 + 0.95 }; }
  _inStand(s, m = 0) { const t = this.stand; return !!t && s > t.s0 - m && s < t.s1 + m; }

  /* ---------- piste et terrasse ---------- */

  // bande : cols = [[e, hauteur au-dessus du sol fini, v]…] ou fonctions de s
  _strip(s0, s1, step, cols) {
    const n = Math.max(1, Math.ceil((s1 - s0) / step)), m = cols.length, pos = new Float32Array((n + 1) * m * 3), uv = new Float32Array((n + 1) * m * 2), idx = [], o = {}, O = this.ring;
    for (let i = 0; i <= n; i++) {
      const s = s0 + (s1 - s0) * i / n;
      for (let j = 0; j < m; j++) {
        const [e, up, v] = typeof cols[j] === 'function' ? cols[j](s) : cols[j], p = this.at(s, e, o), k = i * m + j;
        pos[k * 3] = p.x - this.cx; pos[k * 3 + 1] = p.y - O.y0 + up; pos[k * 3 + 2] = p.z - this.cz; uv[k * 2] = s; uv[k * 2 + 1] = v === undefined ? e : v;
        if (i < n && j < m - 1) idx.push(k, k + 1, k + m, k + 1, k + m + 1, k + m);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return named(g);
  }
  _mesh(g, m, o = {}) {
    const q = new THREE.Mesh(g, m); q.position.set(this.cx, this.ring.y0, this.cz); q.receiveShadow = true; q.castShadow = !!o.cast; if (o.order) q.renderOrder = o.order;
    q.updateMatrixWorld(); q.matrixAutoUpdate = q.matrixWorldAutoUpdate = false; this.group.add(q); return q;
  }

  _track() {
    const { ring: O, world } = this, E = world.engine, W = O.W, H = O.L / 2, contact = world.contact, step = this.lod ? 1 : 2, order = E.Q.lite ? 40 : 0;
    const word = canvasTexture(1024, 140, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); fit(g, 'ROUBAIX', w / 2, h / 2 + 6, 150, w - 20, '#fff'); }, { linear: true });
    const mots = [-34, this.door < 0 ? this.door - 24 : Math.min(this.door + 46, H - 1)];      // d'un seul côté du raccord (±H)
    const beton = drawn(E, BETON(W) + (contact ? 'diffuseColor.rgb *= roueSol(vTrkW);\n' : ''), Object.assign({ uWord: { value: word }, uMot: { value: mots } }, contact && contact.u), { id: 'anneau-beton', pars: 'uniform sampler2D uWord; uniform float uMot[2];\nfloat vh2(vec2 p);\n' + (contact ? contact.glsl.wheels : '') });
    beton.onBeforeCompile = withNoise(beton.onBeforeCompile);
    this._mesh(this._strip(-H, H, step, [[-O.PLAT, -0.12], [-O.PLAT, 0], [-1.7, 0], [-0.02, 0], [0.02, 0], [W * 0.25, 0], [W * 0.5, 0], [W * 0.75, 0], [W, 0]]), beton, { order });
    // terrasse : trois marches de béton où le public se tient ; plate à l'accès des coureurs et derrière la tribune
    const terre = (herbe) => { const m = drawn(E, TERRE, { uHerbe: { value: herbe }, uPorte: { value: this.door } }, { id: 'anneau-terre', pars: 'uniform float uHerbe, uPorte;\nfloat vh2(vec2 p);\n' }); m.onBeforeCompile = withNoise(m.onBeforeCompile); return m; };
    const sol = terre(0.75), high = (s) => (this._inStand(s) ? 0 : Math.min(1, Math.max(0, Math.abs(s - this.door) - GAP) / 1.5));
    const row = (e, k) => (s) => [W + e, k * MARCHE * high(s), W + e];
    this._mesh(this._strip(-H, H, step, [[W, 0], row(1.25, 0), row(1.27, 1), row(2.5, 1), row(2.52, 2), row(O.T - 0.1, 2), (s) => [W + O.T, -0.75, W + O.T]]), sol, { order });
  }

  /* ---------- panneaux et rambardes ---------- */

  _rails() {
    const { ring: O } = this, E = this.world.engine, H = O.L / 2, W = O.W, st = this.decor.stream;
    const ads = canvasTexture(2048, 96, (g, w, h) => { const k = w / ADS.length; ADS.forEach(([t, bg, fg], i) => { g.fillStyle = bg; g.fillRect(i * k, 0, k + 1, h); fit(g, t, (i + 0.5) * k, h / 2 + 4, 60, k - 40, fg); }); }, { tex: { wrapS: THREE.RepeatWrapping } });
    const panel = (sens) => drawn(E, PANNEAU, { uAds: { value: ads }, uSens: { value: sens }, uPas: { value: O.L / Math.round(O.L / 24) } }, { id: 'anneau-panneaux', pars: 'uniform sampler2D uAds; uniform float uSens, uPas;\n', mat: { side: THREE.DoubleSide } });
    // bord haut, ouvert à l'accès ; corde : le long de l'arrivée
    const out = panel(-1), a = this.door - GAP, b = this.door + GAP, cuts = [[-H, H]].flatMap(([p, q]) => (b > H ? [[b - O.L, a]] : a < -H ? [[b, a + O.L]] : [[p, a], [b, q]]));
    for (const [p, q] of cuts) this._mesh(this._strip(p, q, 2, [[W + 0.1, 0.06, 0], [W + 0.1, 0.86, 1]]), out, { cast: true });
    this._mesh(this._strip(-88, 34, 2, [[-O.PLAT - 0.25, -0.05, 0], [-O.PLAT - 0.25, 0.75, 1]]), out, { cast: true });
    // rambardes : montants et lisses, par tronçons ; celle du bord haut devant le public, celle du talus derrière lui, la main courante de la pelouse
    const line = (e, up, h, p, q) => {
      const n = Math.max(1, Math.round((q - p) / 40));
      for (let k = 0; k < n; k++) {
        const s0 = p + (q - p) * k / n, s1 = p + (q - p) * (k + 1) / n, c = this.at((s0 + s1) / 2, e, {});
        st.add({ x: c.x, y: c.y, z: c.z, r: 24, near: 30, far: 420, parts: [(g) => {
          const m = Math.ceil((s1 - s0) / 2.5), P = []; for (let i = 0; i <= m; i++) { const v = this.at(s0 + (s1 - s0) * i / m, e, {}); P.push([v.x, v.y + up, v.z]); }
          M.galva(g, 0.9); for (const y of g.lod ? [h] : [h, h * 0.52]) g.tube(P.map(([x, z0, z]) => [x, z0 + y, z]), 0.024, g.lod ? 3 : 6, false);
          for (let i = 0; i < m; i++) g.bar([P[i][0], P[i][1] - 0.1, P[i][2]], [P[i][0], P[i][1] + h, P[i][2]], 0.02, g.lod ? 3 : 5);
        }] });
      }
    };
    const S = this.stand, open = (p, q) => cuts.flatMap(([c, d]) => { const x = Math.max(p, c), y = Math.min(q, d); return y - x > 3 ? [[x, y]] : []; });
    for (const [p, q] of open(-H, H)) line(W + 0.2, 0, RAIL, p, q);
    for (const [p, q] of S ? [...open(-H, S.s0 - 1), ...open(S.s1 + 1, H)] : open(-H, H)) line(W + O.T - 0.35, 2 * MARCHE, RAIL, p, q);
    line(-O.PLAT - 0.35, 0, 1.0, 36, H); line(-O.PLAT - 0.35, 0, 1.0, -H, -90);
    // l'accès : barrières de part et d'autre, de la rue au bord de la piste
    for (const k of [-1, 1]) for (let e = W + 1.3; e < W + O.T + 1; e += 2.32) { const p = this.at(this.door + k * (GAP - 0.5), e, {}); this.decor.batch.add({ t: 'barrierTarp', x: p.x, y: p.y, z: p.z, yaw: Math.atan2(-k * p.tx, -k * p.tz) }); }
  }

  /* ---------- tribune ---------- */

  // gradins de béton et bancs, mur du fond en brique, toit sur poteaux : dimensions relevées, dessin libre
  _tribune(t) {
    const st = this.decor.stream, O = this.ring, S = this.stand, base = O.y0 + O.haut(O.fin + (S.s0 + S.s1) / 2, O.W), top = O.y0 + Math.max(t.h, base - O.y0 + 0.5 + GRADINS * HAUT + 2.3), n = Math.round(t.w / 15), D = t.d / 2, foot = O.y0 - 1.2;
    const z0 = D - 1.9, row = (k) => ({ y: base + 0.5 + k * HAUT, z: z0 - k * PROF });
    this.rows = Array.from({ length: GRADINS }, (_, k) => row(k)); this.back = base;
    for (let i = 0; i < n; i++) {
      const w = t.w / n, x = -t.w / 2 + w * (i + 0.5), cx = t.x + t.nz * x, cz = t.z - t.nx * x;
      st.add({ x: cx, y: base + 3, z: cz, r: w / 2 + D, near: 42, far: 1100, parts: [(g) => {
        g.push().place(cx, 0, cz, t.nx, t.nz);
        const beton = (k = 1) => g.tex(TEX.PLASTER, [0.40, 0.385, 0.36], k), end = i === 0 ? -1 : i === n - 1 ? 1 : 0;
        beton(0.9).masks(0.4, 0.3); g.box(0, foot, D - 0.95, w, base - foot, 1.9, 0, 'b'); g.box(0, base, z0 + 0.42, w, 0.62, 0.16, 0, 'b');
        for (let k = 0; k < GRADINS; k++) { const r = row(k); beton(1).masks(0.3, 0.1); g.box(0, k ? r.y - HAUT - 0.05 : foot, r.z - PROF / 2 + (k ? 0 : 0.1), w, k ? HAUT + 0.05 : r.y - foot, PROF + (k ? 0 : 0.2), 0, 'b'); }
        const last = row(GRADINS - 1), zb = last.z - PROF, deep = zb + D; if (deep > 0.3) { beton(0.95); g.box(0, last.y - 0.25, (zb - D) / 2, w, 0.25, deep, 0, ''); }
        g.masks(); for (let k = 0; k < GRADINS; k++) { const r = row(k); g.color(Math.floor(i / 2) % 2 ? [0.46, 0.45, 0.42] : [0.045, 0.115, 0.290]).mat(0.5); if (g.lod < 2) g.box(0, r.y + 0.36, r.z - PROF + 0.32, w - 1.1, 0.05, 0.34, 0.01, ''); }
        // fond, pignons, poteaux, toit
        g.tex(TEX.BRICK, [0.38, 0.34, 0.33]).masks(0.3, 0.2); g.box(0, foot, -D + 0.15, w, top - 0.75 - foot, 0.3, 0, 'b'); if (end) g.box(end * (w / 2 - 0.15), foot, -D / 2 - 0.2, 0.3, top - 0.7 - foot, D - 0.4, 0, 'b'); g.masks();
        M.steel(g); for (const k of [-1, 1]) { g.cyl(k * w / 4, base, z0 + 0.25, 0.09, 0.09, top - 0.4 - base, g.lod ? 6 : 10, ''); if (g.lod === 0) g.bar([k * w / 4, top - 1.3, z0 + 0.25], [k * w / 4, top - 0.35, z0 - 1.6], 0.05, 5); }
        g.color([0.50, 0.50, 0.48]).mat(0.6); g.box(0, top - 0.35, 0.35, w + 0.02, 0.3, t.d + 0.7, 0, ''); g.color([0.62, 0.61, 0.58]).mat(0.5); g.box(0, top - 0.75, D + 0.68, w + 0.02, 0.8, 0.08, 0, '');
        M.galva(g, 0.9); g.bar([-w / 2, base + RAIL, D - 0.4], [w / 2, base + RAIL, D - 0.4], 0.025, 5);
        g.pop();
      }] });
    }
    // nom sur le bandeau du toit
    const tex = canvasTexture(2048, 64, (g, w, h) => { g.fillStyle = '#e9e6dd'; g.fillRect(0, 0, w, h); fit(g, 'VÉLODROME ANDRÉ-PÉTRIEUX', w * 0.27, h / 2 + 2, 46, w * 0.42, '#13233f'); fit(g, 'TRIBUNE RAYMOND POULIDOR', w * 0.76, h / 2 + 2, 46, w * 0.40, '#13233f'); });
    const m = drawn(this.world.engine, '{ diffuseColor.rgb = texture2D(uAds, vTrk).rgb * 0.85; hRough = 0.5; }', { uAds: { value: tex } }, { id: 'anneau-nom', pars: 'uniform sampler2D uAds;\n' });
    const g = new THREE.PlaneGeometry(26, 0.8), q = new THREE.Mesh(named(g), m), f = D + 0.75; q.position.set(t.x + t.nx * f, top - 0.35, t.z + t.nz * f); q.rotation.y = Math.atan2(t.nx, t.nz); q.receiveShadow = true; q.updateMatrixWorld(); this.group.add(q);
  }

  /* ---------- pelouse : podium, véhicules, drapeaux ---------- */

  _place() {
    const B = this.decor.batch, y = this.ring.y0 - 0.06, put = (t, s, e, dyaw = 0, o = {}) => { const p = this.at(s, -this.ring.PLAT - e, {}); B.add(Object.assign({ t, x: p.x, y, z: p.z, yaw: Math.atan2(p.rx, p.rz) + dyaw }, o)); };
    put('podium', 17, 9); put('hut', -7, 3.2, 0, { c: 0 }); put('hut', -11.5, 3.2, 0, { c: 2 }); put('hut', 4, 3.2, 0, { c: 3 });
    for (const [k, c] of [[0, 0], [1, 4], [2, 0], [3, 5]]) put(k % 2 ? 'wagon' : 'teamCar', -34 - k * 6, 8, 1.57, { c });
    for (let k = 0; k < 4; k++) put('motorbike', -20 - k * 1.7, 6 + (k % 2) * 0.4, 0.5 + 0.1 * k, { c: k + 1 });
    for (let k = 0; k < 6; k++) put('flagpole', -60 + k * 9, 14);
  }

  /* ---------- public ---------- */

  _people() {
    const { ring: O, stand: S } = this, out = this.road.crowd, h = this.fan, tel = this.lod === 0, W = O.W, H = O.L / 2, add = (x, y, z, yaw, i) => out.push({ x, y, z, gy: y, yaw: yaw + (h(i, 1) - 0.5) * 0.7, up: h(i, 2) < 0.32 });
    let i = 0;
    // terrasse : rangs serrés près de la ligne et de l'accès, plus lâches dans les virages
    for (let s = -H; s < H; s += tel ? 1.3 : 0.85) for (let r = 0; r < RANGS.length; r++) {
      i++; if (this._inStand(s, 0.8) || Math.abs(s - this.door) < GAP + 1 || (s > -1.8 && s < 1.8)) continue;
      const near = Math.max(Math.exp(-Math.abs(s) / 60), Math.exp(-Math.abs(s - this.door) / 40)); if (h(i, 0) > (0.42 + 0.5 * near) * (1 - 0.14 * r)) continue;
      const p = this.at(s + (h(i, 3) - 0.5) * 0.35, W + RANGS[r] + 0.25 * h(i, 4), {}); add(p.x, p.y + r * MARCHE, p.z, Math.atan2(-p.rx, -p.rz), i);
    }
    const t = O.tribune;
    if (t) this.rows.forEach((r, k) => { for (let x = -t.w / 2 + 0.8; x < t.w / 2 - 0.8; x += tel ? 1.1 : 0.72) { i++; if (h(i, 0) > 0.8) continue; const a = x + (h(i, 3) - 0.5) * 0.2, z = r.z - 0.22; add(t.x + t.nz * a + t.nx * z, r.y, t.z - t.nx * a + t.nz * z, Math.atan2(t.nx, t.nz), i); } });
    // pelouse : suiveurs et photographes derrière les panneaux de l'arrivée
    for (let s = -58; s < 32; s += 1.5) { i++; if (h(i, 0) > 0.5) continue; const p = this.at(s, -O.PLAT - 0.95 - 0.5 * h(i, 4), {}); add(p.x, O.y0 - 0.07, p.z, Math.atan2(p.rx, p.rz), i); }
  }
}

// le bruit des matières passe après les fonctions de tirage de velodrome-track.js
function withNoise(own) { return function (sh, r) { own.call(this, sh, r); sh.fragmentShader = sh.fragmentShader.replace('void main() {', NOISE + 'void main() {'); }; }
