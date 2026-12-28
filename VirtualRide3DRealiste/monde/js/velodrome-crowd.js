/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — les tribunes pleines : cinq à six mille spectateurs, chacun à sa place, dessinés par la carte graphique seule. Un
   spectateur est un petit corps de quelques facettes dont les bras et le buste sont animés dans le shader ; assis quand la course est calme, il
   se lève, applaudit, lève les bras et saute quand la salle s'enflamme (excite, 0 à 1), et plus encore quand le peloton passe devant lui (focus) ;
   entre deux courses, la ola fait le tour des gradins. Le premier rang, à la balustrade, est fait de vrais personnages (js/rider-crowd.js). */
import * as THREE from 'three';

const PART = { LEG: 0, TORSO: 1, SKIN: 2, HAIR: 3, ARM: 4, HAND: 5 };
const SHIRTS = ['#c9c7c2', '#e8e6e0', '#1d1e21', '#23508f', '#a81226', '#c79a28', '#2f7450', '#c0601c', '#5d2a6c', '#7f9fc0', '#b98598', '#3a4350', '#8d8f92', '#f1efe9', '#0d4a5c', '#d9b310'];
const SKIN = ['#e2b091', '#dba383', '#cf9571', '#b97f5c', '#9a6644', '#74462b', '#4f2f1e'], HAIR = ['#17120e', '#2b1d12', '#4a3018', '#6d4a24', '#a07a3e', '#8c8a86', '#c8c4ba', '#1d1a2b', '#d3122a', '#f4c31a'];
const lin = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };

/** Corps d'un spectateur ; near : de près (bras coudés ronds, tête lisse) ou de loin. aP = (partie, côté du bras, avancée le long du bras). */
function person(near) {
  const pos = [], nor = [], aP = [], idx = [];
  const v = (p, n, a) => { pos.push(...p); nor.push(...n); aP.push(...a); return pos.length / 3 - 1; };
  /** Tronc : sections [y, demi-largeur, demi-épaisseur, z, partie] ; k pans. */
  const trunk = (S, k) => {
    const b = pos.length / 3;
    S.forEach(([y, w, d, z, part]) => { for (let i = 0; i <= k; i++) { const a = i / k * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(c / w, s / d); v([c * w, y, z + s * d], [c / w / l, 0.12, s / d / l], [part, 0, 0]); } });
    for (let j = 0; j < S.length - 1; j++) for (let i = 0; i < k; i++) { const a = b + j * (k + 1) + i, c = a + k + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  };
  if (near) for (const x of [-0.085, 0.085]) { const b = pos.length / 3; trunk([[0.0, 0.055, 0.07, 0.02, PART.LEG], [0.5, 0.065, 0.075, 0.02, PART.LEG], [0.92, 0.09, 0.1, 0, PART.LEG]], 5); for (let i = b; i < pos.length / 3; i++) pos[i * 3] += x; }
  else trunk([[0.25, 0.15, 0.08, 0.01, PART.LEG], [0.92, 0.17, 0.1, 0, PART.LEG]], 4);
  trunk(near ? [[0.86, 0.165, 0.115, 0, PART.TORSO], [1.12, 0.175, 0.12, 0, PART.TORSO], [1.34, 0.205, 0.12, 0, PART.TORSO], [1.44, 0.14, 0.085, -0.005, PART.TORSO], [1.475, 0.05, 0.05, 0, PART.TORSO]] : [[0.88, 0.17, 0.11, 0, PART.TORSO], [1.36, 0.2, 0.11, 0, PART.TORSO], [1.47, 0.05, 0.05, 0, PART.TORSO]], near ? 9 : 5);
  // tête : calotte de cheveux derrière et dessus, visage devant
  const hn = near ? 9 : 5, hm = near ? 7 : 3, b = pos.length / 3;
  for (let j = 0; j <= hm; j++) for (let i = 0; i <= hn; i++) {
    const f = j / hm * Math.PI, a = i / hn * Math.PI * 2, n = [Math.sin(f) * Math.cos(a), Math.cos(f), Math.sin(f) * Math.sin(a)];
    v([n[0] * 0.084, 1.61 + n[1] * 0.122, 0.012 + n[2] * 0.1], n, [n[1] > 0.45 || n[2] < -0.15 ? PART.HAIR : PART.SKIN, 0, 0]);
  }
  for (let j = 0; j < hm; j++) for (let i = 0; i < hn; i++) { const p = b + j * (hn + 1) + i, q = p + hn + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  // bras : anneaux le long de t (0 épaule, 1 main) ; la position vient du shader, qui ne lit ici que l'écart à l'axe
  const an = near ? 5 : 2, am = near ? 7 : 3;
  for (const sx of [-1, 1]) {
    const b0 = pos.length / 3;
    for (let j = 0; j <= am; j++) for (let i = 0; i <= an; i++) { const t = j / am, a = i / an * Math.PI * 2, r = (near ? 0.047 : 0.05) * (1 - 0.42 * t) + (t > 0.9 ? 0.012 : 0); v([Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(a), Math.sin(a), 0], [t > 0.62 ? PART.HAND : PART.ARM, sx, t]); }
    for (let j = 0; j < am; j++) for (let i = 0; i < an; i++) { const p = b0 + j * (an + 1) + i, q = p + an + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 3)); g.setIndex(idx);
  return g;
}

const VERT_PARS = /* glsl */`
attribute vec3 aP; attribute vec4 iPos; attribute vec4 iCol; attribute vec2 iFan;   // iPos : place et cap ; iCol : haut, bas, peau, cheveux ; iFan : tirage, clarté de la rangée
uniform float uT, uEx, uWave; uniform vec4 uFoc;                                // uFoc : x, z du peloton, portée (m), ardeur
varying vec3 vCol;
vec3 unpackC(float f) { return vec3(mod(f, 256.0), mod(floor(f / 256.0), 256.0), floor(f / 65536.0)) / 255.0; }
vec3 cAx, cAy; vec3 cPos, cNor;
void fan() {
  float sd = iFan.x, ph = sd * 43.0, h2 = fract(sd * 17.31), h3 = fract(sd * 71.7);
  float d = length(iPos.xz - uFoc.xy), near = uFoc.w * (1.0 - smoothstep(uFoc.z * 0.45, uFoc.z, d));
  float ang = atan(iPos.z * 1.6, iPos.x), wv = uWave < -90.0 ? 0.0 : max(0.0, 1.0 - abs(mod(ang - uWave + 9.4248, 6.2832) - 3.1416) * 3.2);
  float e = clamp(uEx * (0.55 + 0.7 * h2) + near * (0.5 + 0.5 * h3), 0.0, 1.0);
  float up = max(smoothstep(0.30, 0.55, e + 0.25 * (h3 - 0.5)), wv);                                    // debout
  float clap = smoothstep(0.12, 0.3, e + 0.2 * (h2 - 0.5)), raise_ = max(smoothstep(0.50, 0.80, e + 0.5 * (h2 - 0.5)), wv * wv);
  float T = uT * (0.9 + 0.25 * h3) + ph, jump = raise_ * step(0.55, h3) * max(0.0, sin(T * 9.0)) * 0.09;
  float sway = 0.03 * sin(uT * 0.8 + ph) + 0.05 * raise_ * sin(T * 3.0);
  float part = aP.x; vec3 p = position, n = normal;
  float sit = 1.0 - up;
  if (part > 3.5) {
    // épaule, coude, main : posées sur les genoux, qui applaudissent, puis en l'air
    float sx = aP.y, t = aP.z, beat = abs(sin(T * 8.2));
    vec3 S = vec3(sx * 0.185, 1.375, 0.0);
    vec3 E0 = vec3(sx * 0.25, 1.12, 0.04), H0 = vec3(sx * 0.10, 0.98, 0.27);
    vec3 E1 = vec3(sx * 0.27, 1.16, 0.18), H1 = vec3(sx * (0.03 + 0.12 * beat), 1.30, 0.36);
    float w = sin(T * 5.0 + sx * 0.6);
    vec3 E2 = vec3(sx * (0.30 + 0.03 * w), 1.60, 0.06), H2 = vec3(sx * (0.27 + 0.10 * w), 1.90 + 0.05 * w, 0.10);
    // un sur huit filme, un sur six garde une main basse
    if (h2 > 0.88) { E2 = vec3(sx * 0.20, 1.24, 0.24); H2 = vec3(sx * 0.04, 1.62, 0.34); }
    else if (h2 < 0.16 && sx > 0.0) { E2 = E0; H2 = H0; }
    vec3 E = mix(mix(E0, E1, clap), E2, raise_), H = mix(mix(H0, H1, clap), H2, raise_);
    vec3 C = mix(mix(S, E, t), mix(E, H, t), t), D = normalize(mix(E - S, H - E, t) + 1e-4), X = normalize(cross(D, vec3(0.0, 0.2, 1.0))), Y = cross(D, X);
    p = C + X * position.x + Y * position.y; n = X * normal.x + Y * normal.y;
  }
  if (part < 0.5) { float k = (0.92 - p.y) / 0.92; p.y = mix(p.y, max(p.y, 0.40 + 0.1 * (1.0 - k)), sit * step(0.0, k)); p.z += sit * 0.34 * smoothstep(0.0, 0.5, k); }
  p.x += sway * max(p.y - 0.5, 0.0); p.y += jump - sit * 0.40 * step(0.5, part); p.z += (0.10 * clap + 0.05 * sin(T * 2.1)) * max(p.y - 0.9, 0.0) * 0.5;
  if (part < 0.5) p.y -= sit * 0.30;
  float c = cos(iPos.w), s = sin(iPos.w); mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  float tall = 0.95 + 0.1 * h2; cPos = R * (p * tall) + iPos.xyz; cNor = R * n;
  vec3 col = part < 0.5 ? unpackC(iCol.y) : part < 1.5 ? unpackC(iCol.x) : part < 2.5 ? unpackC(iCol.z) : part < 3.5 ? unpackC(iCol.w) : part < 4.5 ? unpackC(iCol.x) : unpackC(iCol.z);
  vCol = col * col * iFan.y * (0.55 + 0.45 * smoothstep(0.6, 1.5, position.y + step(3.5, part)));      // le bas du corps, dans l'ombre du rang de devant
}
`;

export class StandCrowd {
  /**
   * seats : [{x, y, z, yaw, s, row (rangée), fan (couleurs de son pays, ou null)}] ; light(row) : clarté de la rangée ; lod : 0 téléphone, 1 portable, 2 au-delà.
   */
  constructor(engine, group, seats, lod) {
    this.engine = engine; this.t = 0; this.excite = 0.2; this.wave = -100; this.lots = [];
    this.nearD = [16, 30, 48][lod];
    this.U = { uT: { value: 0 }, uEx: { value: 0.2 }, uWave: { value: -100 }, uFoc: { value: new THREE.Vector4(0, 0, 24, 0) } };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <beginnormal_vertex>', 'fan(); vec3 objectNormal = cNor;').replace('#include <begin_vertex>', 'vec3 transformed = cPos;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol;').replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;');
    };
    m.customProgramCacheKey = () => 'tribunes';
    engine.prepare(m, { air: true, lit: { rim: '0.0' } });
    this.mat = m;
    const near = person(true), far = person(false);
    const N = 36, S = Array.from({ length: N }, () => []);
    for (const q of seats) S[Math.min(N - 1, Math.floor(q.s / 250 * N))].push(q);
    const shirts = SHIRTS.map(lin), skins = SKIN.map(lin), hairs = HAIR.map(lin), pants = ['#22304a', '#2b2c30', '#16171a', '#4a5a75', '#6d5f4a'].map(lin), sq = (c) => packTint8(c);
    let seed = 20261228; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }, pick = (l) => l[Math.floor(rnd() * l.length)];
    for (const L of S) {
      if (!L.length) continue;
      const P = new Float32Array(L.length * 4), C = new Float32Array(L.length * 4), F = new Float32Array(L.length * 2), box = new THREE.Box3(), v = new THREE.Vector3();
      L.forEach((q, i) => {
        P.set([q.x, q.y, q.z, q.yaw + (rnd() - 0.5) * 0.3], i * 4); box.expandByPoint(v.set(q.x, q.y + 1, q.z));
        const top = q.fan && rnd() < 0.72 ? lin(q.fan[rnd() < 0.62 ? 0 : 1]) : pick(shirts);
        C.set([sq(top), sq(pick(pants)), sq(pick(skins)), sq(q.fan && rnd() < 0.12 ? lin(q.fan[1]) : hairs[Math.floor(rnd() * rnd() * hairs.length)])], i * 4);
        F.set([rnd(), q.light], i * 2);
      });
      const at = [new THREE.InstancedBufferAttribute(P, 4), new THREE.InstancedBufferAttribute(C, 4), new THREE.InstancedBufferAttribute(F, 2)], ball = box.getBoundingSphere(new THREE.Sphere()); ball.radius += 1.6;
      const make = (src) => {
        const g = new THREE.InstancedBufferGeometry(); g.setIndex(src.index); for (const k of ['position', 'normal', 'aP']) g.setAttribute(k, src.attributes[k]);
        g.setAttribute('iPos', at[0]); g.setAttribute('iCol', at[1]); g.setAttribute('iFan', at[2]); g.instanceCount = L.length; g.boundingSphere = ball;
        const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.castShadow = false; o.receiveShadow = false; o.visible = false; group.add(o); return o;
      };
      this.lots.push({ ball, near: make(near), far: make(far) });
    }
    this.count = seats.length; this.spots = seats.filter((_, i) => i % 11 === 0).map((q) => [q.x, q.y, q.z]);
  }

  /** excite : ardeur de toute la salle, 0 à 1 ; focus : {x, z} du groupe de tête et sa force. */
  update(dt, camera, excite, focus) {
    this.t += dt;
    const U = this.U, k = 1 - Math.exp(-dt * (excite > this.excite ? 2.4 : 0.5));
    this.excite += (excite - this.excite) * k;
    U.uT.value = this.t; U.uEx.value = this.excite;
    if (focus) U.uFoc.value.set(focus.x, focus.z, focus.r || 24, focus.k); else U.uFoc.value.w = 0;
    // la ola : un tour de salle en dix secondes ; wave = -100 : aucune
    U.uWave.value = this.wave;
    if (this.wave > -90) { this.wave -= dt * 0.63; if (this.wave < this.waveEnd) this.wave = -100; }
    const c = camera.position;
    for (const L of this.lots) { const near = c.distanceTo(L.ball.center) - L.ball.radius * 0.6 < this.nearD; L.near.visible = near; L.far.visible = !near; }
  }

  /** Lance la ola, deux tours. */
  ola() { if (this.wave < -90) { this.wave = Math.PI; this.waveEnd = Math.PI - 4 * Math.PI - 0.5; } }

  dispose() { for (const L of this.lots) for (const k of ['near', 'far']) L[k].geometry.dispose(); this.mat.dispose(); }
}

/** Couleur linéaire rangée dans un flottant, à 8 bits par canal, au carré près (le shader remet au carré). */
function packTint8([r, g, b]) { const q = (x) => Math.round(Math.sqrt(Math.max(0, Math.min(1, x))) * 255); return q(r) + 256 * q(g) + 65536 * q(b); }

