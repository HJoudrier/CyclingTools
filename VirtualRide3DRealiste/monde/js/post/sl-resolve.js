/* Virtual Ride 3D Réaliste — éclairage en espace écran, passe finale en pleine résolution : elle remonte les résultats en demi-résolution
   (interpolation guidée par la profondeur et la normale) et les applique à la seule part de lumière qu'ils concernent.
   La part directe de chaque pixel (soleil, phares) est dans l'alpha de la couleur opaque (extension de surface de screenlight.js) :
     couleur = directe × ombre de contact + indirecte diffuse × occlusion (multi-rebond) + indirecte spéculaire × occlusion spéculaire
               + lumière indirecte de l'écran + (reflet trouvé − reflet du ciel).
   L'ombre de contact est un court rayon vers le soleil dans la profondeur : elle ancre roues, chaussures et herbes au sol, sous la
   taille d'un texel des cartes d'ombres.
   Sorties, telles que la composition (engine.js) les attend : 0 = occlusion (r), 1 = ombre de contact (r), 2 = lumière à ajouter,
   3 = correction des reflets. */
import { HALF_READ, ENV_GLSL } from './sl-common.js';
import { SSR_TRACE_GLSL } from './sl-trace.js';

export const RESOLVE_FRAG = HALF_READ + ENV_GLSL + SSR_TRACE_GLSL + /* glsl */`
#if FULL
layout(location = 1) out highp vec4 oContact;
layout(location = 2) out highp vec4 oGI;
layout(location = 3) out highp vec4 oSSR;
uniform sampler2D tSSRd;
#endif
uniform sampler2D tColor, tAOd, tAux;
uniform vec3 uSunV;            // direction du soleil (vue) ; nulle : pas d'ombre de contact
vec3 multiBounce(float ao, vec3 alb) {
  vec3 a = 2.0404 * alb - 0.3324, b = -4.7951 * alb + 0.6417, c = 2.7552 * alb + 0.6903;
  return max(vec3(ao), ((ao * a + b) * ao + c) * ao);
}
// part du lobe spéculaire (axe R) à l'intérieur du cône de ciel visible (axe bent)
float specOcc(float ao, vec3 bent, vec3 R, float rough, float nv) {
  float av = acos(sqrt(clamp(1.0 - ao, 0.0, 1.0))), as = acos(exp2(-3.32193 * rough * rough)), be = acos(clamp(dot(bent, R), -1.0, 1.0));
  float o = 1.0 - smoothstep(abs(av - as), av + as + 0.01, be);
  if (as > av) o *= (1.0 - cos(av)) / max(1.0 - cos(as), 1e-4);
  // à incidence rasante, le cône exclut à tort l'horizon : l'approximation de Lagarde sert de plancher
  return max(o, clamp(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0));
}
// body : corps et tissus, où le rayon part de plus haut pour ne pas buter sur les plis de sa propre surface
float contact(vec3 P, vec3 N, float z, float body) {
  float len = 0.22 + 0.02 * z, th = 0.07 + 0.012 * z;
  vec3 o = P + N * (0.002 + 0.0012 * z + 0.012 * body), e = o + uSunV * len;
  if (e.z > -0.05) return 1.0;
  vec2 a = viewToUv(o), b = viewToUv(e);
  float ia = -1.0 / o.z, ib = -1.0 / e.z, j = ign(gl_FragCoord.xy);
  // moins d'un pixel par pas : inutile d'en faire plus
  float n = clamp(length((b - a) * uRes), 1.0, float(CONTACT));
  for (float i = 0.0; i < n; i += 1.0) {
    float t = (i + j) / n;
    vec2 u = mix(a, b, t);
    if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) break;
    float d = 1.0 / mix(ia, ib, t) - linZ(u);
    if (d > 0.0006 * z + 0.008 * body && d < th) return smoothstep(0.35, 1.0, t);
  }
  return 1.0;
}
//PROBES
void main() {
  ivec2 fp = ivec2(gl_FragCoord.xy);
  float z = texelFetch(tLinZ, fp, 0).r;
  gl_FragColor = vec4(1.0);
  #if FULL
  oContact = vec4(1.0); oGI = vec4(0.0); oSSR = vec4(0.0);
  #endif
  if (z > SKY_Z) return;
  vec4 gn = texelFetch(tNormal, fp, 0), ga = texelFetch(tAlbedo, fp, 0), col = texelFetch(tColor, fp, 0);
  int kind = int(gn.a * 3.0 + 0.5);
  if (kind == 0) return;
  vec3 N = gOctDecode(gn.xy), P = viewPos(vUv, z), V = normalize(-P);
  // remontée : quatre voisins en demi-résolution
  vec2 q = (vec2(fp) - uHO) * 0.5, i0 = floor(q), f = q - i0;
  vec4 ao = vec4(0.0), aux = vec4(0.0), ss = vec4(0.0);
  float ws = 0.0, tol = 1.0 / (0.01 * z + 0.003);
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(float(k & 1), float(k >> 1));
    ivec2 c = clamp(ivec2(i0 + o), ivec2(0), ivec2(uHalf) - 1);
    Half g = hRead(c);
    float w = (mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.02) * (g.kind == 0 ? 0.0 : 1.0);
    w *= exp(-abs(dot(N, viewPos(hUv(c), g.z) - P)) * tol) * pow(max(dot(N, g.n), 0.0), 8.0) + 1e-5;
    ao += texelFetch(tAOd, c, 0) * w; aux += texelFetch(tAux, c, 0) * w; ws += w;
    #if FULL
    ss += texelFetch(tSSRd, c, 0) * w;
    #endif
  }
  ao /= ws; aux /= ws; ss /= ws;
  vec3 alb = ga.rgb * ga.rgb, dif = alb * (1.0 - ga.a);
  float yc = max(lum(col.rgb), 1e-6), vis = clamp(ao.a, 0.0, 1.0);
  vec3 mb = multiBounce(vis, dif);
  #if FULL
  mat3 toW = mat3(uCamWorld);
  vec3 Nw = toW * N, Rv = reflect(-V, N), Rw = normalize(toW * mix(Rv, N, pow(gn.z, 4.0)));
  float nv = clamp(dot(N, V), 0.0, 1.0);
  vec3 F = envBrdf(mix(vec3(0.04), alb, ga.a), gn.z, nv), Ls = envRad(Rw, gn.z), Es = envRad(Nw, 1.0);
  #ifdef SL_PROBES
  // le même éclairage indirect que les matériaux (js/gi.js) : sondes d'irradiance, ciel caché par le relief
  GiSample gs;
  vec3 wp = (uCamWorld * vec4(P, 1.0)).xyz;
  float gw = giRead(wp + Nw * 0.6, gs);
  Es = mix(Es, giIrradiance(gs, Nw) / 3.14159265, gw);
  Ls = mix(Ls, giRadiance(gs, Rw), (1.0 - giSkyVis(gs, Rw, gn.z)) * gw);
  #endif
  float yd = lum(dif * Es), ys = lum(F * Ls);
  // feuillage découpé en transparence : son alpha est une couverture, la part directe est déduite de l'éclairage du ciel
  float fd = kind == 2 ? clamp(1.0 - (yd + ys) / yc, 0.0, 1.0) : clamp(col.a, 0.0, 1.0);
  vec3 bent = gOctDecode(aux.xy);
  bent = normalize(mix(Nw, bent, clamp(aux.w / 6.0, 0.0, 1.0)));
  float sp = ys / max(yd + ys, 1e-6), so = specOcc(vis, bent, normalize(toW * Rv), gn.z, nv);
  float mi = mix(lum(mb), so, sp);
  // la lumière diffuse vient du côté dégagé : irradiance prise le long de la normale inclinée
  #ifdef SL_PROBES
  vec3 Eb = mix(envRad(bent, 1.0), giIrradiance(gs, bent) / 3.14159265, gw);
  #else
  vec3 Eb = envRad(bent, 1.0);
  #endif
  mb *= clamp(Eb / max(Es, vec3(1e-6)), 0.6, 1.5);
  float K = 1.0;
  if (fd > 0.03 && dot(uSunV, uSunV) > 0.5 && z < 220.0 && dot(N, uSunV) > 0.0) K = mix(contact(P, N, z, kind == 3 ? 1.0 : 0.0), 1.0, smoothstep(120.0, 220.0, z));
  if (kind == 2) K = mix(1.0, K, 0.4 * (1.0 - smoothstep(15.0, 50.0, z)));
  float A = fd + (1.0 - fd) * mi;
  gl_FragColor = vec4(A);
  oContact = vec4((fd * K + (1.0 - fd) * mi) / max(A, 1e-3));
  // rebond coloré : la teinte que l'occlusion scalaire a perdue, puis la lumière venue des objets voisins
  vec3 ind = col.rgb * (1.0 - fd) * (1.0 - sp);
  oGI = vec4(ind * (mb - lum(mb)) + dif * ao.rgb, 1.0);
  oSSR = vec4(F * (ss.rgb - Ls * ss.a * so), 1.0);
  // silhouettes sur le ciel : normale et matière moyennées par le multi-échantillonnage, sans valeur
  if (!(dot(oGI.rgb, oGI.rgb) < 1e8)) oGI = vec4(0.0);
  if (!(dot(oSSR.rgb, oSSR.rgb) < 1e8)) oSSR = vec4(0.0);
  #else
  float fd = kind == 2 ? 0.5 : clamp(col.a, 0.0, 1.0), K = 1.0;
  // qualité moyenne : l'ombre de contact est plus courte en pas et s'arrête à 45 m ; elle va dans la même sortie que l'occlusion
  if (fd > 0.05 && z < 45.0 && dot(uSunV, uSunV) > 0.5 && dot(N, uSunV) > 0.0) K = mix(contact(P, N, z, kind == 3 ? 1.0 : 0.0), 1.0, smoothstep(25.0, 45.0, z));
  if (kind == 2) K = mix(1.0, K, 0.4 * (1.0 - smoothstep(15.0, 45.0, z)));
  gl_FragColor = vec4(mix(lum(mb), K, fd));
  #endif
}
`;
