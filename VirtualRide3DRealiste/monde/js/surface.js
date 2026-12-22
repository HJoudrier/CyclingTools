/* Virtual Ride 3D Réaliste — extensions communes à tous les matériaux éclairés : un système (illumination globale, lumières locales,
   ombres longue portée…) enregistre un morceau de shader, inséré dans chaque matériau préparé par engine.prepare(). À faire AVANT la
   première image (les shaders sont compilés à ce moment-là).
     add({
       id,             // nom court, unique (entre dans la clé du programme)
       uniforms,       // { uNom: { value } } — partagés : changer .value suffit
       pars,           // GLSL : uniformes et fonctions (préfixer tous les noms par l'id)
       normal,         // GLSL après le calcul de `normal` (repère de vue) et de roughnessFactor, avant l'éclairage
       direct,         // GLSL après l'éclairage direct de three.js : material, geometryPosition (vue), geometryNormal,
                       //   geometryViewDir, reflectedLight ; RE_Direct(...) pour ajouter une lumière
       indirect,       // GLSL après lecture de la carte d'environnement : modifier `iblIrradiance`, `irradiance`, `radiance`, `clearcoatRadiance`
       final,          // GLSL après la somme : modifier `outgoingLight` (luminance HDR de la scène, sans exposition)
     })
   Variables toujours disponibles dans ces morceaux : `vec3 gWorldPos` (m), `vec3 gWorldNormal`, `diffuseColor`, `roughnessFactor`,
   `metalnessFactor`. */
export class SurfaceRegistry {
  constructor() { this.list = []; }

  add(ext) { this.list.push(ext); return ext; }

  key() { return this.list.map((e) => e.id).join('+'); }

  patch(shader) {
    const L = this.list, part = (k) => L.map((e) => (e[k] ? `// ${e.id}\n{\n${e[k]}\n}\n` : '')).join('');
    for (const e of L) Object.assign(shader.uniforms, e.uniforms || {});
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uCamWorldG;\n' + L.map((e) => e.pars || '').join('\n'))
      .replace('#include <lights_physical_fragment>', `
        vec3 gWorldPos = (uCamWorldG * vec4(-vViewPosition, 1.0)).xyz;
        vec3 gWorldNormal = normalize(mat3(uCamWorldG) * normal);
        ${part('normal')}
        #include <lights_physical_fragment>`)
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + part('direct'))
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + part('indirect'))
      .replace('#include <opaque_fragment>', part('final') + '#include <opaque_fragment>');
  }
}
