/* Virtual Ride 3D Réaliste — matériau unique du décor construit (maisons, église, mobilier, clôtures, panneaux) : un seul programme pour
   tout, donc peu de changements d'état. Il lit les attributs de js/build-kit.js et ajoute dans le shader :
   - textures par couche (js/build-textures.js) teintées par la couleur du sommet, relief, occlusion des creux ;
   - vieillissement d'après les masques des sommets, déchiquetés par du bruit : crasse au pied des murs, coulures sous les appuis,
     arêtes usées, mousse ; mouillé sous la pluie, neige sur ce qui regarde le ciel ;
   - vitres : la pièce derrière est suggérée (interior mapping : le rayon de vue traverse une boîte virtuelle avec murs, plancher,
     meubles et rideaux), éclairée la nuit ; le reflet du ciel vient de l'éclairage normal, atténué vers l'horizon bouché ;
   - fils (élargis à au moins un demi-pixel, effacés au loin), toiles et fanions au vent (avec leur vitesse), lampes allumées la nuit.
   Échantillonneurs : 3 (deux tableaux et l'atlas des panneaux), en plus de l'environnement et des ombres. */
import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { TEX_TILE } from './build-textures.js';

const VERT_PARS = /* glsl */`
attribute vec4 aColor, aMat, aMask;
varying vec2 vBuv;
varying vec4 vBCol, vBMat, vBMask;
varying vec3 vBPos, vBNor;
uniform float uTimeB, uDtB;
uniform vec3 uWindB;
uniform vec2 uResB;
vec3 bCloth(vec3 p, vec3 wp, float k, float t) {
  float w = 0.35 + uWindB.y, ph = dot(wp, vec3(1.7, 0.4, 2.1));
  return normal * k * w * (0.09 * sin(t * (4.0 + 2.0 * uWindB.y) - ph * 1.6 + p.y * 2.0) + 0.05 * sin(t * 9.0 - ph * 3.7)) + vec3(0.0, 0.03 * k * w * sin(t * 3.1 + ph), 0.0);
}
`;

const FRAG_PARS = NOISE + /* glsl */`
uniform highp sampler2DArray uBA, uBB;
uniform sampler2D uAtlasB;
uniform float uNightB, uWetB, uSnowB, uFrameB, uSunEB;
uniform vec3 uLightB;
varying vec2 vBuv;
varying vec4 vBCol, vBMat, vBMask;
varying vec3 vBPos, vBNor;
const float bTile[${TEX_TILE.length}] = float[${TEX_TILE.length}](${TEX_TILE.map((t) => t.toFixed(3)).join(', ')});
float bRough, bMetal; vec3 bEmis, bTN;

// pièce derrière la vitre : p position sur la vitre (m, centrée), hs demi-taille, seed graine, d direction de vue (x droite, y haut, z vers l'intérieur),
// state : éclairée la nuit (+1), rideaux (+2), sur 3
vec3 bRoom(vec2 p, vec2 hs, float seed, vec3 d, float state, vec3 tint) {
  vec3 r = h32(vec2(seed * 255.0, 3.7));
  float st3 = floor(state * 3.0 + 0.5), curtain = step(1.5, st3), lit = mod(st3, 2.0) * uNightB;
  float rw = 1.5 + r.y * 1.2, depth = 2.6 + r.z * 1.8, y0 = -hs.y - 0.9 * step(hs.y, 0.95), y1 = max(hs.y + 0.35, y0 + 2.5);
  vec3 o = vec3(p, 0.02);
  d.z = max(d.z, 0.02);
  vec3 lim = vec3(d.x > 0.0 ? rw : -rw, d.y > 0.0 ? y1 : y0, depth);
  vec3 t = (lim - o) / (d + vec3(equal(d, vec3(0.0))) * 1e-4);
  float tm = min(t.x, min(t.y, t.z));
  vec3 q = o + d * tm;
  vec3 wall = mix(vec3(0.55, 0.50, 0.42), vec3(0.42, 0.46, 0.45), r.y) * (0.8 + 0.4 * r.z), c;
  if (tm == t.z) {
    c = wall;
    vec2 f = q.xy - vec2(rw * (r.x - 0.5), y0);
    if (abs(f.x) < 0.65 && f.y < 1.9) c = vec3(0.16, 0.09, 0.05) * (0.6 + 0.5 * step(0.06, abs(fract(f.y * 2.2) - 0.5)));     // buffet, bibliothèque
    else if (abs(q.x + 0.5 * rw) < 0.3 && abs(q.y - 0.3) < 0.24) c = mix(vec3(0.5, 0.42, 0.25), vec3(0.16, 0.24, 0.30), step(abs(q.x + 0.5 * rw), 0.24) * step(abs(q.y - 0.3), 0.18));
  } else if (tm == t.x) c = wall * 0.85;
  else c = d.y > 0.0 ? vec3(0.62) : vec3(0.20, 0.12, 0.07) * (0.7 + 0.3 * step(0.5, fract(q.x * 4.0)));
  float day = dot(uLightB, vec3(0.3333)) * 0.05 + uSunEB * 0.012;
  float fall = 1.0 / (1.0 + 0.55 * q.z * q.z);
  float lamp = exp(-0.35 * length(q - vec3(0.0, y1 - 0.4, depth * 0.5)));
  vec3 L = vec3(day * (0.05 + 0.26 * fall)) + vec3(1.0, 0.66, 0.34) * lit * (0.10 + 0.42 * lamp);
  c *= L;
  // rideaux tirés sur les côtés, voilage selon la maison
  float zc = 0.14, xc = p.x + d.x / d.z * zc, yc = p.y + d.y / d.z * zc, open = hs.x * (0.35 + 0.55 * fract(r.x * 7.0));
  float side = smoothstep(open, open + 0.02, abs(xc)) * curtain, veil = step(0.72, r.z) * curtain * step(yc, 0.15 * hs.y);
  float fold = 0.72 + 0.28 * sin(xc * 42.0 + 3.0 * sin(xc * 11.0));
  vec3 cl = tint * fold * (vec3(day * 0.42) + vec3(1.0, 0.7, 0.42) * lit * 0.20);
  return mix(c, cl, max(side, veil * 0.75));
}

mat3 bFrame(vec3 N, vec3 p, vec2 uv) {
  vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 duv1 = dFdx(uv), duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N), dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x, B = dp2perp * duv1.y + dp1perp * duv2.y;
  float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  return mat3(T * im, B * im, N);
}

vec3 bSurface(vec3 col, vec3 V) {
  int kind = int(vBMat.w * 255.0 + 0.5), layer = int(vBMat.z * 255.0 + 0.5);
  bRough = vBMat.x; bMetal = vBMat.y; bEmis = vec3(0.0); bTN = vec3(0.0, 0.0, 1.0);
  vec3 N = normalize(vBNor);
  if (kind == 1 || kind == 2) {
    vec2 hs = vBMask.xy * 4.0;
    if (kind == 2) {
      // fenêtre lointaine : cadre et croisée peints
      vec2 e = hs - abs(vBuv);
      if (min(e.x, e.y) < 0.07 || abs(vBuv.x) < 0.035) { bRough = 0.6; return vec3(0.62, 0.60, 0.55); }
    }
    vec3 T = normalize(vec3(N.z, 1e-5, -N.x));
    vec3 d = vec3(dot(V, T), V.y, -dot(V, N));
    bEmis = bRoom(vBuv, hs, vBMask.z, d, vBMask.w, col);
    // vitre : reflet un peu plus fort que le verre simple (double vitrage), légèrement ondulée
    bRough = 0.05; bMetal = 0.8;
    bTN = normalize(vec3((vnoise(vBuv * 2.3 + vBMask.z * 90.0) - 0.5) * 0.03, (vnoise(vBuv * 2.1 + 7.0) - 0.5) * 0.03, 1.0));
    // une vitre de rue reflète surtout la façade d'en face vers l'horizon : le ciel n'y entre qu'en montant ; dit par la couleur de base, que les
    // reflets en espace écran relisent (assombrir le seul reflet du ciel leur en ferait retirer plus qu'il n'y en a : taches noires)
    return vec3(0.11, 0.115, 0.12) * (0.3 + 0.7 * smoothstep(0.02, 0.4, reflect(V, N).y));
  }
  if (kind == 3) { vec4 t = texture(uAtlasB, vBuv); if (t.a < 0.5) discard; return t.rgb * col * (0.92 + 0.08 * vnoise(vBPos.xz * 3.0 + vBPos.y * 5.0)); }
  if (kind == 4) { bEmis = col * (vBMask.x * 4.0 * uNightB + vBMask.y * 2.0); return col * 0.5; }
  vec3 a = col;
  float ao = 1.0;
  if (layer < 32) {
    vec3 uv = vec3(vBuv / bTile[layer], float(layer));
    vec4 A = texture(uBA, uv), B = texture(uBB, uv);
    a *= A.rgb * A.rgb * 2.0;
    bRough = clamp(B.z * bRough * 2.0, 0.05, 1.0);
    ao = B.w;
    bTN = vec3(B.xy * 2.0 - 1.0, 0.0); bTN.z = sqrt(max(0.05, 1.0 - dot(bTN.xy, bTN.xy)));
  }
  // variations à grande échelle, puis vieillissement d'après les masques
  vec3 wp = vBPos;
  float nA = vnoise3(wp * vec3(0.45, 0.7, 0.45)), nB = vnoise3(wp * 2.3), nC = vnoise3(wp * 9.0);
  if (layer < 32) a *= 0.86 + 0.28 * nA;
  float g = clamp(vBMask.x * 1.5 - (nB * 0.55 + nC * 0.35), 0.0, 1.0);
  a = mix(a, a * vec3(0.40, 0.36, 0.30) + vec3(0.004, 0.0035, 0.002), g * 0.85);
  bRough = mix(bRough, 0.95, g * 0.6);
  if (vBMask.y > 0.004) {
    float along = dot(wp, vec3(N.z, 0.0, -N.x));
    float run = vnoise(vec2(along * 13.0, wp.y * 0.6)) * 0.7 + vnoise(vec2(along * 37.0, wp.y * 1.7)) * 0.3;
    a *= 1.0 - 0.52 * smoothstep(0.38, 0.8, run + 0.25 * vBMask.y) * vBMask.y;
  }
  // usure : écaillures de quelques millimètres et fines griffures, groupées là où la main et la pluie passent, pas de grandes taches
  if (vBMask.z > 0.004) {
    float fin = vnoise3(wp * 55.0) * 0.6 + vnoise3(wp * vec3(160.0, 21.0, 160.0)) * 0.4;
    float w = smoothstep(0.40, 0.50, vBMask.z * (0.25 + 0.55 * nC) * (0.5 + 0.9 * nB) * (0.35 + 1.5 * fin));
    a = mix(a, a * 1.3 + vec3(0.035, 0.033, 0.030), w * 0.8 * (1.0 - bMetal));
  }
  float ms = smoothstep(0.35, 0.65, vBMask.w * (0.35 + 1.1 * nB) + 0.15 * (nC - 0.5) * vBMask.w);
  a = mix(a, mix(a, mix(vec3(0.052, 0.056, 0.024), vec3(0.13, 0.125, 0.07), nC), 0.72), ms * 0.85);
  bRough = mix(bRough, 0.95, ms);
  a *= mix(1.0, ao, 0.55);
  // pluie : assombri et brillant, surtout ce qui regarde le ciel ; neige posée
  float up = clamp(N.y, 0.0, 1.0);
  float wt = uWetB * (0.35 + 0.65 * up);
  if (layer < 32) a *= mix(1.0, 0.58, wt);
  bRough = mix(bRough, min(bRough, 0.28), wt * 0.8);
  float sn = uSnowB * smoothstep(0.30, 0.62, N.y + 0.25 * (nB - 0.5)) * step(0.5, float(kind != 5));
  a = mix(a, vec3(0.82, 0.86, 0.92), sn); bRough = mix(bRough, 0.7, sn); bMetal *= 1.0 - sn; bTN = normalize(mix(bTN, vec3(0.0, 0.0, 1.0), sn * 0.8));
  return a;
}
`;

/**
 * Crée le matériau. Les maillages simples et le lot de pièces instanciées (BatchedMesh) prennent chacun le leur : three.js recompile
 * sinon le programme à chaque passage de l'un à l'autre. opt : { textures: {A, B}, atlas, u (uniformes de l'atmosphère) }.
 */
export function buildMaterial(engine, { textures, atlas, u, contact }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  const S = engine.shared;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uBA: { value: textures.A }, uBB: { value: textures.B }, uAtlasB: { value: atlas }, uNightB: u.uNight, uWetB: u.uWet, uSnowB: u.uSnow, uTimeB: u.uTime,
      uWindB: u.uWind, uLightB: u.uLightColor, uSunEB: u.uSunE, uDtB: S.uDt, uResB: S.uRes, uFrameB: S.uFrame,
    }, contact ? contact.u : null);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        mat4 bW = modelMatrix;
        #ifdef USE_BATCHING
        bW = modelMatrix * batchingMatrix;
        #endif
        int bKind = int(aMat.w * 255.0 + 0.5);
        vBuv = uv; vBMat = aMat; vBMask = aMask;
        vBCol = vec4(aColor.rgb * aColor.rgb, 1.0);
        #ifdef USE_BATCHING_COLOR
        { vec4 tc = getBatchingColor(getIndirectIndex(gl_DrawID)); vBCol.rgb *= mix(vec3(1.0), tc.rgb, aColor.a); }
        #endif
        vBNor = mat3(bW) * normal;
        if (bKind == 6) {
          vec3 w0 = (bW * vec4(position, 1.0)).xyz;
          vec3 c1 = bCloth(position, w0, aMask.x, uTimeB);
          transformed += c1;
          gMotion = mat3(bW) * (c1 - bCloth(position, w0, aMask.x, uTimeB - uDtB));
          vBMask.x = 0.0;
        }
        vBPos = (bW * vec4(transformed, 1.0)).xyz;`)
      .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
        if (bKind == 5) {
          // fil : ruban face à la caméra, épais d'au moins un demi-pixel ; la part manquante est rendue par tramage (uv.y)
          vec3 dv = normalize((viewMatrix * vec4(vBNor, 0.0)).xyz);
          float px = -mvPosition.z * 2.0 / (projectionMatrix[1][1] * uResB.y), hw = max(uv.y, 0.55 * px);
          mvPosition.xyz += normalize(cross(dv, mvPosition.xyz)) * uv.x * hw;
          vBuv.y = clamp(uv.y / hw, 0.0, 1.0);
          gl_Position = projectionMatrix * mvPosition;
        }
        // vitres posées sur un mur lointain : légèrement avancées en profondeur
        if (bKind == 2) gl_Position.z -= 2.0e-6 * gl_Position.w;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + (contact ? contact.glsl.foot : ''))
      .replace('#include <color_fragment>', /* glsl */`
        #ifndef VR_LITE      // câbles plus fins qu'un pixel : la trame change à chaque image, elle clignoterait sans accumulation
        if (int(vBMat.w * 255.0 + 0.5) == 5 && fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uFrameB, 16.0), vec2(0.06711056, 0.00583715)))) > max(0.3, vBuv.y)) discard;
        #endif
        diffuseColor.rgb = bSurface(vBCol.rgb, normalize(vBPos - cameraPosition));${contact ? '\n        if (vBNor.y > 0.94) diffuseColor.rgb *= piedSol(vBPos);      // trottoirs et places' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = bMetal;')
      .replace('#include <normal_fragment_maps>', 'if (bTN.z < 0.9999) normal = normalize(bFrame(normal, -vViewPosition, vBuv) * bTN);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += bEmis;');
  };
  m.customProgramCacheKey = () => 'decor-v4';
  engine.prepare(m, { air: true, lit: {} });
  return m;
}

/* ---------------------------------------------------------------- atlas des panneaux */

/** Atlas de textes et de panneaux dessinés au chargement (rangées de même hauteur). add(clé, l, h, dessin(ctx, l, h)) → {u0, v0, u1, v1}. */
export class Atlas {
  constructor(size = 2048) {
    this.size = size; this.x = 0; this.y = 0; this.row = 0; this.cells = new Map(); this.full = false;
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = size;
    this.ctx = this.cv.getContext('2d');
    this.ctx.fillStyle = '#9a9a96'; this.ctx.fillRect(0, 0, size, size);
    this.texture = new THREE.CanvasTexture(this.cv);
    this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8;
  }

  add(key, w, h, draw) {
    const hit = this.cells.get(key); if (hit) return hit;
    const P = 4, S = this.size;
    if (this.x + w + P > S) { this.x = 0; this.y += this.row; this.row = 0; }
    if (this.y + h + P > S) { this.full = true; return this.cells.values().next().value; }
    const c = this.ctx, x = this.x + P / 2, y = this.y + P / 2;
    c.save(); c.beginPath(); c.rect(x - P / 2, y - P / 2, w + P, h + P); c.clip(); c.translate(x, y);
    c.clearRect(-P / 2, -P / 2, w + P, h + P);
    draw(c, w, h);
    c.restore();
    this.x += w + P; this.row = Math.max(this.row, h + P);
    const e = 0.75, cell = { u0: (x + e) / S, v0: 1 - (y + h - e) / S, u1: (x + w - e) / S, v1: 1 - (y + e) / S, ratio: w / h };
    this.cells.set(key, cell);
    this.texture.needsUpdate = true;
    return cell;
  }

  /** Panneau de texte : fond, liseré, lignes centrées (la première plus grande). */
  text(key, w, h, lines, o = {}) {
    return this.add(key, w, h, (c) => {
      const r = o.round || 0;
      c.fillStyle = o.bg || '#f2f1ec';
      if (r) { c.beginPath(); c.roundRect(0, 0, w, h, r); c.fill(); } else c.fillRect(-2, -2, w + 4, h + 4);
      if (o.dots) { c.fillStyle = o.dots; const d = h / 4.5; for (let j = 0; j * d < h + d; j++) for (let i = 0; i * d * 1.2 < w + d; i++) { c.beginPath(); c.arc((i + (j % 2) / 2) * d * 1.2, j * d, d * 0.27, 0, 6.3); c.fill(); } }
      if (o.border) { const t = h * (o.bw || 0.06); c.strokeStyle = o.border; c.lineWidth = t; c.beginPath(); c.roundRect(t * 0.8, t * 0.8, w - t * 1.6, h - t * 1.6, r * 0.8); c.stroke(); }
      if (o.band) { c.fillStyle = o.band[0]; c.fillRect(0, 0, w, h * o.band[1]); }
      if (o.plate) { c.fillStyle = o.plate; c.fillRect(w * 0.06, h * 0.16, w * 0.88, h * 0.68); }
      const y0 = o.band ? h * o.band[1] : 0, H = h - y0, n = lines.length, font = o.font || '"Arial Narrow", Arial, "Liberation Sans Narrow", Helvetica, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      lines.forEach((t, k) => {
        let s = H / (n + 0.5) * (o.size || 0.86) * (k && !o.even ? 0.8 : 1);
        c.font = `${o.weight || 700} ${s}px ${font}`;
        const mw = w * (o.fill || 0.86), tw = c.measureText(t).width;
        if (tw > mw) { s *= mw / tw; c.font = `${o.weight || 700} ${s}px ${font}`; }
        c.fillStyle = (o.fgs && o.fgs[k]) || o.fg || '#141414';
        c.fillText(t, w / 2, y0 + H * (k + 0.78) / (n + 0.5));
      });
      if (o.slash) { c.strokeStyle = o.slash; c.lineWidth = h * 0.09; c.beginPath(); c.moveTo(w * 0.04, h * 0.94); c.lineTo(w * 0.96, h * 0.06); c.stroke(); }
    });
  }
}
