# author : Hugo Joudrier-Faure
"""Épreuves World Tour, préparation : lit les fiches des courses et leurs tracés dans un dossier de travail, hors du dépôt.
Usage : python3 -I recolter.py DOSSIER   → pages/, gpx/, st.json, htm.json, idx.json, wiki2025.html, wiki2026.html
Demandes espacées, quatre à la fois au plus ; ce qui est déjà lu n'est pas redemandé."""
import json, math, os, re, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

SITE, CDN = 'https://www.cyclingstage.com', 'https://cdn.cyclingstage.com/images/'
UA = {'User-Agent': 'Mozilla/5.0 (compatible; route-import/1.0)'}
COURSES = dict(tdu='tour-down-under', uae='uae-tour', omloop='omloop-het-nieuwsblad', strade='strade-bianche', pn='paris-nice', ta='tirreno-adriatico', msr='milan-san-remo', cat='volta-a-catalunya', e3='e3-saxo-classic',
               ddv='dwars-door-vlaanderen', rvv='tour-of-flanders', itz='tour-of-the-basque-country', pr='paris-roubaix', amstel='amstel-gold-race', fw='la-fleche-wallonne', lbl='liege-bastogne-liege', rom='tour-de-romandie',
               suisse='tour-de-suisse', css='clasica-de-san-sebastian', renewi='renewi-tour', quebec='gp-quebec', montreal='gp-montreal', lomb='tour-of-lombardy')
PAGES = {(k, y): f'/{v}-{y}/' for k, v in COURSES.items() for y in (2025, 2026)}
PAGES.update({(k, y): f'/{v}-{y}-route/' for k, v in (('giro', 'giro'), ('tdf', 'tour-de-france'), ('vuelta', 'vuelta')) for y in (2025, 2026)})
PAGES.update({('gw', 2025): '/gent-wevelgem-2025/', ('gw', 2026): '/in-flanders-fields-2026/', ('dauph', 2025): '/criterium-du-dauphine-2025/', ('dauph', 2026): '/tour-auvergne-rhone-alpes-2026/'})
# tracés que les fiches ne lient pas, ou lient mal : nom dans gpx/ → adresse
EN_PLUS = {f'tour_down_under_2025_stage_{i}_route.kml': f'tour-down-under/2025/stage-{i}-route.kml' for i in range(1, 7)}
EN_PLUS.update({f'renewi_tour_2026_stage_{i}_route.gpx': f'renewi-tour/2026/stage-{i}-route.gpx' for i in range(1, 6)})
EN_PLUS.update({'tour_down_under_2026_stage_2_route.kml': 'tour-down-under/2026/stage-2-route.kml', 'tour_de_france_2025_stage_4_route.gpx': 'tour-de-france/2025/stage-4-route.gpx',
                'volta_a_catalunya_2025_stage_7_route.gpx': 'volta-a-catalunya/2025/stage-7-route.gpx', 'tirreno_adriatico_2025_stage_1_route.gpx': 'tirreno-adriatico/2025/stage-1-route.gpx',
                'tour_of_the_basque_country_2025_stage_1_route.gpx': 'tour-of-the-basque-country/2025/stage-1-route.gpx', 'gp_quebec_2025_route.gpx': 'grand-prix-cycliste-de-quebec/2025/route.gpx',
                'gp_montreal_2025_route.gpx': 'grand-prix-cycliste-de-montreal/2025/route.gpx', 'wc26.gpx': 'world-championships/2026/route.gpx'})


def lire(url, f):
    if os.path.exists(f): return open(f, errors='replace').read()
    d = b''
    for k in range(3):
        try: d = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read(); break
        except urllib.error.HTTPError as e:
            if e.code in (404, 410): break
        except OSError: pass
        time.sleep(2 + 4 * k)
    open(f, 'wb').write(d); time.sleep(.25)
    return d.decode('utf8', 'replace')


def montreal(dos):
    """Grand Prix de Montréal 2026 : seize fois le dernier tour des Mondiaux, courus deux semaines plus tard sur le même circuit de 13,4 km."""
    P = [(float(a), float(b)) for a, b in re.findall(r'<trkpt[^>]*?lat="([-\d.]+)"[^>]*?lon="([-\d.]+)"', open(dos + '/gpx/wc26.gpx').read())]
    d = [0]
    for a, b in zip(P, P[1:]): d.append(d[-1] + 6371000 * math.hypot(math.radians(b[0] - a[0]), math.radians(b[1] - a[1]) * math.cos(math.radians(a[0]))))
    T = P[min(range(len(P)), key=lambda i: abs(d[-1] - d[i] - 13431)):]
    T = T + 15 * T[1:]
    open(dos + '/gpx/montreal_2026.gpx', 'w').write('<gpx><trk><trkseg>' + ''.join(f'<trkpt lat="{a}" lon="{b}"></trkpt>\n' for a, b in T) + '</trkseg></trk></gpx>')


def main(dos):
    for x in ('pages', 'gpx'): os.makedirs(f'{dos}/{x}', exist_ok=True)
    page = lambda u: lire(SITE + u, f"{dos}/pages/{re.sub(r'[^A-Za-z0-9_]+', '_', u).strip('_')}.html")
    adresse = lambda x: '/' + re.sub(r'^https?://(www\.)?cyclingstage\.com', '', x).strip('/') + ('' if x.endswith('.htm') else '/')
    T, idx, R, H = [], {}, [], {}
    for (k, y), u in PAGES.items():
        s = page(u); idx[f'{k}{y}'] = dict(u=u)
        L = {adresse(x) for x in re.findall(r'href="((?:https?://www\.cyclingstage\.com)?/[^"#?]*)"', s)}
        E = [x for x in L if str(y) in x and re.search(r'/stage-\d+|/prologue-', x) and not re.search(r'result|start-time|\.|gc-|classif|women', x)]
        T += [(f'{k}{y}', x) for x in sorted(E or [x for x in L if re.search(r'/route-[a-z0-9]+-%d/' % y, x) and x.startswith(u)])]
    T += [('quebec2025', '/gp-quebec-2025/route-gpq-2025/'), ('montreal2025', '/gp-montreal-2025/route-gpm-2025/')]      # pas liées par la page de la course
    T = list(dict.fromkeys(T))
    with ThreadPoolExecutor(4) as ex:
        for (k, u), s in zip(T, ex.map(lambda t: page(t[1]), T)):
            R.append([k, u, len(s), sorted(set(re.findall(r'[^"\'=\s]*\.(?:gpx|kml)', s)))])
            for x in set(re.findall(r'["\']([^"\']*/images/[^"\']*\.htm)["\'?]', s)): H.setdefault(adresse(x), []).append(f'{k}|{u}')
        list(ex.map(page, H))
        G = {re.sub(r'[^A-Za-z0-9_]+', '_', x.split('images/')[-1][:-4]) + '.gpx': x for r in R for x in r[3] if x.startswith(CDN) and x.endswith('.gpx') and not re.search('women|femmes|femenina', x)}
        G.update({f: CDN + x for f, x in EN_PLUS.items()})
        list(ex.map(lambda t: lire(t[1], f'{dos}/gpx/{t[0]}'), G.items()))
    montreal(dos)
    for y in (2025, 2026): lire(f'https://en.wikipedia.org/wiki/{y}_UCI_World_Tour', f'{dos}/wiki{y}.html')
    for f, x in (('st', R), ('htm', H), ('idx', idx)): json.dump(x, open(f'{dos}/{f}.json', 'w'), indent=0)
    print(len(R), 'fiches,', len(H), 'tableaux,', len(G), 'tracés')


if __name__ == '__main__':
    main(sys.argv[1])
