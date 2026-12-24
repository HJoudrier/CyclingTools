/* Virtual Ride 3D Réaliste — textures du décor construit, calculées par la carte graphique au chargement (aucun fichier image) : enduit,
   moellons, pierre de taille, brique, tuile canal, ardoise, lauze, bardage, bois, pierre sèche, pavés, granit. Deux tableaux de textures
   qui se répètent sans couture, comme js/textures.js :
     A : racine carrée de l'albédo relatif (moyenne ≈ 0,5 : la couleur vient des sommets) et hauteur (alpha) ;
     B : normale (x, y), rugosité, occlusion des creux. */
import * as THREE from 'three';
import { NOISE, PNOISE } from './glsl.js';

export const TEX = { PLASTER: 0, RUBBLE: 1, ASHLAR: 2, BRICK: 3, CANAL: 4, SLATE: 5, LAUZE: 6, BOARDS: 7, WOOD: 8, DRYSTONE: 9, PAVERS: 10, GRANITE: 11 };
/** Taille (m) d'une répétition de chaque couche. */
export const TEX_TILE = [2.4, 2.4, 2.4, 1.92, 2.0, 2.0, 2.4, 1.6, 1.2, 2.0, 2.0, 1.6];

const SRC = NOISE + PNOISE + /* glsl */`
uniform float uLayer, uOut, uTexel;
varying vec2 vUv;
const float TAU = 6.28318530718;

// appareil de pierres en assises : hauteur du bloc, identifiant ; nx pierres par assise, ny assises, joint (m relatif), irrégularité
float courses(vec2 uv, float nx, float ny, float joint, float irr, float seed, out float id) {
  float row = floor(uv.y * ny);
  float w = irr * 0.35 * (pvnoise(uv * vec2(nx, ny), nx * 1.0, seed) - 0.5);
  vec2 p = uv * vec2(nx, ny);
  p.y += w; row = floor(p.y);
  float rr = h12(vec2(mod(row, ny), seed));
  p.x += 0.5 * mod(row, 2.0) + irr * rr;
  float c = floor(p.x), f = fract(p.x);
  // joints verticaux déplacés d'une pierre à l'autre
  float j0 = (h12(vec2(mod(c, nx), mod(row, ny)) + seed) - 0.5) * irr, j1 = (h12(vec2(mod(c + 1.0, nx), mod(row, ny)) + seed) - 0.5) * irr;
  if (f < j0) { c -= 1.0; j1 = j0; j0 = (h12(vec2(mod(c, nx), mod(row, ny)) + seed) - 0.5) * irr; f += 1.0; }
  else if (f > 1.0 + j1) { c += 1.0; j0 = j1; j1 = (h12(vec2(mod(c + 1.0, nx), mod(row, ny)) + seed) - 0.5) * irr; f -= 1.0; }
  float w0 = 1.0 + j1 - j0;
  float dx = min(f - j0, 1.0 + j1 - f) / nx, dy = min(fract(p.y), 1.0 - fract(p.y)) / ny;
  id = h12(vec2(mod(c, nx), mod(row, ny)) + seed * 3.1);
  // coins arrondis
  float r = joint * 2.2;
  vec2 q = max(vec2(r) - vec2(dx, dy), 0.0);
  float d = min(min(dx, dy), r - length(q));
  return smoothstep(joint * 0.35, joint * 1.3, d);
}

float height(vec2 uv) {
  int L = int(uLayer + 0.5);
  float id; vec2 c;
  if (L == 0) {
    // enduit taloché à la chaux : grain, traces de taloche, fissures
    float g = 0.5 + 0.16 * pfbm(uv, 90.0, 3, 1.0) + 0.3 * pfbm(uv * vec2(1.0, 1.0), 7.0, 4, 2.0);
    vec3 e = pvoronoiEdge(uv * 3.0 + 0.12 * vec2(pgnoise(uv * 9.0, 9.0, 3.0), pgnoise(uv * 9.0, 9.0, 4.0)), 3.0, 1.0, 5.0);
    float crk = smoothstep(0.012, 0.0, e.x) * smoothstep(0.5, 0.75, pvfbm(uv, 3.0, 3, 6.0));
    return g - 0.45 * crk;
  }
  if (L == 1 || L == 9) {
    // moellons (joints à la chaux) ; pierre sèche (joints creux)
    vec2 q = uv + 0.012 * vec2(pgnoise(uv * 12.0, 12.0, 11.0), pgnoise(uv * 12.0, 12.0, 12.0));
    float s = L == 1 ? courses(q, 7.0, 13.0, 0.006, 0.55, 13.0, id) : courses(q, 6.0, 16.0, 0.0045, 0.75, 33.0, id);
    float f = 0.10 * pfbm(uv, 22.0, 4, 14.0) + 0.12 * (id - 0.5);
    return L == 1 ? mix(0.36 + 0.05 * pfbm(uv, 40.0, 2, 15.0), 0.62 + f + 0.1 * s, s) : s * (0.72 + 1.6 * f) ;
  }
  if (L == 2) { float s = courses(uv, 4.0, 8.0, 0.0022, 0.12, 21.0, id); return mix(0.4, 0.66 + 0.05 * pfbm(uv, 40.0, 4, 22.0) + 0.05 * (id - 0.5), s); }
  if (L == 3) { float s = courses(uv, 8.0, 24.0, 0.0045, 0.0, 31.0, id); return mix(0.42, 0.66 + 0.10 * pfbm(uv, 50.0, 3, 32.0) + 0.06 * (id - 0.5), s); }
  if (L == 4) {
    // tuile canal : couvrants (haut) et courants (creux), recouvrement par rangs
    vec2 p = uv * vec2(10.0, 5.0); float col = floor(p.x);
    p.y += 0.12 * (h12(vec2(mod(col, 10.0), 7.0)) - 0.5);
    float f = fract(p.x) * 2.0 - 1.0;
    float cover = sqrt(max(0.0, 1.0 - f * f / 0.42)), pan = 0.30 * abs(f) * abs(f);
    float lap = 1.0 - fract(p.y);
    return max(cover * 0.62 + 0.2, pan) * 0.8 + 0.16 * lap + 0.02 * pfbm(uv, 40.0, 2, 42.0);
  }
  if (L == 5) {
    vec2 p = uv * vec2(10.0, 16.0); float row = floor(p.y); p.x += 0.5 * mod(row, 2.0);
    float cc = h12(vec2(mod(floor(p.x), 10.0), mod(row, 16.0)) + 51.0);
    float f = fract(p.x), gap = smoothstep(0.0, 0.05, min(f, 1.0 - f));
    return gap * (0.35 + 0.55 * (1.0 - fract(p.y)) + 0.08 * cc) + 0.04 * pfbm(uv, 30.0, 3, 52.0);
  }
  if (L == 6) {
    vec2 q = uv + 0.02 * vec2(pgnoise(uv * 8.0, 8.0, 61.0), pgnoise(uv * 8.0, 8.0, 62.0));
    float s = courses(q, 5.0, 8.0, 0.006, 0.5, 63.0, id);
    float lap = 1.0 - fract(q.y * 8.0);
    return s * (0.35 + 0.4 * lap + 0.2 * id) + 0.06 * pfbm(uv, 20.0, 4, 64.0);
  }
  if (L == 7) {
    float p = uv.x * 9.0, f = fract(p), n = floor(p);
    float ed = smoothstep(0.0, 0.05, min(f, 1.0 - f));
    float g = pfbm(vec2(uv.x * 9.0, uv.y * 0.5 + h11(n + 3.0)), 8.0, 4, 70.0);
    return ed * (0.7 + 0.14 * g + 0.1 * (h11(mod(n, 9.0) + 1.0) - 0.5));
  }
  if (L == 8) return 0.6 + 0.28 * pfbm(vec2(uv.x * 6.0, uv.y * 0.5), 8.0, 4, 80.0);
  if (L == 10) { float s = courses(uv, 10.0, 14.0, 0.0065, 0.18, 101.0, id); return mix(0.2, 0.7 + 0.2 * (id - 0.5) + 0.08 * pfbm(uv, 30.0, 3, 102.0), s); }
  return 0.5 + 0.16 * pfbm(uv, 60.0, 3, 110.0) + 0.1 * pfbm(uv, 6.0, 3, 111.0);
}

void surface(vec2 uv, float h, out vec3 A, out float R, out float O) {
  int L = int(uLayer + 0.5);
  float id = 0.5, s;
  float big = pfbm(uv, 2.0, 4, 200.0 + uLayer), fine = pfbm(uv, 24.0, 4, 220.0 + uLayer);
  O = 1.0; R = 0.9;
  if (L == 0) { A = vec3(0.5) * (1.0 + 0.22 * big + 0.10 * fine) * (0.72 + 0.56 * h); O = mix(0.6, 1.0, smoothstep(0.1, 0.4, h)); R = 0.92; }
  else if (L == 1 || L == 9) {
    vec2 q = uv + 0.012 * vec2(pgnoise(uv * 12.0, 12.0, 11.0), pgnoise(uv * 12.0, 12.0, 12.0));
    s = L == 1 ? courses(q, 7.0, 13.0, 0.006, 0.55, 13.0, id) : courses(q, 6.0, 16.0, 0.0045, 0.75, 33.0, id);
    vec3 st = mix(mix(vec3(0.36, 0.34, 0.32), vec3(0.56, 0.50, 0.42), id), vec3(0.46, 0.38, 0.28), step(0.8, fract(id * 7.3)));
    st *= 1.0 + 0.35 * fine + 0.15 * big;
    vec3 jt = L == 1 ? vec3(0.62, 0.58, 0.51) * (1.0 + 0.2 * fine) : vec3(0.07);
    A = mix(jt, st, s); R = 0.9; O = L == 1 ? mix(0.7, 1.0, s) : mix(0.25, 1.0, s);
  } else if (L == 2) {
    s = courses(uv, 4.0, 8.0, 0.0022, 0.12, 21.0, id);
    A = mix(vec3(0.34), vec3(0.52, 0.50, 0.47) * (0.88 + 0.24 * id) * (1.0 + 0.2 * fine + 0.18 * big), s); R = 0.88; O = mix(0.65, 1.0, s);
  } else if (L == 3) {
    s = courses(uv, 8.0, 24.0, 0.0045, 0.0, 31.0, id);
    vec3 br = mix(vec3(0.52, 0.17, 0.10), vec3(0.62, 0.27, 0.16), id); br = mix(br, vec3(0.28, 0.12, 0.10), step(0.86, fract(id * 5.7)));
    A = mix(vec3(0.52, 0.49, 0.44) * (1.0 + 0.25 * fine), br * (1.0 + 0.4 * fine + 0.2 * big), s); R = 0.88; O = mix(0.7, 1.0, s);
  } else if (L == 4) {
    vec2 p = uv * vec2(10.0, 5.0); id = h12(vec2(mod(floor(p.x), 10.0), mod(floor(p.y + 0.12 * (h12(vec2(mod(floor(p.x), 10.0), 7.0)) - 0.5)), 5.0)) + 43.0);
    A = mix(vec3(0.56, 0.24, 0.13), vec3(0.72, 0.42, 0.26), id); A = mix(A, vec3(0.34, 0.17, 0.12), step(0.85, fract(id * 9.7)));
    A *= 1.0 + 0.35 * fine; float li = smoothstep(0.12, 0.4, big + 0.5 * fine); A = mix(A, vec3(0.46, 0.42, 0.30), li * 0.55);
    O = mix(0.3, 1.0, smoothstep(0.15, 0.55, h)); A *= mix(0.55, 1.0, O); R = 0.82;
  } else if (L == 5) {
    vec2 p = uv * vec2(10.0, 16.0); float row = floor(p.y); p.x += 0.5 * mod(row, 2.0); id = h12(vec2(mod(floor(p.x), 10.0), mod(row, 16.0)) + 51.0);
    A = mix(vec3(0.30, 0.33, 0.40), vec3(0.52, 0.54, 0.58), id) * (1.0 + 0.3 * fine); A = mix(A, vec3(0.50, 0.48, 0.34), smoothstep(0.25, 0.5, big) * 0.4);
    O = mix(0.45, 1.0, smoothstep(0.1, 0.45, h)); A *= mix(0.6, 1.0, O); R = mix(0.5, 0.68, id);
  } else if (L == 6) {
    vec2 q = uv + 0.02 * vec2(pgnoise(uv * 8.0, 8.0, 61.0), pgnoise(uv * 8.0, 8.0, 62.0)); s = courses(q, 5.0, 8.0, 0.006, 0.5, 63.0, id);
    A = mix(vec3(0.38, 0.37, 0.35), vec3(0.58, 0.55, 0.49), id) * (1.0 + 0.35 * fine); A = mix(A, vec3(0.60, 0.50, 0.22), smoothstep(0.2, 0.5, big + 0.4 * fine) * 0.4);
    O = mix(0.25, 1.0, s); A *= mix(0.35, 1.0, s); R = 0.9;
  } else if (L == 7) {
    float n = mod(floor(uv.x * 9.0), 9.0), g = pfbm(vec2(uv.x * 9.0, uv.y * 0.5 + h11(n + 3.0)), 8.0, 4, 70.0);
    A = vec3(0.5, 0.47, 0.43) * (0.78 + 0.5 * h11(n + 11.0)) * (1.0 + 0.55 * g + 0.15 * big); s = smoothstep(0.1, 0.5, h); A *= mix(0.2, 1.0, s); O = mix(0.4, 1.0, s); R = 0.84;
  } else if (L == 8) { A = vec3(0.5, 0.48, 0.45) * (0.45 + 0.9 * h) * (1.0 + 0.2 * big); R = 0.8; }
  else if (L == 10) {
    s = courses(uv, 10.0, 14.0, 0.0065, 0.18, 101.0, id);
    A = mix(vec3(0.24, 0.22, 0.18), mix(vec3(0.42, 0.40, 0.38), vec3(0.58, 0.54, 0.48), id) * (1.0 + 0.25 * fine), s); R = mix(0.95, 0.74, s); O = mix(0.55, 1.0, s);
  } else { float sp = step(0.72, ph12(floor(uv * 300.0), 300.0, 113.0)); A = vec3(0.5) * (1.0 + 0.2 * big + 0.15 * fine) * mix(1.0, 0.72, sp); R = 0.84; }
}

// relief (m) d'une hauteur 0..1
float bumpScale() { int L = int(uLayer + 0.5); return L == 0 ? 0.012 : L == 1 ? 0.055 : L == 2 ? 0.02 : L == 3 ? 0.022 : L == 4 ? 0.075 : L == 5 ? 0.016 : L == 6 ? 0.05 : L == 7 ? 0.014 : L == 8 ? 0.007 : L == 9 ? 0.06 : L == 10 ? 0.024 : 0.004; }

void main() {
  vec2 uv = vUv;
  float h = height(uv);
  vec3 A; float R, O;
  surface(uv, h, A, R, O);
  if (uOut < 0.5) { gl_FragColor = vec4(sqrt(clamp(A, 0.0, 1.0)), clamp(h, 0.0, 1.0)); return; }
  float e = uTexel;
  float hx = height(uv + vec2(e, 0.0)) - height(uv - vec2(e, 0.0)), hy = height(uv + vec2(0.0, e)) - height(uv - vec2(0.0, e));
  float tiles[12] = float[12](${TEX_TILE.map((t) => t.toFixed(3)).join(', ')});
  float k = bumpScale() / (2.0 * e * tiles[int(uLayer + 0.5)]);
  vec3 n = normalize(vec3(-hx * k, -hy * k, 1.0));
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, R, O);
}
`;

/** Calcule les deux tableaux : { A, B, dispose() }. */
export function bakeBuildTextures(renderer, size) {
  const layers = TEX_TILE.length;
  const make = (size) => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, layers, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, colorSpace: THREE.NoColorSpace });
    Object.assign(rt.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
    return rt;
  };
  const A = make(size), B = make(size * 0.75);   // relief et rugosité, plus doux que la couleur : trois quarts de la définition
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLayer: { value: 0 }, uOut: { value: 0 }, uTexel: { value: 1 / size } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: SRC, depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget(), auto = renderer.autoClear;
  renderer.autoClear = false;
  for (let l = 0; l < layers; l++) for (const [rt, out] of [[A, 0], [B, 1]]) {
    mat.uniforms.uLayer.value = l; mat.uniforms.uOut.value = out;
    renderer.setRenderTarget(rt, l);
    renderer.render(scene, cam);
  }
  renderer.setRenderTarget(prev);
  renderer.autoClear = auto;
  mat.dispose(); quad.geometry.dispose();
  return { A: A.texture, B: B.texture, dispose() { A.dispose(); B.dispose(); } };
}
