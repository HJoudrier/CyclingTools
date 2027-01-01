/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — la piste du vélodrome : lattes de pin vernies dans le sens de la course, lignes et marques peintes, côte d'azur, zone de
   sécurité, plateau du centre, balustrade et ses panneaux. La forme vient du moteur de course (Commun/js/engine/velodrome.js) : ce que l'on voit est
   exactement ce que l'on roule. Repère : s le long de la ligne noire, h mètres de planches depuis la corde. */
import { trad } from './langue.js';
import * as THREE from 'three';

const T = () => globalThis.PYR.velodrome;
/** Zone de sécurité (m sous la côte d'azur) jusqu'à la barrière du plateau ; hauteur de la balustrade. */
export const APRON = 4.6, RAIL = 1.0;

/** Bande le long de la piste : rings = [[h ou point(s) → [x, y, z], …]]… ; fabrique une géométrie indexée, uv = (s, c). */
export function strip(n, cols, s0 = 0, s1 = T().L) {
  const m = cols.length, pos = new Float32Array((n + 1) * m * 3), uv = new Float32Array((n + 1) * m * 2), index = [], o = {};
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n;
    for (let j = 0; j < m; j++) {
      const p = cols[j](s, o), k = i * m + j;
      pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2]; uv[k * 2] = s; uv[k * 2 + 1] = p[3] === undefined ? j / (m - 1) : p[3];
      if (i < n && j < m - 1) index.push(k, k + 1, k + m, k + 1, k + m + 1, k + m);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(index);
  g.computeVertexNormals();
  // la boucle se referme : mêmes normales au premier et au dernier anneau
  if (s1 - s0 >= T().L - 1e-6) { const N = g.attributes.normal; for (let j = 0; j < m; j++) { const a = j, b = n * m + j, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); } }
  return g;
}

/** Point à la hauteur h de la piste, levé de up et poussé de out mètres vers l'extérieur ; 4e nombre : la coordonnée v. */
export const at = (h, up = 0, out = 0, v) => (s, o) => { const p = T().at(s, h, o); return [p.x + p.rx * out, p.y + up, p.z + p.rz * out, v === undefined ? h : v]; };

const HASH = /* glsl */`
float vh1(float x) { return fract(sin(x * 91.345 + 3.17) * 4375.85); }
float vh2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vLine(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
`;

const WOOD = /* glsl */`
{
  vec2 q = vTrk; float px = max(length(vec2(dFdx(q.y), dFdy(q.y))), 1e-4), ps = max(length(vec2(dFdx(q.x), dFdy(q.x))), 1e-4);
  // lattes de 4 cm, longues de 6 m, posées en quinconce ; au loin il n'en reste que la teinte moyenne et de larges nuances
  float row = floor(q.y / 0.04), k = floor((q.x + vh1(row) * 6.0) / 6.0), r = vh2(vec2(k, row)), close = 1.0 - smoothstep(0.012, 0.04, px);
  float wide = vh2(vec2(floor(q.x / 6.0 + vh1(floor(q.y / 0.28)) * 4.0), floor(q.y / 0.28)));
  vec3 c = mix(vec3(0.430, 0.235, 0.098), vec3(0.620, 0.375, 0.175), mix(0.35 + 0.35 * wide, r, close * 0.75));
  if (close > 0.0) {
    float g = vh2(vec2(floor(q.x * 5.0 + r * 40.0), floor(q.y * 900.0))) - 0.5, edge = abs(fract(q.y / 0.04) - 0.5);
    c *= 1.0 + 0.10 * g * close * (1.0 - smoothstep(0.0015, 0.005, px));
    c *= 1.0 - 0.42 * close * smoothstep(0.5 - max(px / 0.04, 0.03), 0.5, edge);
    c *= 1.0 - 0.35 * close * (1.0 - smoothstep(0.0, max(ps, 0.004), abs(fract((q.x + vh1(row) * 6.0) / 6.0) * 6.0)));
  }
  // la gomme des pneus assombrit le couloir des sprinteurs
  c *= 1.0 - 0.10 * exp(-pow((q.y - 0.55) / 0.42, 2.0));
  float w = max(px * 0.7, 0.0015), ws = max(ps * 0.7, 0.002), rgh = 0.30;
  // mot peint sur le bois, dans les lignes droites et les virages (lu depuis le centre)
  for (int i = 0; i < 4; i++) {
    float s0 = 78.0 + 62.5 * float(i); vec2 u = vec2((s0 - q.x - (q.x < 20.0 ? 250.0 : 0.0)) / 15.0, (q.y - 3.05) / 1.9);
    if (u.x > 0.0 && u.x < 1.0 && u.y > 0.0 && u.y < 1.0) c = mix(c, vec3(0.86, 0.87, 0.90), texture2D(uWord, u).r * 0.86);
  }
  float paint = 0.0;
  if (q.y < 0.0) { c = vec3(0.040, 0.235, 0.600); rgh = 0.5; vec2 u = vec2(fract(-q.x / 12.5) * 12.5 / 3.4, (q.y + 0.68) / 0.6); if (u.x < 1.0 && u.y > 0.0 && u.y < 1.0) c = mix(c, vec3(0.9), texture2D(uWord, u).r); }
  c = mix(c, vec3(0.012), vLine(q.y, 0.175, 0.225, w));
  c = mix(c, vec3(0.70, 0.020, 0.018), vLine(q.y, 0.875, 0.925, w));
  c = mix(c, vec3(0.020, 0.075, 0.420), vLine(q.y, 2.425, 2.475, w));
  // ligne d'arrivée (72 cm de blanc, filet noir au milieu), ligne des 200 m, lignes de poursuite
  float s = q.x > 125.0 ? q.x - 250.0 : q.x, white = vLine(s, -0.36, 0.36, ws);
  c = mix(c, vec3(0.84), white); c = mix(c, vec3(0.010), vLine(s, -0.02, 0.02, ws));
  c = mix(c, vec3(0.84), vLine(q.x, 49.98, 50.02, ws));
  float half_ = 1.0 - smoothstep(3.5 - w, 3.5 + w, q.y);
  c = mix(c, vec3(0.70, 0.020, 0.018), max(vLine(s, -6.02, -5.98, ws), vLine(q.x, 118.98, 119.02, ws)) * half_);
  diffuseColor.rgb = c; hRough = rgh + 0.06 * (r - 0.5) * close;
}
`;

const FLOOR = /* glsl */`
{
  // plateau : résine bleu nuit, cercles et bandes claires ; anneau de sécurité plus clair au bord de la piste
  vec2 p = vTrkW.xz; float px = max(length(vec2(dFdx(p.x), dFdy(p.x))), 1e-3), e = -vTrk.y - 0.75;
  vec3 c = vec3(0.020, 0.036, 0.085);
  float d = length(p * vec2(0.62, 1.0));
  c = mix(c, vec3(0.028, 0.070, 0.180), 1.0 - smoothstep(9.4 - px, 9.4 + px, d));
  c = mix(c, vec3(0.75, 0.62, 0.16), vLine(d, 9.35, 9.5, px * 0.6));
  if (e < ${APRON.toFixed(2)}) { c = vec3(0.130, 0.142, 0.175); c = mix(c, vec3(0.75), vLine(e, 4.28, 4.36, px * 0.6)); }
  c *= 0.94 + 0.10 * vh2(floor(p * 3.0));
  vec2 u = vec2(p.x / 26.0 + 0.5, 0.5 - p.y / 5.6);
  if (u.x > 0.0 && u.x < 1.0 && u.y > 0.0 && u.y < 1.0) c = mix(c, vec3(0.85, 0.86, 0.9), texture2D(uWord, u).r * 0.92);
  diffuseColor.rgb = c; hRough = 0.55;
}
`;

/** Matière standard dont la couleur est écrite dans le shader : vTrk = uv, vTrkW = position du monde ; hRough : rugosité. */
export function drawn(engine, code, uniforms, opts = {}) {
  const m = new THREE.MeshStandardMaterial(Object.assign({ color: 0xffffff, roughness: 0.6, metalness: 0 }, opts.mat || {}));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms || {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv0;\nvarying vec2 vTrk; varying vec3 vTrkW;\n').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrk = uv0; vTrkW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTrk; varying vec3 vTrkW; float hRough = 0.6; vec3 hGlow = vec3(0.0);\n' + (opts.pars || '') + HASH)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + code)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(hRough, 0.05, 1.0);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += hGlow;');
  };
  const key = 'hall|' + (opts.id || code.length); m.customProgramCacheKey = () => key;
  engine.prepare(m, { air: true, lit: {} });
  return m;
}
/** Les uv passent sous un nom à part : three.js n'en déclare aucun quand la matière n'a pas de texture. */
export const named = (g) => { g.setAttribute('uv0', g.attributes.uv); g.deleteAttribute('uv'); return g; };

/** Toile de texte : une ou plusieurs lignes de largeur w × h ; draw(contexte, w, h). */
export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  Object.assign(t, { colorSpace: opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 }, opts.tex || {});
  t.userData = { g, w, h };
  return t;
}
export const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
/** Écrit t au milieu de (x, y), dans une boîte de max de large. */
export function fit(g, t, x, y, size, max, color, weight = 900, align = 'center') {
  g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color;
  const w = g.measureText(t).width, k = Math.min(1, max / Math.max(1, w));
  g.save(); g.translate(x, y); g.scale(k, 1); g.fillText(t, 0, 0); g.restore();
}

const BOARDS = [['WATTLAS', '#0f2f86', '#ffffff'], [trad('LE VÉLODROME'), '#f4c31a', '#15161a'], ['ALLEZ !', '#d3122a', '#ffffff'], ['WATTLAS', '#ffffff', '#0f2f86'], [trad('TOUS EN PISTE'), '#12b3a4', '#07203f'], [trad('LA GRANDE SALLE'), '#17181d', '#f4c31a'], [trad('PLUS HAUT · PLUS VITE'), '#1f6fe0', '#ffffff'], ['WATTLAS', '#f4c31a', '#0f2f86']];

/** Toute la piste : un groupe à poser dans la scène ; lod : 0 téléphone, 1 portable, 2 au-delà. */
export function buildTrack(engine, lod, contact) {
  const V = T(), G = new THREE.Group(), n = [250, 375, 500][lod]; G.name = 'piste';
  const word = canvasTexture(1024, 160, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); fit(g, 'WATTLAS', w / 2, h / 2 + 8, 168, w - 20, '#fff'); }, { linear: true });
  const U = { uWord: { value: word } }, add = (g, m, cast) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = !!cast; o.matrixAutoUpdate = false; G.add(o); return o; };
  const wood = drawn(engine, WOOD + (contact ? 'diffuseColor.rgb *= roueSol(vTrkW);\n' : ''), Object.assign({}, U, contact && contact.u), { id: 'bois', pars: 'uniform sampler2D uWord;\n' + (contact ? contact.glsl.wheels : '') });
  add(named(strip(n, [0, 1.75, 3.5, 5.25, V.WIDTH].map((h) => at(h)))), wood);
  add(named(strip(n, [at(-V.AZUR), at(-0.0001)])), wood);
  // zone de sécurité et plateau
  const floor = drawn(engine, FLOOR, U, { id: 'plateau', pars: 'uniform sampler2D uWord;\n' });
  const mid = (s, o) => { const p = V.at(s, -V.AZUR - APRON, o); return [Math.max(-22, Math.min(22, p.x)) * 0.98, 0, 0, -60]; };
  add(named(strip(n, [mid, at(-V.AZUR - APRON), at(-V.AZUR)])), floor);      // même pas que la côte d'azur : bords jointifs
  // balustrade : panneaux peints côté piste, dos sombre, lisse claire
  const ads = canvasTexture(2048, 128, (g, w, h) => { const k = w / BOARDS.length; BOARDS.forEach(([t, bg, fg], i) => { g.fillStyle = bg; g.fillRect(i * k, 0, k + 1, h); fit(g, t, (i + 0.5) * k, h / 2 + 4, 74, k - 34, fg); }); }, { tex: { wrapS: THREE.RepeatWrapping } });
  const AD = 'uniform sampler2D uAds;\n', PANEL = (dir, len) => `{ vec2 u = vec2((gl_FrontFacing ? 1.0 : -1.0) * ${dir} * vTrk.x / ${len.toFixed(2)}, vTrk.y); diffuseColor.rgb = texture2D(uAds, u).rgb * 0.92; hRough = 0.42; }`;
  const panel = drawn(engine, PANEL('-1.0', 250 / 5), { uAds: { value: ads } }, { id: 'panneaux', pars: AD, mat: { side: THREE.DoubleSide } });
  const top = V.WIDTH;
  add(named(strip(n, [at(top, -0.02, 0.02, 0), at(top, RAIL - 0.08, 0.02, 1)])), panel, true);
  const grey = drawn(engine, '{ diffuseColor.rgb = vTrk.y > 0.5 ? vec3(0.72, 0.74, 0.78) : vec3(0.10, 0.11, 0.14); hRough = 0.35; }', null, { id: 'lisse', mat: { side: THREE.DoubleSide } });
  add(named(strip(n, [at(top, RAIL - 0.08, 0.0, 1), at(top, RAIL, 0.02, 1), at(top, RAIL, 0.12, 1), at(top, RAIL - 0.08, 0.14, 1)])), grey, true);
  add(named(strip(n >> 1, [at(top, RAIL - 0.08, 0.12, 0), at(top, -0.3, 0.12, 0)])), grey);
  // barrière du plateau, vue du bon côté depuis la piste : le texte court dans le sens de la course
  const inner = -V.AZUR - APRON, fence = drawn(engine, PANEL('-1.0', 250 / 6), { uAds: { value: ads } }, { id: 'barriere', pars: AD, mat: { side: THREE.DoubleSide } });
  add(named(strip(n >> 1, [at(inner, 0, 0, 0), at(inner, 0.72, 0, 1)])), fence, true);
  add(named(strip(n >> 1, [at(inner, 0.72, -0.03, 1), at(inner, 0.76, -0.03, 1), at(inner, 0.76, 0.03, 1), at(inner, 0.72, 0.03, 1)])), grey);
  return G;
}
