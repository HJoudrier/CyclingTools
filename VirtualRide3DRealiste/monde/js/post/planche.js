/* Virtual Ride 3D Réaliste — planche : plusieurs petites images calculées au même moment, rangées côte à côte dans une seule cible. Changer
   de cible coûte plus cher à une carte graphique que dessiner ces quelques milliers de pixels : tant que les calculs ne se lisent pas l'un
   l'autre, ils partagent la passe. PLANCHE_GLSL lit une zone z (x, y, largeur, hauteur, en pixels) sans déborder sur sa voisine. */
import * as THREE from 'three';

export const PLANCHE_GLSL = /* glsl */`
#ifndef VR_PLANCHE
#define VR_PLANCHE
// p : position dans la zone (px)
vec4 zPx(sampler2D t, vec4 z, vec2 p) { return textureLod(t, (z.xy + clamp(p, vec2(0.5), z.zw - 0.5)) / vec2(textureSize(t, 0)), 0.0); }
vec4 zUv(sampler2D t, vec4 z, vec2 uv) { return zPx(t, z, uv * z.zw); }
// agrandissement lisse : B-spline cubique, en quatre lectures bilinéaires
vec4 zSpline(sampler2D t, vec4 z, vec2 uv) {
  vec2 p = uv * z.zw - 0.5, f = fract(p), c = p - f + 0.5, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 s0 = w0 + w1, s1 = w2 + w3, a = c - 1.0 + w1 / s0, b = c + 1.0 + w3 / s1;
  return (zPx(t, z, a) * s0.x + zPx(t, z, vec2(b.x, a.y)) * s1.x) * s0.y + (zPx(t, z, vec2(a.x, b.y)) * s0.x + zPx(t, z, b) * s1.x) * s1.y;
}
#endif
`;

/** Range des zones [largeur, hauteur] sur une ligne, deux pixels d'écart : { nom: [x, y, l, h] }, et la taille de l'ensemble. */
export function ranger(tailles) {
  const zones = {};
  let x = 0, h = 1;
  for (const k in tailles) { const [w, hh] = tailles[k]; zones[k] = [x, 0, w, hh]; x += w + 2; h = Math.max(h, hh); }
  return { zones, w: Math.max(1, x - 2), h };
}

export class Planche {
  /** noms : zones ; leurs uniformes (this.z[nom], vec4) existent tout de suite, leurs valeurs suivent setSize(). */
  constructor(engine, noms, opts) {
    this.engine = engine;
    this.rt = engine.target(4, 4, opts);
    this.texture = this.rt.texture;
    this.z = {};
    for (const k of noms) this.z[k] = { value: new THREE.Vector4(0, 0, 1, 1) };
  }

  setSize(tailles) {
    const { zones, w, h } = ranger(tailles);
    this.rt.setSize(w, h);
    for (const k in zones) this.z[k].value.set(...zones[k]);
  }

  /** Passe plein écran dans une zone : vUv y va de 0 à 1. */
  draw(mat, nom) {
    const z = this.z[nom].value;
    this.rt.viewport.set(z.x, z.y, z.z, z.w);
    this.engine.draw(mat, this.rt);
  }
}
