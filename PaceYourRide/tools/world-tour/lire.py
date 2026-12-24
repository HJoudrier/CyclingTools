# author : Hugo Joudrier-Faure
"""Épreuves World Tour, 1re partie : lit les fiches d'étape (pages et tracés déjà téléchargés dans un dossier de travail, voir README.md)
et en tire etapes.json : date, départ réel, villes, distance annoncée, côtes, sprints, secteurs pavés ou de terre, fichier de tracé.
Usage : python3 -I lire.py DOSSIER   (contient pages/, gpx/, st.json, htm.json)"""
import html, json, os, re, sys

MOIS = 'January February March April May June July August September October November December'.split()


# tracés absents de la fiche, ou mal liés par elle ; (course, année, étape) → fichier
CORR = {('tdf', 2025, 4): ['tour_de_france_2025_stage_4_route.gpx'], ('ta', 2025, 1): ['tirreno_adriatico_2025_stage_1_route.gpx'],
        ('cat', 2025, 7): ['volta_a_catalunya_2025_stage_7_route.gpx'], ('itz', 2025, 1): ['tour_of_the_basque_country_2025_stage_1_route.gpx'],
        ('tdu', 2026, 2): ['tour_down_under_2026_stage_2_route.kml'],
        ('uae', 2025, 2): ['uae_tour_2026_stage_2_route.gpx'],            # « exactement le même circuit » d'après la fiche 2026
        ('quebec', 2025, None): ['gp_quebec_2025_route.gpx'], ('montreal', 2025, None): ['gp_montreal_2025_route.gpx'],
        ('montreal', 2026, None): ['montreal_2026.gpx']}                  # 16 fois le dernier tour des Mondiaux 2026, « exactement le même parcours »
CORR.update({('tdu', 2025, i): [f'tour_down_under_2025_stage_{i}_route.kml'] for i in range(1, 7)})


def texte(s):
    s = re.sub(r'(?s)<(script|style|nav|header|footer).*?</\1>', '', s)
    s = s[max(0, s.find('<h1')):]
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


def lignes(f):
    s = re.sub(r'(?s)<(script|style).*?</\1>', '', open(f, errors='replace').read())
    out = []
    for tr in re.findall(r'(?s)<tr.*?</tr>', s):
        c = [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', x))).strip() for x in re.findall(r'(?s)<t[dh][^>]*>(.*?)</t[dh]>', tr)]
        if any(c):
            out.append(c)
    return out


def nombre(x):
    m = re.search(r'-?\d+(?:[.,]\d+)?', x or '')
    return float(m[0].replace(',', '.')) if m else None


def longueur(x):
    """« 2.3km », « 2,200m », « 1300m » → mètres."""
    x = (x or '').replace(' ', '')
    m = re.match(r'([\d.,]+)(km|m)?', x)
    if not m:
        return None
    if m[2] == 'm':
        return float(re.sub(r'[.,](?=\d{3})', '', m[1]).replace(',', '.'))
    v = float(m[1].replace(',', '.'))
    return v * 1000 if v < 60 else v


def colonnes(tete):
    k = {}
    for i, c in enumerate(tete):
        c = c.lower()
        if c.startswith(('done', 'gedaan', 'after')): k.setdefault('fait', i)
        elif c.startswith(('to go', 'te gaan')): k.setdefault('reste', i)
        elif c.startswith('length'): k['long'] = i
        elif c.startswith(('av', 'gem', 'a.')): k['pente'] = i
        elif c.startswith('cat'): k['cat'] = i
        elif c.startswith('star'): k['etoiles'] = i
        elif 'km/' in c: k.setdefault('heures', []).append(i)
    return k


def tableau(f, km):
    """Côtes, sprints, secteurs et heure de départ réel d'un tableau de la fiche."""
    L, out = lignes(f), dict(cotes=[], sprints=[], secteurs=[], depart=None, sources=[])
    if not L:
        return out
    tete = next((r for r in L[:3] if any(re.search(r'length|km/|done|after', c, re.I) for c in r)), None)
    if not tete:
        return out
    K, genre = colonnes(tete), os.path.basename(f)
    for r in L:
        if r is tete:
            continue
        r = r + [''] * (len(tete) - len(r))
        noms = [c for c in r[:2] if re.search('[a-zA-Z]{3}', c)]
        nom = noms[-1] if noms else ''
        bas = (r[0] + ' ' + r[1]).lower()
        fait = None
        if 'fait' in K:
            x = r[K['fait']]
            fait = km if 'finish' in x.lower() else nombre(x)
        if fait is None and 'reste' in K and nombre(r[K['reste']]) is not None and km:
            fait = km - nombre(r[K['reste']])
        if 'heures' in K:
            h = next((re.search(r'(\d{1,2})[:.](\d\d)', r[i]) for i in K['heures'] if re.search(r'\d{1,2}[:.]\d\d', r[i])), None)
            if h and ('start' in bas) and 'neutral' not in bas and not out['depart']:
                out['depart'] = f'{int(h[1]):02d}:{h[2]}'
            if 'intermediate sprint' in bas and fait:
                out['sprints'].append(round(fait, 1))
            continue
        if fait is None or not nom:
            continue
        lg = longueur(r[K['long']]) if 'long' in K else None
        pente = nombre(r[K['pente']]) if 'pente' in K else None
        pave = 'cobble' in genre and 'hills' not in genre or bas.startswith(('pav', 'cobbles', 'plugstreet')) or '(cobble' in bas or 'plugstreet' in bas
        nom = re.sub(r'\s*\((semi-)?cobble[sd]\)|^(pavé|cobbles|hill|helling|climb|plugstreet)\s*\d*:\s*', '', nom).strip()
        if lg and pave:
            out['secteurs'].append(dict(nom=nom, km=round(fait, 1), long=round(lg), etoiles=nombre(r[K['etoiles']]) if 'etoiles' in K else None))
        if lg and pente and not bas.startswith(('pav', 'cobbles', 'plugstreet')):
            cat = (r[K['cat']] if 'cat' in K else '').upper()
            m = re.search(r'HC|ESP|GPM|CIMA|[1-4]', cat)
            out['cotes'].append(dict(nom=nom, km=round(fait, 1), long=round(lg), pente=pente, cat=('HC' if m[0] in ('HC', 'ESP', 'CIMA') else m[0]) if m else ''))
    return out


def resume(dos, u):
    """Tableau des étapes de la page d'une course : {numéro: (date « j-m », villes, km, type)}."""
    f, out = f"{dos}/pages/{nom_page(u)}.html", {}
    if not os.path.exists(f):
        return out
    L = [r for r in lignes(f) if len(r) > 4]
    tete = next((r for r in L if 'type' in [c.lower() for c in r]), None)
    if not tete:
        return out
    k = {c.lower(): i for i, c in enumerate(tete)}
    for r in L:
        if r is tete or len(r) < len(tete) - 1 or not re.match(r'\d+$|P$|0$', r[0]):
            continue
        g = lambda c: r[k[c]].strip() if c in k and k[c] < len(r) else ''
        out[int(r[0]) if r[0].isdigit() else 0] = dict(date=g('date') or r[1], villes=r[2], km=nombre(g('km')), type=g('type').lower())
    return out


nom_page = lambda u: re.sub(r'[^A-Za-z0-9_]+', '_', u).strip('_')
def jour(x):
    m = re.match(r'(\d+)[- ](\w+)', x)
    return [int(m[1]), int(m[2]) if m[2].isdigit() else next((i + 1 for i, q in enumerate(MOIS) if q.startswith(m[2][:3])), 0)] if m else []


TYPES = (('ttt', 'eq'), ('itt', 'ind'), ('tt', 'ind'), ('mount', 'montagne'), ('hill', 'vallonne'), ('flat', 'plat'))


def main(dos):
    R, H = json.load(open(dos + '/st.json')), json.load(open(dos + '/htm.json'))
    par = {}
    for f, us in H.items():
        for u in us:
            par.setdefault(u, []).append(f)
    page = lambda u: f'{dos}/pages/{nom_page(u)}.html'
    IDX, RES = json.load(open(dos + '/idx.json')), {}
    for c, o in IDX.items():
        RES[c] = {}
        for v in (o['u'], re.sub(r'-route/$', '/', o['u']), re.sub(r'-(\d{4})/$', r'-\1-route/', o['u'])):
            for n, x in resume(dos, v).items():
                RES[c].setdefault(n, {}).update({a: b for a, b in x.items() if b})
    out = []
    for cle, u, _, liens in R:
        n = re.search(r'/stage-(\d+)', u)
        pro = '/prologue' in u
        if not (n or pro or re.search(r'/route-', u)):
            continue
        course, an = cle[:-4], int(cle[-4:])
        t = texte(open(page(u), errors='replace').read())
        titre = t[:400]
        d = re.search(r'(\d{1,2}) (%s)' % '|'.join(MOIS), t)
        villes = re.search(r'(?:stage \d+|prologue)[^:]{0,14}: (.*?)(?= (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b| \d{1,2} (?:%s))' % '|'.join(MOIS), titre, re.I)
        villes = re.sub(r'\s+[-–—]\s+', ' – ', villes[1]).strip() if villes else ''
        corps = t[:4500]
        carte = re.search(r'length=([\d.]+)', open(page(u), errors='replace').read())
        km = float(carte[1]) if carte else None
        if not km:
            m = re.search(r'(\d{1,3}(?:\.\d+)?)[- ]?(?:km\b|kilomet)', corps)
            km = float(m[1]) if m else None
        gpx = [x for x in liens if x.endswith('.gpx') and not re.search('women|femmes|femenina', x)]
        fic = [f"{re.sub(r'[^A-Za-z0-9_]+', '_', x.split('images/')[-1][:-4])}.gpx" for x in gpx]
        fic = CORR.get((course, an, 0 if pro else int(n[1]) if n else None), fic)
        fic = [f for f in fic if os.path.exists(f'{dos}/gpx/{f}') and os.path.getsize(f'{dos}/gpx/{f}') > 500]
        e = dict(course=course, an=an, n=0 if pro else int(n[1]) if n else None, date=f'{an}-{MOIS.index(d[2]) + 1:02d}-{int(d[1]):02d}', villes=villes, km=km,
                 gpx=fic, page=u, clm='ind' if pro else '',
                 cotes=[], sprints=[], secteurs=[], depart=None)
        j = [int(q) for q in (d[1], MOIS.index(d[2]) + 1)]              # la ligne du tableau se retrouve par sa date : un prologue décale les numéros
        x = next((x for x in RES.get(cle, {}).values() if jour(x.get('date', '')) == j), {}) if e['n'] is not None else {}
        ty = next((b for a, b in TYPES if a in x.get('type', '')), '')
        if ty in ('eq', 'ind'): e['clm'], ty = ty, ''
        e['type'], e['km'] = ty, x.get('km') or km
        if e['n'] is not None and not x and (km or 99) < 60 and re.search(r'time trial|\bITT\b', titre, re.I): e['clm'] = 'ind'
        for f in sorted(par.get(cle + '|' + u, [])):
            x = tableau(page(f), km)
            for c in ('cotes', 'sprints', 'secteurs'):
                e[c] = e[c] or x[c]
            e['depart'] = e['depart'] or x['depart']
        out.append(e)
    for n, x in RES['renewi2026'].items():                      # pas de fiche par étape, mais les tracés et le tableau existent
        j, m = x['date'].split('-')[:2]
        out.append(dict(course='renewi', an=2026, n=n, date=f'2026-{int(m):02d}-{int(j):02d}', villes=re.sub(r'\s+[-–]\s+', ' – ', x['villes']), km=x['km'], gpx=[f'renewi_tour_2026_stage_{n}_route.gpx'],
                        page='/renewi-tour-2026/', clm='', cotes=[], sprints=[], secteurs=[], depart=None, type=dict(flat='plat', hills='vallonne').get(x['type'], '')))
    out = [e for e in out if not (e['course'] == 'renewi' and e['n'] is None)]
    out.sort(key=lambda e: (e['an'], e['date'], e['course']))
    json.dump(out, open(dos + '/etapes.json', 'w'), ensure_ascii=False, indent=0)
    print(len(out), 'étapes ;', sum(1 for e in out if e['gpx']), 'avec tracé ;', sum(1 for e in out if e['depart']), 'avec heure ;', sum(1 for e in out if e['cotes']), 'avec côtes ;', sum(1 for e in out if e['secteurs']), 'avec secteurs')
    return out


if __name__ == '__main__':
    main(sys.argv[1])
