/* Virtual Ride 3D Réaliste — éclairage en espace écran, entre la passe opaque et la composition. render(ctx) remplit :
     ctx.tAO      (r)   : occlusion ambiante ;
     ctx.tContact (r)   : ombre de contact du soleil ;
     ctx.tGI      (rgb) : lumière indirecte à ajouter, déjà multipliée par la couleur de base ;
     ctx.tSSR     (rgb) : correction des reflets à ajouter (reflet trouvé − reflet du ciel, pondéré par Fresnel et la confiance).
   Entrées : ctx.shared (profondeur linéaire, normales, vitesse, couleur de base, matrices), engine.rtScene.texture (couleur opaque). */
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

export class ScreenLight {
  constructor(engine) {
    this.engine = engine;
    const Q = engine.Q;
    if (!Q.ao) return;
    this.rtAO = engine.target(4, 4, { type: 1009 });
    this.gtao = new GTAOPass(engine.scene, engine.camera, 4, 4);
    this.gtao.setGBuffer(engine.rtScene.depthTexture);
    this.gtao.output = GTAOPass.OUTPUT.Denoise;
    this.gtao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.6, thickness: 2.5, scale: 1.0, samples: 16, distanceFallOff: 1.0 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  }

  setSize(W, H) {
    if (!this.gtao) return;
    const k = this.engine.Q.aoHalf ? 2 : 1, w = Math.ceil(W / k), h = Math.ceil(H / k);
    this.rtAO.setSize(w, h);
    this.gtao.setSize(w, h);
  }

  render(ctx) {
    if (!this.gtao) return;
    this.gtao.render(ctx.renderer, this.rtAO, this.engine.rtScene);
    ctx.tAO = this.rtAO.texture;
  }
}
