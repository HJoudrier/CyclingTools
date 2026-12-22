/* Virtual Ride 3D Réaliste — illumination globale en temps réel : sondes d'irradiance autour de la caméra (extension `indirect` de engine.surface). */
export class GI {
  constructor(world) { this.world = world; this.engine = world.engine; }

  update(dt, camera) {}
}
