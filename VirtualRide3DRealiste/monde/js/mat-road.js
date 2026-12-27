/* Virtual Ride 3D Réaliste — matière de la route, au pixel :
   - enrobé à granulats lu en pavage hexagonal (sans répétition), tronçons d'âges différents raccordés par un joint franc, joint
     longitudinal, traces de roues polies, bande d'huile, fissures de retrait colmatées ou ouvertes, faïençage et bords mangés par
     les gravillons et l'herbe ; décalcomanies (decals.js) ;
   - pavés, chemins et enrobé dégradé en parallaxe avec occlusion et auto-ombrage à moins de 16 m ;
   - marquages usés : la peinture tient au fond du grain, son épaisseur accroche la lumière ;
   - accotements : gravillons, terre puis la même herbe que le terrain, bord déchiqueté ;
   - pluie : film mince, eau dans les creux du grain puis flaques à niveau dans les ornières et près des bords, ondes des gouttes ;
     en séchant, les traces de roues et la bosse de la chaussée sèchent les premières ; neige : bourrelets, traces dégagées.
   Lectures de texture par pixel : enrobé 2 à 6 ; bord fatigué + 2 à 4 ; accotement 4 à 12 ; parallaxe + 6 à 19 à moins de 16 m ;
   décalcomanies 1, + 2 à 6 dans leur tranche. */
import { GROUND_LAYERS } from './mat-ground.js';
import { ROAD_TILE, ROAD_RELIEF } from './textures.js';
import { DECALS_GLSL } from './decals.js';

const arr = (a) => a.map((x) => x.toFixed(4)).join(', ');

export const ROAD_VERT_PARS = /* glsl */`
attribute vec4 aRoad;     // revêtement, demi-largeur (m), axe continu (0/1), abscisse / 8 m
attribute vec2 aJoin;     // carrefour (js/road.js, Junctions) : over, under
varying vec2 vJoin;
varying vec3 vRP;
varying vec3 vRL;
varying vec2 vRUV;
flat varying float vSurf;
varying float vHalf;
varying float vCont;
varying float vCellF;
varying vec3 vRN;
`;
export const ROAD_VERT = /* glsl */`
vRP = (modelMatrix * vec4(transformed, 1.0)).xyz;
vRL = vec3(transformed.x + mod(modelMatrix[3].x, 480.0), vRP.y, transformed.z + mod(modelMatrix[3].z, 480.0));
vRN = normalize(mat3(modelMatrix) * objectNormal);
vRUV = uv;
vSurf = aRoad.x; vHalf = aRoad.y; vCont = aRoad.z; vCellF = aRoad.w; vJoin = aJoin;
`;

/** Déclarations, partagées avec la route du moteur léger (js/mat-lite.js). */
export const ROAD_PARS = /* glsl */`
uniform sampler2DArray uRA, uRB;
uniform float uWet, uSnow, uTimeR, uRainR;
varying vec3 vRP;
varying vec3 vRL;
varying vec2 vRUV;
flat varying float vSurf;
varying float vHalf;
varying float vCont;
varying float vCellF;
varying vec3 vRN;
varying vec2 vJoin;
const float RT[7] = float[7](${arr(ROAD_TILE)});
const float RH[7] = float[7](${arr(ROAD_RELIEF)});
vec3 rAlb; float rRough; vec3 rNorm; float rAO; float rMetal; float rSun;
`;

/** Neige puis pluie : dernière étape, commune aux deux moteurs. */
export const ROAD_WEATHER = /* glsl */`
  // neige : bourrelets sur les bords, traces de roues dégagées, plaques éparses sur l'axe (une bande continue y passait pour un faisceau de phare)
  if (uSnow > 0.001) {
    float s1 = vnoise(vec2(v * 0.23, 11.0)), s2 = vnoise(vec2(u * 2.6 + 3.0, v * 1.7));
    float cover = smoothstep(vHalf * 0.55, vHalf + 0.3, au) + 0.35 * exp(-pow((u + 0.9 * (s1 - 0.5)) / 0.45, 2.0)) * smoothstep(0.42, 0.62, 0.35 * s1 + 0.35 * s2 + 0.3 * eF) + 0.25 * n1 - 0.55 * tracks;
    float sn = smoothstep(0.55, 0.95, uSnow * (0.35 + cover) + 0.25 * (0.5 - h) + 0.2 * (n2 - 0.5));
    alb = mix(alb, vec3(0.78, 0.81, 0.86) * mix(0.72, 1.0, smoothstep(vHalf * 0.7, vHalf, au)), sn); rough = mix(rough, 0.62, sn); nw = normalize(mix(nw, N0, sn * 0.7)); metal *= 1.0 - sn;
  }
  // pluie
  float wet = max(uWet, S == 8 ? 0.85 : 0.0);
  if (wet > 0.001) {
    // en séchant (sans pluie) : les traces de roues et la bosse d'abord, les creux en dernier
    float dryK = 0.55 * tracks + 0.35 * n1 + 0.25 * h + 0.2 * (1.0 - au / (vHalf + 1.0)), w = clamp(mix(wet * 1.9 - dryK, wet, smoothstep(0.0, 0.2, uRainR)), 0.0, 1.0);
    float por = paved ? 0.50 : stones ? 0.42 : 0.48;
    alb *= mix(vec3(1.0), vec3(1.0 - por) * vec3(0.98, 1.0, 1.04), w * (1.0 - metal));
    rough = mix(rough, paved || stones ? 0.30 + 0.16 * h : 0.55, w * (1.0 - 0.7 * verge));
    // niveau d'eau : ornières, plis, pied du bombement ; le relief du grain en émerge
    vec2 bw = vRUV + 1.1 * vec2(vnoise(vRUV * 0.9 + 4.0), vnoise(vRUV * 0.9 + 31.0)) + 0.30 * vec2(vnoise(vRUV * 3.1 + 9.0), vnoise(vRUV * 3.1 + 47.0));   // contours sinueux
    float basin = 0.74 * vnoise(vec2(bw.x * 0.50 + 3.0, bw.y * 0.17)) + 0.13 * vnoise(vec2(bw.x * 1.5, bw.y * 0.6)) + 0.05 * vnoise(bw * 4.3) + 0.16 * tracks + 0.13 * smoothstep(vHalf * 0.55, vHalf, au) * (1.0 - verge);
    float level = smoothstep(0.56, 0.90, basin) * w * (paved || stones ? 1.0 : 0.85), film = smoothstep(0.10 + h * 0.35, 0.50 + h * 0.45, level);
    vec3 flat0 = N0;
    if (uRainR > 0.05 && dist < 45.0) { vec2 r = ripples(vRUV, uTimeR) * (0.10 * film + 0.03 * w) * min(1.0, uRainR * 1.6) * (1.0 - smoothstep(20.0, 45.0, dist)); flat0 = normalize(N0 + Tw * r.x + Bw * r.y); }
    nw = normalize(mix(nw, flat0, max(film * 0.97, 0.30 * w))); rough = mix(rough, 0.08 + 0.15 * min(1.0, uRainR * 1.6), film * film); alb *= 1.0 - 0.35 * film; ao = mix(ao, 0.78, film);   // l'eau reflète moins que la pierre (F0 0,02 contre 0,04)
    rSun = mix(rSun, 1.0, film);
  }
`;

export const ROAD_SHADE = GROUND_LAYERS + DECALS_GLSL + ROAD_PARS + /* glsl */`
void roadShade() {
  float u = vRUV.x, v = vRUV.y, au = abs(u);          // u : mètres depuis l'axe (+ à droite) ; v : mètres le long de la route
  vec3 V = cameraPosition - vRP; float dist = length(V); V /= dist;
  vec3 N0 = normalize(vRN), dp1 = dFdx(vRP), dp2 = dFdy(vRP); vec2 g1 = dFdx(vRUV), g2 = dFdy(vRUV);
  float px = max(length(g1), length(g2));             // taille d'un pixel sur la route (m)
  // repère tangent (u, v) reconstruit à l'écran
  vec3 p2 = cross(dp2, N0), p1 = cross(N0, dp1);
  vec3 Tw = normalize(p2 * g1.x + p1 * g2.x + 1e-9), Bw = normalize(p2 * g1.y + p1 * g2.y + 1e-9);
  vec3 Vt = vec3(dot(V, Tw), dot(V, Bw), dot(V, N0)), Lt = vec3(dot(uSunDirG, Tw), dot(uSunDirG, Bw), dot(uSunDirG, N0));
  int S = int(vSurf + 0.5);
  float layer = S == 2 ? 1.0 : S == 3 ? 2.0 : S == 4 ? 3.0 : S == 5 || S == 6 ? 4.0 : S == 7 ? 5.0 : S == 9 ? 6.0 : 0.0;
  int li = int(layer);
  bool paved = S <= 2 || S == 8, stones = S == 3 || S == 4;
  float near = 1.0 - smoothstep(40.0, 110.0, dist);
  // bord de la chaussée : rongé par endroits
  float eN = vnoise(vec2(v * 0.55, u > 0.0 ? 3.0 : 9.0)), eF = near > 0.0 ? vnoise(vRUV * 7.0) : 0.5;
  float edge = vHalf - 0.04 - (S == 2 ? 0.26 : 0.12) * smoothstep(0.52, 0.95, eN) + ((eF - 0.5) * 0.17 + (vnoise(vRUV * 23.0) - 0.5) * 0.07) * near;
  edge += smoothstep(-0.2, 0.1, max(vJoin.x, vJoin.y));
  // carrefour (vJoin : m à l'intérieur de la chaussée d'un passage prioritaire, d'un passage qui cède) : la chaussée qui cède s'arrête au bord de l'autre, dont le bas-côté s'ouvre
  if (vJoin.x > 0.12 || (vJoin.x > -0.6 && au > vHalf) || (vJoin.y > 0.25 && au > vHalf)) discard;
  // bord extérieur de l'accotement : déchiqueté, le terrain apparaît dessous
  if (au > vHalf + 0.62 + 0.5 * vnoise(vec2(v * 1.7, u > 0.0 ? 1.0 : 5.0)) + 0.08 * eF) discard;
  float verge = smoothstep(edge - 0.02 - px, edge + 0.03 + px, au);
  vec3 alb = vec3(0.1), tn = vec3(0.0, 0.0, 1.0); float rough = 0.9, ao = 1.0, metal = 0.0, h = 0.5;
  rSun = 1.0;
  float n1 = vnoise(vec2(u * 0.55, v * 0.13)), n2 = vnoise(vec2(u * 0.9 + 7.0, v * 0.9)), n3 = vnoise(vec2(v * 0.011, 4.0));
  float lane = au - vHalf * 0.5, tracks = exp(-pow((abs(lane) - 0.72) / 0.27, 2.0)) * step(2.2, vHalf);
  if (verge < 0.999) {
    float tile = RT[li]; vec2 uv = vRUV / tile, dx = g1 / tile, dy = g2 / tile;
    vec4 Ac, Bc;
    // relief vrai de près : pavés, chemins, enrobé dégradé
    float pk = li == 0 || (POM_STONES == 1 && !stones) ? 0.0 : 1.0 - smoothstep(0.5625 * POM_FAR, POM_FAR, dist);
    if (stones) {
      if (pk > 0.01) {
        float hz, rel = RH[li] / tile * pk; uv = pomTrace(uRA, layer, uv, dx, dy, Vt, rel, int(mix(18.0, 9.0, Vt.z)), hz);
        rSun = mix(1.0, pomShadow(uRA, layer, uv, dx, dy, Lt, rel, hz), pk);
      }
      Ac = texAg(uRA, uv, layer, dx, dy); Bc = texBg(uRB, uv, layer, dx, dy);
      // chaque pavé garde sa teinte ; des plages entières plus claires ou plus sales
      Ac.rgb *= 0.80 + 0.42 * vnoise(vRUV * 0.8) * (0.6 + 0.8 * n1);
    } else {
      vec2 cell = uv * 1.35;
      if (pk > 0.01) {
        // même cellule du pavage pour tout le rayon : la parallaxe se cherche dans la texture de la cellule dominante
        vec2 c1, c2, c3; vec3 w; hexGrid(cell, c1, c2, c3, w);
        vec2 cid = w.x > w.y && w.x > w.z ? c1 : w.y > w.z ? c2 : c3, r = h22(cid + 0.37); mat2 M = rotM((r.x - 0.5) * 6.2831853);
        vec2 u0 = M * uv + r * 5.13; float hz, rel = RH[li] / tile * pk;
        vec2 u1 = pomTrace(uRA, layer, u0, M * dx, M * dy, vec3(M * Vt.xy, Vt.z), rel, 8, hz);
        rSun = mix(1.0, pomShadow(uRA, layer, u1, M * dx, M * dy, vec3(M * Lt.xy, Lt.z), rel, hz), pk);
        uv += (u1 - u0) * M;
      }
      if (dist < min(160.0, HEX_FAR)) hexSample(uRA, uRB, layer, cell, uv, dx, dy, 6.2831853, true, Ac, Bc);
      else { Ac = texAg(uRA, uv, layer, dx, dy); Bc = texBg(uRB, uv, layer, dx, dy); }
    }
    alb = Ac.rgb; h = Ac.a; rough = Bc.z; ao = Bc.w;
    tn = vec3(Bc.xy, sqrt(max(0.0, 1.0 - dot(Bc.xy, Bc.xy))));
    if (paved) {
      // tronçons refaits à des dates différentes : teinte et grain changent d'un coup, au droit d'un joint
      float sec = v / 330.0 + 0.4, si = floor(sec), jl = (sec - si) * 330.0 + 0.10 * (vnoise(vec2(u * 2.0, si)) - 0.5);
      float age = S == 1 ? 0.0 : h11(si * 1.37 + 2.0), jw = max(0.012, px * 0.6);
      alb *= S == 1 ? vec3(0.50, 0.50, 0.52) : mix(vec3(0.70, 0.71, 0.74), vec3(1.16, 1.14, 1.09), age);
      alb = mix(alb, vec3(0.020), smoothstep(jw * 2.0, jw, abs(jl)) * min(1.0, 0.012 / jw) * 0.8);
      // bords fatigués, plaques faïencées : l'enrobé usé remplace le neuf
      float bad = S == 0 ? max(smoothstep(0.62, 0.80, n1 * 0.6 + n2 * 0.25 + age * 0.22), smoothstep(edge - 0.75, edge - 0.1, au) * smoothstep(0.42, 0.66, eN * 0.7 + n2 * 0.3)) : 0.0;
      if (bad > 0.02) {
        vec4 A2, B2; float k2 = 1.0 / RT[1];
        if (dist < min(90.0, HEX_FAR)) hexSample(uRA, uRB, 1.0, vRUV * k2 * 1.35 + 11.0, vRUV * k2, g1 * k2, g2 * k2, 6.2831853, true, A2, B2);
        else { A2 = texAg(uRA, vRUV * k2, 1.0, g1 * k2, g2 * k2); B2 = texBg(uRB, vRUV * k2, 1.0, g1 * k2, g2 * k2); }
        float m = 0.85 * smoothstep(0.30, 0.75, bad + (A2.a - h) * 0.3);
        alb = mix(alb, A2.rgb * mix(0.62, 0.90, age), m); h = mix(h, A2.a, m); rough = mix(rough, B2.z, m); ao = mix(ao, B2.w, m);
        tn = normalize(mix(tn, vec3(B2.xy, sqrt(max(0.0, 1.0 - dot(B2.xy, B2.xy)))), m));
      }
      // passage des roues : grain poli, plus lisse ; entre les traces, l'huile assombrit ; vers le bord, poussière et fines
      rough -= 0.13 * tracks * (0.6 + 0.4 * n2); alb *= 1.0 - 0.07 * tracks;
      alb *= 1.0 - 0.13 * exp(-pow(lane / 0.30, 2.0)) * (0.5 + 0.8 * n1) * step(2.2, vHalf);
      float dust = smoothstep(edge - 0.55 - 0.5 * eN, edge, au) * smoothstep(0.75, 0.25, h + (n2 - 0.5) * 0.4);
      alb = mix(alb, vec3(0.185, 0.160, 0.122), dust * 0.55); rough = mix(rough, 0.95, dust);
      alb *= 0.84 + 0.20 * n1 + 0.12 * n2;
      // joint longitudinal entre les deux bandes, fissures de retrait en travers : colmatées ou ouvertes
      float jx = u + 0.05 + 0.03 * (vnoise(vec2(v * 0.8, 1.0)) - 0.5), w0 = max(0.005, px * 0.6);
      float joint = smoothstep(w0 * 2.0, w0, abs(jx)) * min(1.0, 0.005 / w0) * smoothstep(0.30, 0.55, vnoise(vec2(v * 0.21, 8.0))) * step(2.2, vHalf);
      float tc = v / 17.0, ti = floor(tc), tr = h11(ti * 3.1 + 0.7);
      float ty = (tc - ti - 0.2 - 0.6 * h11(ti + 0.31)) * 17.0 + 0.7 * (vnoise(vec2(u * 0.9, ti)) - 0.5) + 0.16 * (vnoise(vec2(u * 5.0, ti)) - 0.5);
      float on = step(S == 1 ? 2.0 : 0.62 - 0.35 * age, tr), seal = step(0.80, tr), cw = mix(0.004, 0.032, seal), cw1 = max(cw, px * 0.6);
      float crack = smoothstep(cw1 * 1.6, cw1, abs(ty)) * on * min(1.0, cw / cw1);
      alb = mix(alb, vec3(0.019), max(joint, crack) * 0.85); rough = mix(rough, 0.62, crack * seal); h -= 0.4 * max(joint, crack * (1.0 - seal));
    } else if (S == 5 || S == 6 || S == 7) {
      // chemins : ornières tassées, bande d'herbe au milieu
      float mid = smoothstep(0.62, 0.10, au + 0.30 * (n2 - 0.5) + 0.34 * (vnoise(vRUV * 3.3) - 0.5) + 0.16 * (vnoise(vRUV * 11.0) - 0.5)) * (S == 7 ? 1.0 : 0.75) * smoothstep(0.30, 0.55, vnoise(vec2(u * 1.3, v * 0.35)));
      float rut = exp(-pow((au - 0.85) / 0.32, 2.0));
      alb *= 1.0 - 0.14 * rut; ao *= 1.0 - 0.10 * rut; alb *= 0.86 + 0.28 * n1;
      if (mid > 0.02) {
        Lay G = layerFlat(0, vRP.xz, vRL.xz, dp1.xz, dp2.xz, N0, dist < 90.0, dist < 200.0);
        G.a *= tufts(vRP.xz, G.h, dist);
        float m = smoothstep(0.30, 0.72, mid + (G.h - h) * 0.7);
        alb = mix(alb, G.a, m); rough = mix(rough, G.r, m); ao = mix(ao, G.o, m); h = mix(h, G.h, m);
      }
    }
    vec3 pc; float pa;
    roadDecals(vRUV, vCellF, g1, g2, px, alb, rough, tn, ao, metal, h, pc, pa);
    // marquages : rives (3 m de trait, 3,5 m de vide), axe discontinu (3 m, 10 m) ou continu dans les virages serrés
    if (paved && vHalf > 2.3) {
      float aa = max(px * 0.6, 0.003), wob = 0.012 * (vnoise(vec2(v * 9.0, u > 0.0 ? 2.0 : 6.0)) - 0.5);
      float eu = vHalf - 0.36, dashE = max(smoothstep(0.03, 0.0, abs(mod(v, 6.5) - 1.5) - 1.5), step(0.5, vCont)) * (1.0 - smoothstep(0.7, 0.9, vJoin.y));   // pas de rive en travers d'un carrefour
      float ln = smoothstep(0.075 + aa, 0.075 - aa, abs(au - eu) + wob) * dashE;
      float dashC = max(smoothstep(0.03, 0.0, abs(mod(v, 13.0) - 1.5) - 1.5), step(0.5, vCont));
      ln = max(ln, smoothstep(0.055 + aa, 0.055 - aa, abs(u) + wob) * dashC * step(2.6, vHalf));
      // la peinture s'en va d'abord sur les sommets du grain, par plaques et dans les traces de roues
      float worn = 0.35 * vnoise(vec2(u * 9.0, v * 1.6)) + 0.65 * vnoise(vec2(u * 2.0, v * 0.23) + 20.0) + (S == 2 ? 0.30 : 0.0);
      ln *= mix(1.0, smoothstep(0.02, 0.35, 1.18 - h * 0.45 - worn), S == 1 ? 0.25 : 0.95);
      if (ln > pa) pc = mix(vec3(0.60, 0.595, 0.57), vec3(0.43, 0.42, 0.39), clamp(n2 * 0.9 + 0.25 * worn, 0.0, 1.0));
      pa = max(pa, ln);
    }
    vec2 gr = vec2(dFdx(pa), dFdy(pa));   // hors de la branche : une dérivée n'y serait pas définie au bord du trait
    if (pa > 0.0) {
      // film de peinture : grain à demi noyé, dessus plus lisse, bord en relief
      pc *= 0.80 + 0.32 * h;
      float det = g1.x * g2.y - g1.y * g2.x;
      vec2 gu = abs(det) > 1e-12 ? vec2(gr.x * g2.y - gr.y * g1.y, gr.y * g1.x - gr.x * g2.x) / det : vec2(0.0);
      alb = mix(alb, pc, pa); rough = mix(rough, 0.58, pa * 0.8); metal *= 1.0 - pa;
      tn = normalize(mix(tn, vec3(0.0, 0.0, 1.0), pa * 0.45) + vec3(clamp(-gu * 0.0022, -0.45, 0.45) * near, 0.0));
    }
  }
  // gravillons échappés de l'accotement, de plus en plus rares vers le milieu de la chaussée
  float sg = smoothstep(edge - 1.0, edge, au) * (1.0 - smoothstep(25.0, 45.0, dist)) * (1.0 - verge);
  if (paved && sg > 0.001) {
    float k6 = 1.0 / GT[6]; vec4 G = texAg(uGA, vRL.xz * k6, 6.0, dp1.xz * k6, dp2.xz * k6);
    float m = smoothstep(0.0, 0.05, G.a - mix(0.92, 0.46, sg * sg * (0.45 + 0.8 * eN)));
    alb = mix(alb, G.rgb * 0.8, m); rough = mix(rough, 0.88, m); h = mix(h, 0.95, m); ao *= 1.0 - 0.25 * m * (1.0 - G.a);
  }
  vec3 nw = normalize(Tw * tn.x + Bw * tn.y + N0 * tn.z);
  // accotements : gravillons au ras de l'enrobé, terre, puis l'herbe du terrain
  if (verge > 0.001) {
    bool st = dist < min(160.0, HEX_FAR), full = dist < 300.0;
    float m1 = vnoise(vRP.xz / 19.0), m2 = vnoise(vRP.xz / 61.0), m3 = vnoise(vRP.xz / 6.3), out1 = au - edge;
    float gT = smoothstep(0.45, 1.25, out1 + 0.75 * (vnoise(vRL.xz * 1.9) - 0.5) + 0.55 * (vnoise(vRL.xz * 5.3) - 0.5) + 0.5 * (n1 - 0.5)), dry = smoothstep(0.42, 0.62, m1 * 0.5 + m2 * 0.3 + m3 * 0.2 - 0.12 * gT);
    Lay a = layerFlat(6, vRP.xz, vRL.xz, dp1.xz, dp2.xz, N0, st, full), b = layerFlat(dry > 0.5 ? 1 : 0, vRP.xz, vRL.xz, dp1.xz, dp2.xz, N0, st, full);
    // gravillons mêlés de terre fine, plus ou moins selon l'endroit
    a.a = mix(a.a * 0.62, vec3(0.105, 0.088, 0.064) * (0.55 + 0.9 * a.h), 0.25 + 0.6 * smoothstep(0.3, 0.7, n2 * 0.5 + eN * 0.5));
    float m = clamp((gT * 1.6 - 0.3 + (b.h - a.h) * 0.7) * 3.0, 0.0, 1.0);
    Lay g = layMix(a, b, m);
    g.a *= (0.62 + 0.76 * (m2 * 0.45 + m1 * 0.35 + 0.1)) * mix(1.0, tufts(vRP.xz, g.h, dist), m);
    // les gravillons débordent sur l'enrobé, l'enrobé s'effrite dans les gravillons
    float k = clamp((verge * 1.5 - 0.25 + (g.h - h) * 0.5) * 2.5, 0.0, 1.0) * smoothstep(0.0, 0.2, verge); k = mix(verge, k, near);
    alb = mix(alb, g.a, k); rough = mix(rough, g.r, k); ao = mix(ao, g.o, k); h = mix(h, g.h, k); nw = normalize(mix(nw, g.n, k)); metal *= 1.0 - k; rSun = mix(rSun, 1.0, k);
    // pied de l'enrobé : ombre et terre au ressaut
    ao *= 1.0 - 0.35 * smoothstep(0.10, 0.0, abs(out1)) * near;
  }
${ROAD_WEATHER}  rNorm = nw; rAlb = max(alb, vec3(0.0)); rRough = clamp(rough, 0.035, 1.0); rAO = ao; rMetal = metal;
}
`;
