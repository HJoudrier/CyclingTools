/* Virtual Ride 3D Réaliste — atmosphère : le chef d'orchestre du ciel, de la lumière et de la brume.
   - ciel : tables physiques (js/sky-lut.js), dôme avec soleil, lune, étoiles (js/sky-dome.js, js/sky-stars.js), nuages volumétriques
     (js/clouds.js) ; tout est calculé par la carte graphique, une petite part à chaque image ;
   - lumière : le soleil (ou la lune la nuit) éclaire avec la couleur que lui laisse l'atmosphère (rouge au coucher) ; sous un ciel couvert
     il disparaît et le ciel gris prend le relais. L'éclairage ambiant vient d'une carte d'environnement tirée de ce ciel (PMREM) ;
   - brouillard (FOG_GLSL) : perspective aérienne colorée (le bleu se perd avant le rouge), brume en altitude, brume de vallée du matin,
     plafond de nuages sur les sommets, et près de la caméra le volume de js/froxels.js ; ombre des nuages au sol ;
   - vent : direction et force (uWind), rafales cohérentes qui parcourent le paysage (uGust, WIND_GLSL).
   Le temps (soleil, nuageux, couvert, pluie, orage, neige) règle la couverture et la nature des nuages, la brume et la lumière. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { ANIME_GLSL, ANIME_FOG, animeU, setPalette } from './anime.js';
import { AnimeSky } from './anime-sky.js';
import { skyPositions, skyMatrix } from './astro.js';
import { SKY_LOOKUP, SkyLuts } from './sky-lut.js';
import { CLOUDS_GLSL, Clouds } from './clouds.js';
import { Froxels, FROXEL_READ, FOG_DENSITY } from './froxels.js';
import { buildDome } from './sky-dome.js';
import { AMB, AMB_FRAG } from './mat-lite.js';

/** Uniformes et fonctions du brouillard (perspective atmosphérique) et de l'ombre des nuages : composition et matériaux transparents.
 *  À insérer après DEPTH_READ, SKY_LOOKUP et CLOUDS_GLSL ; uniformes : atmo.fogUniforms().
 *    vec3 applyFog(vec3 couleur, vec3 caméra, vec3 point, vec2 uvÉcran) ; float cloudShadow(vec3 point). */
export const FOG_GLSL = FROXEL_READ + FOG_DENSITY + /* glsl */`
#ifndef VR_FOG
#define VR_FOG
uniform vec3 uLightDir, uLightColor;
uniform float uSunE, uRain;
float phaseHG(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
float cloudShadow(vec3 wp) {
  if (uCloudCover < 0.02 || uCloudMap.w > 0.995) return 1.0;
  return mix(1.0, uCloudMap.w, cloudDensity(wp.xz + uLightDir.xz * (uCloudAlt - wp.y) / max(uLightDir.y, 0.12)));
}
// intégrale de exp(-y / H) le long d'un segment de longueur l, parti de la hauteur y0 et de pente s
float fogSlab(float y0, float s, float l, float H) {
  float a = s * l / H;
  return exp(-y0 / H) * l * (abs(a) < 1e-3 ? 1.0 - 0.5 * a : (1.0 - exp(-a)) / a);
}
${ANIME ? ANIME_GLSL + ANIME_FOG : `#ifdef VR_LITE
// moteur léger : la même brume, sans volume ; l'air pur n'a pas besoin d'une intégrale, et ce qui est tout près se passe de brume
// T : part de la lumière qui traverse l'air jusqu'à la caméra ; L : lumière que l'air y ajoute ; faux si l'on est trop près pour que cela se voie
bool fogAir(vec3 cam, vec3 wp, out vec3 T, out vec3 L) {
  T = vec3(1.0); L = vec3(0.0);
  vec3 ray = wp - cam;
  float dist = max(length(ray), 1e-3);
  vec3 rd = ray / dist;
  float od = uFogDensity * fogSlab(max(cam.y - uFogBase, -100.0), rd.y, dist, uFogHeight), ceil0 = 0.0;
  if (uMist.x > 0.0) { float m = max(cam.y - uMist.z, 0.0); od += uMist.x * fogSlab(m, max(rd.y, -m / dist), dist, uMist.y); }
  if (uMist.w > 0.0) { float k = wp.y - uCloudAlt + 60.0; ceil0 = uMist.w * smoothstep(0.0, 160.0, k) * dist * clamp(k / max(wp.y - cam.y, 1.0), 0.0, 1.0); }
  od = max(od, 0.0);
  float air = dist * exp(-max(cam.y + 0.5 * ray.y, 0.0) / 8000.0);
  if (od + ceil0 + 36.4e-6 * air < 0.0025) return false;
  T = exp(-(vec3(od + ceil0) + vec3(6.4, 14.9, 36.4) * 1e-6 * air));
  vec3 S = skyLut(normalize(vec3(rd.x, max(rd.y, 0.015), rd.z))) * uSunE;
  S *= 1.0 - 0.32 * ceil0 / (od + ceil0 + 1e-4);
  float g = 1.5184 - 1.44 * dot(rd, uLightDir);
  S += uLightColor * (0.011497 / (g * sqrt(g)));
  L = S * (1.0 - T);
  return true;
}
vec3 applyFog(vec3 c, vec3 cam, vec3 wp, vec2 suv) { vec3 T, L; return fogAir(cam, wp, T, L) ? c * T + L : c; }
#else
vec3 applyFog(vec3 c, vec3 cam, vec3 wp, vec2 suv) {
  vec3 ray = wp - cam;
  float dist = max(length(ray), 1e-3), near = 0.0;
  vec3 rd = ray / dist;
  vec4 vol = vec4(0.0, 0.0, 0.0, 1.0);
  if (uFrox.z > 0.0) {
    float z = -(uView * vec4(wp, 1.0)).z;
    vol = froxel(suv, z);
    near = dist * min(1.0, FROX_FAR / max(z, 1e-3));
  }
  // au-delà du volume : brume (grise) et air pur (Rayleigh, qui éteint le bleu trois fois plus que le vert et le rouge)
  float l = dist - near, y0 = cam.y + rd.y * near;
  float od = 0.0;
  if (l > 0.0) {
    od = uFogDensity * fogSlab(max(y0 - uFogBase, -100.0), rd.y, l, uFogHeight);
    if (uMist.x > 0.0) od += uMist.x * fogSlab(max(y0 - uMist.z, 0.0), max(rd.y, -max(y0 - uMist.z, 0.0) / l), l, uMist.y);
  }
  // sommets pris dans la couche de nuages
  float ceil0 = uMist.w > 0.0 ? uMist.w * smoothstep(0.0, 160.0, wp.y - uCloudAlt + 60.0) * dist * clamp((wp.y - uCloudAlt + 60.0) / max(wp.y - cam.y, 1.0), 0.0, 1.0) : 0.0;
  vec3 T = exp(-(vec3(max(od, 0.0) + ceil0) + vec3(6.4, 14.9, 36.4) * 1e-6 * fogSlab(max(cam.y, 0.0), rd.y, dist, 8000.0)));
  vec3 S = skyLut(normalize(vec3(rd.x, max(rd.y, 0.015), rd.z))) * uSunE;
  S *= 1.0 - 0.32 * ceil0 / (od + ceil0 + 1e-4);   // le nuage est plus sombre que l'horizon
  // halo du soleil dans la brume
  S += uLightColor * phaseHG(dot(rd, uLightDir), 0.72) * 0.3;
  return (c * T + S * (1.0 - T)) * vol.a + vol.rgb;
}
#endif
`}#endif
`;

/** Rafales : champ de force du vent (0–1) au point xz, qui avance avec lui ; uniforme atmo.u.uGust. */
export const WIND_GLSL = /* glsl */`
#ifndef VR_WIND
#define VR_WIND
uniform vec4 uGust;   // chemin parcouru par les rafales (m, x et z), force de la rafale du moment (0–1), vitesse moyenne (m/s)
float windGust(vec2 xz) {
  vec2 p = xz - uGust.xy;
  float a = vnoise(p / 43.0), b = vnoise(p / 13.0 + 17.3);
  return clamp(uGust.z * (0.35 + 0.65 * smoothstep(0.25, 0.8, a * 0.7 + b * 0.3)), 0.0, 1.0);
}
#endif
`;

/** Transmittance de l'atmosphère pour un soleil à l'élévation el (rad) vu de l'altitude alt (km), calculée en JavaScript (couleur de la
 *  lumière directe). */
export function sunTransmittance(el, mie = 1, alt = 0.3) {
  const Rg = 6360, Rt = 6460, bR = [5.802e-3, 13.558e-3, 33.1e-3], bO = [1.55e-3, 1.40e-3, 0.085e-3];
  const r0 = Rg + alt, s = Math.sin(el), c = Math.cos(el);
  // passé l'horizon de cette altitude (et un degré de réfraction et de disque), le soleil est couché
  if (el < -Math.acos(Rg / r0) - 0.008) return [0, 0, 0];
  const b = r0 * s, L = -b + Math.sqrt(Math.max(0, b * b - (r0 * r0 - Rt * Rt)));
  const N = 48, od = [0, 0, 0];
  let t0 = 0;
  for (let i = 0; i < N; i++) {
    const t1 = L * Math.pow((i + 1) / N, 1.5), dt = t1 - t0, t = (t0 + t1) / 2;
    t0 = t1;
    const h = Math.max(0, Math.hypot(c * t, r0 + s * t) - Rg);
    const r = Math.exp(-h / 8), m = Math.exp(-h / 1.2) * mie, o = Math.max(0, 1 - Math.abs(h - 25) / 15);
    for (let k = 0; k < 3; k++) od[k] += (bR[k] * r + 4.4e-3 * m + bO[k] * o) * dt;
  }
  return od.map((v) => Math.exp(-v));
}

/** Temps qu'il fait. cover : part du ciel couverte ; over : couche continue (le soleil ne perce plus) ; mie : brume ; storm : noirceur et
 *  orage ; dens (1/km), thick (m), type (0 stratus, 0,5 cumulus, 1 cumulonimbus), base (m au-dessus du coureur), cirrus : nuages. */
const WEATHER = {
  soleil: { cover: 0.52, over: 0, mie: 1.0, storm: 0, dens: 36, thick: 900, type: 0.5, base: 1250, cirrus: 0.3 },
  nuageux: { cover: 0.72, over: 0, mie: 1.5, storm: 0, dens: 38, thick: 1400, type: 0.5, base: 1050, cirrus: 0.55 },
  couvert: { cover: 0.96, over: 1, mie: 2.2, storm: 0.2, dens: 20, thick: 900, type: 0.1, base: 850, cirrus: 0 },
  pluie: { cover: 0.98, over: 1, mie: 3.2, storm: 0.5, dens: 20, thick: 1300, type: 0.2, base: 650, cirrus: 0 },
  orage: { cover: 0.92, over: 0.7, mie: 3.0, storm: 1, dens: 34, thick: 4000, type: 1, base: 800, cirrus: 0 },
  neige: { cover: 0.98, over: 1, mie: 3.8, storm: 0.3, dens: 16, thick: 1000, type: 0, base: 600, cirrus: 0 },
};
const WKEYS = Object.keys(WEATHER.soleil);
const _c = new THREE.Color();

export class Atmosphere {
  /** opts : {lat, lon, doy, hour, tz} */
  constructor(engine, opts) {
    this.engine = engine;
    this.renderer = engine.renderer;
    this.lat = opts.lat; this.lon = opts.lon; this.doy = opts.doy; this.hour = opts.hour; this.tz = opts.tz;
    this.time = 0;
    this.wind = new THREE.Vector2(3, 1);   // m/s (vers où souffle le vent : x est, y sud)
    // ciel de départ tiré du jour et de l'heure : le même pour tous les joueurs d'une course
    const h = Math.sin((this.doy || 1) * 12.9898 + Math.floor(this.hour || 0) * 78.233) * 43758.5453;
    this.cloudOff = new THREE.Vector2((h - Math.floor(h)) * 28000, (h * 7.13 - Math.floor(h * 7.13)) * 28000);
    this.state = 'soleil';
    this.cur = Object.assign({}, WEATHER.soleil);
    this.tgt = Object.assign({}, WEATHER.soleil);
    this.flash = 0; this.nextFlash = 5; this._pulse = 0;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.moonDir = new THREE.Vector3(0, -1, 0);
    this.lightDir = new THREE.Vector3(0, 1, 0);
    this.sunColor = new THREE.Color(1, 1, 1);
    this.lightColor = new THREE.Color(1, 1, 1);
    this.lightIntensity = 5;
    this.sunE = 6.0;          // éclairement du soleil (unités de la scène)
    this.envBase = 0.75;      // part de l'éclairage du ciel (carte d'environnement)
    this.envIntensity = this.envBase;
    this.night = 0;
    this.valley = null;       // altitude du fond de vallée autour de la caméra (js/weather.js)
    this.mistK = 1;           // humidité du matin (js/weather.js)
    this.lamp = null;         // phare du coureur, visible dans la brume (js/weather.js)

    // uniformes partagés par le dôme, le brouillard, les matériaux (ombres des nuages, pluie…)
    const V = (x, y, z) => ({ value: new THREE.Vector3(x, y, z) }), C = (r, g, b) => ({ value: new THREE.Color(r, g, b) });
    this.u = {
      uSkyLut: { value: null }, uSkyView: { value: null }, tCloudSh: { value: null }, tPanoA: { value: null }, tPanoB: { value: null }, uPanoK: { value: 0 }, tFrox: { value: null },
      uSun: { value: this.sunDir }, uMoon: { value: this.moonDir },
      uSunColor: C(1, 1, 1), uMoonColor: C(0.95, 0.96, 1.0),
      uSunE: { value: this.sunE }, uMoonE: { value: 0 }, uNight: { value: 0 }, uTime: { value: 0 }, uMoonPhase: { value: 0.5 },
      uMie: { value: 1 }, uCloudCover: { value: 0.1 }, uCloudOff: { value: this.cloudOff }, uCloudAlt: { value: 2200 },
      uCloudMap: { value: new THREE.Vector4(0, 0, 1 / 16000, 1) }, uFrox: { value: new THREE.Vector4(1, 1, 0, 1) },
      uStorm: { value: 0 }, uFlash: { value: 0 }, uFlashDir: V(1, 0.1, 0), uFlashCol: C(0.78, 0.84, 1.0), uFlashSeed: { value: 0 }, uCam: V(0, 0, 0),
      uCloudLight: C(1, 1, 1), uCloudAmb: C(0.5, 0.6, 0.8), uSkyRot: { value: new THREE.Matrix3() },
      uLightDir: { value: this.lightDir }, uLightColor: C(1, 1, 1),
      uFogDensity: { value: 0.00006 }, uFogHeight: { value: 1300 }, uFogBase: { value: 0 }, uMist: { value: new THREE.Vector4(0, 60, 0, 0) },
      uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 },
      uWind: V(1, 0, 0.3), uGust: { value: new THREE.Vector4(0, 0, 0.3, 3) },
    };
    const u = this.u;
    this.luts = new SkyLuts(engine);
    u.uSkyLut.value = this.luts.rtHaze.texture;
    u.uSkyView.value = this.luts.rtView.texture;
    this._lut = { mie: 1, sun: this.sunDir, moon: this.moonDir, alt: 0.3, gain: 1, moonK: 0, glow: new THREE.Color(), veil: new THREE.Color(), veilK: 0 };
    this._lutKey = '';
    this.clouds = new Clouds(engine, u, u.uSkyView);
    this._cloudSun = new THREE.Vector3(0, 9, 0);
    this.froxels = new Froxels(engine, this);

    // dôme du ciel (sans écriture de profondeur : le brouillard de la scène ne s'y applique pas) et ciel de la carte d'environnement
    const D = buildDome(engine, u);
    this.dome = D.dome;
    if (ANIME) { this.sky = new AnimeSky(engine, u); this._stars = D.dome; this.dome = this.sky.dome; }      // ciel peint (js/anime-sky.js)
    this.dome.onBeforeRender = (r, s, cam) => { this.dome.position.copy(cam.position); };
    this.envScene = new THREE.Scene();
    this.envGround = new THREE.Mesh(new THREE.CircleGeometry(400, 32), new THREE.MeshBasicMaterial({ color: 0x223318 }));
    this.envGround.rotation.x = -Math.PI / 2;
    this.envGround.position.y = -2;
    this.envScene.add(D.env, this.envGround);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = null;
    this._envT = 0;
    this._envKey = '';
    this.groundAlbedo = new THREE.Color(0.2, 0.19, 0.13);   // lumière renvoyée par le sol (route, prés, champs)
    this._jump = true;
    engine.frameHooks.push((ctx) => this._frame(ctx));
  }

  /** Uniformes de FOG_GLSL, SKY_LOOKUP et CLOUDS_GLSL (partagés, suivent le temps qu'il fait) : trois textures. */
  fogUniforms() {
    const u = this.u, o = {};
    for (const k of ['uSkyLut', 'tCloudSh', 'tFrox', 'uFrox', 'uSunE', 'uFogDensity', 'uFogHeight', 'uFogBase', 'uMist', 'uCloudCover', 'uCloudOff', 'uCloudAlt', 'uCloudMap', 'uLightDir', 'uLightColor', 'uRain']) o[k] = u[k];
    return ANIME ? Object.assign(o, animeU) : o;
  }

  /** Heure locale (0–24) et jour de l'année. */
  setTime(hour, doy) {
    if (Number.isFinite(hour)) this.hour = ((hour % 24) + 24) % 24;
    if (Number.isFinite(doy)) this.doy = doy;
  }

  /** Temps qu'il fait (clé de WEATHER) ; transition douce, sauf now. */
  setWeather(state, now) {
    if (!WEATHER[state]) state = 'soleil';
    this.state = state;
    this.tgt = Object.assign({}, WEATHER[state]);
    if (now) { Object.assign(this.cur, this.tgt); this._jump = true; }
  }

  /** Vent (m/s) d'où il vient (wd, °) : déplacement des nuages, herbe, pluie. */
  setWind(ws, wd) {
    const a = (wd + 180) * Math.PI / 180;    // vers où il souffle
    this.wind.set(Math.sin(a) * ws, -Math.cos(a) * ws);
    const k = Math.min(1.6, ws / 12);
    this.u.uWind.value.set(this.wind.x / Math.max(ws, 0.01), k, this.wind.y / Math.max(ws, 0.01));
  }

  update(dt, camera) {
    this.time += dt;
    const u = this.u, cam = camera.position;
    u.uTime.value = this.time;
    u.uCam.value.copy(cam);
    // transitions du temps (≈ 1 min)
    const k = 1 - Math.exp(-dt / 25), c = this.cur;
    for (const key of WKEYS) c[key] += (this.tgt[key] - c[key]) * k;
    const over = c.over;
    u.uCloudCover.value = c.cover;
    u.uMie.value = c.mie;
    u.uStorm.value = c.storm;
    // vent en altitude (plus fort qu'au sol), et rafales qui avancent avec lui
    this.cloudOff.x -= this.wind.x * dt * 1.6;
    this.cloudOff.y -= this.wind.y * dt * 1.6;
    const G = u.uGust.value, ws = this.wind.length(), t = this.time;
    G.x += this.wind.x * dt * 1.15; G.y += this.wind.y * dt * 1.15;
    G.z = Math.min(1, ws / 13) * (0.62 + 0.38 * (0.5 * Math.sin(t * 0.31) + 0.3 * Math.sin(t * 0.83 + 1.7) + 0.2 * Math.sin(t * 1.9 + 0.4)) + 0.25 * c.storm);
    G.w = ws;
    // fond de vallée et base des nuages : suivent lentement le relief, tout de suite après un changement de plan lointain
    const floor = this.valley === null ? cam.y - 20 : Math.min(this.valley, cam.y);
    const altT = Math.max(floor + 350, cam.y) + c.base;
    const far = this._jump || Math.abs(altT - u.uCloudAlt.value) > 1500;
    u.uFogBase.value = far ? floor : toward(u.uFogBase.value, floor, 12 * dt);
    u.uCloudAlt.value = Math.max(far ? altT : toward(u.uCloudAlt.value, altT, 6 * dt), cam.y + 300);

    // soleil et lune
    const P = skyPositions(this.lat, this.lon, this.doy, this.hour, this.tz), sy = P.sun.y;
    this.sunDir.set(P.sun.x, P.sun.y, P.sun.z).normalize();
    this.moonDir.set(P.moon.x, P.moon.y, P.moon.z).normalize();
    u.uSkyRot.value.set(...skyMatrix(this.lat, P.lst));
    u.uMoonPhase.value = P.moon.phase;
    const alt = Math.max(0.05, cam.y / 1000);
    const T = sunTransmittance(P.sun.el, c.mie, Math.min(alt, 3));
    this.sunColor.setRGB(T[0], T[1], T[2]);
    u.uSunColor.value.copy(this.sunColor);
    const sunUp = smooth(-0.025, 0.045, sy);
    this.night = 1 - smooth(-0.21, -0.02, sy);
    u.uNight.value = this.night;
    const moonLight = P.moon.light * smooth(-0.02, 0.12, P.moon.y);
    u.uMoonE.value = 0.012 * smooth(-0.05, 0.05, P.moon.y);
    // éclairage direct : le soleil, ou la lune quand il fait nuit ; sous un ciel couvert, presque rien ne passe
    const shut = Math.max(over, 0.95 * c.storm * c.storm), direct = 1 - 0.955 * Math.pow(shut, 0.7);
    const sunLit = sy > -0.03 || moonLight < 0.02;
    if (sunLit) {
      this.lightDir.copy(this.sunDir);
      if (this.lightDir.y < 0.02) this.lightDir.y = 0.02;
      this.lightDir.normalize();
      this.lightColor.copy(this.sunColor);
      this.lightIntensity = this.sunE * 1.25 * sunUp * direct;
    } else {
      this.lightDir.copy(this.moonDir);
      this.lightColor.setRGB(0.74, 0.83, 1.0);
      this.lightIntensity = 0.055 * moonLight * smooth(-0.03, -0.09, sy) * direct;
    }
    u.uLightColor.value.copy(this.lightColor).multiplyScalar(this.lightIntensity);
    // ciel diffus : éclairement au sol approché, qui donne la clarté d'un ciel couvert (gris neutre)
    const lumT = 0.3 * T[0] + 0.6 * T[1] + 0.1 * T[2];
    const day = smooth(-0.12, 0.08, sy), diffuse = this.sunE * (lumT * Math.max(0, sy) + 0.1 * day) + 0.02 * moonLight + 0.006;
    const veil = diffuse * 0.11 * (1 - 0.5 * c.storm);
    const zen = this.sunE * (0.035 + 0.05 * Math.max(0, sy)) * smooth(-0.15, 0.05, sy);
    u.uCloudAmb.value.setRGB(mix(zen * 0.85 + 0.0012, veil * 0.97, over), mix(zen * 0.92 + 0.0015, veil, over), mix(zen + 0.0022, veil * 1.04, over));
    // nuages : éclairés par le soleil vu de leur altitude (encore rouges après le coucher), ou par la lune
    const D = this.clouds.density, M = this.clouds.march.uniforms;
    if (sy > -0.05 || moonLight < 0.02) {
      const Tc = sunTransmittance(P.sun.el, c.mie * 0.6, alt + 2);
      D.uCloudSun.value.copy(this.sunDir);
      u.uCloudLight.value.setRGB(Tc[0], Tc[1], Tc[2]).multiplyScalar(this.sunE * smooth(-0.045, 0.0, sy));
      // la lumière rebondie de nuage en nuage adoucit le rouge du couchant
      const l = 0.3 * u.uCloudLight.value.r + 0.6 * u.uCloudLight.value.g + 0.1 * u.uCloudLight.value.b;
      u.uCloudLight.value.lerp(_c.setRGB(l, l, l * 1.1), 0.3);
    } else {
      D.uCloudSun.value.copy(this.moonDir);
      u.uCloudLight.value.setRGB(0.74, 0.83, 1.0).multiplyScalar(0.05 * moonLight);
    }
    M.uCloudSunE.value.copy(u.uCloudLight.value).multiplyScalar(1 - 0.45 * c.storm);
    M.uAlb.value.copy(this.groundAlbedo);
    M.uVeilP.value.setRGB(veil * 0.97, veil, veil * 1.04).multiplyScalar(0.85);
    M.uMieA.value = 1.1e-5 * c.mie;
    D.uCl.value.set(c.dens / 1000, c.thick, c.type, over);
    D.uCirrus.value = c.cirrus;
    // ombre des nuages : elle laisse la lumière du ciel ; inutile sous un ciel couvert (la lumière directe est déjà éteinte)
    u.uCloudMap.value.w = mix(1, 0.36, day * (1 - shut) * smooth(0.02, 0.12, sy));

    this._storm(dt, c);
    // brouillard : plus dense par temps humide, au lever et au coucher ; brume de vallée au lever du jour
    const dawn = 1 - smooth(0.08, 0.36, Math.abs(sy));
    u.uFogDensity.value = 0.000042 * c.mie * (1 + 0.9 * dawn) + 0.0001 * c.storm * c.cover;
    const morning = P.sun.x > 0 ? smooth(-0.16, 0.0, sy) * (1 - smooth(0.16, 0.42, sy)) : 0;
    u.uMist.value.set(0.0016 * morning * this.mistK * (1 - 0.6 * over), 38, floor, 0.004 * over);

    const S = this._lut;
    S.mie = c.mie; S.alt = Math.round(alt * 20) / 20;
    S.gain = 1 + 2.2 * smooth(0.02, -0.1, sy);       // le crépuscule, un peu soutenu
    S.moonK = 0.05 * moonLight / this.sunE * smooth(0.0, -0.12, sy);
    S.glow.setRGB(0.0008, 0.00095, 0.0014).multiplyScalar(this.night / this.sunE);
    S.veil.setRGB(veil * 0.97, veil, veil * 1.04).multiplyScalar(1 / this.sunE);
    S.veilK = Math.max(over, 0.95 * c.storm * c.storm, 0.35 * smooth(0.5, 0.8, c.cover));
    if (ANIME) {
      this.snowing = this._jump ? +(this.state === 'neige') : mix(this.snowing || 0, +(this.state === 'neige'), k);
      setPalette({ el: P.sun.el * 180 / Math.PI, over, storm: c.storm, snow: this.snowing, moon: moonLight * direct, mist: Math.min(1, morning * this.mistK), flash: this.flash });
    }
    this.envIntensity = this.envBase * (1 + 5 * this.flash * day + 22 * this.flash * (1 - day));
  }

  /** Orage : éclairs à plusieurs décharges, dans une direction du ciel ; le tonnerre suit (js/sound.js lit thunder : distance, km). */
  _storm(dt, c) {
    const u = this.u;
    if (c.storm > 0.7) {
      this.nextFlash -= dt;
      if (this.nextFlash < 0) {
        this.nextFlash = 4 + Math.random() * 13;
        this._pulse = 1; this.flash = 1;
        this.thunder = 1 + Math.random() * 3;
        const a = Math.random() * 2 * Math.PI;
        u.uFlashDir.value.set(Math.sin(a), 0.22, -Math.cos(a)).normalize();
        u.uFlashSeed.value = Math.random();
      }
    }
    if (this._pulse > 0) {
      this._pulse = Math.max(0, this._pulse - dt * 2.2);
      const p = 1 - this._pulse, hit = (a, w) => (p < a ? 0 : Math.exp(-(p - a) / w));
      this.flash = this._pulse > 0 ? Math.min(1, hit(0, 0.07) + 0.75 * hit(0.22, 0.05) + 0.9 * hit(0.38, 0.12)) : 0;
    } else this.flash = 0;
    u.uFlash.value = this.flash;
  }

  /** Calculs de la carte graphique avant l'image : tables du ciel, nuages, carte d'environnement, froxels. */
  _frame(ctx) {
    this._dt = ctx.dt;
    this._sky(false);
    if (ANIME && this.envRT) return;       // la palette remplace la lumière du ciel : la carte d'environnement n'est faite qu'une fois
    this._envT -= ctx.dt;
    const c = this.cur, key = this._lutKey + '|' + c.cover.toFixed(2) + '|' + c.storm.toFixed(2) + '|' + c.type.toFixed(1);
    // toutes les deux secondes au plus quand le ciel change, toutes les dix secondes pour suivre les nuages
    if ((this._envT <= 0 && key !== this._envKey) || this._envT < -8 || this._envNow) { this._envT = 2; this._envKey = key; this.updateEnv(); }
    this.froxels.render(ctx, this.lamp);
  }

  _sky(force) {
    const S = this._lut, f = (v, n) => v.toFixed(n);
    const key = [f(S.sun.x, 3), f(S.sun.y, 3), f(S.sun.z, 3), f(S.moonK * 1e4, 1), f(S.mie, 2), f(S.alt, 2), f(S.veilK, 2), f(S.veil.g * 50, 1)].join();
    if (key !== this._lutKey || force) { this._lutKey = key; this.luts.render(S); }
    // le soleil a sauté (changement d'heure) ou le temps a changé d'un coup : tout le ciel est refait (sur quelques images, voir clouds.js)
    const jump = !this.clouds.rush && (this._jump || this._cloudSun.distanceToSquared(this.sunDir) > 4e-4);
    if (jump) { this._cloudSun.copy(this.sunDir); this._jump = false; }
    if (this.sky) this.sky.update(this._dt || 0, this.tgt, this.lightDir, this.wind.length(), jump, (1 - this.cur.over) * (1 - this.cur.storm));
    if (this.clouds.render(this.u.uCam.value, jump)) this._envNow = true;
    if (!jump && !this.clouds.rush) this._cloudSun.lerp(this.sunDir, 0.1);
  }

  /** Recalcule la carte d'environnement (PMREM) : ciel et nuages au-dessus, sol éclairé au-dessous. */
  updateEnv() {
    if (!this._lutKey) this._sky(true);
    this._envNow = false;
    const u = this.u, flash = u.uFlash.value;
    const irr = this.lightIntensity * Math.max(0, this.lightDir.y);
    // lumière reçue par le sol : directe, puis du ciel
    this.envGround.material.color.copy(this.lightColor).multiplyScalar(irr).add(_c.copy(u.uCloudAmb.value).multiplyScalar(2.6)).multiply(this.groundAlbedo).multiplyScalar(1 / Math.PI);
    u.uFlash.value = 0;
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.5, 600, { size: 128 });
    u.uFlash.value = flash;
    this.engine.scene.environment = this.envRT.texture;
    if (this.engine.Q.lite) {
      // carte d'ambiance des matériaux du moteur léger (js/mat-lite.js)
      const E = this.engine;
      if (!this.rtAmb) { this.rtAmb = E.target(AMB, AMB); this.ambPass = E.pass(AMB_FRAG, { tEnv: { value: null } }); E.shared.tAmb.value = this.rtAmb.texture; }
      this.ambPass.uniforms.tEnv.value = this.envRT.texture;
      E.draw(this.ambPass, this.rtAmb);
    }
    if (old) old.dispose();
  }

  /** Style animé, une fois la dernière carte d'environnement faite : rend les programmes et les cibles qui ne servent qu'à elle et aux nuages
   *  en volume, jamais dessinés dans ce style (three.js les recrée si on les redemande). */
  settle() {
    this.pmrem.dispose(); this.clouds.march.dispose();
    if (this.ambPass) this.ambPass.dispose();
    const seen = new Set(); this.dome.traverse((o) => { if (o.material) seen.add(o.material); });
    this.envScene.traverse((o) => { if (o.material && !seen.has(o.material)) o.material.dispose(); });
  }

  /** Luminance approchée du ciel au zénith (pour l'exposition et les matériaux non éclairés). */
  skyLevel() { return this.u.uSunE.value * 0.06 * (1 - this.night) + this.night * 0.0015; }

  dispose() {
    this.luts.dispose(); this.clouds.dispose(); this.froxels.dispose();
    if (this.envRT) this.envRT.dispose();
    if (this.rtAmb) { this.rtAmb.dispose(); this.ambPass.dispose(); }
    this.pmrem.dispose();
    if (this.sky) this.sky.dispose();
    for (const r of [this.dome, this.envScene]) r.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
  }
}

function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function mix(a, b, t) { return a + (b - a) * t; }
function toward(v, to, step) { return v + Math.max(-step, Math.min(step, to - v)); }

export { WEATHER, SKY_LOOKUP, CLOUDS_GLSL };
