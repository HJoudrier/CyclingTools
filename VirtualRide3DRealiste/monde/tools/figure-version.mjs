/* author : Hugo Joudrier-Faure */
/* Version des figures gardées dans le navigateur (js/figure-store.js) : l'empreinte du code qui les fabrique. À relancer après une retouche des
   corps, des cheveux, du public ou des arbres : node VirtualRide3DRealiste/monde/tools/figure-version.mjs ; tests/realiste-figures.test.js le rappelle. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const JS = new URL('../js/', import.meta.url);

/** Fichiers importés de proche en proche depuis `entry` (hors three.js), et adresses que le fil de calcul ne saurait pas lire. */
export function graph(entry) {
  const files = new Set(), bare = [];
  const visit = (name) => {
    if (files.has(name)) return;
    files.add(name);
    for (const [, to] of readFileSync(new URL(name, JS), 'utf8').matchAll(/^(?:import|export)\s[^;]*?from\s+'([^']+)'/gm)) {
      if (!to.startsWith('.')) bare.push(`${name} : ${to}`);
      else if (!to.includes('/vendor/')) visit(new URL(to, new URL(name, JS)).href.slice(JS.href.length));
    }
  };
  visit(entry);
  return { files: [...files].sort(), bare };
}

export function version() {
  const h = createHash('sha256');
  for (const f of graph('figures.js').files) h.update(f + '\n' + readFileSync(new URL(f, JS), 'utf8'));
  return h.digest('hex').slice(0, 12);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('figure-version.js', JS), `/* Virtual Ride 3D Réaliste — version des figures gardées dans le navigateur ; écrite par tools/figure-version.mjs, ne pas retoucher. */\nexport const VERSION = '${version()}';\n`);
  console.log(version());
}
