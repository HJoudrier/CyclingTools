/* Virtual Ride 3D Réaliste — fil qui fabrique les figures (js/figures.js) pendant que la page prépare le terrain et les textures.
   Son adresse porte le style (style=), que js/style.js relit. Messages : {jobs : [{id, recipe}]} → {id, geos} ou {id, error} pour chacune ;
   {skip : id} : la page s'en charge. Il rend la main entre deux figures, pour lire ce message. */
import { cook } from './figures.js';
import { toArrays } from './geo-pack.js';

const queue = [];
let on = false;

function next() {
  const job = queue.shift();
  on = !!job;
  if (!job) return;
  try {
    const move = [], geos = cook(job.recipe).map((g) => g && toArrays(g, move));
    self.postMessage({ id: job.id, geos }, [...new Set(move)]);
  } catch (err) { self.postMessage({ id: job.id, error: String((err && err.stack) || err) }); }
  setTimeout(next, 0);
}

self.onmessage = ({ data }) => {
  if (data.skip) { const i = queue.findIndex((j) => j.id === data.skip); if (i >= 0) queue.splice(i, 1); return; }
  queue.push(...data.jobs);
  if (!on) { on = true; setTimeout(next, 0); }
};
