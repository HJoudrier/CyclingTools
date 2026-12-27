/* Virtual Ride 3D Réaliste — shaders de l'eau (js/water.js les emploie) :
   - CLAPOT_FRAG : une tuile de 8 m de vagues qui se répète, recalculée à chaque image par somme d'ondes de Gerstner, chacune à sa
     vitesse (dispersion) ; ses niveaux de détail (mipmaps) gardent la moyenne des pentes ET leur carré : au loin, la variance perdue
     élargit le reflet du soleil au lieu de scintiller ;
   - EAU_VERT / EAU_PARS / EAU_NORMAL / EAU_REFLET / EAU_FINAL : morceaux insérés dans le matériau physique de three.js, qui garde les
     ombres en cascade, l'illumination globale et la carte d'environnement ;
   - RIVE_VERT / RIVE_FRAG : bande mouillée, plus sombre, posée sur la berge à la hauteur que l'eau atteint. */
import { NOISE, PNOISE } from './glsl.js';

export const CLAPOT_L = 8;

/** Motif d'écume (bulles et filaments) : calculé une fois, à relire dans le canal alpha du clapot. */
export const ECUME_FRAG = NOISE + PNOISE + /* glsl */`
varying vec2 vUv;
void main() {
  vec2 c, w = vUv + 0.018 * vec2(pfbm(vUv, 6.0, 4, 3.0), pfbm(vUv, 6.0, 4, 9.0));
  float a = pvoronoi(w * 9.0, 9.0, 1.0, 1.0, vec2(1.0), c).w, b = pvoronoi(w * 23.0, 23.0, 1.0, 2.0, vec2(1.0), c).w, d = pvoronoi(w * 61.0, 61.0, 1.0, 3.0, vec2(1.0), c).w;
  // cellules ouvertes : l'écume se tient sur leurs bords
  float net = max(1.0 - smoothstep(0.0, 0.34, a), 0.85 * (1.0 - smoothstep(0.0, 0.4, b)));
  float f = net * 0.62 + 0.24 * (1.0 - smoothstep(0.0, 0.6, d)) + 0.38 * pfbm(vUv, 5.0, 5, 5.0);
  gl_FragColor = vec4(clamp(f, 0.0, 1.0));
}
`;

export const clapotFrag = (n) => /* glsl */`
uniform vec4 uOnde[${n}];      // vecteur d'onde (x, z), amplitude normalisée, phase à cet instant
uniform float uPente;
uniform sampler2D tEcume;
varying vec2 vUv;
void main() {
  vec2 p = vUv * ${CLAPOT_L.toFixed(1)}, s = vec2(0.0);
  float d = 0.0;
  for (int i = 0; i < ${n}; i++) {
    vec4 o = uOnde[i];
    float th = dot(o.xy, p) + o.w, a = o.z;
    s += o.xy * a * cos(th);
    d += length(o.xy) * a * sin(th);
  }
  // onde de Gerstner : les crêtes se resserrent, les creux s'aplatissent
  s /= max(1.0 - 0.85 * uPente * d, 0.4);
  gl_FragColor = vec4(s, dot(s, s), texture2D(tEcume, vUv).r);
}
`;

export const EAU_VERT_PARS = /* glsl */`
attribute vec4 aEau;       // distance à la rive (m, > 0 dans l'eau), profondeur théorique (m), nature (0 lac, 1 mare, 2 rivière), teinte (0–1)
attribute vec4 aFlu;       // rivière : point de la carte de flux (uv), travers et long (m)
attribute vec2 aTan;       // rivière : sens du courant
uniform vec4 uLong[3];     // vagues longues : direction (x, z) × k, amplitude, phase
uniform float uRessac, uGelE, uTempsE;
varying vec3 vEauP;
varying vec4 vEau, vFlu;
varying vec2 vTan, vPenteL;
`;

export const EAU_VERT = /* glsl */`
vEau = aEau; vFlu = aFlu; vTan = aTan; vPenteL = vec2(0.0);
if (aEau.z < 1.5) {
  float libre = smoothstep(0.0, 14.0, aEau.x) * (1.0 - uGelE) * step(aEau.z, 0.5);
  for (int i = 0; i < 3; i++) {
    vec4 o = uLong[i];
    float th = dot(o.xy, position.xz) + o.w, k = length(o.xy), a = o.z * libre;
    transformed.y += a * sin(th);
    transformed.xz += 0.8 * a * o.xy / k * cos(th);
    vPenteL += o.xy * a * cos(th);
  }
  // ressac : la ligne d'eau avance et recule un peu, pas partout en même temps
  transformed.y += uRessac * (1.0 - smoothstep(0.0, 10.0, aEau.x)) * sin(uTempsE * 1.7 + 0.35 * sin(position.x * 0.11) * 9.0 + position.z * 0.13);
}
vEauP = transformed;
`;

export const eauPars = (ssrSteps, detail, mirror) => NOISE + /* glsl */`
uniform sampler2D tClapot, tFlux;
#ifndef VR_LITE
uniform sampler2D tOpaque;
#endif
uniform vec2 uVentE;         // direction du vent (cos, sin)
uniform float uTempsE, uPente, uGelE, uMoutons, uPluieE, uCaustique;
varying vec3 vEauP;
varying vec4 vEau, vFlu;
varying vec2 vTan, vPenteL;
float eauVar = 0.0, eauEcume = 0.0, eauGel = 0.0, eauNeige = 0.0, eauMotif = 0.0;
vec2 eauTourne(vec2 p, vec2 a) { return vec2(p.x * a.x + p.y * a.y, p.y * a.x - p.x * a.y); }
vec2 eauRetour(vec2 p, vec2 a) { return vec2(p.x * a.x - p.y * a.y, p.y * a.x + p.x * a.y); }
// ondes des gouttes : un impact par maille, qui s'élargit et s'éteint
vec2 eauPluie(vec2 q, float t) {
  vec2 g = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 r = q * (k == 0 ? 2.3 : 3.4) + float(k) * 7.7, c = floor(r), f = fract(r);
    float ph = t * 1.4 + h12(c + 3.1), n = floor(ph); ph -= n;
    vec2 o = f - (0.3 + 0.4 * h22(c + n * 1.7));
    float d = length(o), x = d - 0.42 * ph;
    g += o / max(d, 1e-3) * cos(x * 62.0) * exp(-x * x * 260.0) * (1.0 - ph) * step(h12(c + n * 5.3), 0.2 + 0.8 * uPluieE);
  }
  return g;
}
vec3 eauNormale(vec3 P, vec3 V, float dist) {
  vec2 s = vec2(0.0);
  float m1, ecume = 0.0;
  if (vEau.z > 1.5) {
    // rivière : la carte de flux entraîne deux couches de vagues déphasées, fondues l'une dans l'autre
    vec4 fx = texture2D(tFlux, vFlu.xy);
    vec2 fl = vec2(fx.g * 6.0, (fx.r * 2.0 - 1.0) * 3.0);
    vec2 q = vec2(vFlu.w, vFlu.z), dq = fl * 1.5;
    float ph = uTempsE / 1.5 + 0.8 * vnoise(q * 0.12), p0 = fract(ph), p1 = fract(ph + 0.5), w0 = 1.0 - abs(2.0 * p0 - 1.0), w1 = 1.0 - w0;
    vec4 a = texture2D(tClapot, (q - dq * (p0 - 0.5)) / 6.0 + floor(ph) * 0.37), b = texture2D(tClapot, (q - dq * (p1 - 0.5)) / 6.0 + 0.5 + floor(ph + 0.5) * 0.61);
    float norme = 1.0 / sqrt(w0 * w0 + w1 * w1);
    float force = (0.05 + 0.055 * length(fl)) * (0.6 + 0.9 * fx.a);
    vec2 l = (a.xy * w0 + b.xy * w1) * norme * force;
    eauVar = ((a.b - dot(a.xy, a.xy)) * w0 + (b.b - dot(b.xy, b.xy)) * w1) * force * force;
    // rides stationnaires des rapides : leur longueur d'onde est celle qui remonte le courant à sa vitesse (2π v² / g)
    vec3 kr = vec3(5.2, 2.4, 1.1), pr = exp(-4.0 * pow(log(kr * max(fl.x * fl.x, 0.9) / 9.81), vec3(2.0)));
    l.x += 0.16 * fx.a * fx.a * smoothstep(0.35, 0.7, vnoise(q * vec2(0.16, 0.5) + 4.0)) * dot(cos(q.x * kr + 2.4 * vnoise(q * 0.7) * 6.28), pr) * smoothstep(0.7, 2.0, fl.x) * (1.0 - smoothstep(60.0, 160.0, dist));
    s = vTan * l.x + vec2(-vTan.y, vTan.x) * l.y;
    m1 = a.a * w0 + b.a * w1;
    // l'écume se rassemble en traînées et en paquets, entre lesquels l'eau reste sombre
    ecume = fx.b * (0.22 + 0.62 * smoothstep(0.25, 0.75, 0.6 * vnoise(q * vec2(0.22, 0.75) - vec2(uTempsE * 0.12, 0.0)) + 0.4 * vnoise(q * vec2(0.6, 1.9))));
  } else {
    // lac : deux échelles de la même tuile, tournées l'une par rapport à l'autre, et des risées qui passent
    vec2 q = eauTourne(P.xz, uVentE), r2 = vec2(0.83, 0.56);
    vec4 a = texture2D(tClapot, q / ${CLAPOT_L.toFixed(1)}), b = texture2D(tClapot, eauTourne(q, r2) / 21.7 + 0.31);
    float risee = vnoise((q - vec2(uTempsE * 2.6, 0.0)) * vec2(0.018, 0.034)) * 0.7 + 0.3 * vnoise((q - vec2(uTempsE * 3.1, 0.0)) * 0.09);
    float f = uPente * mix(0.4, 1.45, risee) * (0.45 + 0.55 * smoothstep(0.0, 16.0, vEau.x)) * (vEau.z > 0.5 ? 0.45 : 1.0);
    // la petite tuile s'efface au loin, où sa répétition se verrait ; sa pente passe alors dans la rugosité
    float pa = 0.8 * (1.0 - 0.75 * smoothstep(12.0, 70.0, dist)), pb = 0.6 + 0.2 * smoothstep(12.0, 70.0, dist);
    s = eauRetour(a.xy * pa + eauRetour(b.xy, r2) * pb, uVentE) * f + vPenteL;
    eauVar = (0.64 * a.b - pa * pa * dot(a.xy, a.xy) + pb * pb * (b.b - dot(b.xy, b.xy))) * f * f;
    m1 = a.a;
    // moutons : l'écume des crêtes les plus raides, par vent fort seulement
    ecume = uMoutons * smoothstep(1.6, 4.2, b.b) * smoothstep(0.45, 0.8, risee);
    // vagues de rivage : deux ou trois trains qui avancent vers la berge en se raidissant
    float sh = vEau.x, vague = sin(sh * 3.4 + uTempsE * 1.7 + 2.5 * vnoise(P.xz * 0.12));
    float bord = exp(-max(sh, 0.0) * 0.9) * smoothstep(-0.8, 0.2, sh) * smoothstep(0.03, 0.12, uPente) * (1.0 - uGelE);
    ecume += bord * smoothstep(0.55, 1.0, vague) * 0.75;
    eauVar += 0.004 * bord;
  }
  // gel : glace nue par plaques, neige soufflée par-dessus, fissures ; en rivière, seulement les bords calmes
  if (uGelE > 0.01) {
    float g = vEau.z > 1.5 ? smoothstep(0.55, 0.95, abs(vFlu.z) / max(vEau.x + abs(vFlu.z), 0.1) + 0.25 * vnoise(P.xz * 0.4) - 0.6 * ecume) : 1.0;
    eauGel = uGelE * g;
    eauNeige = smoothstep(0.32, 0.62, vfbm(P.xz * vec2(0.05, 0.09), 4) + 0.18 * exp(-max(vEau.x, 0.0) * 0.2));
    float fis = abs(gnoise(P.xz * 0.16)) + 0.35 * abs(gnoise(P.xz * 0.7));
    eauMotif = 1.0 - smoothstep(0.0, 0.02 + fwidth(fis), fis);
    s = mix(s, 0.05 * vec2(gnoise(P.xz * 1.3), gnoise(P.xz * 1.3 + 9.0)), eauGel);
    eauVar = mix(eauVar, 0.006 + 0.1 * eauNeige, eauGel);
    ecume *= 1.0 - eauGel;
  }
  float pl = uPluieE * (1.0 - eauGel);
  if (pl > 0.02) {
    float pres = 1.0 - smoothstep(18.0, 45.0, dist);
    if (pres > 0.0) s += eauPluie(P.xz, uTempsE) * 0.32 * pres;
    eauVar += 0.012 * pl * (1.0 - 0.6 * pres);
  }
  eauEcume = clamp(smoothstep(1.02 - ecume, 1.3 - ecume, m1 + 0.12) * step(0.02, ecume), 0.0, 1.0) * smoothstep(0.02, 0.2, ecume);
  // au loin, l'écume devient une teinte moyenne
  eauEcume = mix(eauEcume, 0.45 * ecume * ecume, smoothstep(60.0, 220.0, dist));
  // à jour frisant, on ne voit que les pentes tournées vers soi
  s *= clamp(abs(V.y) * 5.0, 0.3, 1.0);
  return normalize(vec3(-s.x, 1.0, -s.y));
}
// caustiques : concentration de la lumière par la courbure des vagues (déterminant de la réfraction) à la profondeur d
float eauCaustique(vec2 p, float d) {
  float e = 0.07, lod = clamp(1.0 + d * 0.8, 1.0, 4.0);
  vec2 q = vEau.z > 1.5 ? vec2(dot(p, vTan) - uTempsE * 0.5, dot(p, vec2(-vTan.y, vTan.x))) : eauTourne(p, uVentE);
  vec2 s0 = textureLod(tClapot, q / 8.0, lod).xy, sx = textureLod(tClapot, (q + vec2(e, 0.0)) / 8.0, lod).xy, sz = textureLod(tClapot, (q + vec2(0.0, e)) / 8.0, lod).xy;
  float c = 0.25 * min(d + 0.25, 2.0) * max(uPente, 0.1) / e;
  vec2 a = (sx - s0) * c, b = (sz - s0) * c;
  float det = (1.0 - a.x) * (1.0 - b.y) - a.y * b.x;
  return min(1.0 / (0.18 + abs(det)), 4.0) * 0.95;
}
${ssrSteps ? '#define EAU_SSR ' + ssrSteps : ''}
${detail ? '#define EAU_CAUSTIQUES' : ''}
${mirror ? `#define EAU_MIROIR
uniform sampler2D tMiroir;     // le paysage vu depuis la caméra symétrique (js/mirror.js)
uniform mat4 uMiroirVP;
uniform vec2 uMiroir;          // altitude du lac reflété (m), force` : ''}
`;

export const EAU_NORMAL = /* glsl */`
vec3 eauV = normalize(cameraPosition - vEauP);
float eauDist = length(cameraPosition - vEauP);
vec3 eauN = eauNormale(vEauP, eauV, eauDist);
normal = normalize((viewMatrix * vec4(eauN, 0.0)).xyz);
roughnessFactor = clamp(pow(4.0e-7 + max(eauVar, 0.0), 0.25), 0.03, 0.75);
roughnessFactor = mix(roughnessFactor, 0.85, max(eauEcume, eauGel * eauNeige));

#ifdef VR_LITE
// moteur léger : pas d'image ni de profondeur à relire ; la profondeur théorique donne la couleur, et la transparence le fond
float eauD = max(vEau.y, 0.0), eauD0 = eauD * 0.35;
eauEcume = max(eauEcume, (1.0 - smoothstep(0.05, vEau.z > 1.5 ? 0.9 : 0.5, vEau.x)) * (1.0 - smoothstep(60.0, 180.0, eauDist)) * (1.0 - eauGel) * 0.45 * smoothstep(0.42, 0.85, texture2D(tClapot, vEauP.xz / 3.1 + 0.02 * uTempsE).a));
#else
// ce qu'on voit à travers : l'image opaque, décalée par la réfraction
vec2 eauUv = gl_FragCoord.xy / uRes;
float eauZ = vViewPosition.z, eauRayon = eauDist / max(eauZ, 1e-3);
float eauZ0 = linZ(eauUv);
vec2 eauOff = (normal.xy - (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy) * min((eauZ0 - eauZ) * eauRayon, 4.0) * 0.3 * vec2(uProj[0][0], uProj[1][1]) * 0.5 / max(min(eauZ0, 1.0e4), 0.5);
vec2 eauUv2 = clamp(eauUv + eauOff, 0.5 / uRes, 1.0 - 0.5 / uRes);
float eauZ2 = linZ(eauUv2);
if (eauZ2 < eauZ + 0.02) { eauUv2 = eauUv; eauZ2 = eauZ0; }    // un objet devant l'eau : pas de décalage
vec3 eauFond = worldPos(eauUv2, eauZ2);
// profondeur d'eau réelle sous le point vu ; au loin (terrain simplifié), la profondeur théorique
float eauD = mix(clamp(vEauP.y - eauFond.y, 0.0, 30.0), max(vEau.y, 0.0), smoothstep(350.0, 800.0, eauDist));
float eauD0 = clamp(vEauP.y - worldPos(eauUv, eauZ0).y, 0.0, 30.0);
// écume là où l'eau touche une berge, un rocher, une pile
float eauBord = (1.0 - smoothstep(0.02, vEau.z > 1.5 ? 0.16 : 0.09, eauD0)) * (1.0 - smoothstep(60.0, 180.0, eauDist)) * (1.0 - eauGel);
{ float mo = texture2D(tClapot, vEauP.xz / 3.1 + 0.02 * uTempsE).a; eauEcume = max(eauEcume, eauBord * smoothstep(0.42, 0.85, mo) * (vEau.z > 1.5 ? 0.85 : 0.5) * smoothstep(0.0, 0.015, eauD0)); }
#endif

// absorption (Beer-Lambert, par mètre) et lumière renvoyée par l'eau : lac de montagne clair à laiteux, mare trouble, rivière
vec3 eauSig, eauVol;
if (vEau.z > 1.5) { eauSig = vec3(0.56, 0.31, 0.37); eauVol = vec3(0.012, 0.025, 0.020); }
else if (vEau.z > 0.5) { eauSig = vec3(1.5, 1.15, 2.1); eauVol = vec3(0.030, 0.036, 0.014); }
else { eauSig = mix(vec3(0.42, 0.13, 0.12), vec3(0.62, 0.30, 0.32), vEau.w); eauVol = mix(vec3(0.004, 0.022, 0.030), vec3(0.020, 0.068, 0.070), vEau.w); }
float eauCosT = sqrt(1.0 - (1.0 - eauV.y * eauV.y) * 0.5625), eauCosL = sqrt(1.0 - (1.0 - uLightDir.y * uLightDir.y) * 0.5625);
vec3 eauT = exp(-eauSig * eauD * (1.0 / max(eauCosT, 0.6) + 0.6 / max(eauCosL, 0.6)));
eauT *= 1.0 - 0.97 * eauGel * max(eauNeige, 0.55);
diffuseColor.rgb = eauVol * (1.0 - eauT);
if (eauGel > 0.0) {
  vec3 glace = mix(vec3(0.075, 0.125, 0.14), vec3(0.42, 0.5, 0.54), eauMotif * 0.75);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(glace, vec3(0.78, 0.81, 0.85), eauNeige), eauGel);
}
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.85), eauEcume);
// tout au bord, le film d'eau n'a plus d'épaisseur
float eauFilm = smoothstep(0.0, 0.035, eauD0);
`;

export const EAU_REFLET = /* glsl */`
float eauMir = 0.0;
#ifdef EAU_MIROIR
if (uMiroir.y > 0.01 && vEau.z < 0.5 && abs(vEauP.y - uMiroir.x) < 0.5) {
  // lac calme : le rayon réfléchi, suivi sur 60 m puis projeté dans l'image du miroir ; plus l'eau est ridée, plus l'image est floue
  vec3 nM = normalize(vec3(eauN.x, 1.6, eauN.z)), rM = reflect(-eauV, nM);
  rM.y = abs(rM.y) + 0.004;
  vec4 mc = uMiroirVP * vec4(vec3(vEauP.x, uMiroir.x, vEauP.z) + rM * 60.0, 1.0);
  vec2 mu = mc.xy / max(mc.w, 1e-3) * 0.5 + 0.5, me = smoothstep(vec2(0.0), vec2(0.03), min(mu, 1.0 - mu));
  eauMir = uMiroir.y * me.x * me.y * step(1e-3, mc.w);
  if (eauMir > 0.0) radiance = mix(radiance, min(textureLod(tMiroir, mu, clamp(14.0 * sqrt(max(eauVar, 0.0)), 0.0, 3.5)).rgb, vec3(12.0)), eauMir);
}
#endif
#ifdef EAU_SSR
if (eauMir < 0.99 && eauGel * eauNeige < 0.9) {
  // le reflet du paysage : rayon lancé dans l'image ; la rugosité perdue au loin l'étire verticalement (décalage aléatoire, moyenné dans le temps)
  float br = ign(gl_FragCoord.xy), ec = sqrt(max(eauVar, 0.0));
  vec3 nR = normalize(eauN + eauV * vec3(1.0, 0.0, 1.0) * (br - 0.35) * ec * 0.9);
  vec3 rW = reflect(-eauV, nR);
  rW.y = abs(rW.y) + 0.004;
  vec3 rV = normalize((viewMatrix * vec4(rW, 0.0)).xyz), hitE;
  if (ssrTrace(-vViewPosition + normal * (0.03 + 0.0015 * eauDist), rV, 900.0, EAU_SSR, fract(br * 7.13), 1.2, hitE))
    radiance = mix(radiance, min(textureLod(tOpaque, hitE.xy, 0.0).rgb, vec3(12.0)), ssrEdge(hitE.xy) * (1.0 - eauMir));
}
#endif
`;

export const EAU_FINAL = /* glsl */`
float eauNV = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), eauAl = roughnessFactor * roughnessFactor;
float eauF = 0.02 + 0.98 * pow(1.0 - eauNV, 5.0 * exp(-2.69 * eauAl)) / (1.0 + 22.7 * pow(eauAl, 1.5));
float eauOpaq = max(eauEcume, eauGel * eauNeige);
outgoingLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * (1.0 - eauF * (1.0 - eauOpaq))
  + (min(reflectedLight.directSpecular, vec3(60.0)) + reflectedLight.indirectSpecular) * eauFilm * (1.0 - 0.9 * eauOpaq);
`;

/** Après le brouillard de la surface : le fond (déjà embrumé dans l'image opaque) vu à travers l'eau. */
export const EAU_FOND = /* glsl */`
#ifdef VR_LITE
// le fond transparaît par mélange avec ce qui est déjà dessiné
gl_FragColor.a = clamp(1.0 - dot(eauT, vec3(0.3, 0.5, 0.2)) * 0.8 * (1.0 - eauF * eauFilm) * (1.0 - eauOpaq), 0.0, 1.0);
gl_FragColor.rgb /= max(gl_FragColor.a, 0.12);
#else
{
  vec3 fond = texture2D(tOpaque, eauUv2).rgb;
  #ifdef EAU_CAUSTIQUES
  float cv = uCaustique * exp(-eauD * 0.45) * smoothstep(0.03, 0.3, eauD) * (1.0 - smoothstep(35.0, 90.0, eauDist)) * (1.0 - eauGel);
  #ifdef VR_SHADOW
  cv *= gSunShadow;
  #endif
  if (cv > 0.01) fond *= 1.0 + cv * (eauCaustique(eauFond.xz + uLightDir.xz / max(uLightDir.y, 0.25) * eauD * 0.75, eauD) - 1.0);
  #endif
  // fond mouillé : plus sombre et plus saturé que la terre sèche
  float mo = smoothstep(0.0, 0.05, eauD);
  fond *= mix(1.0, 0.72, mo * (1.0 - smoothstep(350.0, 800.0, eauDist)));
  gl_FragColor.rgb += fond * eauT * (1.0 - eauF * eauFilm) * (1.0 - eauOpaq);
  gl_FragColor.a = 1.0;
}
#endif
`;

/* ---------------------------------------------------------------- rive mouillée */

export const RIVE_VERT = /* glsl */`
attribute float aNiveau;    // niveau de l'eau (m)
varying float vNiv;
varying float vDistR;
void main() {
  vNiv = aNiveau;
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vDistR = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

/** À insérer après DEPTH_READ et NOISE ; multiplie l'image (mélange 0, couleur). */
export const RIVE_FRAG = /* glsl */`
uniform float uRessac;
varying float vNiv, vDistR;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float z = linZ(uv);
  vec3 p = worldPos(uv, z);
  float h = p.y - vNiv, haut = 0.05 + 2.2 * uRessac + 0.05 * vnoise(p.xz * 0.7);
  float m = (1.0 - smoothstep(haut * 0.55, haut, h)) * step(-0.02, h) * step(abs(z - vDistR), 14.0) * (1.0 - smoothstep(120.0, 260.0, z));
  if (m < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(1.0), vec3(0.50, 0.47, 0.44), m), 1.0);
}
`;
