/* Virtual Ride 3D Réaliste — simulation de fluide, au chargement : une bouffée de fumée calculée par la carte graphique (Navier-Stokes en
   deux dimensions : advection, poussée de la chaleur, confinement des tourbillons, dilatation et projection de la pression par itérations de
   Jacobi), dont 64 instants sont rangés dans une planche de 8 × 8 vignettes. Les particules la rejouent (js/vfx-shader.js), chacune à son
   rythme et sous son angle : fumée, poussière, embruns, souffle.
   Planche (RGBA8) : densité, pente de la densité en x et y (éclairage), lumière qui traverse la bouffée depuis le haut. */
import * as THREE from 'three';

export const PLANCHE = { N: 8, CASE: 128 };

const TETE = 'uniform sampler2D tE, tP, tC; uniform float uT; varying vec2 vUv; const float N = 128.0; const float e = 1.0 / N;\n';

const DEPART = TETE + /* glsl */`
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
// potentiel d'une turbulence à quatre échelles : son rotationnel donne une vitesse sans divergence, donc des volutes et pas de jet
float psi(vec2 p) { return n(p * 5.0 + 3.0) * 0.5 + n(p * 10.0 + 17.0) * 0.27 + n(p * 19.0 + 31.0) * 0.15 + n(p * 34.0 + 5.0) * 0.08; }
void main() {
  vec2 p = vUv - vec2(0.5, 0.47);
  float b = n(vUv * 7.0) * 0.5 + n(vUv * 16.0 + 5.0) * 0.3 + n(vUv * 34.0 + 9.0) * 0.2, r = length(p) + (b - 0.5) * 0.17;
  float d = smoothstep(0.33, 0.03, r);
  vec2 rot = vec2(psi(vUv + vec2(0.0, e)) - psi(vUv - vec2(0.0, e)), psi(vUv - vec2(e, 0.0)) - psi(vUv + vec2(e, 0.0))) * 0.5 * N;
  gl_FragColor = vec4(rot * 0.085 * smoothstep(0.0, 0.25, d) + p * 0.35 * d, d * (0.35 + 1.3 * b * b), d);
}`;
// état : vitesse (xy, côtés de l'image par seconde), densité (z), chaleur (w)
const ADVECTION = TETE + /* glsl */`
void main() {
  vec4 q = texture2D(tE, vUv);
  vec4 s = texture2D(tE, vUv - q.xy * uT);
  float cl = texture2D(tC, vUv - vec2(e, 0.0)).r, cr = texture2D(tC, vUv + vec2(e, 0.0)).r, cb = texture2D(tC, vUv - vec2(0.0, e)).r, ct = texture2D(tC, vUv + vec2(0.0, e)).r, c = texture2D(tC, vUv).r;
  vec2 g = vec2(abs(cr) - abs(cl), abs(ct) - abs(cb)), m = g / (length(g) + 1e-4);
  s.xy += uT * (vec2(m.y, -m.x) * c * 0.03 + vec2(0.0, 0.05 * s.w));
  // la fumée se mêle à l'air : les bords se fondent
  vec2 o = 1.5 * vec2(e, 0.0), at = vUv - q.xy * uT;
  s.z = mix(s.z, 0.25 * (texture2D(tE, at + o.xy).z + texture2D(tE, at - o.xy).z + texture2D(tE, at + o.yx).z + texture2D(tE, at - o.yx).z), 0.10);
  s.xy *= exp(-0.35 * uT); s.z *= exp(-0.12 * uT); s.w *= exp(-0.9 * uT);
  vec2 bo = smoothstep(vec2(0.0), vec2(0.09), min(vUv, 1.0 - vUv));
  s *= vec4(vec2(bo.x * bo.y), mix(1.0, bo.x * bo.y, 0.12), 1.0);
  gl_FragColor = s;
}`;
const ROTATIONNEL = TETE + 'void main() { gl_FragColor = vec4(0.5 * N * (texture2D(tE, vUv + vec2(e, 0.0)).y - texture2D(tE, vUv - vec2(e, 0.0)).y - texture2D(tE, vUv + vec2(0.0, e)).x + texture2D(tE, vUv - vec2(0.0, e)).x), 0.0, 0.0, 1.0); }';
// une bouffée chaude se dilate : la divergence visée est proportionnelle à la chaleur
const DIVERGENCE = TETE + 'void main() { gl_FragColor = vec4(-e * e * 0.5 * texture2D(tE, vUv).w + 0.5 * e * (texture2D(tE, vUv + vec2(e, 0.0)).x - texture2D(tE, vUv - vec2(e, 0.0)).x + texture2D(tE, vUv + vec2(0.0, e)).y - texture2D(tE, vUv - vec2(0.0, e)).y), 0.0, 0.0, 1.0); }';
// pression (r), la divergence voyage dans g
const JACOBI = TETE + 'void main() { float d = texture2D(tC, vUv).r; gl_FragColor = vec4(0.25 * (texture2D(tP, vUv + vec2(e, 0.0)).r + texture2D(tP, vUv - vec2(e, 0.0)).r + texture2D(tP, vUv + vec2(0.0, e)).r + texture2D(tP, vUv - vec2(0.0, e)).r - d), 0.0, 0.0, 1.0); }';
const PROJECTION = TETE + 'void main() { vec4 q = texture2D(tE, vUv); q.xy -= 0.5 * N * vec2(texture2D(tP, vUv + vec2(e, 0.0)).r - texture2D(tP, vUv - vec2(e, 0.0)).r, texture2D(tP, vUv + vec2(0.0, e)).r - texture2D(tP, vUv - vec2(0.0, e)).r); gl_FragColor = q; }';
const VIGNETTE = TETE + /* glsl */`
float d(vec2 p) { vec2 b = smoothstep(vec2(0.0), vec2(0.05), min(p, 1.0 - p)); return texture2D(tE, p).z * b.x * b.y * smoothstep(0.5, 0.3, length(p - 0.5)); }
void main() {
  float c = d(vUv), s = 0.0;
  vec2 g = vec2(0.0);
  for (int k = 1; k <= 3; k++) { float r = float(k) * 1.7 * e; g += vec2(d(vUv + vec2(r, 0.0)) - d(vUv - vec2(r, 0.0)), d(vUv + vec2(0.0, r)) - d(vUv - vec2(0.0, r))); }
  for (int k = 1; k <= 14; k++) s += d(vUv + vec2(0.15, 1.0) * float(k) * 2.2 * e);
  gl_FragColor = vec4(1.0 - exp(-1.5 * c), 0.5 - 0.42 * g / (0.35 + length(g)), exp(-0.16 * s));
}`;

/** Calcule la planche ; iterations : précision de la projection. Renvoie la cible de rendu (sa texture sert aux particules). */
export function bakeSmoke(engine, iterations = 14) {
  const C = PLANCHE.CASE, N = PLANCHE.N, opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const T = () => engine.target(C, C, opts);
  let E0 = T(), E1 = T(), P0 = T(), P1 = T();
  const aux = T(), u = { tE: { value: null }, tP: { value: null }, tC: { value: aux.texture }, uT: { value: 1 / 30 } };
  const mat = (src) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: src, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const M = [DEPART, ADVECTION, ROTATIONNEL, DIVERGENCE, JACOBI, PROJECTION, VIGNETTE].map(mat), [mDep, mAdv, mRot, mDiv, mJac, mPro, mVig] = M;
  const out = new THREE.WebGLRenderTarget(C * N, C * N, Object.assign({ type: THREE.UnsignedByteType, depthBuffer: false }, opts));
  engine.draw(mDep, E0);
  for (let f = 0; f < N * N; f++) {
    out.viewport.set((f % N) * C, Math.floor(f / N) * C, C, C);
    out.scissor.copy(out.viewport); out.scissorTest = true;
    u.tE.value = E0.texture; engine.draw(mVig, out);
    // au début la bouffée se déploie vite : pas de temps plus longs ensuite
    u.uT.value = 0.022 + 0.022 * f / (N * N);
    u.tE.value = E0.texture; engine.draw(mRot, aux);
    engine.draw(mAdv, E1);
    u.tE.value = E1.texture; engine.draw(mDiv, aux);
    for (let k = 0; k < iterations; k++) { u.tP.value = P0.texture; engine.draw(mJac, P1); [P0, P1] = [P1, P0]; }
    u.tP.value = P0.texture; engine.draw(mPro, E0);
  }
  out.scissorTest = false; out.viewport.set(0, 0, C * N, C * N);
  engine.renderer.setRenderTarget(null);
  for (const t of [E0, E1, P0, P1, aux]) t.dispose();
  for (const m of M) m.dispose();
  return out;
}
