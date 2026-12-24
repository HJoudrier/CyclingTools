/* Virtual Ride 3D Réaliste — y a-t-il des arbres ici ? D'après la couverture du sol de Bike3D (js/landscape.js de l'univers cartoon), la même
   que celle du terrain. Sert aux feuilles qui volent (js/vfx.js) et au paysage sonore (js/audio-scape.js). */
import * as THREE from 'three';

const o = {}, col = new THREE.Color();

/** Densité d'arbres au point (x, z) : 1 forêt, 0,6 verger, 0,35 haie ou village, 0 ailleurs. */
export function treesAt(L, x, z) {
  const C = window.B3D.Landscape.COVER, c = (L.sample(x, z, o), L.cover(x, z, o, 0.12, col), o.cover);
  return c === C.FOREST ? 1 : c === C.ORCHARD ? 0.6 : c === C.HEDGE || c === C.VILLAGE ? 0.35 : 0;
}
