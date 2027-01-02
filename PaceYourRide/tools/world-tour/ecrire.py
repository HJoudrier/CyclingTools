# author : Hugo Joudrier-Faure
"""Épreuves World Tour, 4e partie : écrit les fichiers du site.
Usage : python3 ecrire.py DOSSIER SORTIE   (SORTIE : Commun/donnees/world-tour)
  index.js            calendrier des deux saisons : épreuves, dates, vainqueurs, étapes (villes, distance, dénivelé, météo en bref, petit profil)
  <étape>.js          tracé, côtes, sprints, secteurs et météo d'une étape, lus quand on la choisit"""
import json, os, re, sys
import numpy as np
from altitudes import cumul, nom
from lire import lignes, MOIS

# identifiant, nom affiché, pays, début de l'intitulé dans le calendrier de Wikipédia, préposition pour « du Tour de France »
COURSES = [
    ('tdu', 'Tour Down Under', 'Australie', 'Tour Down'), ('cadel', 'Cadel Evans Great Ocean Road Race', 'Australie', 'Cadel'), ('uae', 'Tour des Émirats arabes unis', 'Émirats arabes unis', 'UAE'),
    ('omloop', 'Circuit Het Nieuwsblad', 'Belgique', 'Omloop'), ('strade', 'Strade Bianche', 'Italie', 'Strade'), ('pn', 'Paris – Nice', 'France', 'Paris–Nice'), ('ta', 'Tirreno – Adriatico', 'Italie', 'Tirreno'),
    ('msr', 'Milan – San Remo', 'Italie', 'Milan'), ('cat', 'Tour de Catalogne', 'Espagne', 'Volta a Cat'), ('bruges', 'Bruges – La Panne', 'Belgique', ('Classic Brugge', 'Tour of Bruges')), ('e3', 'E3 Saxo Classic', 'Belgique', 'E3'),
    ('gw', 'Gand – Wevelgem', 'Belgique', 'Gent'), ('ddv', 'À travers la Flandre', 'Belgique', 'Dwars'), ('rvv', 'Tour des Flandres', 'Belgique', 'Tour of Fland'), ('itz', 'Tour du Pays basque', 'Espagne', 'Tour of the Basque'),
    ('pr', 'Paris – Roubaix', 'France', 'Paris–Roubaix'), ('amstel', 'Amstel Gold Race', 'Pays-Bas', 'Amstel'), ('fw', 'Flèche wallonne', 'Belgique', 'La Fl'), ('lbl', 'Liège – Bastogne – Liège', 'Belgique', 'Liège'),
    ('rom', 'Tour de Romandie', 'Suisse', 'Tour de Rom'), ('frankfurt', 'Eschborn – Francfort', 'Allemagne', 'Eschborn'), ('giro', "Giro – Tour d'Italie", 'Italie', 'Giro'), ('dauph', 'Critérium du Dauphiné', 'France', ('Critérium', 'Tour Auvergne')),
    ('copenhague', 'Copenhagen Sprint', 'Danemark', 'Copenhagen'), ('suisse', 'Tour de Suisse', 'Suisse', 'Tour de Sui'), ('tdf', 'Tour de France', 'France', 'Tour de Fr'), ('css', 'Classique de Saint-Sébastien', 'Espagne', 'Clásica'),
    ('pologne', 'Tour de Pologne', 'Pologne', 'Tour de Pol'), ('hambourg', 'Cyclassics de Hambourg', 'Allemagne', 'Hamburg'), ('renewi', 'Renewi Tour', 'Belgique', '/ Renewi'), ('vuelta', "Vuelta – Tour d'Espagne", 'Espagne', 'Vuelta'),
    ('plouay', 'Bretagne Classic', 'France', 'Bretagne'), ('quebec', 'Grand Prix de Québec', 'Canada', 'Grand Prix Cycliste de Qu'), ('montreal', 'Grand Prix de Montréal', 'Canada', 'Grand Prix Cycliste de Mo'),
    ('lomb', 'Tour de Lombardie', 'Italie', 'Il Lomb'), ('guangxi', 'Tour du Guangxi', 'Chine', 'Tour of Gu'),
]
AUTRE_NOM = {('dauph', 2026): 'Tour Auvergne – Rhône-Alpes', ('gw', 2026): 'In Flanders Fields (Gand – Wevelgem)', ('bruges', 2026): 'Tour de Bruges'}
# villes des courses d'un jour (départ – arrivée)
VILLES = dict(omloop='Gand – Ninove', strade='Sienne – Sienne', msr='Milan – San Remo', e3='Harelbeke – Harelbeke', gw='Ypres – Wevelgem', ddv='Roulers – Waregem', pr='Compiègne – Roubaix', amstel='Maastricht – Berg en Terblijt',
              lbl='Liège – Liège', css='Saint-Sébastien', quebec='Québec', montreal='Montréal')
VILLES_AN = {('rvv', 2025): 'Bruges – Audenarde', ('rvv', 2026): 'Anvers – Audenarde', ('fw', 2025): 'Ciney – Huy', ('fw', 2026): 'Herstal – Huy', ('msr', 2025): 'Pavie – San Remo', ('msr', 2026): 'Pavie – San Remo',
             ('gw', 2026): 'Middelkerke – Wevelgem', ('lomb', 2025): 'Côme – Bergame', ('lomb', 2026): 'Bergame – Côme'}
# noms anglais, italiens ou mal écrits des fiches → français
EN_FRANCAIS = {'Dunkirk': 'Dunkerque', 'Baveux': 'Bayeux', 'Napels': 'Naples', 'Geneva': 'Genève', 'Seville': 'Séville', 'Zaragoza': 'Saragosse', 'Siena': 'Sienne', 'Barcelona': 'Barcelone', 'Granada': 'Grenade',
               'Cartagena': 'Carthagène', 'Tarragona': 'Tarragone', 'Pamplona': 'Pampelune', 'Córdoba': 'Cordoue', 'Pisa': 'Pise', 'Lucca': 'Lucques', 'Modena': 'Modène', 'Treviso': 'Trévise', 'Leuven': 'Louvain',
               'Geraardsbergen': 'Grammont', 'Durazzo': 'Durrës', 'Valona': 'Vlora', 'Bourg d\'Oissans': 'Le Bourg-d\'Oissans', 'Alpe d’Huez': 'L\'Alpe d\'Huez', 'Alpe d\'Huez': 'L\'Alpe d\'Huez',
               'Evian-les-Bains': 'Évian-les-Bains', 'Font Romeu': 'Font-Romeu', 'Umm al Quwain': 'Umm Al Quwain', 'Côte-Saint-André': 'La Côte-Saint-André', 'Voulte-sur-Rhône': 'La Voulte-sur-Rhône', 'Ravenna': 'Ravenne'}
# dernier secteur de Paris – Roubaix : la fiche le met trop près de l'arrivée ; place de l'espace Charles-Crupelandt (OpenStreetMap) sur chaque tracé, (km, longueur en km)
CRUPELANDT = {'pr-2025': (257.62, 0.27), 'pr-2026': (256.18, 0.27)}
# Strade Bianche 2025, km de départ et longueur des secteurs de terre (Sky Sport Italia, olympics.com) ; 2026 : les mêmes routes, retrouvées sur le tracé
STRADE = [(14.2, 4.4), (19.2, 4.8), (30.1, 4.4), (40.7, 6.4), (73.5, 11.9), (85, 8), (99.9, 9.3), (110.7, 9.4), (129.1, 11.5), (158.4, .6), (163.8, 2.4), (170, 1.1), (175.4, .7), (187.2, 3.3), (193.9, 2.4), (200.2, 1.1)]


def code(v, out):
    v = v * 2 if v >= 0 else -v * 2 - 1
    while v >= 32: out.append(chr((32 | v & 31) + 63)); v >>= 5
    out.append(chr(v + 63))


def encode(pts):
    """Points [lat, lng, alt] → texte (différences en 1e-5 degré et en décimètres, comme les polylignes de Google)."""
    out, a = [], [0, 0, 0]
    for p in pts:
        b = [round(p[0] * 1e5), round(p[1] * 1e5), round(p[2] * 10)]
        for x, y in zip(b, a): code(x - y, out)
        a = b
    return ''.join(out)


def calendrier(dos, an):
    out, s = {}, open(f'{dos}/wiki{an}.html', errors='replace').read()
    t = re.search(r'(?s)<table class="wikitable.*?</table>', s)[0]
    f = f'{dos}/cal.tmp'; open(f, 'w').write(re.sub(r'(?s)<(style|sup).*?</\1>', '', t))
    for r in lignes(f)[1:]:
        c = next((c for c in COURSES if r[0].startswith(c[3])), None)
        if not c: print('inconnue', r); continue
        J = re.findall(r'(\d+)(?:\s*–\s*(\d+))?(?:\s+([A-Z]\w+))?', r[1])
        m2 = J[-1][2]; m1 = J[0][2] or m2
        d = lambda j, m: f'{an}-{MOIS.index(m) + 1:02d}-{int(j):02d}'
        out[c[0]] = (d(J[0][0], m1), d(J[-1][1] or J[-1][0], m2), re.sub(r'\s*\(.*', '', r[2]))
    return out


def transferer(src, S, dst):
    """Retrouve sur le tracé `dst` les secteurs [(km, longueur en km)] du tracé `src`."""
    A, B = np.array(src['pts']), np.array(dst['pts']); DA, DB = cumul(A), cumul(B)
    s = np.arange(0, DB[-1], 20); X = np.c_[np.interp(s, DB, B[:, 0]), np.interp(s, DB, B[:, 1])]
    out = []
    for km, lg in S:
        p, q = ([np.interp(k * 1000, DA, A[:, c]) for c in (0, 1)] for k in (km, km + lg))
        k = np.cos(np.radians(p[0]))
        d = [111195 * np.hypot(X[:, 0] - z[0], (X[:, 1] - z[1]) * k) for z in (p, q)]
        for i in np.flatnonzero((d[0] < 60) & (d[0] <= np.r_[9e9, d[0][:-1]]) & (d[0] < np.r_[d[0][1:], 9e9])):
            j = i + int(lg * 50) + np.arange(-12, 13); j = j[(j > i) & (j < len(s))]
            if len(j) and d[1][j].min() < 60: out.append((round(s[i] / 1000, 2), round((s[j[d[1][j].argmin()]] - s[i]) / 1000, 2)))
    return sorted(set(o for o in out if not any(0 < o[0] - x[0] < .3 for x in out)))


def decode(s):
    out, a, i = [], [0, 0, 0], 0
    while i < len(s):
        for c in range(3):
            v = m = 0
            while True:
                b = ord(s[i]) - 63; i += 1; v |= (b & 31) << m; m += 5
                if b < 32: break
            a[c] += ~(v >> 1) if v & 1 else v >> 1
        out.append([a[0] / 1e5, a[1] / 1e5, a[2] / 10])
    return out


def du_site(sortie, k):
    return json.loads(re.search(r'(?s)\] = (.*);\s*$', open(f'{sortie}/{k}.js').read())[1])


def secteurs_femmes(e, t, T, sortie):
    """Secteurs d'une classique féminine : ceux de sa fiche ; sinon ceux d'une autre édition et de la course des hommes, sur les mêmes routes, retrouvés sur son tracé. → [(début, longueur, revêtement)]"""
    out, c, an = [], e['course'], e['an']
    def ajoute(src, S):
        for q in sorted({x[2] for x in S}):
            for a, b in transferer(src, [x[:2] for x in S if x[2] == q], t):
                if not any(min(a + b, x[0] + x[1]) - max(a, x[0]) > .3 * min(b, x[1]) for x in out): out.append((a, b, q))
    dur = lambda x: 'cobbles_hard' if (x['etoiles'] or 0) >= 4 else 'cobbles'
    if c in ('prf', 'rvvf') and not e['secteurs']:
        ref = next(x for x in json.load(open(T['dos'] + '/etapes.json')) if nom(x) == f'{c}-2025'); ajoute(T[f'{c}-2025'], [(x['km'] * T[f'{c}-2025']['km'] / ref['km'], x['long'] / 1000, dur(x)) for x in ref['secteurs']])
    if not e['secteurs'] and c in ('prf', 'rvvf', 'stradef', 'gwf'):
        h = du_site(sortie, f'{c[:-1]}-{an}'); ajoute(dict(pts=decode(h['pts'])), [(a, b - a, q) for a, b, q in h['secteurs']])
    import femmes as F
    out += [(a, b, 'gravel_hard') for a, b in F.TERRE.get(nom(e), [])]
    return sorted(out)


def main(dos, sortie, femmes=False):
    global COURSES, AUTRE_NOM, calendrier
    if femmes:
        import femmes as F
        COURSES, AUTRE_NOM, calendrier = F.COURSES, F.AUTRE_NOM, F.calendrier
    ids = {c[0] for c in COURSES}
    E = json.load(open(dos + '/etapes.json')); T = {}
    for e in E:
        f = f'{dos}/traces/{nom(e)}.json'
        if e['gpx'] and os.path.exists(f): T[nom(e)] = json.load(open(f))
    os.makedirs(sortie, exist_ok=True)
    for f in os.listdir(sortie):
        if f.endswith('.js') and f.split('-')[0] in ids: os.remove(f'{sortie}/{f}')
    par, poids, T['dos'] = {}, 0, dos
    for e in E:
        k, t = nom(e), T.get(nom(e)); L = par.setdefault((e['course'], e['an']), [])
        villes = VILLES_AN.get((e['course'], e['an'])) or e['villes'] or VILLES.get(e['course'], '')
        villes = re.sub(r'\bITT\b|\bTTT\b', '', villes).strip()
        villes = ' – '.join(EN_FRANCAIS.get(v, v) for v in villes.split(' – '))
        ligne = dict(n=e['n'], d=e['date'], v=villes, km=round(t['km'] if t else e['km'], 1))
        if e['clm']: ligne['c'] = e['clm']
        L.append(ligne)
        fm = f'{dos}/meteo/{k}.json'
        if not t: continue
        km, up = t['km'], t['dplus']; ratio = km / e['km']
        ligne['up'] = up
        if not e['clm']: ligne['t'] = e['type'] or ('montagne' if up / km > 20 else 'vallonne' if up / km > 10 else 'plat')
        P = np.array(t['pts']); D = cumul(P) / 1000; z = P[:, 2]
        g = np.interp(np.linspace(0, D[-1], 48), D, z)
        ligne['p'] = ''.join(chr(48 + int(round(x))) for x in (g - g.min()) / max(g.max() - g.min(), 150) * 62).replace('\\', ']')
        if ratio > 1.09: ligne['r'] = e['km']                       # étape raccourcie le jour même : le tracé est celui qui était prévu
        o = dict(id=k, pts=encode(t['pts']))
        # côtes et sprints officiels, recalés sur le tracé ; sans tableau officiel, le jeu classe lui-même les côtes
        cotes = []
        if .92 < ratio < 1.09:
            for c in e['cotes']:
                if not c['cat']: continue
                s, l = c['km'] * ratio, c['long'] / 1000
                i = np.flatnonzero(np.abs(D - s) <= min(1.5, max(.4, l * .4)))
                if not len(i): continue
                s = float(D[i[z[i].argmax()]]); cotes.append([c['nom'], round(max(0, s - l), 2), round(s, 2), c['cat']])
            if cotes: o['cotes'] = cotes
            if e['sprints']: o['sprints'] = [round(s * ratio, 2) for s in e['sprints']]
        S = []
        if e['course'] == 'strade': S = [(a, b, 'gravel_hard') for a, b in (STRADE if e['an'] == 2025 else transferer(T['strade-2025'], STRADE, t))]
        elif k == 'pr-2026':
            ref = next(x for x in E if nom(x) == 'pr-2025')['secteurs']; dur = [x for x in ref if (x['etoiles'] or 0) >= 4]
            for l, q in ((dur, 'cobbles_hard'), ([x for x in ref if x not in dur], 'cobbles')): S += [(a, b, q) for a, b in transferer(T['pr-2025'], [(x['km'], x['long'] / 1000) for x in l], t)]
        else: S = [(x['km'] * ratio, x['long'] / 1000, 'cobbles_hard' if (x['etoiles'] or 0) >= 4 else 'gravel_hard' if 'Plug' in x['nom'] or e['course'] == 'gw' else 'cobbles') for x in e['secteurs']]
        if femmes and not S: S = secteurs_femmes(e, t, T, sortie)
        if k in CRUPELANDT: S = sorted(S)[:-1] + [(*CRUPELANDT[k], 'cobbles')]
        if S: o['secteurs'] = [[round(a, 2), round(min(km, a + b), 2), q] for a, b, q in sorted(S)]; ligne['s'] = len(S)
        if os.path.exists(fm):
            w = json.load(open(fm)); o['wx'] = w
            h = max(1, min(w['n'], round(km / 40) + 1)); A = lambda c: np.array(w[c])[:, :h]
            ligne['w'] = [round(float(A('T').min())), round(float(A('T').max())), round(float(A('rain').mean(0).sum()), 1), round(float(A('ws').mean()) * 3.6)]
        else: print('météo manquante', k)
        x = json.dumps(o, ensure_ascii=False, separators=(',', ':')); poids += len(x)
        open(f'{sortie}/{k}.js', 'w').write(f'(PYR.wtData = PYR.wtData || {{}})["{k}"] = {x};\n')
    S = {}
    for an in (2025, 2026):
        C = calendrier(dos, an); assert femmes or len(C) == 36, (an, len(C))
        S[an] = []
        for c in COURSES:
            if femmes and (c[0] not in C or (c[0], an) in F.ANNULEES): continue
            a, b, g = C[c[0]]
            S[an].append(dict(id=c[0], nom=AUTRE_NOM.get((c[0], an), c[1]), pays=c[2], de=a, a=b, gagne=g, etapes=par.get((c[0], an), [])))
        S[an].sort(key=lambda x: (x['de'], x['a']))
    if femmes:
        for v in S.values():
            for r in v: r['f'] = 1
        x = json.dumps(S, ensure_ascii=False, separators=(',', ':')).replace('}]},{"id"', '}]},\n{"id"').replace('"f":1},{"id"', '"f":1},\n{"id"')
        open(sortie + '/femmes.js', 'w').write('/* Épreuves du World Tour féminin 2025 et 2026 : fichier fabriqué par PaceYourRide/tools/world-tour. Mêmes sources que index.js. */\n((globalThis.PYR = globalThis.PYR || {}).wtIndex = PYR.wtIndex || { saisons: {} }).femmes = ' + x + ';\n')
        print('femmes', len(x) // 1024, 'Ko ; étapes', poids // 1024, 'Ko ;', sum('p' in e for v in S.values() for r in v for e in r['etapes']), 'jouables'); return
    x = json.dumps(dict(saisons=S), ensure_ascii=False, separators=(',', ':'))
    open(sortie + '/index.js', 'w').write('/* Épreuves World Tour 2025 et 2026 : fichier fabriqué par PaceYourRide/tools/world-tour. Calendrier : Wikipédia ; fiches : cyclingstage.com ;\n * relief : Terrain Tiles ; météo : Open-Meteo (CC BY 4.0). */\n(globalThis.PYR = globalThis.PYR || {}).wtIndex = ' + x.replace('}]},{"id"', '}]},\n{"id"') + ';\n')
    print('index', len(x) // 1024, 'Ko ; étapes', poids // 1024, 'Ko ;', sum(1 for v in S.values() for r in v for e in r['etapes'] if 'p' in e), 'jouables ;', sum(1 for v in S.values() for r in v if not any('p' in e for e in r['etapes'])), 'épreuves sans tracé')
    for k in ('strade-2026', 'pr-2026'): print(k, open(f'{sortie}/{k}.js').read().count('"cobbles') + open(f'{sortie}/{k}.js').read().count('"gravel'), 'secteurs')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
