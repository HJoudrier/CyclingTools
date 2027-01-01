/* Virtual Ride 3D Réaliste — résolution dynamique : l'échelle de rendu suit le temps que la carte graphique met VRAIMENT à dessiner une
   image (EXT_disjoint_timer_query_webgl2, Chrome et Edge) et non les images par seconde, que la synchronisation verticale plafonne ; sans
   cette mesure, l'intervalle entre les images fait foi. Quelques paliers seulement (chaque changement réalloue les tampons) ; on descend
   vite, on remonte prudemment, et de plus en plus prudemment si la remontée n'a pas tenu. L'historique de l'accumulation temporelle est à
   la résolution de sortie : un changement de palier ne se voit pas. */

export const SCALES = [1, 0.87, 0.77, 0.67, 0.59, 0.5];

/** Décision, sans carte graphique (testée sous Node) : `update(ms, dt)` avec le temps d'une image → nouvelle échelle, ou null.
 *  floor : plus petite échelle permise. */
export class ScaleGovernor {
  constructor(target = 1000 / 60, floor = 0) {
    this.target = target;
    this.last = Math.max(0, SCALES.findLastIndex((s) => s >= floor));
    this.reset();
  }

  /** Repart de la pleine résolution, sans rien garder des mesures passées. */
  reset() { this.i = 0; this.avg = 0; this.wait = 1; this.over = 0; this.under = 0; this.hold = 2.5; this.rose = false; this.from = null; this.lock = 0; }

  update(ms, dt, vsync) {
    this.avg = this.avg ? this.avg + (ms - this.avg) * Math.min(1, dt * 5) : ms;
    this.wait -= dt; this.lock -= dt;
    if (this.wait > 0) return null;
    const T = this.target;
    // sans mesure de la carte graphique, une image à l'heure dure exactement T : on ne peut que tenter la remontée, de plus en plus rarement
    const heavy = this.avg > T * (vsync ? 1.12 : 0.95);
    const gain = this.i > 0 ? Math.pow(SCALES[this.i - 1] / SCALES[this.i], 2) : 1;
    const light = this.i > 0 && (vsync ? this.avg < T * 1.03 : this.avg * (0.25 + 0.75 * gain) < T * 0.85);
    this.over = heavy ? this.over + dt : 0;
    this.under = light ? this.under + dt : 0;
    // l'image ne va guère plus vite à 67 % ou moins ? ce ne sont pas les pixels qui la ralentissent : autant la garder nette
    if (this.over > 0.3 && this.i >= 3 && this.from && this.from.i < 3) {
      const { i, ms } = this.from;
      this.from = { i: this.i, ms };   // jugé une seule fois : plus tard, c'est l'appareil qui chauffe
      if (this.avg > ms * 0.88) { this.i = i; this.from = null; this.lock = 120; this.rose = false; return this._moved(); }
    }
    if (this.over > 0.3 && this.i < this.last && this.lock <= 0) {
      if (vsync && !this.from) this.from = { i: this.i, ms: this.avg };
      // une remontée qui n'a pas tenu : la prochaine attendra bien plus
      if (this.rose) { this.hold = Math.min(vsync ? 150 : 60, this.hold * (vsync ? 5 : 2)); this.rose = false; }
      const k = Math.sqrt(T * 0.85 / this.avg) * SCALES[this.i], far = this.avg > T * 1.6;
      this.i++;
      while (!vsync && this.i < this.last && SCALES[this.i] > k) this.i++;
      if (vsync && far && this.i < this.last) this.i++;
      return this._moved();
    }
    if (this.under > this.hold * (vsync ? 2 : 1)) { this.i--; this.rose = true; this.from = null; return this._moved(); }
    return null;
  }

  _moved() { this.wait = 0.7; this.over = this.under = 0; this.avg = 0; return SCALES[this.i]; }
}

export class DynamicResolution {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.gov = new ScaleGovernor();
    this.free = []; this.wait = []; this.cur = null;
    this.ms = 0;
    this.blind = false;      // mesure interdite (dans un casque, js/lite.js) : l'intervalle entre les images fait foi
  }

  /** Autour de toute l'image. */
  begin() {
    if (!this.ext || this.blind || this.wait.length > 3) return;
    this.cur = this.free.pop() || this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.cur);
  }

  end() {
    if (!this.cur) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.wait.push(this.cur); this.cur = null;
  }

  /** Après l'image : nouvelle échelle, ou null. dt : secondes depuis l'image précédente. */
  update(dt) {
    const gl = this.gl;
    let ms = 0;
    while (!this.blind && this.wait.length && gl.getQueryParameter(this.wait[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.wait.shift();
      if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      this.free.push(q);
    }
    if (this.ext && !this.blind) { if (!ms) return null; this.ms = ms; return this.gov.update(ms, dt, false); }
    this.ms = dt * 1000;
    return this.gov.update(this.ms, dt, true);
  }
}
