/* Virtual Ride 3D Réaliste — lumières locales (lampadaires, fenêtres, phares) réparties par blocs de la vue (extension `direct` de engine.surface). */
export class Lights {
  constructor(world) { this.world = world; this.engine = world.engine; }

  update(dt, camera) {}
}
