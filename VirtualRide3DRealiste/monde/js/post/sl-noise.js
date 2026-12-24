/* Virtual Ride 3D Réaliste — bruit bleu : texture carrée de seuils bien répartis (deux canaux indépendants), pour tirer les rayons des
   passes en espace écran. À nombre de rayons égal, l'erreur est faite de hautes fréquences, que le débruitage efface sans laisser de
   taches. Méthode « void and cluster » (Ulichney 1993), calculée au chargement (quelques dizaines de millisecondes) ; d'une image à
   l'autre, le seuil avance du nombre d'or, ce qui répartit aussi les tirages dans le temps. */
import * as THREE from 'three';

/** Rangs 0 à n²−1 d'une texture n × n en bruit bleu, périodique ; seed : entier. */
export function blueNoise(n, seed = 1) {
  const N = n * n, E = new Float32Array(N), on = new Uint8Array(N), rank = new Uint16Array(N), R = 6, W = 2 * R + 1;
  const G = new Float32Array(W * W);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) G[(y + R) * W + x + R] = Math.exp(-(x * x + y * y) / (2 * 1.9 * 1.9));
  const put = (p, s) => {
    on[p] = s > 0 ? 1 : 0;
    const px = p % n, py = (p / n) | 0;
    for (let y = -R; y <= R; y++) {
      const row = ((py + y + n) % n) * n, g = (y + R) * W + R;
      for (let x = -R; x <= R; x++) E[row + ((px + x + n) % n)] += s * G[g + x];
    }
  };
  // plus fort amas (v = 1) ou plus grand vide (v = 0)
  const find = (v) => {
    let b = -1, e = v ? -1e9 : 1e9;
    for (let i = 0; i < N; i++) if (on[i] === v && (v ? E[i] > e : E[i] < e)) { e = E[i]; b = i; }
    return b;
  };
  let h = (seed * 2654435761) >>> 0;
  const rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
  const n0 = Math.floor(N / 10);
  for (let k = 0; k < n0;) { const p = Math.floor(rnd() * N); if (!on[p]) { put(p, 1); k++; } }
  for (;;) { const a = find(1); put(a, -1); const b = find(0); put(b, 1); if (a === b) break; }
  const keep = on.slice(), E0 = E.slice();
  for (let k = n0 - 1; k >= 0; k--) { const a = find(1); put(a, -1); rank[a] = k; }
  on.set(keep); E.set(E0);
  for (let k = n0; k < N; k++) { const b = find(0); put(b, 1); rank[b] = k; }
  return rank;
}

let tex = null;
/** Texture 64 × 64 (RG8) partagée. */
export function blueNoiseTexture() {
  if (tex) return tex;
  const n = 64, a = blueNoise(n, 3), b = blueNoise(n, 11), d = new Uint8Array(n * n * 2);
  for (let i = 0; i < n * n; i++) { d[2 * i] = a[i] >> 4; d[2 * i + 1] = b[i] >> 4; }
  tex = new THREE.DataTexture(d, n, n, THREE.RGFormat, THREE.UnsignedByteType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** vec2 slNoise(ivec2 pixel, float k) : deux nombres dans [0, 1[, renouvelés à chaque image ; k : tirage indépendant dans la même image. */
export const NOISE_GLSL = /* glsl */`
uniform sampler2D tNoise;
vec2 slNoise(ivec2 p, float k) {
  vec2 b = texelFetch(tNoise, (p + ivec2(17, 41) * int(k)) & 63, 0).rg * (255.0 / 256.0) + 0.5 / 256.0;
  return fract(b + mod(uFrame, 256.0) * vec2(0.61803399, 0.75487767));
}
`;
