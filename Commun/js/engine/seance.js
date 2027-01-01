/* author : Hugo Joudrier-Faure */
/* Wattlas — la séance d'entraînement : une suite de blocs dont la puissance est une fraction du seuil (FTP, 1 = 100 %), pour resservir quand le seuil change.
 *   { k: 'warm' | 'cool' | 'ramp', s, a, b }   de a à b en s secondes (échauffement, retour au calme, rampe)
 *   { k: 'steady', s, a }                      allure tenue
 *   { k: 'reps', n, s, a, s2, b }              n fois : s secondes à a, puis s2 secondes à b
 *   { k: 'free', s }                           libre, sans cible
 * et, facultatifs : cad (cadence visée), cad2 (celle de la récupération), txt (la consigne).
 * wbal() suit la réserve W′ d'un cycliste pendant la séance.
 * steps() déplie la séance en étapes datées ; stats() en donne la durée, la charge (TSS), l'intensité (IF) et le temps par zone.
 * Écriture et lecture : ZWO (Zwift, Rouvy, MyWhoosh), FIT (Garmin, Wahoo, Karoo, Coros), MRC et ERG (TrainerRoad, Golden Cheetah, Wahoo SYSTM).
 * Module sans DOM (tests/seance.test.js). */
(function (PYR) {
  'use strict';

  const GOALS = {
    recup: trad('Récupération'), endurance: 'Endurance', tempo: 'Tempo', sweet: trad('Sous le seuil'), seuil: trad('Seuil'), pma: trad('PMA'), anaerobie: trad('Anaérobie'),
    sprint: 'Sprint', col: trad('Cols'), course: trad('Course'), test: 'Test',
  };
  /** Zones de puissance (part du seuil) : borne haute, nom et couleur (la même partout : éditeur, course, plan). */
  const ZONES = [
    { id: 1, to: 0.56, name: trad('Récupération'), color: '#8d9bb0' }, { id: 2, to: 0.76, name: 'Endurance', color: '#3f9bff' },
    { id: 3, to: 0.91, name: 'Tempo', color: '#33c27a' }, { id: 4, to: 1.06, name: trad('Seuil'), color: '#ffd23f' },
    { id: 5, to: 1.21, name: trad('PMA'), color: '#ff8a1f' }, { id: 6, to: 1.51, name: trad('Anaérobie'), color: '#f0483e' }, { id: 7, to: Infinity, name: 'Sprint', color: '#c04dff' },
  ];
  const zoneOf = (p) => ZONES.find((z) => p < z.to - 1e-9) || ZONES[6];

  const MAX_BLOCKS = 80, FREE_P = 0.6;
  const KINDS = ['warm', 'cool', 'ramp', 'steady', 'reps', 'free'];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const num = (x, d) => (x !== null && x !== '' && Number.isFinite(Number(x)) ? Number(x) : d);
  const text = (x, n) => String(x === undefined || x === null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
  const pw = (x, d) => Math.round(clamp(num(x, d), 0.2, 3) * 1000) / 1000;
  const sec = (x, d) => Math.round(clamp(num(x, d), 5, 6 * 3600));
  const cad = (x) => { const c = Math.round(num(x, 0)); return c >= 30 && c <= 160 ? c : 0; };

  function block(b) {
    if (!b || typeof b !== 'object' || !KINDS.includes(b.k)) return null;
    const o = { k: b.k, s: sec(b.s, 300) };
    if (b.k === 'steady') o.a = pw(b.a, 0.65);
    else if (b.k === 'reps') { o.n = Math.round(clamp(num(b.n, 4), 1, 60)); o.a = pw(b.a, 1); o.s2 = sec(b.s2, 120); o.b = pw(b.b, 0.55); if (cad(b.cad2)) o.cad2 = cad(b.cad2); }
    else if (b.k !== 'free') { o.a = pw(b.a, 0.5); o.b = pw(b.b, 0.75); }
    if (cad(b.cad)) o.cad = cad(b.cad);
    if (text(b.txt, 140)) o.txt = text(b.txt, 140);
    return o;
  }
  /** Séance vérifiée (null si elle n'a aucun bloc lisible). */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.blocks)) return null;
    const blocks = raw.blocks.slice(0, MAX_BLOCKS).map(block).filter(Boolean);
    if (!blocks.length) return null;
    const o = { name: text(raw.name, 60) || trad('Séance'), goal: Object.hasOwn(GOALS, raw.goal) ? raw.goal : goalOf({ blocks }), blocks };
    if (raw.id) o.id = text(raw.id, 40);
    if (text(raw.note, 400)) o.note = text(raw.note, 400);
    return o;
  }

  /** Étapes datées : { t, s, a, b, cad, txt, block, rep, reps, part ('on' | 'off' | ''), k, free }. */
  function steps(w) {
    const out = [];
    let t = 0;
    const put = (s, a, b, x) => { out.push(Object.assign({ t, s, a, b, cad: 0, txt: '', rep: 0, reps: 0, part: '', free: false }, x)); t += s; };
    w.blocks.forEach((b, i) => {
      const base = { block: i, k: b.k, cad: b.cad || 0, txt: b.txt || '' };
      if (b.k === 'reps') for (let r = 1; r <= b.n; r++) {
        put(b.s, b.a, b.a, Object.assign({}, base, { rep: r, reps: b.n, part: 'on' }));
        put(b.s2, b.b, b.b, Object.assign({}, base, { rep: r, reps: b.n, part: 'off', cad: b.cad2 || 0, txt: '' }));
      } else if (b.k === 'free') put(b.s, FREE_P, FREE_P, Object.assign(base, { free: true }));
      else put(b.s, b.a, b.k === 'steady' ? b.a : b.b, base);
    });
    return out;
  }
  const duration = (w) => w.blocks.reduce((t, b) => t + (b.k === 'reps' ? b.n * (b.s + b.s2) : b.s), 0);
  /** Étape en cours à la seconde t (la dernière après la fin). */
  function indexAt(list, t) { let i = 0; while (i < list.length - 1 && t >= list[i].t + list[i].s) i++; return i; }
  const powerIn = (st, t) => st.a + (st.b - st.a) * clamp((t - st.t) / st.s, 0, 1);

  /** Durée (s), puissance normalisée et moyenne (part du seuil), IF, TSS, travail (kJ si ftp), secondes par zone. */
  function stats(w, ftp) {
    const list = steps(w), z = ZONES.map(() => 0);
    let n = 0, sum = 0, n4 = 0, roll = 0, cnt = 0;
    const win = new Float64Array(30);
    for (const st of list) for (let i = 0; i < st.s; i++) {
      const p = st.a + (st.b - st.a) * ((i + 0.5) / st.s);
      sum += p; z[zoneOf(p).id - 1]++;
      roll += p - win[n % 30]; win[n % 30] = p; n++;
      if (n >= 30) { n4 += (roll / 30) ** 4; cnt++; }
    }
    const avg = n ? sum / n : 0, np = cnt ? (n4 / cnt) ** 0.25 : avg;
    return { s: n, avg, np, IF: np, tss: n / 36 * np * np, kj: ftp > 0 ? sum * ftp / 1000 : 0, zones: z };
  }

  /**
   * Réserve W′ au fil de la séance, avec le modèle du simulateur (physio.wbalSeries) : { s (part du W′ plein au début de chaque seconde), until (s), min, at (s),
   * free }. La courbe s'arrête au premier bloc libre, dont la puissance est inconnue. Négative : la séance dépasse ce que le profil ath permet.
   */
  function wbal(w, ath, ftp) {
    const list = steps(w), open = list.find((x) => x.free), until = open ? open.t : duration(w), P = new Float64Array(until);
    for (const st of list) { if (st.t >= until) break; for (let i = 0; i < st.s; i++) P[st.t + i] = (st.a + (st.b - st.a) * ((i + 0.5) / st.s)) * ftp; }
    const s = PYR.physio.wbalSeries(P, until, ath);
    let min = 1, at = 0;
    for (let i = 0; i <= until; i++) { s[i] /= ath.w0; if (s[i] < min) { min = s[i]; at = i; } }
    return { s, until, min, at, free: !!open };
  }

  /** Famille d'une séance d'après ses efforts (import, éditeur). */
  function goalOf(w) {
    const st = steps(w).filter((x) => !x.free && x.k !== 'warm' && x.k !== 'cool');
    if (!st.length) return 'endurance';
    const at = (lo, hi) => st.filter((x) => (x.a + x.b) / 2 >= lo && (x.a + x.b) / 2 < hi).reduce((t, x) => t + x.s, 0);
    if (at(1.7, 9) >= 30) return 'sprint';
    if (at(1.25, 1.7) >= 120) return 'anaerobie';
    if (at(1.06, 1.25) >= 300) return 'pma';
    if (at(0.95, 1.06) >= 480) return 'seuil';
    if (at(0.88, 0.95) >= 480) return 'sweet';
    if (at(0.76, 0.88) >= 600) return 'tempo';
    return at(0.56, 0.76) >= 600 ? 'endurance' : 'recup';
  }

  /* ---------- textes ---------- */

  function fmt(s) {
    const x = Math.round(s), hh = Math.floor(x / 3600), m = Math.floor(x % 3600 / 60), r = x % 60;
    if (hh) return `${hh} h${m ? ' ' + String(m).padStart(2, '0') : ''}`;
    return m ? `${m} min${r ? ' ' + r : ''}` : `${r} s`;
  }
  const pct = (p) => trad`${Math.round(p * 100)} %`;
  /** Un bloc en clair : « 4 × 8 min à 95 %, 4 min à 55 % ». */
  function describe(b) {
    const c = b.cad ? trad`, ${b.cad} tr/min` : '';
    if (b.k === 'free') return trad`${fmt(b.s)} libre`;
    if (b.k === 'steady') return trad`${fmt(b.s)} à ${pct(b.a)}${c}`;
    if (b.k === 'reps') return trad`${b.n} × ${fmt(b.s)} à ${pct(b.a)}${c}, ${fmt(b.s2)} à ${pct(b.b)}`;
    return trad`${{ warm: trad('Échauffement'), cool: trad('Retour au calme'), ramp: trad('Rampe') }[b.k]} ${fmt(b.s)} de ${pct(b.a)} à ${pct(b.b)}${c}`;
  }

  /* ---------- écriture ---------- */

  const xml = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
  const line = (s) => String(s).replace(/[\r\n]+/g, ' ');

  function toZwo(w) {
    const out = ['<workout_file>', '  <author>Wattlas</author>', `  <name>${xml(w.name)}</name>`, `  <description>${xml(w.note || '')}</description>`, '  <sportType>bike</sportType>', '  <tags/>', '  <workout>'];
    const f = (x) => x.toFixed(3);
    for (const b of w.blocks) {
      const c = b.cad ? ` Cadence="${b.cad}"` : '';
      let tag;
      if (b.k === 'steady') tag = `SteadyState Duration="${b.s}" Power="${f(b.a)}"${c}`;
      else if (b.k === 'free') tag = `FreeRide Duration="${b.s}" FlatRoad="0"`;
      else if (b.k === 'reps') tag = `IntervalsT Repeat="${b.n}" OnDuration="${b.s}" OffDuration="${b.s2}" OnPower="${f(b.a)}" OffPower="${f(b.b)}"${c}${b.cad2 ? ` CadenceResting="${b.cad2}"` : ''}`;
      else tag = `${{ warm: 'Warmup', cool: 'Cooldown', ramp: 'Ramp' }[b.k]} Duration="${b.s}" PowerLow="${f(b.a)}" PowerHigh="${f(b.b)}"${c}`;
      out.push(b.txt ? `    <${tag}><textevent timeoffset="0" message="${xml(b.txt)}"/></${tag.split(' ')[0]}>` : `    <${tag}/>`);
    }
    out.push('  </workout>', '</workout_file>');
    return out.join('\n') + '\n';
  }

  /** MRC (minutes, % du seuil) ou, avec watts = true, ERG (minutes, watts). */
  function toMrc(w, ftp, watts) {
    const F = ftp > 0 ? Math.round(ftp) : 250, v = (p) => (watts ? String(Math.round(p * F)) : (p * 100).toFixed(1));
    const out = ['[COURSE HEADER]', 'VERSION = 2', 'UNITS = ENGLISH', `DESCRIPTION = ${line(w.note || w.name)}`, `FILE NAME = ${line(w.name)}`];
    if (watts) out.push(`FTP = ${F}`);
    out.push(watts ? 'MINUTES WATTS' : 'MINUTES PERCENT', '[END COURSE HEADER]', '[COURSE DATA]');
    const list = steps(w);
    for (const st of list) out.push(`${(st.t / 60).toFixed(4)}\t${v(st.a)}`, `${((st.t + st.s) / 60).toFixed(4)}\t${v(st.b)}`);
    out.push('[END COURSE DATA]');
    const txt = list.filter((st) => st.txt && st.rep < 2);
    if (txt.length) out.push('[COURSE TEXT]', ...txt.map((st) => `${st.t}\t${line(st.txt)}\t10`), '[END COURSE TEXT]');
    return out.join('\r\n') + '\r\n';
  }

  /** FIT entraînement : étapes en temps, plage de ± 3 % en watts ; les répétitions gardent leur boucle ; une rampe devient des paliers (le format n'en a pas). */
  function toFit(w, ftp, now) {
    const PW = PYR.planWorkout, T = PW.FIT_TYPES, F = ftp > 0 ? ftp : 250, rows = [];
    const put = (name, s, p, intensity, note) => rows.push([rows.length, name, 0, Math.round(s) * 1000, p ? 4 : 2, 0, p ? 1000 + Math.round(p * F * 0.97) : 0, p ? 1000 + Math.round(p * F * 1.03) : 0, intensity, note || '']);
    const nm = (p) => `${Math.round(p * F)} W`;
    for (const b of w.blocks) {
      if (b.k === 'steady') put(nm(b.a), b.s, b.a, b.a < 0.56 ? 1 : 0, b.txt);
      else if (b.k === 'free') put(trad('Libre'), b.s, 0, 0, b.txt);
      else if (b.k === 'reps') {
        const i0 = rows.length;
        put(nm(b.a), b.s, b.a, 0, b.txt); put(nm(b.b), b.s2, b.b, 1);
        if (b.n > 1) rows.push([rows.length, '', 6, i0, 2, b.n, 0, 0, 0, '']);
      } else {
        const k = clamp(Math.ceil(Math.abs(b.b - b.a) / 0.06), 1, 6);
        for (let i = 0, t = 0; i < k; i++) { const p = b.a + (b.b - b.a) * (k > 1 ? i / (k - 1) : 0.5), e = Math.round(b.s * (i + 1) / k); put(nm(p), e - t, p, { warm: 2, cool: 3, ramp: 0 }[b.k], i ? '' : b.txt); t = e; }
      }
    }
    return PW.encodeFit([
      { num: 0, fields: [{ id: 0, type: T.enum, value: 5 }, { id: 1, type: T.u16, value: 255 }, { id: 2, type: T.u16, value: 0 }, { id: 3, type: T.u32z, value: 1 },
        { id: 4, type: T.u32, value: Math.max(0, Math.floor((Number.isFinite(now) ? now : Date.now()) / 1000) - PW.FIT_EPOCH) }] },
      { num: 26, fields: [{ id: 4, type: T.enum, value: 2 }, { id: 6, type: T.u16, value: rows.length }, { id: 8, type: T.str, size: 48, value: w.name }] },
      { num: 27, fields: [{ id: 254, type: T.u16 }, { id: 0, type: T.str, size: 16 }, { id: 1, type: T.enum }, { id: 2, type: T.u32 }, { id: 3, type: T.enum }, { id: 4, type: T.u32 },
        { id: 5, type: T.u32 }, { id: 6, type: T.u32 }, { id: 7, type: T.enum }, { id: 8, type: T.str, size: 64 }], rows },
    ]);
  }

  const FORMATS = {
    zwo: { name: 'ZWO', say: 'Zwift, Rouvy, MyWhoosh', mime: 'application/xml', make: (w) => toZwo(w) },
    fit: { name: 'FIT', say: 'Garmin, Wahoo, Karoo, Coros', mime: 'application/octet-stream', make: (w, ftp, now) => toFit(w, ftp, now) },
    mrc: { name: 'MRC', say: trad('TrainerRoad, Golden Cheetah (en % du seuil)'), mime: 'text/plain', make: (w, ftp) => toMrc(w, ftp, false) },
    erg: { name: 'ERG', say: trad('logiciels de home trainer (en watts)'), mime: 'text/plain', make: (w, ftp) => toMrc(w, ftp, true) },
  };
  const fileName = (w, ext) => (text(w.name, 60).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'seance') + '.' + ext;

  /* ---------- lecture ---------- */

  const unxml = (s) => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

  function fromZwo(src) {
    const body = (/<workout>([\s\S]*?)<\/workout>/i.exec(src) || [])[1];
    if (body === undefined) throw new Error(trad('Ce fichier ZWO ne contient pas d\'entraînement.'));
    const tag = (n) => unxml((new RegExp(`<${n}>([\\s\\S]*?)</${n}>`, 'i').exec(src) || [])[1]);
    const blocks = [], re = /<(\w+)([^>]*?)(\/?)>/g;
    let m, last = null;
    while ((m = re.exec(body))) {
      const at = {}, name = m[1].toLowerCase();
      for (const x of m[2].matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) at[x[1].toLowerCase()] = x[2];
      if (name === 'textevent') { if (last && !last.txt) last.txt = unxml(at.message); continue; }
      const a = num(at.powerlow, num(at.power, NaN)), b = num(at.powerhigh, num(at.power, NaN)), o = { s: at.duration, cad: at.cadence };
      if (name === 'steadystate') Object.assign(o, { k: 'steady', a: at.power !== undefined ? at.power : (a + b) / 2 });
      else if (name === 'warmup') Object.assign(o, { k: 'warm', a: Math.min(a, b), b: Math.max(a, b) });
      else if (name === 'cooldown') Object.assign(o, { k: 'cool', a: Math.max(a, b), b: Math.min(a, b) });
      else if (name === 'ramp') Object.assign(o, { k: 'ramp', a, b });
      else if (name === 'intervalst') Object.assign(o, { k: 'reps', n: at.repeat, s: at.onduration, s2: at.offduration, a: num(at.onpower, (num(at.poweronlow, 1) + num(at.poweronhigh, 1)) / 2), b: num(at.offpower, (num(at.powerofflow, 0.5) + num(at.poweroffhigh, 0.5)) / 2), cad2: at.cadenceresting });
      else if (name === 'freeride' || name === 'freeriding') o.k = 'free';
      else if (name === 'maxeffort') Object.assign(o, { k: 'steady', a: 1.5 });
      else continue;
      blocks.push(last = o);
    }
    return { name: tag('name'), note: tag('description'), blocks };
  }

  function fromMrc(src, ftp) {
    const head = (n) => ((new RegExp(`^\\s*${n}\\s*=\\s*(.*)$`, 'im').exec(src) || [])[1] || '').trim();
    const watts = /^\s*MINUTES\s+WATTS/im.test(src), F = num(head('FTP'), 0) > 0 ? num(head('FTP')) : ftp > 0 ? ftp : 250;
    const data = (/\[COURSE DATA\]([\s\S]*?)(\[END COURSE DATA\]|$)/i.exec(src) || [])[1];
    if (data === undefined) throw new Error(trad('Ce fichier ne contient pas de données d\'entraînement.'));
    const pts = data.trim().split(/\r?\n/).map((l) => l.trim().split(/[\s,;]+/).map(Number)).filter((p) => p.length >= 2 && p.every(Number.isFinite)).map((p) => [p[0] * 60, watts ? p[1] / F : p[1] / 100]);
    const blocks = [];
    for (let i = 1; i < pts.length; i++) {
      const s = Math.round(pts[i][0]) - Math.round(pts[i - 1][0]), a = pts[i - 1][1], b = pts[i][1];
      if (s <= 0) continue;
      const p = blocks[blocks.length - 1];
      if (Math.abs(a - b) < 0.006) { if (p && p.k === 'steady' && Math.abs(p.a - a) < 0.006) p.s += s; else blocks.push({ k: 'steady', s, a }); }
      else blocks.push({ k: 'ramp', s, a, b });
    }
    return { name: head('FILE NAME').replace(/\.(mrc|erg)$/i, ''), note: head('DESCRIPTION'), blocks: fold(edges(blocks)) };
  }

  function fromFit(bytes, ftp) {
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), F = ftp > 0 ? ftp : 250, defs = {}, rows = [];
    if (bytes.length < 14 || String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) !== '.FIT') throw new Error(trad('Ce fichier n\'est pas un fichier FIT.'));
    let i = bytes[0], name = '';
    const end = Math.min(bytes.length, i + d.getUint32(4, true));
    while (i < end) {
      const h = bytes[i++];
      if (!(h & 0x80) && (h & 0x40)) {
        const le = bytes[i + 1] === 0, n = bytes[i + 4], def = { num: d.getUint16(i + 2, le), le, f: [], size: 0 };
        i += 5;
        for (let k = 0; k < n; k++, i += 3) { def.f.push({ id: bytes[i], size: bytes[i + 1], type: bytes[i + 2] & 0x1f }); def.size += bytes[i + 1]; }
        if (h & 0x20) { const dev = bytes[i++]; for (let k = 0; k < dev; k++, i += 3) def.size += bytes[i + 1]; }
        defs[h & 15] = def;
        continue;
      }
      const def = defs[h & 0x80 ? (h >> 5) & 3 : h & 15];
      if (!def) throw new Error(trad('Fichier FIT illisible.'));
      if (def.num === 26 || def.num === 27) {
        const m = {};
        let j = i;
        for (const f of def.f) {
          if (f.type === 7) m[f.id] = new TextDecoder().decode(bytes.subarray(j, j + f.size)).split('\0')[0];
          else { const v = f.size === 1 ? bytes[j] : f.size === 2 ? d.getUint16(j, def.le) : f.size === 4 ? d.getUint32(j, def.le) : NaN; m[f.id] = v === (f.size === 1 ? 255 : f.size === 2 ? 65535 : 4294967295) ? undefined : v; }
          j += f.size;
        }
        if (def.num === 26) name = m[8] || name; else rows.push(m);
      }
      i += def.size;
    }
    if (!rows.length) throw new Error(trad('Ce fichier FIT n\'est pas un entraînement (il n\'a pas d\'étapes).'));
    const mid = [0.5, 0.5, 0.65, 0.83, 0.98, 1.13, 1.35, 1.8], w = (x) => (x > 1000 ? (x - 1000) / F : x / 100);
    const flat = [];
    for (const m of rows) {
      if (m[1] >= 6 && m[1] <= 13) {                                   // boucle : revenir à l'étape m[2], m[4] fois au total
        const from = flat.findIndex((x) => x.i >= m[2]), body = from < 0 ? [] : flat.slice(from);
        if (body.length === 2 && body.every((x) => x.k === 'steady')) flat.splice(from, 2, { i: m[2], k: 'reps', n: m[4], s: body[0].s, a: body[0].a, s2: body[1].s, b: body[1].a, txt: body[0].txt });
        else for (let r = 1; r < Math.min(60, m[4] || 1); r++) flat.push(...body.map((x) => Object.assign({}, x)));
        continue;
      }
      const s = m[1] === 0 ? (m[2] || 0) / 1000 : m[1] === 1 ? (m[2] || 0) / 100 / 8.5 : 300, power = m[3] === 4 || m[3] === 9 || m[3] === 10;
      const p = !power ? 0 : m[5] || m[6] ? (w(m[5] || m[6]) + w(m[6] || m[5])) / 2 : mid[m[4]] || 0.65;
      const o = p ? { i: m[254], k: 'steady', s, a: p, txt: m[8], tag: m[7] } : { i: m[254], k: 'free', s, txt: m[8] };
      flat.push(o);
    }
    // paliers d'échauffement et de retour au calme : une seule rampe
    const out = [];
    for (const x of flat) {
      const p = out[out.length - 1], k = x.tag === 2 ? 'warm' : x.tag === 3 ? 'cool' : '';
      if (k && p && p.k === k) { p.s += x.s; p.b = x.a; } else if (k) out.push({ k, s: x.s, a: x.a, b: x.a, txt: x.txt }); else out.push(x);
    }
    return { name, blocks: fold(out) };
  }

  /** La première rampe montante devient l'échauffement, la dernière descendante le retour au calme. */
  function edges(blocks) {
    const a = blocks[0], z = blocks[blocks.length - 1];
    if (a && a.k === 'ramp' && a.b > a.a) a.k = 'warm';
    if (z && z.k === 'ramp' && z.b < z.a) z.k = 'cool';
    return blocks;
  }
  /** Paires identiques qui se suivent : une répétition. */
  function fold(blocks) {
    const same = (x, y) => x && y && x.k === 'steady' && y.k === 'steady' && Math.abs(x.s - y.s) <= 1 && Math.abs(x.a - y.a) < 0.006, out = [];
    for (let i = 0; i < blocks.length;) {
      let n = 1;
      if (blocks[i].k === 'steady' && blocks[i + 1] && blocks[i + 1].k === 'steady' && blocks[i].a > blocks[i + 1].a) while (same(blocks[i], blocks[i + 2 * n]) && same(blocks[i + 1], blocks[i + 2 * n + 1])) n++;
      if (n > 1) { const x = blocks[i], y = blocks[i + 1]; out.push({ k: 'reps', n, s: x.s, a: x.a, s2: y.s, b: y.a, txt: x.txt }); i += 2 * n; } else out.push(blocks[i++]);
    }
    return out;
  }

  /** Séance lue dans un fichier (nom et octets) : ZWO, FIT, MRC, ERG, ou le JSON de Wattlas. Lève une erreur lisible. */
  function parse(name, bytes, ftp) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), ext = (/\.(\w+)$/.exec(name || '') || [])[1], base = text(String(name || '').replace(/\.\w+$/, '').replace(/[-_]+/g, ' '), 60);
    let w;
    if (/^fit$/i.test(ext) || (b[8] === 0x2E && b[9] === 0x46)) w = fromFit(b, ftp);
    else {
      const s = new TextDecoder().decode(b);
      if (/<workout_file/i.test(s)) w = fromZwo(s);
      else if (/\[COURSE (HEADER|DATA)\]/i.test(s)) w = fromMrc(s, ftp);
      else { try { w = JSON.parse(s); } catch (e) { throw new Error(trad('Format non reconnu : il faut un fichier ZWO, FIT, MRC ou ERG.')); } }
    }
    const n = normalize(Object.assign({}, w, { name: text(w.name, 60) || base, id: undefined }));
    if (!n) throw new Error(trad('Ce fichier ne contient aucune étape lisible.'));
    return n;
  }

  PYR.seance = { GOALS, ZONES, FORMATS, zoneOf, normalize, steps, duration, indexAt, powerIn, stats, wbal, goalOf, fmt, pct, describe, fileName, parse };
})(globalThis.PYR = globalThis.PYR || {});
