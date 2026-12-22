/* Virtual Ride 3D Réaliste — ombres du soleil et de la lune : cartes d'ombres en cascade (CSM) autour de la caméra, nettes près du
   coureur, jusqu'à un kilomètre et plus. */
import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';

export function setupShadows(engine) {
  const Q = engine.Q;
  const csm = new CSM({
    maxFar: Q.shadowFar, cascades: Q.cascades, mode: 'practical', parent: engine.scene, shadowMapSize: Q.shadow,
    lightDirection: new THREE.Vector3(-1, -1, -1).normalize(), camera: engine.camera, lightIntensity: 4, lightNear: 1, lightFar: 6000, lightMargin: 400,
  });
  csm.fade = true;
  for (const l of csm.lights) {
    l.shadow.bias = -0.00025;
    l.shadow.normalBias = 0.04;
    l.shadow.radius = 2;
    l.layers.enable(1);   // éclaire aussi la passe transparente (LAYER.TRANSPARENT)
  }
  return csm;
}
