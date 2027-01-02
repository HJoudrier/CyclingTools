# author : Hugo Joudrier-Faure
"""Épreuves World Tour, 5e partie : sprints et grimpeurs aux endroits de la vraie course, avec leurs points et leurs primes.
Usage : python3 passages.py DOSSIER SORTIE [femmes]   (SORTIE : Commun/donnees/world-tour, déjà rempli par ecrire.py)
Complète les fichiers d'étape sur place : les tracés d'origine ne sont pas nécessaires. DOSSIER garde les fiches de Wikipédia lues (fiches.json).
Sources : fiches d'étape de Wikipédia (Tour, Giro, Dauphiné 2025), et releves.py pour le reste. Ce qui n'est trouvé nulle part reste absent : le jeu l'estime et le dit."""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
import numpy as np
from releves import A_PART, ARRIVEES, BAREMES, LIGNES, NOMBRE

UA = {'User-Agent': 'Mozilla/5.0 (compatible; route-import/1.0)'}
TOURS = {'tdf': 'Tour de France', 'tdff': 'Tour de France Femmes', 'giro': "Tour d'Italie", 'vuelta': "Tour d'Espagne"}
RANGS = 'vainqueur deuxième troisième quatrième cinquième sixième septième huitième neuvième dixième onzième douzième treizième quatorzième quinzième'.split()
NOMS = {'Velico di Monte Carruozzo': 'Valico di Monte Carruozzo', 'Basio': 'Baiso', 'Muro de Ca’ del Poggio': 'Muro di Ca’ del Poggio', 'Vaudry': 'Côte de Vaudry', 'Col du Finestre': 'Colle delle Finestre', 'Coll de L’Espina': 'Coll de l’Espina',
        'Alto de l’Angliru': 'Alto de L’Angliru', 'Saint-Adrien': 'Saint-Adrien', 'Alto del Vivero (2)': 'Alto del Vivero', 'Goniace/San Martino': 'Goniace – San Martino'}
# points d'un sommet qui n'ont pas la valeur de sa catégorie : arrivées en altitude du Giro, étape reine du Tour 2025
SOMMETS = {('giro', 50): [50, 24, 16, 9, 6, 4, 2, 1], ('tdf', 40): [40, 30, 24, 20, 16, 12, 8, 4]}


def fiches(dos, cles):
    """Textes des fiches d'étape de Wikipédia en français, par paquets, gardés dans DOSSIER/fiches.json."""
    f = dos + '/fiches.json'; F = json.load(open(f)) if os.path.exists(f) else {}
    titre = lambda k: '{}{} étape du {} {}'.format(k[2], 're' if k[2] == '1' else 'e', TOURS[k[0]], k[1])
    T = {titre(k.split('-')): k for k in cles}; reste = [t for t in T if t not in F]
    while reste:
        q = urllib.parse.urlencode(dict(action='query', prop='revisions', rvprop='content', rvslots='main', format='json', formatversion=2, titles='|'.join(reste[:20])))
        try: R = json.load(urllib.request.urlopen(urllib.request.Request('https://fr.wikipedia.org/w/api.php?' + q, headers=UA), timeout=60))
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
            time.sleep(int(e.headers.get('Retry-After') or 30)); continue
        for p in R['query']['pages']: F[p['title']] = p['revisions'][0]['slots']['main']['content'] if 'revisions' in p else ''
        json.dump(F, open(f, 'w'), ensure_ascii=False); reste = [t for t in reste[20:] if t not in F]; time.sleep(3)
    return {k: F.get(t, '') for t, k in T.items()}


def propre(t):
    t = re.sub(r'(?s)<ref.*?(?:/>|</ref>)|<s>.*?</s>|</?small>', '', t); t = re.sub(r"''.*?''", '', t)
    t = re.sub(r'\{\{(?:nobr|unité)\|([^{}|]*)[^{}]*\}\}', r'\1', t); t = re.sub(r'\{\{(\d+(?:er|e|re))\}\}', r'\1', t); t = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', t)
    t = re.sub(r'\s*-\s*Souvenir.*', '', re.sub(r'<br */?>', ' ', t)); t = re.sub(r'passage sur la ligne(?: d\'arrivée)?', 'passage', t)
    t = re.sub(r'\s+', ' ', t).strip(' -').replace("'", '’'); t = re.sub(r'^(.*?)(?: - Guerlédan)?( \(\d.*)?$', r'\1\2', t)
    return NOMS.get(t, t)


def lire(txt, L):
    """Fiche d'étape → longueur, côtes, sprints, points de l'arrivée. Étape raccourcie le jour même : les kilomètres barrés, ceux du parcours prévu, si le tracé est celui-là."""
    o, nb = dict(L=None, c=[], s=[], f=None), lambda x: float(x.replace(',', '.'))
    blocs = re.split(r'(?=\{\{\s*[Cc]lassement interm)', txt)[1:]; raye = re.search(r"Arrivée[^\n]*<s>\(km ([\d,]+)\)</s>", txt)
    prevu = bool(raye) and abs(nb(raye[1]) - L) < 3
    for b in blocs:
        m = re.search(r'\|\s*titre\s*=\s*(.*)', b)
        if not m: continue
        t = re.sub(r'\{\{nobr\|(km [\d,]+)\}\}', r'\1', m[1]); barre = re.search(r'<s>[^<]*?\(?km ([\d,]+)\)?</s>|<s>[^<]*\(km ([\d,]+)\)</s>', t); k = re.search(r'\(km ([\d,]+)\)', re.sub(r'<s>.*?</s>', '', t))
        km = nb(barre[1] or barre[2]) if prevu and barre else nb(k[1]) if k else None
        if km is None: continue
        p = [int(x[1]) for r in RANGS for x in [re.search(r'\| *points du ' + r + r'\s*=\s*(\d+)', b)] if x]
        nom = propre(t[:t.index('<s>')] if prevu and barre and 'Sprint' not in t else re.split(r'\(km', re.sub(r'<s>.*?</s>', '', t))[0])
        if 'Arrivée' in t: o['L'] = km; o['f'] = p; continue
        if 'Red Bull' in t: o['s'].append(('Red Bull KM', km, 'rb')); continue
        if 'Sprint' in t:
            if prevu and barre: nom = propre(re.search(r'<s>(.*?)\(?km', t)[1]).rstrip(' (')
            o['s'].append((re.sub(r'^Sprint intermédiaire ', '', nom), km, 's')); continue
        cat = 'HC' if re.search('(?i)hors|cima coppi', t) else (re.search(r'\{\{(\d)\w*(?:\|catégorie)?\}\}(?: catégorie)?\s*\([^)]*km', t) or [0, ''])[1]
        lg = re.search(r'\(\s*(?:\{\{nobr\|)?([\d,]+)\s*km(?:\}\})?\s*à\s*([\d,]+)', t)
        o['c'].append((nom, km, nb(lg[1]) if lg else 3., cat, nb(lg[2]) if lg else None, p[0] if p else None))
    return o


def decode(s):
    out, a, i, c = [], [0, 0, 0], 0, 0
    while i < len(s):
        v = d = 0
        while True:
            x = ord(s[i]) - 63; i += 1; v |= (x & 31) << d; d += 5
            if x < 32: break
        a[c] += ~(v >> 1) if v & 1 else v >> 1; c += 1
        if c == 3: out.append((a[0] / 1e5, a[1] / 1e5, a[2] / 10)); c = 0
    return np.array(out)


class Trace:
    def __init__(self, P):
        la, lo = np.radians(P[:, 0]), np.radians(P[:, 1]); D = np.r_[0, np.cumsum(6371.0088 * np.hypot(np.diff(la), np.diff(lo) * np.cos((la[1:] + la[:-1]) / 2)))]
        self.L = float(D[-1]); self.x = np.arange(0, self.L, .05); self.z, self.la, self.lo = (np.interp(self.x, D, P[:, c]) for c in (2, 0, 1))
    def gain(self, s, l): return np.interp(s, self.x, self.z) - np.interp(np.maximum(0, s - l), self.x, self.z)
    def sommet(self, s, l, pente, flou):
        """Sommet le plus proche du kilomètre annoncé ; flou : écart possible (km) entre la longueur annoncée et celle du tracé."""
        w = min(1.5, max(.4, l * .4)) + flou; i = np.flatnonzero(np.abs(self.x - s) <= max(w, 1.5 if pente else 0))
        if not len(i): return min(s, self.L)
        if not pente: return float(self.x[i[(self.z[i] if flou < 1 else self.gain(self.x[i], l) - 6 * np.abs(self.x[i] - s)).argmax()]])
        x = self.x[i]; haut = np.abs(self.gain(x, l) - l * pente * 10) / (l * pente * 10) + .15 * np.abs(x - s) / max(1, flou) + np.maximum(0, self.gain(np.minimum(self.L, x + .3), .3)) / 10
        return float(x[haut.argmin()])
    def cime(self, s, avant, apres):
        """Le haut de la pente où l'on se trouve, au plus à « avant » km en arrière ou « apres » km plus loin ; un replat ou un creux de 8 m n'arrête pas."""
        i = k = int(np.searchsorted(self.x, s, 'right')) - 1
        for pas, d in ((1, apres), (-1, avant)):
            j = k
            for n in range(k, max(-1, min(len(self.x), k + pas * int(d / .05))), pas):
                if self.z[n] > self.z[j]: j = n
                elif self.z[j] - self.z[n] > 8: break
            if self.z[j] > self.z[i] + 3: i = j
        return float(self.x[i])
    def montee(self, l, pente, de, a):
        """La montée du profil qui ressemble le plus à une longueur et une pente, entre deux kilomètres ; son pied est plat ou descend, son sommet aussi."""
        i = np.flatnonzero((self.x >= max(de, l * .9)) & (self.x <= a)); s = self.x[i]; g = self.gain(s, l)
        note = np.abs(g - l * pente * 10) / (l * pente * 10) + .5 * np.maximum(0, self.gain(np.minimum(self.L, s + .4), .4)) / (4 * pente) + .3 * np.maximum(0, self.gain(np.maximum(0, s - l), .4)) / (4 * pente)
        j = int(note.argmin()); return float(s[j]), float(note[j])
    def pied(self, s, pente=None):
        """Longueur de la montée qui finit au kilomètre s : la plus longue qui garde à peu près la pente annoncée ; sans pente, celle qui donne la montée la plus dure (dénivelé² / longueur)."""
        l = np.arange(.5, max(.51, min(s, 8 if pente else 30)), .05); g = self.gain(s, l)
        if pente and (g >= l * pente * 8.5).any(): return float(l[g >= l * pente * 8.5].max())
        return float(l[(np.maximum(0, g) ** 2 / l).argmax()])


def categorie(T, s, l):
    """Catégorie que le jeu donne à une montée (indice FIETS, comme Commun/js/engine/classif.js)."""
    g, z = float(T.gain(s, l)), float(np.interp(s, T.x, T.z)); f = max(0, g) ** 2 / (10 * l * 1000) + max(0, (z - 1000) / 1000)
    return next((c for c, m in SEUILS if f >= m), '4')


def caler(T, Lo, C):
    """Tracé un peu plus long ou plus court qu'annoncé : l'écart est-il réparti, au départ (défilé compris dans le tracé) ou à l'arrivée ? Le calage où les montées tombent le mieux
    aux kilomètres annoncés l'emporte, s'il est nettement meilleur. Rend les deux points d'appui et si le calage est sûr."""
    e = T.L - Lo; G = [[(0, 0), (Lo, T.L)], [(0, e), (Lo, T.L)], [(0, 0), (Lo, Lo)]]; C = [c for c in C if c[1] is not None and 0 < c[1] < Lo - .5]
    if abs(e) < 1 or not C: return G[0], False
    def note(g):
        n = 0
        for c in C:
            i = np.abs(T.x - np.interp(c[1], *zip(*g))) <= .6; l = c[2] or 3
            n += min(float(T.gain(T.x[i], l).max()) / l / 10, c[4] or 99) if i.any() else 0
        return n / len(C)
    N = [note(g) for g in G]; j = int(np.argmax(N))
    return (G[j], True) if N[j] > N[0] + .4 else (G[0], False)


def poser(k, T, q, avis):
    """Lignes relevées → cotes et sprints recalés sur le tracé, au format des fichiers d'étape."""
    Lo = q.get('L') or T.L; r = T.L / Lo; proche = .92 < r < 1.09; ecart = abs(T.L - Lo) if proche else 0
    cotes, vus = [], 0.
    def ici(w):                                      # kilomètre annoncé → kilomètre du tracé, en suivant les sommets déjà retrouvés
        if w < 0: return T.L + w
        if not proche: raise ValueError(f'{k} : {Lo} km annoncés, tracé de {T.L:.1f} km')
        a = sorted(set(A)); return min(T.L, max(0., float(np.interp(w, [x[0] for x in a], [x[1] for x in a]))))
    C = q.get('c'); C = None if C is None else [tuple(c) + (None,) * (6 - len(c)) for c in C]
    A, sur = (list(q['cale']), True) if 'cale' in q else caler(T, Lo, C or []) if proche else ([(0, 0), (Lo, T.L)], False); ecart = 0 if sur else ecart
    for i, (nom, w, l, cat, pente, p0) in enumerate(C or []):
        est = int(p0 == 'est')
        if w is None:
            suite = [c for c in C[i + 1:] if c[1] is not None]; fin = ici(suite[0][1]) - suite[0][2] * .8 if suite else T.L
            s, note = T.montee(l, pente, vus + .5, fin); est = 1
            if note > .35: avis.append(f'{k} {nom} : montée peu ressemblante ({note:.2f})')
        elif abs(w - Lo) < .35 or -.1 < w < 0: s = T.L
        else:
            s = T.sommet(ici(w), l or 2, l and pente, ecart * .6 if ecart > 1 else 0)
            if not l: s = T.cime(s, 3, 5 if pente else 1)
            elif float(T.gain(s, l)) < l * 15: s = T.cime(s, 2, 2)
            if w > 0: A.append((w, s))
            l = l or T.pied(s, pente)
            if not pente and float(T.gain(s, l)) < l * 15: avis.append(f'{k} {nom} : {float(T.gain(s, l)) / l / 10:.1f} % seulement sur {l:.1f} km (km {s:.1f})')
            if pente and l > .7 and abs(float(T.gain(s, l)) / l / 10 - pente) > max(1.6, pente * .3): avis.append(f'{k} {nom} : {pente} % annoncés, {float(T.gain(s, l)) / l / 10:.1f} % sur le tracé (km {s:.1f})')
        l = l or T.pied(s); vus = s; cat = cat or categorie(T, s, l); cote = [nom, round(max(0, s - l), 2), round(min(s, T.L), 2), cat]
        pp = SOMMETS.get((k.split('-')[0], p0)); part = A_PART.get((k, nom), {})
        if est or pp or part: cote.append(est)
        if pp or part: cote.append(part.get('p') or pp)
        if part.get('e'): cote.append(part['e'])
        cotes.append(cote)
    S = []
    for x in q.get('s') or []:
        nom, w, g = (tuple(x) + ('s',))[:3]
        S.append([round(ici(w), 2), nom, 0] + (['rb'] if g == 'rb' else []))
    return (None if C is None else sorted(cotes, key=lambda c: c[2])), (sorted(S, key=lambda x: x[0]) if q.get('s') else None)


SEUILS = []


def main(dos, sortie, femmes=''):
    os.makedirs(dos, exist_ok=True); avis, bilan = [], {}
    js = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../Commun/js/engine/classif.js')).read()
    SEUILS[:] = [(c.lower() if c != 'hc' else 'HC', float(m)) for c, m in re.findall(r"id: '(\w+)'[^}\n]*?min: ([\d.]+)", js)]; assert len(SEUILS) == 5, SEUILS
    saisons = json.loads(re.search(r'(?s)\.femmes = (.*);\s*$', open(sortie + '/femmes.js').read())[1]) if femmes else json.loads(re.search(r'(?s)wtIndex = (.*);\s*$', open(sortie + '/index.js').read())[1])['saisons']
    E = {f"{r['id']}-{an}" + ('' if e.get('n') is None else f"-{e['n']}"): (r, e) for an, R in saisons.items() for r in R for e in r['etapes'] if len(r['etapes']) > 1 and 'p' in e}
    F = fiches(dos, [k for k in E if k.split('-')[0] in TOURS and not k.startswith('vuelta-2026')])
    for k, (r, e) in E.items():
        f = f'{sortie}/{k}.js'; o = json.loads(re.search(r'(?s)\] = (.*);\s*$', open(f).read())[1]); T = Trace(decode(o['pts'])); course = k.rsplit('-', 1)[0]
        q = lire(F[k], T.L) if F.get(k) else {}; m = LIGNES.get(k, {})
        if q and not q['c'] and not q['s']: q = {}
        if q.get('L') and not .92 < T.L / q['L'] < 1.09: q['L'] = None; avis.append(f'{k} : longueur de la fiche ignorée')
        for a in ('L', 'c', 's', 'cale'):
            if a in m and (a != 'L' or not q.get('L')): q[a] = m[a]
        if 'rb' in m: q['s'] = [x for x in q['s'] if x[2] != 'rb'] + [('Red Bull KM', m['rb'], 'rb')]
        for nom, w in m.get('corrige', {}).items(): q['c'] = [(c[0], w) + tuple(c[2:]) if c[0] == nom else c for c in q['c']]
        if q:
            cotes, S = poser(k, T, q, avis)
            for a, v in (('cotes', cotes), ('sprints', S)):
                if v is None: o.pop(a, None)
                else: o[a] = v
        for a in ('ns', 'bar'): o.pop(a, None)
        joue = not e.get('c') or bool(o.get('cotes'))
        if 'sprints' not in o and k in NOMBRE: o['ns'] = NOMBRE[k]
        B, genres = BAREMES.get(course, {}), {'f'}
        if joue and not e.get('c'):
            genres |= {str(c[3]).lower() for c in o['cotes']} if 'cotes' in o else {'hc', '1', '2', '3', '4'}
            genres |= {x[3] if isinstance(x, list) and len(x) > 3 else 's' for x in o['sprints']} if 'sprints' in o else {'s'}
        elif joue: genres |= {str(c[3]).lower() for c in o['cotes']}
        bar = {g: dict(B[g]) for g in sorted(genres) if g in B}
        pts = q.get('f') or ARRIVEES.get(k)
        if pts: bar['f'] = dict(p=pts, **bar.get('f', {}))
        if joue and bar: o['bar'] = bar
        x = {a: o[a] for a in ('id', 'pts', 'cotes', 'sprints', 'ns', 'bar', 'secteurs', 'wx') if a in o}; x.update(o)
        open(f, 'w').write(f'(PYR.wtData = PYR.wtData || {{}})["{k}"] = {json.dumps(x, ensure_ascii=False, separators=(",", ":"))};\n')
        b = bilan.setdefault(course, [0] * 6)
        if not e.get('c'):
            reel = lambda v, i: v is not None and any(not isinstance(z, list) or len(z) <= i or not z[i] for z in v) or v == []
            b[0] += 1; b[1] += bool(reel(o.get('cotes'), 4)); b[2] += 'cotes' in o; b[3] += bool(reel(o.get('sprints'), 2)); b[4] += 'sprints' in o; b[5] += any('e' in v for v in bar.values())
    print('\n'.join(avis)); print('\nétapes en ligne | côtes réelles, connues | sprints réels, connus | avec primes')
    for c, b in bilan.items(): print(f'{c:12}', *b)


if __name__ == '__main__': main(*sys.argv[1:4])
