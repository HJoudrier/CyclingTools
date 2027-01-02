# author : Hugo Joudrier-Faure
"""Épreuves du World Tour féminin 2025 et 2026 : lit les fiches et les tracés, et en tire etapes.json comme recolter.py et lire.py pour les hommes.
Usage : python3 -I femmes.py DOSSIER              → pages/, gpx/, etapes.json, wiki2025.html, wiki2026.html (DOSSIER : à part de celui des hommes)
        puis altitudes.py et meteo.py DOSSIER, et  python3 femmes.py DOSSIER SORTIE  → SORTIE/femmes.js et un fichier par étape (ceux des hommes ne bougent pas)
L'identifiant d'une épreuve est celui de l'épreuve des hommes suivi de « f » (tdff : Tour de France Femmes) : ses anecdotes ne se mélangent pas aux siennes."""
import html, json, os, re, sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))          # python -I n'ajoute pas ce dossier
from recolter import CDN, SITE, lire as page_web
from lire import MOIS, nombre, tableau, texte

# identifiant, nom affiché, pays, début de l'intitulé dans le calendrier de Wikipédia
COURSES = [
    ('tduf', 'Tour Down Under féminin', 'Australie', "Women's Tour Down"), ('cadelf', 'Cadel Evans Great Ocean Road Race féminine', 'Australie', 'Cadel'), ('uaef', 'Tour des Émirats arabes unis féminin', 'Émirats arabes unis', 'UAE'),
    ('omloopf', 'Circuit Het Nieuwsblad féminin', 'Belgique', 'Omloop'), ('stradef', 'Strade Bianche Donne', 'Italie', 'Strade'), ('bindaf', 'Trofeo Alfredo Binda', 'Italie', 'Trofeo'), ('msrf', 'Milan – San Remo Donne', 'Italie', 'Milan'),
    ('brugesf', 'Bruges – La Panne féminin', 'Belgique', ('Classic Brugge', 'Tour of Bruges')), ('gwf', 'Gand – Wevelgem féminin', 'Belgique', 'Gent'), ('ddvf', 'À travers la Flandre féminin', 'Belgique', 'Dwars'), ('rvvf', 'Tour des Flandres féminin', 'Belgique', 'Tour of Fland'),
    ('prf', 'Paris – Roubaix Femmes', 'France', 'Paris–Roubaix'), ('amstelf', 'Amstel Gold Race féminine', 'Pays-Bas', 'Amstel'), ('fwf', 'Flèche wallonne Femmes', 'Belgique', 'La Fl'), ('lblf', 'Liège – Bastogne – Liège Femmes', 'Belgique', 'Liège'),
    ('vueltaf', 'Vuelta Femenina', 'Espagne', 'La Vuelta'), ('itzf', 'Tour du Pays basque féminin', 'Espagne', 'Itzulia'), ('burgosf', 'Tour de Burgos féminin', 'Espagne', 'Vuelta a Burgos'), ('girof', "Giro d'Italia Women", 'Italie', 'Giro'),
    ('britf', 'Tour de Grande-Bretagne féminin', 'Royaume-Uni', 'Tour of Brit'), ('suissef', 'Tour de Suisse féminin', 'Suisse', 'Tour de Sui'), ('copenhaguef', 'Copenhagen Sprint féminin', 'Danemark', 'Copenhagen'),
    ('tdff', 'Tour de France Femmes', 'France', 'Tour de France'), ('romf', 'Tour de Romandie féminin', 'Suisse', 'Tour de Rom'), ('plouayf', 'Classic Lorient Agglomération', 'France', 'Classic Lorient'), ('simacf', 'Simac Ladies Tour', 'Pays-Bas', 'Simac'),
    ('chongmingf', 'Tour de Chongming', 'Chine', 'Tour of Chong'), ('guangxif', 'Tour du Guangxi féminin', 'Chine', 'Tour of Gu'),
]
AUTRE_NOM = {('gwf', 2026): 'In Flanders Fields féminin (Gand – Wevelgem)', ('brugesf', 2026): 'Tour de Bruges féminin'}
NOMBRE = {2025: 27, 2026: 27}                                            # épreuves au calendrier
ANNULEES = {('romf', 2026), ('guangxif', 2026)}                          # annulées : au calendrier de Wikipédia, pas dans le jeu

# classiques : (course, année) → page de la fiche, tracé, départ – arrivée
JOUR = {
    ('stradef', 2025): ('strade-bianche-donne-2025/route-sb-2025-women', 'strade-bianche/2025/route-women.gpx', 'Sienne – Sienne'), ('stradef', 2026): ('strade-bianche-donne-2026/route-sb-2026-women', 'strade-bianche/2026/route-women.gpx', 'Sienne – Sienne'),
    ('gwf', 2025): ('gent-wevelgem-2025-women/route-gw-women-2025', 'gent-wevelgem/2025/route-women.gpx', 'Ypres – Wevelgem'),
    ('rvvf', 2025): ('tour-of-flanders-2025-women/route-women-tof-2025', 'tour-of-flanders/2025/route-women.gpx', 'Audenarde – Audenarde'), ('rvvf', 2026): ('tour-of-flanders-2026-women/route-women-tof-2026', 'tour-of-flanders/2026/route-women.gpx', 'Audenarde – Audenarde'),
    ('prf', 2025): ('paris-roubaix-femmes-2025/route-pr-2025-women', 'paris-roubaix/2025/route-women.gpx', 'Denain – Roubaix'), ('prf', 2026): ('paris-roubaix-femmes-2026/route-pr-2026-women', 'paris-roubaix/2026/route-women.gpx', 'Denain – Roubaix'),
    ('amstelf', 2025): ('amstel-gold-race-women-2025', 'amstel-gold-race/2025/route-women.gpx', 'Maastricht – Berg en Terblijt'), ('amstelf', 2026): ('amstel-gold-race-2026-women/route-agr-2026-women', 'amstel-gold-race/2026/route-women.gpx', 'Maastricht – Berg en Terblijt'),
    ('fwf', 2025): ('la-fleche-wallonne-femmes-2025/route-women-lfw-2025', 'la-fleche-wallonne/2025/route-women.gpx', 'Huy – Huy'), ('fwf', 2026): ('la-fleche-wallonne-femmes-2026/route-women-lfw-2026', 'la-fleche-wallonne/2026/route-women.gpx', 'Huy – Huy'),
    ('lblf', 2025): ('liege-bastogne-liege-femmes-2025/route-women-lbl-2025', 'liege-bastogne-liege/2025/route-women.gpx', 'Bastogne – Liège'), ('lblf', 2026): ('liege-bastogne-liege-femmes-2026/route-women-lbl-2026', 'liege-bastogne-liege/2026/route-women.gpx', 'Bastogne – Liège'),
}
# courses par étapes : (course, année) → page d'une étape, tracé, nombre d'étapes, contre-la-montre {étape: genre}
TOURS = {
    ('tdff', 2025): ('tour-de-france-femmes-2025/stage-{}-tdf-2025-women', 'tour-de-france-femmes/2025/stage-{}-route.gpx', 9, {}), ('tdff', 2026): ('tour-de-france-femmes-2026/stage-{}-tdf-2026-women', 'tour-de-france-femmes/2026/stage-{}-route.gpx', 9, {4: 'ind'}),
    ('girof', 2025): (None, 'giro-women/2025/stage-{}-route.gpx', 8, {1: 'ind'}), ('girof', 2026): ('giro-women-2026/stage-{}-route-ita-2026', 'giro-women/2026/stage-{}-route.gpx', 9, {4: 'ind'}),
    ('vueltaf', 2025): ('vuelta-femenina-2025/stage-{}-route-spain-2025-women', 'vuelta-femenina/2025/stage-{}-route.gpx', 7, {1: 'eq'}), ('vueltaf', 2026): ('vuelta-femenina-2026/stage-{}-route-spain-2026-women', None, 7, {}),
}
# secteurs de terre que la course des hommes n'emprunte pas en entier, ou pas du tout : (km de départ, longueur en km), d'après la fiche
TERRE = {'stradef-2025': [(60.4, 9.4)], 'stradef-2026': [(10.2, 2.4), (55.3, 9.4)]}
# Giro 2025 : pas de fiche par étape ; villes de Wikipédia, distances des tracés (Wikipédia en donne d'autres, jusqu'à 13 km d'écart)
GIRO25 = ['Bergame – Bergame', 'Clusone – Aprica', "Vezza d'Oglio – Trente", 'Castello Tesino – Pianezze', 'Mirano – Monselice', 'Bellaria-Igea Marina – Terre Roveresche', 'Fermignano – Monte Nerone', 'Forlì – Imola']
GIRO25_KM = [14.2, 92.2, 122.3, 144.2, 121, 144.7, 149.3, 134.1]


def calendrier(dos, an):
    """{identifiant: (début, fin, gagnante)} d'après Wikipédia."""
    out = {}
    t = re.sub(r'(?s)<(style|sup).*?</\1>', '', re.search(r'(?s)<table class="wikitable.*?</table>', open(f'{dos}/wiki{an}.html', errors='replace').read())[0])
    for tr in re.findall(r'(?s)<tr.*?</tr>', t):
        r = [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', c))).strip() for c in re.findall(r'(?s)<t[dh][^>]*>(.*?)</t[dh]>', tr)]
        if len(r) < 3 or r[0] == 'Race': continue
        c = next((c for c in COURSES if r[0].startswith(c[3])), None); assert c, r
        J = re.findall(r'(\d+)(?:\s*–\s*(\d+))?(?:\s+([A-Z]\w+))?', r[1]); m2 = J[-1][2]; m1 = J[0][2] or m2
        d = lambda j, m: f'{an}-{MOIS.index(m) + 1:02d}-{int(j):02d}'
        out[c[0]] = (d(J[0][0], m1), d(J[-1][1] or J[-1][0], m2), re.sub(r'\s*\(.*', '', r[2]))
    assert len(out) == NOMBRE[an], (an, len(out))
    return out


def recolter(dos):
    for x in ('pages', 'gpx'): os.makedirs(f'{dos}/{x}', exist_ok=True)
    nom = lambda u: re.sub(r'[^A-Za-z0-9_]+', '_', u).strip('_')
    page = lambda u: page_web(f'{SITE}/{u}/', f'{dos}/pages/{nom(u)}.html')
    for an in (2025, 2026): page_web(f"https://en.wikipedia.org/wiki/{an}_UCI_Women%27s_World_Tour", f'{dos}/wiki{an}.html')
    L = []
    for (c, an), (u, g, v) in JOUR.items(): L.append(dict(course=c, an=an, n=None, u=u, g=g, villes=v, clm=''))
    for (c, an), (u, g, n, clm) in TOURS.items():
        for i in range(1, n + 1): L.append(dict(course=c, an=an, n=i, u=u and u.format(i), g=g and g.format(i), villes=GIRO25[i - 1] if not u else '', clm=clm.get(i, '')))
    CAL = {an: calendrier(dos, an) for an in (2025, 2026)}

    def une(x):
        s = page(x['u']) if x['u'] else ''; t = texte(s) if s else ''; deb = CAL[x['an']][x['course']][0]
        fic = nom(x['g'][:-4]) + '.gpx' if x['g'] else None
        if fic: page_web(CDN + x['g'], f'{dos}/gpx/{fic}')
        ok = fic and os.path.getsize(f'{dos}/gpx/{fic}') > 500
        m = re.search(r'length=([\d.]+)', s); km = float(m[1]) if m else None
        d = re.search(r'(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,? (\d{1,2}) (%s)' % '|'.join(MOIS), t[:900]); date = deb
        if x['n'] is not None:
            import datetime
            date = str(datetime.date.fromisoformat(deb) + datetime.timedelta(days=x['n'] - 1))
        if d and f"{x['an']}-{MOIS.index(d[2]) + 1:02d}-{int(d[1]):02d}" != date: print('date :', x['course'], x['an'], x['n'], date, d[0])
        villes = x['villes']
        if not villes:
            v = re.search(r'stage \d+[^:]{0,14}: (.*?)(?= (?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b)', t[:400], re.I); villes = re.sub(r'\s+[-–—]\s+', ' – ', v[1]).strip() if v else ''
        if not km:
            m = re.search(r'(\d{2,3}(?:[.,]\d+)?)[- ]?(?:km\b|kilomet)', t[:4500]); km = nombre(m[1]) if m else None
        if x['u'] is None: km = GIRO25_KM[x['n'] - 1]
        e = dict(course=x['course'], an=x['an'], n=x['n'], date=date, villes=villes, km=km, gpx=[fic] if ok else [], page=x['u'], clm=x['clm'], cotes=[], sprints=[], secteurs=[], depart=None, type='')
        for h in sorted(set(re.findall(r'["\']([^"\']*/images/[^"\']*women\.htm)["\'?]', s))):
            a = re.sub(r'^https?://[^/]+/', '', h).strip('/'); f = f'{dos}/pages/{nom(a)}.html'
            page_web((CDN + a.split('images/')[-1]), f) if h.startswith('http') else page_web(f'{SITE}/{a}', f)
            q = tableau(f, km)
            for k in ('cotes', 'sprints', 'secteurs'): e[k] = e[k] or q[k]
            e['depart'] = e['depart'] or q['depart']
        return e

    with ThreadPoolExecutor(4) as ex: E = list(ex.map(une, L))
    E.sort(key=lambda e: (e['date'], e['course']))
    json.dump(E, open(dos + '/etapes.json', 'w'), ensure_ascii=False, indent=0)
    for e in E: print(e['course'], e['an'], e['n'], e['date'], e['villes'], e['km'], e['clm'], e['gpx'][:1], len(e['cotes']), len(e['secteurs']), e['depart'])


def ecrire(dos, sortie):
    import ecrire as E
    E.main(dos, sortie, femmes=True)


if __name__ == '__main__':
    recolter(sys.argv[1]) if len(sys.argv) < 3 else ecrire(*sys.argv[1:3])
