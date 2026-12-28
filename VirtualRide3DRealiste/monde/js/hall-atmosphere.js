/* author : Hugo Joudrier-Faure */
/* Virtual Ride 3D Réaliste — la lumière d'une salle : même interface que js/atmosphere.js (que lisent les matériaux, les ombres, les coureurs et
   le public), sans ciel, ni nuages, ni brume. Les rampes de projecteurs du toit éclairent la piste d'en haut ; l'ambiance vient d'une carte
   d'environnement faite d'une salle simplifiée : toit sombre, rampes très claires, tribunes, plancher de bois. */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { animeU, usePalette } from './anime.js';
import { AMB, AMB_FRAG } from './mat-lite.js';

/** Direction vers les projecteurs : presque à la verticale, l'ombre reste sous le vélo. */
const KEY = new THREE.Vector3(0.20, 1, 0.14).normalize();
/** Style animé : la palette de la salle (couleurs d'écran, voir js/anime.js) ; k presque nul : pas de brume entre deux tribunes. */
const PALETTE = {
  sun: [1.02, 0.94, 0.80], rim: [0.75, 0.80, 0.95], amb: [0.40, 0.43, 0.54], haze: [0.16, 0.18, 0.26], glow: [0.5, 0.48, 0.45], top: [0.05, 0.06, 0.10], low: [0.1, 0.11, 0.16],
  cl: [0, 1, 2, 3].map(() => [0.1, 0.1, 0.14]), gap: [0.1, 0.1, 0.14], far: 1e5, k: 1e-6, night: 0,
};

export class HallAtmosphere {
  constructor(engine) {
    this.engine = engine;
    const V = (x, y, z, w) => ({ value: w === undefined ? new THREE.Vector3(x, y, z) : new THREE.Vector4(x, y, z, w) }), N = (value) => ({ value });
    this.time = 0; this.hour = 20; this.doy = 60; this.state = 'soleil'; this.night = 0; this.flash = 0; this.thunder = 0; this.valley = null;
    this.cur = { cover: 0, over: 0, storm: 0, mie: 0, type: 0 };
    this.wind = new THREE.Vector2(0, 0);
    this.sunDir = KEY.clone(); this.lightDir = KEY.clone(); this.lightColor = new THREE.Color(1, 0.965, 0.90);
    this.full = 5.6; this.lightIntensity = this.full;       // lumière des rampes ; dim : la salle s'assombrit pour les présentations
    this.dim = 1; this.envBase = 0.62; this.envIntensity = 1;
    this.u = {
      uSkyLut: N(null), uSkyView: N(null), tCloudSh: N(null), tFrox: N(null), uSun: N(this.sunDir), uMoon: V(0, -1, 0), uSunColor: N(new THREE.Color(1, 1, 1)),
      uSunE: N(0), uMoonE: N(0), uNight: N(0), uTime: N(0), uCloudCover: N(0), uCloudOff: N(new THREE.Vector2()), uCloudAlt: N(5000), uCloudMap: V(0, 0, 1 / 16000, 1), uFrox: V(1, 1, 0, 1),
      uCloudAmb: N(new THREE.Color(0.5, 0.5, 0.5)), uStorm: N(0), uFlash: N(0), uCam: V(0, 0, 0), uLightDir: N(this.lightDir), uLightColor: N(new THREE.Color(1, 1, 1)),
      uFogDensity: N(0), uFogHeight: N(1000), uFogBase: N(0), uMist: V(0, 60, 0, 0), uWet: N(0), uSnow: N(0), uRain: N(0), uWind: V(1, 0.05, 0), uGust: V(0, 0, 0.05, 0.4),
    };
    this.dome = new THREE.Object3D();                       // le toit de la salle tient lieu de ciel (js/velodrome-hall.js)
    this.envScene = room();
    this.pmrem = new THREE.PMREMGenerator(engine.renderer);
    // exposition fixe : une salle a toujours la même lumière ; l'image corrige le reste (js/lite.js, EYE_FRAG)
    engine.manualExposure = ANIME ? 1 : 0.62;
    if (engine.eye) engine.eye.uniforms.uKey.value = 0.16;
  }

  fogUniforms() {
    const o = {};
    for (const k of ['uSkyLut', 'tCloudSh', 'tFrox', 'uFrox', 'uSunE', 'uFogDensity', 'uFogHeight', 'uFogBase', 'uMist', 'uCloudCover', 'uCloudOff', 'uCloudAlt', 'uCloudMap', 'uLightDir', 'uLightColor', 'uRain']) o[k] = this.u[k];
    return ANIME ? Object.assign(o, animeU) : o;
  }

  setTime() {} setWeather() {} setWind() {}

  update(dt, camera) {
    this.time += dt;
    const u = this.u, d = this.dim;
    u.uTime.value = this.time; u.uCam.value.copy(camera.position);
    this.lightIntensity = this.full * d; this.envIntensity = this.envBase * (0.25 + 0.75 * d);
    u.uLightColor.value.copy(this.lightColor).multiplyScalar(this.lightIntensity);
    if (ANIME) { const P = Object.assign({}, PALETTE), k = 0.3 + 0.7 * d; P.sun = PALETTE.sun.map((v) => v * d); P.amb = PALETTE.amb.map((v) => v * k); usePalette(P); }
  }

  /** Carte d'environnement et carte d'ambiance (js/mat-lite.js) : une seule fois, la salle ne change pas. */
  updateEnv() {
    if (this.envRT) return;
    const E = this.engine;
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.5, 600, { size: 128 });
    E.scene.environment = this.envRT.texture;
    this.rtAmb = E.target(AMB, AMB); this.ambPass = E.pass(AMB_FRAG, { tEnv: { value: this.envRT.texture } }); E.shared.tAmb.value = this.rtAmb.texture;
    E.draw(this.ambPass, this.rtAmb);
  }

  settle() { this.pmrem.dispose(); }
  skyLevel() { return 0.3; }

  dispose() {
    this.engine.manualExposure = 0;
    if (this.envRT) { this.envRT.dispose(); this.rtAmb.dispose(); this.ambPass.dispose(); }
    this.pmrem.dispose();
    this.envScene.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
  }
}

/** La salle vue du centre, en aplats : ce qui se reflète dans le vernis du bois et sur les cadres. */
function room() {
  const S = new THREE.Scene(), add = (g, r, v, b, x, y, z, side = THREE.DoubleSide) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(r, v, b), side })); m.position.set(x, y, z); S.add(m); return m; };
  add(new THREE.BoxGeometry(130, 26, 84), 0.10, 0.105, 0.13, 0, 9, 0, THREE.BackSide);                        // toit et murs
  add(new THREE.CylinderGeometry(58, 46, 9, 40, 1, true), 0.17, 0.155, 0.16, 0, 3, 0, THREE.BackSide).scale.z = 0.62;   // tribunes
  add(new THREE.CircleGeometry(60, 40), 0.44, 0.31, 0.19, 0, -1.8, 0).rotation.x = -Math.PI / 2;               // bois et plateau éclairés
  for (const z of [-24, -9, 9, 24]) add(new THREE.BoxGeometry(84, 0.3, 1.5), 15, 14.4, 13.2, 0, 16, z);        // rampes
  return S;
}
