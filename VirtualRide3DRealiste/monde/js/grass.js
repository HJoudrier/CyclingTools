/* Virtual Ride 3D Réaliste — herbe : des brins en vraie géométrie, calculés par la carte graphique.
   - Le sol est pavé de carrés de 4 m. Un carré porte toujours les mêmes brins, rangés par importance : de près on les dessine tous
     (trois segments), plus loin les premiers seulement, plus larges — la prairie reste pleine et aucun brin ne saute d'un anneau à l'autre.
   - Un brin est une courbe de Bézier, aux normales arrondies ; il pousse en touffes, plie sous son poids, sous les rafales (les mêmes que
     celles des arbres), au passage du peloton et sous les pieds du public (js/veg-ground.js).
   - La couleur part de celle du sol à cet endroit, et y retourne au loin : l'herbe se fond dans la texture du terrain sans limite.
   Les carrés hors du champ ne sont pas dessinés. Fleurs, graminées à épis et chaumes sont dans js/scatter.js. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { KIND } from './gbuffer.js';
import { GUST, TRANSMISSION } from './veg-material.js';
import { VegGround } from './veg-ground.js';
import { rng } from './veg-rules.js';
import { tier } from './quality.js';

const PATCH = 4;
/** Par qualité : brins au m² près de la caméra, rayon (m), distance où la densité commence à baisser, segments par niveau. */
export const GQ = [
  { dens: 80, R: 62, d0: 7, seg: [2, 1, 1], px: 256 },
  { dens: 190, R: 135, d0: 10, seg: [4, 2, 1, 1], px: 512 },
  { dens: 250, R: 170, d0: 13, seg: [4, 2, 1, 1], px: 768 },
];
const LIGHT = [{ dens: 58, R: 46, d0: 6, seg: [1, 1], px: 256 }, { dens: 80, R: 58, d0: 7, seg: [2, 1, 1], px: 256 }];
// style animé, Haute et Ultra : les brins peints sont deux fois plus larges, il en faut deux fois moins qu'en réaliste pour couvrir aussi loin
const PAINTED = [{ dens: 90, R: 100, d0: 8, seg: [2, 1, 1, 1], px: 512 }, { dens: 115, R: 135, d0: 10, seg: [3, 2, 1, 1], px: 512 }];
/** Part des brins dessinés à la distance d. */
export function density(d, d0) { return Math.min(1, Math.pow(d0 / Math.max(d, 0.1), 1.55)); }

const VERT_PARS = GUST + /* glsl */`
attribute vec4 aB;            // place dans le carré (x, z), rang (0–1), tirage
attribute vec3 aT;            // position le long du brin (0–1), côté (−1, 1), tirage
attribute vec2 aP;            // coin du carré (m, relatif à uGO)
uniform sampler2D tVGH, tVGC, tVGN, tWake;
uniform vec4 uMapV;           // coin (x, z), côté, altitude de référence
uniform vec3 uWakeO, uCamG, uGO;
uniform vec4 uGQ;             // rayon, distance de pleine densité, 1/densité relative, pas de temps
uniform float uGreen;
varying vec3 vRoot, vTip, vGN; varying float vT, vFar; varying vec2 vSide;
`;
const VERT = /* glsl */`
vec2 loc = aP + aB.xy, wp = loc + uGO.xz;
vec2 muv = (wp - uMapV.xy) / uMapV.z;
// interpolation à la main : une texture flottante n'est pas toujours filtrable (téléphones)
ivec2 gS = textureSize(tVGH, 0); vec2 gT = clamp(muv * vec2(gS) - 0.5, vec2(0.0), vec2(gS) - 1.001), gF = fract(gT); ivec2 gI = ivec2(gT);
vec4 G = mix(mix(texelFetch(tVGH, gI, 0), texelFetch(tVGH, gI + ivec2(1, 0), 0), gF.x), mix(texelFetch(tVGH, gI + ivec2(0, 1), 0), texelFetch(tVGH, gI + ivec2(1, 1), 0), gF.x), gF.y);
vec4 C = texture2D(tVGC, muv);
float dist = length(vec3(wp.x, G.x + uMapV.w, wp.y) - uCamG);
float keep = min(1.0, pow(uGQ.y / max(dist, 0.1), 1.55));   // uGQ.y suit la focale : au téléobjectif, l'herbe est vue de près
vec2 rnd = h22(wp * 3.17 + aB.w * 7.0);
// touffes : hauteur, port et teinte varient ensemble
float cl = vnoise(wp * 1.15), cl2 = vnoise(wp * 0.31 + 4.7), tuft = 0.55 + 0.9 * cl * (0.5 + cl2);
float edge = 1.0 - smoothstep(0.62, 1.0, dist / uGQ.x);
float alive = step(aB.z, keep) * step(rnd.x * 0.9 + 0.05, G.y * (0.55 + 0.75 * cl)) * step(0.01, edge);
float hgt = G.z * tuft * (0.55 + 0.75 * rnd.y) * (0.25 + 0.75 * edge) * smoothstep(0.35, 3.5, dist);   // écartée devant l'objectif
// moins de brins au loin : plus larges, à couverture égale
float wid = (0.0042 + 0.0050 * aB.w) * min(pow(1.0 / keep, 0.80), 11.0) * (0.75 + 0.5 * smoothstep(0.1, 0.5, G.z));
${ANIME ? 'hgt *= 1.25; wid = min(wid * 2.1, 0.12 * hgt);' : 'wid = min(wid, 0.075 * hgt);'}   // un brin court reste un brin, pas un cône
vec4 gN = texture2D(tVGN, muv);
float lift = 0.10 * (1.0 - smoothstep(1.0, 1.7, gN.z * 8.0));   // l'accotement de la route recouvre le bord du terrain
float t = aT.x, ang = aB.w * 6.2831853 + cl2 * 5.0;
vec2 dir = vec2(cos(ang), sin(ang));
vec2 wk = (wp - uWakeO.xy) / uWakeO.z;
vec4 W = wk.x > 0.02 && wk.y > 0.02 && wk.x < 0.98 && wk.y < 0.98 ? texture2D(tWake, wk) : vec4(0.0);
float g = vegGust(wp, uTimeV), k = 0.10 + uWindV.y, w = 4.0 + 3.0 * aT.z, ph = aT.z * 6.28 + dot(wp, uWindV.xz) * 0.9;
float osc = 0.10 + 0.16 * g;
vec2 push = uWindV.xz * k * (0.75 * g + osc * sin(uTimeV * w - ph)) + W.xy * 1.3;
// Bézier : racine, point de contrôle à la verticale, pointe penchée
vec2 lean = dir * (0.18 + 0.55 * rnd.x) + push;
float L = length(lean); lean *= min(1.0, 1.35 / max(L, 0.01)); L = min(L, 1.35);
float up = (1.0 - 0.36 * L * L * 0.8) * (1.0 - 0.86 * W.z);
vec3 p1 = vec3(dir.x * 0.04, 0.55 * up, dir.y * 0.04), p2 = vec3(lean.x * 0.72, up, lean.y * 0.72);
vec3 bz = 2.0 * t * (1.0 - t) * p1 + t * t * p2, tg = normalize(2.0 * (1.0 - t) * p1 + 2.0 * t * (p2 - p1) + vec3(0.0, 1e-3, 0.0));
vec2 sd = vec2(-dir.y, dir.x);
// de profil, le brin pivote un peu vers la caméra : il ne disparaît jamais
vec2 vd = normalize(wp - uCamG.xz); sd = normalize(mix(sd, vec2(-vd.y, vd.x) * (dot(sd, vec2(-vd.y, vd.x)) < 0.0 ? -1.0 : 1.0), 0.35 + 0.5 * smoothstep(12.0, 60.0, dist)));
float taper = 1.0 - t * t * 0.96;
transformed = vec3(wp.x, G.x + uMapV.w - 0.015 + lift, wp.y) + bz * hgt + vec3(sd.x, 0.0, sd.y) * wid * aT.y * taper;
if (alive < 0.5) transformed = vec3(uCamG.x, -1.0e5, uCamG.z);
vec2 gnx = gN.xy * 2.0 - 1.0; vec3 gn = vec3(gnx.x, sqrt(max(0.05, 1.0 - dot(gnx, gnx))), gnx.y);
vec3 bn = normalize(cross(vec3(sd.x, 0.0, sd.y), tg)); if (bn.y < 0.0) bn = -bn;
vFar = smoothstep(0.12, 0.62, dist / uGQ.x);
objectNormal = normalize(mix(bn * 0.55 + gn * 0.75, gn, vFar));
vSide = vec2(aT.y * 0.55 * (1.0 - vFar), 0.0); vGN = vec3(sd.x, 0.0, sd.y);
gMotion = vec3(uWindV.x, 0.0, uWindV.z) * (k * osc * w * cos(uTimeV * w - ph) * uGQ.w * hgt * 0.72 * t * t);
vT = t;${ANIME ? ' vTn = vec2(smoothstep(0.3, 0.7, C.r / max(C.g, 1e-3) * 0.9 - 0.2), smoothstep(0.35, 0.75, aT.z * 0.5 + 0.5 * cl2));' : ''}
// teinte : celle du sol, plus vive et plus claire vers la pointe ; brins jaunis dans les prés secs
vec3 base = C.rgb; float lum = dot(base, vec3(0.25, 0.65, 0.10));
float dry = clamp(G.w * 1.1 + (aT.z - 0.72) * 0.8 - 0.35 * uGreen * (1.0 - G.w), 0.0, 1.0);
vec3 fresh = mix(vec3(0.075, 0.128, 0.022), vec3(0.118, 0.158, 0.036), aT.z), straw = mix(vec3(0.27, 0.205, 0.095), vec3(0.36, 0.29, 0.15), aB.w);
vec3 own = mix(fresh, straw, dry) * (0.80 + 0.45 * cl2);
own = mix(own, vec3(0.70, 0.74, 0.80), smoothstep(0.25, 0.6, lum));   // givre et neige
float tie = mix(0.42, 1.0, vFar);
vRoot = mix(own * 0.75, base, max(tie, 0.72)); vTip = mix(own * 1.18, base * 1.06, tie * tie);
`;

// style animé (js/anime.js) : pied et pointe de deux verts francs, les mêmes que ceux du sol
const PAINT_VARY = ANIME ? 'varying vec2 vTn;\n' : '';
const PAINT = ANIME ? /* glsl */`
{
  float sh = vAirL.a; if (sh > 0.002) sh *= leafShadow(-vViewPosition);
  vec3 lo = mix(vec3(0.076, 0.142, 0.030), vec3(0.160, 0.185, 0.036), vTn.x), hi = mix(vec3(0.165, 0.265, 0.052), vec3(0.300, 0.320, 0.085), vTn.y);
  vec3 c = mix(lo, hi, anStep(vT, 0.52) * (1.0 - 0.6 * vFar)); c = mix(c, vec3(0.62, 0.68, 0.80), smoothstep(0.35, 0.60, min(vTip.r, vTip.b)));      // givre et neige
  vec3 o = c * (uAnAmb + uAnSun * anSh(sh)); if (uLtN > 0.5) o += c * anLamps(-vViewPosition, normalize(vNormal));
  gl_FragColor = vec4(liteEnc(o * vAirT + vAirL.rgb), 1.0); return;
}` : '';

export class Grass {
  constructor(world) {
    this.world = world;
    const E = this.engine = world.engine, Q = this.Q = tier(world.Q, GQ, LIGHT, PAINTED, { herbe: ['R', 'd0', 'seg', 'px'], herbeDense: ['dens'] }), u = world.atmo.u;
    this.ground = new VegGround(world, Math.ceil((Q.R * 2 + 24) / 8) * 8, Q.px);
    this.uGO = new THREE.Vector3(); this.uCam = new THREE.Vector3(); this.uQ = new THREE.Vector4(Q.R, Q.d0, 1, 0);
    this.uniforms = Object.assign({ uTimeV: u.uTime, uWindV: u.uWind, uCamG: { value: this.uCam }, uGO: { value: this.uGO }, uGQ: { value: this.uQ }, uGreen: { value: world.season.green } }, this.ground.uniforms);
    const mat = this.mat = this._material();
    this.group = new THREE.Group(); this.group.name = 'herbe'; E.scene.add(this.group);
    // niveaux : chacun garde les premiers brins du carré, jusqu'à la distance où la densité permet le suivant
    const share = Q.seg.map((_, i) => Math.pow(0.27, i)), blades = this._blades(Math.round(Q.dens * PATCH * PATCH));
    this.levels = share.map((s, i) => {
      const n = Math.max(6, Math.round(blades.length * s)), cap = Math.ceil(Math.PI * (Q.R + 6) * (Q.R + 6) / (PATCH * PATCH));
      const geo = this._geometry(blades, n, Q.seg[i], i ? cap : 200), mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.group.add(mesh);
      return { mesh, geo, n, near: s >= 1 ? 0 : Q.d0 * Math.pow(s, -1 / 1.55) };
    });
    const cells = [], N = Math.ceil(Q.R / PATCH) + 1;
    for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) if (Math.hypot(i, j) * PATCH < Q.R + 4) cells.push([i, j]);
    cells.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    this.cells = new Int16Array(cells.flat());
    this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._s = new THREE.Sphere(new THREE.Vector3(), 3.6);
  }

  // brins d'un carré, rangés par importance ; les premiers sont bien répartis (tirage par cases)
  _blades(n) {
    const r = rng(9091), out = [];
    for (let i = 0; i < n; i++) {
      // suite de basse discrépance (R2) : tout début de liste couvre déjà le carré
      const x = (0.5 + i * 0.7548776662466927) % 1, z = (0.5 + i * 0.5698402909980532) % 1;
      out.push([x * PATCH, z * PATCH, (i + 0.5) / n, r(), r()]);
    }
    return out;
  }

  _geometry(blades, n, seg, cap) {
    const nv = seg * 2 + 1, B = new Float32Array(n * nv * 4), T = new Float32Array(n * nv * 3), idx = [];
    let v = 0;
    for (let i = 0; i < n; i++) {
      const b = blades[i], v0 = v;
      for (let k = 0; k < nv; k++, v++) { B.set([b[0], b[1], b[2], b[3]], v * 4); T.set(k === nv - 1 ? [1, 0, b[4]] : [Math.floor(k / 2) / seg, k % 2 ? 1 : -1, b[4]], v * 3); }
      for (let k = 0; k < seg - 1; k++) { const a = v0 + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      idx.push(v0 + (seg - 1) * 2, v0 + (seg - 1) * 2 + 1, v0 + nv - 1);
    }
    const g = new THREE.InstancedBufferGeometry();
    // position et normale sont calculées dans le shader : un seul tampon de zéros (three.js l'exige pour l'ombrage lissé)
    const zero = new THREE.BufferAttribute(new Int8Array(n * nv * 3), 3);
    g.setAttribute('position', zero); g.setAttribute('normal', zero);
    g.setAttribute('aB', new THREE.BufferAttribute(B, 4)); g.setAttribute('aT', new THREE.BufferAttribute(T, 3)); g.setIndex(idx);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    return g;
  }

  _material() {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, side: THREE.DoubleSide }), U = this.uniforms;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, U);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + PAINT_VARY + VERT_PARS)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);\nvec3 transformed = vec3(0.0);\n' + VERT)
        .replace('#include <begin_vertex>', '');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRoot, vTip, vGN; varying float vT, vFar; varying vec2 vSide;' + PAINT_VARY)
        .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + TRANSMISSION)
        .replace('#include <map_fragment>', 'diffuseColor.rgb = mix(vRoot, vTip, smoothstep(0.0, 0.9, vT));\nfloat gOcc = mix(mix(0.42, 1.0, smoothstep(0.0, 0.7, vT)), 1.0, vFar * 0.85);' + PAINT)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.58, 0.95, vFar);')
        // normale arrondie d'un bord à l'autre du brin ; la même des deux côtés
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal + (viewMatrix * vec4(vGN, 0.0)).xyz * vSide.x);\nvec3 nonPerturbedNormal = normal;')
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nvegTrans = diffuseColor.rgb * vec3(1.5, 1.4, 0.55) * 0.8 * smoothstep(0.1, 0.9, vT) * (1.0 - 0.75 * vFar);\nmaterial.specularColor *= gOcc * (1.0 - 0.8 * vFar); material.specularColorBlended *= gOcc * (1.0 - 0.8 * vFar); material.specularF90 *= 0.4 * gOcc;')
        .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= mix(0.55, 1.0, gOcc); reflectedLight.indirectDiffuse *= gOcc; reflectedLight.indirectSpecular *= gOcc * gOcc;');
    };
    m.customProgramCacheKey = () => 'herbe-2';
    return this.engine.prepare(m, { kind: KIND.FOLIAGE, air: true, leaf: true });
  }

  update(dt, camera) {
    const p = camera.position, Q = this.Q, T = this.world.terrain, gh = T.heightAt(p.x, p.z);
    this.group.visible = gh !== null && p.y - gh < Q.R * 0.8;   // vue d'hélicoptère : la texture du sol suffit
    if (!this.group.visible) return;
    this.ground.update(dt, camera);
    const zoom = Math.min(2.2, Math.max(1, 0.43 / Math.tan(camera.fov * Math.PI / 360)));   // 1 jusqu'à 24 mm
    this.uCam.copy(p); this.uQ.w = dt; this.uQ.y = Q.d0 * zoom;
    const ci = Math.floor(p.x / PATCH), cj = Math.floor(p.z / PATCH), S = this._s, C = this.cells, L = this.levels, R = Q.R + 4;
    this.uGO.set(ci * PATCH, 0, cj * PATCH);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this._m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const l of L) l.k = 0;
    for (let q = 0; q < C.length; q += 2) {
      const x = (C[q] + 0.5) * PATCH, z = (C[q + 1] + 0.5) * PATCH, wx = ci * PATCH + x, wz = cj * PATCH + z, d2 = Math.hypot(wx - p.x, wz - p.z);
      if (d2 > R) continue;
      const y = T.heightAt(wx, wz); if (y === null) continue;
      S.center.set(wx, y, wz);
      if (!this.frustum.intersectsSphere(S)) continue;
      const d = Math.max(0, Math.hypot(d2, p.y - y) - PATCH * 0.75);
      let i = L.length - 1; while (i > 0 && d < L[i].near * zoom) i--;
      const l = L[i], A = l.geo.attributes.aP.array;
      if (l.k * 2 + 2 > A.length) continue;
      A[l.k * 2] = C[q] * PATCH; A[l.k++ * 2 + 1] = C[q + 1] * PATCH;
    }
    for (const l of L) { l.geo.instanceCount = l.k; l.mesh.visible = l.k > 0; if (l.k) { const a = l.geo.attributes.aP; a.clearUpdateRanges(); a.addUpdateRange(0, l.k * 2); a.needsUpdate = true; } }
  }

  dispose() { this.ground.dispose(); for (const l of this.levels) l.geo.dispose(); this.mat.dispose(); this.engine.scene.remove(this.group); }
}
