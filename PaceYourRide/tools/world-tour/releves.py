# author : Hugo Joudrier-Faure
"""Ce que les fiches d'étape de Wikipédia ne donnent pas : barèmes, primes et positions relevés à la main, avec leur source. Lu par passages.py.

BAREMES  par course et saison : points (p) et primes en euros (e) de chaque genre de ligne, du premier au dernier payé.
         s sprint, rb Red Bull KM (Giro, ne compte pas pour les points), f arrivée, hc / 1 / 2 / 3 / 4 côtes. Un genre sans p garde le barème du jeu ; sans e, aucune prime.
LIGNES   par étape : L longueur annoncée ; cale points (km annoncé, km du tracé) quand le calage automatique ne suffit pas ; c côtes (nom, où, longueur, catégorie[, pente %[, 'est']]) ; s sprints (nom, où[, 'rb' : à part, sans points]).
         où : km depuis le départ ; négatif, km avant l'arrivée ; None, la montée du profil qui a cette longueur et cette pente (position estimée, comme 'est').
         longueur None : le pied est cherché sur le profil ; catégorie '' : la course n'en donne pas, le jeu met la sienne.
NOMBRE   sprints à placer (position estimée) quand la course n'a pas publié les siens ; un seul sinon.
Sources  positions et catégories : profils et horaires officiels des organisateurs, publiés par cyclingstage.com ; Vuelta 2026, aussi lavuelta.es."""

TOUR_COTES = {'hc': dict(p=[20, 15, 12, 10, 8, 6, 4, 2], e=[800, 450, 300]), '1': dict(p=[10, 8, 6, 4, 2, 1], e=[650, 400, 150]), '2': dict(p=[5, 3, 2, 1], e=[500, 250]), '3': dict(p=[2, 1], e=[300]), '4': dict(p=[1], e=[200])}
GIRO_COTES = {'hc': dict(p=[50, 30, 20, 14, 10, 6, 4, 2, 1]), '1': dict(p=[40, 18, 12, 9, 6, 4, 2, 1]), '2': dict(p=[18, 8, 6, 4, 2, 1]), '3': dict(p=[9, 4, 2, 1]), '4': dict(p=[3, 2, 1])}
VUELTA_COTES = {'hc': dict(p=[15, 10, 6, 4, 2], e=[920, 615]), '1': dict(p=[10, 6, 4, 2, 1], e=[460]), '2': dict(p=[5, 3, 1], e=[230]), '3': dict(p=[3, 2, 1], e=[115])}
PN_COTES = {'1': dict(p=[10, 5, 3, 2, 1]), '2': dict(p=[5, 3, 2, 1]), '3': dict(p=[3, 2, 1])}
PN_ARRIVEE = dict(e=[4000, 2000, 1000, 500, 400, 300, 300, 200, 200] + [100] * 6)
avec = lambda c, e: {k: dict(v, e=e) for k, v in c.items()}

# Tour : règlement et dotation (DirectVelo, CNews, Wikipédia) ; Giro : Cycling Weekly, Cyclingnews, Wikipédia ; Vuelta : Domestique, Ciclismo a fondo, Wikipédia, Flashscore ; Paris – Nice : règlement de l'épreuve
BAREMES = {
    'tdf-2025': dict(TOUR_COTES, s=dict(p=[20, 17, 15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1], e=[1500, 1000, 500]), f=dict(e=[11000, 5500, 2800])),
    'tdf-2026': dict(TOUR_COTES, s=dict(p=[25, 20, 16, 14, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1], e=[1500, 1000, 500]), f=dict(e=[11000, 5500, 2800])),
    'giro-2025': dict(GIRO_COTES, s=dict(p=[12, 8, 5, 3, 1]), rb=dict(e=[2500, 1500, 1000]), f=dict(e=[11010, 5508, 2753])),
    'giro-2026': dict(GIRO_COTES, s=dict(p=[12, 8, 5, 3, 1])),
    'vuelta-2025': dict(VUELTA_COTES, s=dict(p=[20, 17, 15, 13, 10], e=[550, 180, 95]), f=dict(e=[11000, 5500, 2700])),
    'vuelta-2026': dict(VUELTA_COTES, s=dict(p=[20, 17, 15, 13, 10])),
    'pn-2025': dict(avec(PN_COTES, [100, 75, 25]), s=dict(p=[10, 6, 4], e=[100, 75, 25]), f=PN_ARRIVEE),
    'pn-2026': dict(PN_COTES, s=dict(p=[10, 6, 4]), f=PN_ARRIVEE),
    'dauph-2025': dict(f=dict(e=[4000])),
}
PN_PLAT, PN_AUTRE = [25, 22, 20, 18, 16, 14, 12, 10, 8, 6], [15, 12, 10, 8, 6, 5, 4, 3, 2, 1]
ARRIVEES = {f'pn-{a}-{n}': PN_PLAT if n in (1, 2, 6) else PN_AUTRE for a in (2025, 2026) for n in (1, 2, 4, 5, 6, 7, 8)}
# points d'une côte précise, différents de ceux de sa catégorie (Cima Alberto Fernández de la Vuelta) ; ceux du Tour et du Giro se lisent dans les fiches
A_PART = {('vuelta-2025-13', 'Alto de L’Angliru'): dict(p=[20, 15, 10, 6, 4, 2], e=[1000])}
NOMBRE = {'tdu-2025-6': 2}

VAUX, CHANTELOUP = 'Côte de Vaux-sur-Seine', 'Côte de Chanteloup-les-Vignes'
MENGLERS, AZURKI, KRABELIN, CHICCO, FLANDRIEN = 'Menglers Hill', 'Azurki', 'Krabelin – Arrate', 'Sprint Chicco d’Oro', 'Sprint Flandrien'
tissot = lambda km: [('Kilomètre Tissot, début', km), ('Kilomètre Tissot, fin', km + 1)]
vert = lambda km: [(f'Kilomètre vert ({i + 1})', km + i / 2) for i in range(3)]
LIGNES = {
    # Paris – Nice : présentations d'étape de cyclingstage.com
    'pn-2025-1': dict(L=156.1, c=[('Côte de Villiers-Saint-Frédéric', 32.9, 1.2, '3'), ('Côte des Dix-Sept Tournants', 70.1, 1.1, '3'), ('Côte de Villiers-Saint-Frédéric', 134.5, 1.2, '3')], s=[('Les Mesnuls', 146.6)]),
    'pn-2025-2': dict(L=183.9, c=[('Côte des Mesnuls', 34.1, 1.2, '3'), ('Côte de La Villeneuve', 54.1, 1, '3')], s=[('', 163.6)]),
    'pn-2025-4': dict(L=163.4, c=[('Côte de Lavoine', 33.6, 7.6, '3'), ('Côte de la Bruyère', 79.2, 3.9, '3'), ('Côte de la Croix Bruyère', 106, 3.2, '3'), ('Côte de Canon', 111.9, 3.5, '2'), ('Côte de Chabanne', 150.4, 2.7, '3'), ('La Loge des Gardes', 163.4, 6.7, '1')], s=[('Le Mayet-de-Montagne', 136.8)]),
    'pn-2025-5': dict(L=203.3, cale=[(0, 0), (107, 106.5), (150, 143.2), (203.3, 196.5)], c=[('Côte de Saint-Polgues', 10.9, 1.5, '3'), ('Côte de Trèves', 106.3, 2.3, '3'), ('Côte du Château Jaune', 156.2, 1.2, '3'), ('Côte de Sibuze', 161.1, 1.1, '3'), ('Côte de Chavagneux', 173.9, 1.1, '3'), ('Côte d’Arzay', 186.8, 1.3, '3'), ('Notre-Dame-de-Sciez', 203.3, 1.7, '2')], s=[('Porte-des-Bonnevaux', 190.4)]),
    'pn-2025-6': dict(L=209.8, c=[('Côte de Pouzilhac', 88.3, 1.8, '3'), ('Côte des Baux-de-Provence', 145.1, 2.5, '3'), ('Côte de Mouriès', 160.4, 1.2, '3')], s=[('Lançon-Provence', 190.5)]),
    'pn-2025-7': dict(L=147.8, c=[('Côte d’Aspremont', 19.6, 9, '2'), ('Côte de Belvédère', 75.7, 3.3, '2'), ('Col Saint-Martin', 95, 7.5, '1'), ('Auron', 147.8, 7.3, '1')], s=[('Isola', 129.4)]),
    'pn-2025-8': dict(L=119.9, c=[('Col de la Porte', 50.7, 7, '1'), ('Côte de Peille', 79.2, 6.5, '1'), ('Col des Quatre Chemins', 110.9, 3.6, '1')], s=[('Col d’Èze', 95.1)]),
    'pn-2026-1': dict(L=171.2, c=[('Côte de Gargenville', 107.9, 2.5, '3'), (VAUX, 124.5, 1.4, '3'), (CHANTELOUP, 143.7, 1.1, '3'), (CHANTELOUP, 160.2, 1.1, '3')], s=[('Carrières-sous-Poissy', 154.7)]),
    'pn-2026-2': dict(L=187, c=[('Côte des Mesnuls', 30.1, 1.3, '3'), ('Côte de Villeconin', 81, 1, '3'), ('Côte du Pressoir', 113.4, 1, '3')], s=[('Fromont', 140.9)]),
    'pn-2026-4': dict(L=195, c=[('Croix des Cerisiers', 133.4, 6.2, '3'), ('Croix de la Libération', 171.9, 4.6, '2'), ('Signal d’Uchon', 195, 8, '2')], s=[('', 164.7)]),
    'pn-2026-5': dict(L=205.4, c=[('Côte de Lentilly', 63.7, 2.3, '3'), ('Col de l’Échalat', 104.5, 4.7, '2'), ('Côte de Sécherat', 171.9, 3.9, '2'), ('Côte de Saint-Jean-de-Muzols', 185.5, 2.2, '1'), ('Côte de Saint-Barthélemy-le-Plain', 196.3, 3.2, '2')], s=[('', 162.2)]),
    'pn-2026-6': dict(L=179.3, c=[('Côte de Saint-Rémy', 25.1, 2.5, '3'), ('Aire Deï Masco', 146.1, 7.1, '2'), ('Côte de Saignon', 174.8, 4, '2')], s=[('', 163.2)]),
    'pn-2026-7': dict(L=138.7, c=[('Côte de Carros', 14.8, 7, '2', 5.1), ('Côte de Bouyon', 24.4, 1.7, '3', 6.1), ('Auron', 138.7, 7.3, '1')], s=[('Isola', 120.3)]),
    'pn-2026-8': dict(L=145, c=[('Côte de La Loubière', 10.8, 5, '2'), ('Côte de Levens', 19.8, 3.9, '3'), ('Col de la Porte', 66.5, 7, '1'), ('Côte de Châteauneuf-Villevieille', 99, 6.6, '1'), ('Côte du Linguador', 126.4, 3.3, '1')], s=[('', 137.6)]),
    # Tour 2026, 21e étape : départ ramené aux Champs-Élysées, 88,7 km ; Dauphiné 2025, 5e étape : la fiche a repris les kilomètres d'une autre
    'tdf-2026-2': dict(cale=[(0, 0), (95, 95.1), (140, 149.9), (168.5, 178.4)]),
    'tdf-2026-21': dict(c=[('Côte de la butte Montmartre', -42.3, 1.1, '4'), ('Côte de la butte Montmartre', -26.3, 1.1, '4'), ('Côte de la butte Montmartre', -10.3, 1.1, '4')], s=[('Paris Champs-Élysées', -60.8)]),
    'dauph-2025-1': dict(L=195.8, cale=[(0, 0), (107.5, 107.5), (114, 114.3), (125.5, 126.2), (132.2, 130.4), (140, 140.1), (157.3, 155.3), (171.8, 169.2), (189.1, 184.4), (195.8, 188.5)], c=[('Côte de Sainte-Thérence', 107.5, 2.6, '4', 4.6), ('Côte d’Argenty', 114, 2.1, '4', 5.4), ('Côte de Buffon', 125.5, .6, '4', 8.6), ('Côte de Domérat', 140, 1.9, '4', 4), ('Côte de Buffon', 157.3, .6, '4', 8.6), ('Côte de Domérat', 171.8, 1.9, '4', 4), ('Côte de Buffon', 189.1, .6, '4', 8.6)], s=[('Montluçon', 132.2)]),
    'dauph-2025-2': dict(L=204.6, c=[('Côte de la Font Nanaud', 33.4, 3.4, '4', 4.6), ('Côte de Saint-Priest-des-Champs', 50.5, 1.3, '4', 5), ('Côte des Rivauds', 61.1, 3.5, '3', 4.8), ('Côte de Saint-Jacques-d’Ambur', 71.8, 3, '3', 5.1), ('Côte du Château de Buron', 147.1, 3.3, '2', 6.9), ('Côte de Nonette', 186.7, 1.8, '4', 5.7)], s=[('Olby', 102)]),
    'dauph-2025-3': dict(L=207.2, c=[('Côte de Cornille', 8.9, 4.1, '3', 4.8), ('Côte de la Barbate', 18, 5.8, '2', 6.9), ('Côte de Malataverne', 78.7, 5.4, '3', 3.9), ('Col du Tracol', 129.6, 2.9, '4', 4.2), ('Côte du Château Jaune', 188.2, 1.2, '3', 9.2)], s=[('', 29.4)]),
    'dauph-2025-7': dict(L=131.6, c=[('Col de la Madeleine', 25.8, 24.6, 'HC'), ('Col de la Croix de Fer', 70.8, 22.4, 'HC'), ('Valmeinier 1800', -.01, 16.5, 'HC')], s=[('', 114.7)]),
    'dauph-2025-8': dict(L=133.3, c=[('Côte d’Aiton', 4.7, 1.2, '3', 8.8), ('Côte de Saint-Georges-d’Hurtières', 15.3, 4.7, '2', 7.1), ('Col de Beaune', 66.7, 6.6, '1', 6.8), ('Côte de Saint-André', 88, 2.5, '3', 7.6), ('Côte d’Aussois', 101.1, 6.3, '2', 6.2), ('Col du Mont-Cenis', 128.3, 9.6, '1', 6.9)], s=[('', 75.4)]),
    'dauph-2025-5': dict(L=183, c=[('Côte de Saint-Amour', 91, 1.2, '4'), ('Col de Fontmartin', 109, 6.7, '3'), ('Côte de Boubon', 120.5, 4.7, '3'), ('Col des Quatre Vents', 155.8, 5.3, '3')], s=[('', 142.6)]),
    # Giro : ce que les fiches n'ont pas, ou recopié d'une autre étape
    'tdff-2025-4': dict(corrige={'Côte de Marigny': -30.7}),      # le kilomètre de la fiche tombe après le sommet
    'giro-2026-1': dict(rb=114.7), 'giro-2026-4': dict(corrige={'Cozzo Tunno': None}), 'giro-2026-11': dict(rb=182.4), 'giro-2026-13': dict(rb=172.3, corrige={'Ungiasca': -13.3}), 'giro-2026-16': dict(rb=100.6),
    # Vuelta 2026 : itinéraires de lavuelta.es
    'vuelta-2026-2': dict(L=204, c=[('Alto de Châteauneuf-Grasse', 34.2, 12.8, '3'), ('Col de Saint-Andrieu', 94.3, 4.8, '3')], s=[('Gréoux-les-Bains', 168.1)]),
    'vuelta-2026-3': dict(L=174, c=[('Col de Mont-Louis', 157.8, 19.4, '1'), ('Font-Romeu', 174, 9.8, '2')], s=[('Villefranche-de-Conflent', 129)]),
    'vuelta-2026-4': dict(L=104.8, c=[('Port d’Envalira', 25.1, 23.3, '1'), ('Collada de Beixalís', 59.3, 6.5, '1'), ('Coll d’Ordino', 78.7, 9.9, '1'), ('Alto de La Comella', 100, 3.9, '3')], s=[('Ordino', 68.4)]),
    'vuelta-2026-5': dict(L=173.3, c=[('Alto de Paüls', 148.4, 3.5, '3')], s=[('Tivenys', 114.7)]),
    'vuelta-2026-6': dict(L=177.5, c=[('La Serratella', 44.6, 14, '2'), ('Coll de la Bandereta', 66.1, 4.6, '3'), ('Desierto de las Palmas', 128.5, 7.6, '2'), ('El Bartolo', 156.8, 9.4, '1')], s=[('Benicàssim', 120.1)]),
    'vuelta-2026-7': dict(L=149.8, c=[('Alto de El Remolcador', 52.2, 12.4, '2'), ('Alto de Zucaina', 66.5, 5.5, '3'), ('Fuente de Rubielos', 104.9, 5.9, '3'), ('Puerto de San Rafael', 136.3, 11.1, '2'), ('Aramón Valdelinares', 149.8, 9.8, '1')], s=[('Mora de Rubielos', 123.3)]),
    'vuelta-2026-8': dict(L=171, c=[('Alto de Barx', 143.6, 4.7, '3')], s=[('Simat de la Valldigna', 137.4)]),
    'vuelta-2026-9': dict(L=187.4, c=[('Alto de Tárbena', 36.7, 7.2, '2'), ('Alto de Miserat', 73.9, 5.2, '1'), ('Alto de Tollos', 90.7, 4.1, '3'), ('Puerto de Tudons', 121.8, 7, '2'), ('Puerto de Benifallim', 139.9, 4.8, '2'), ('Alto de Aitana', 187.4, 22, '1')], s=[('Benifallim', 134.6)]),
    'vuelta-2026-10': dict(L=184.7, c=[('Puerto del Peralejo', 47.6, 5.2, '3'), ('Puerto de Aýna', 86.3, 7.7, '3'), ('Puerto de Socovos', 163.2, 9.7, '3')], s=[('Hellín', 125)]),
    'vuelta-2026-11': dict(L=153.8, c=[('Alto de Aledo', 121.8, 9.5, '3')], s=[('Totana', 111.9)]),
    'vuelta-2026-12': dict(L=166.6, c=[('Alto del Cabecico', 16, 8.3, '3'), ('Alto de Cóbdar', 57.5, 4.9, '3'), ('Collado García', 86.4, 18.5, '2'), ('Alto de Velefique', 135.4, 13.1, '1'), ('Calar Alto', 166.6, 16.9, '1')], s=[('Velefique', 123.7)]),
    'vuelta-2026-13': dict(L=192.8, c=[('Venta de la Cebada', 31.2, 14.1, '1'), ('Alto del Legionario', 83.4, 15.6, '2'), ('Puerto de Granada', 155.4, 7.4, '2')], s=[('Tocón', 145)]),
    'vuelta-2026-14': dict(L=154.5, c=[('Los Villares', 92.8, 10.5, '2'), ('Puerto de Locubín', 133.2, 8.8, '2'), ('Sierra de la Pandera', 154.5, 11.9, '1')], s=[('Castillo de Locubín', 123.6)]),
    'vuelta-2026-15': dict(L=189.7, cale=[(0, 4.9), (189.7, 194.6)], c=[('Puerto de la Forestal', 34.5, 6.7, '3'), ('Alto de Villaviciosa de Córdoba', 121.5, 5.6, '3'), ('Puerto de Artafi', 153.1, 5.9, '3')], s=[('', 158.4)]),
    'vuelta-2026-16': dict(c=[], s=[('Villarrasa', -66.6)]), 'vuelta-2026-17': dict(c=[], s=[('San José de la Rinconada', -20)]),
    'vuelta-2026-19': dict(L=210.8, c=[('Puerto de las Abejas', 91, 14.6, '2'), ('Puerto del Viento', 111.3, 13.1, '2'), ('Peñas Blancas', 210.8, 18.7, '1')], s=[('Estepona', -24.7)]),
    'vuelta-2026-20': dict(L=186.8, c=[('Puerto de Los Blancares', 50.7, 7.7, '3'), ('Puerto de El Purche', 94.3, 8.2, '1'), ('Puerto de El Purche', 125.5, 8.2, '1'), ('Puerto de El Duque', 155.4, 7.4, '1'), ('Collado del Alguacil', 186.8, 8.3, 'HC')], s=[('Güéjar Sierra', 144)]),
    'vuelta-2026-21': dict(L=112, c=[], s=[('Granada', 92.4)]),
    # Vuelta 2025 : profils officiels. Le sprint (SP) donne les points du maillot vert ; le passage à bonifications (B), souvent en haut d'un col, est à part et n'est pas repris
    'vuelta-2025-1': dict(L=186.1, c=[('La Serra', 69.8, 6.5, '3')], s=[('Valdengo', 95.5)]),
    'vuelta-2025-2': dict(L=159.6, c=[('Limone Piemonte', 159.6, 9.9, '2')], s=[('Busca', 68.4)]),
    'vuelta-2025-3': dict(L=134.6, c=[('Issiglio', 65.8, 5.6, '2'), ('Ceres', 134.6, 2.6, '4')], s=[('Cuorgné', 78.5)]),
    'vuelta-2025-4': dict(L=206.7, c=[('Puerto Exiles', 10.4, 5.6, '3'), ('Col de Montgenèvre', 37.8, 8.3, '2'), ('Col du Lautaret', 76.8, 13.8, '2')], s=[('Noyarey', 174.4)]),
    'vuelta-2025-6': dict(L=170.3, c=[('Collada de Sentigosa', 11.4, 11.4, '3'), ('Collada de Toses', 66.4, 24.3, '1'), ('Alto de La Comella', 149.2, 4.2, '2'), ('Pal', 170.3, 9.6, '1')], s=[('Andorra la Vella', 144.3)]),
    'vuelta-2025-7': dict(L=188, c=[('Port del Cantó', 37.9, 24.7, '1'), ('Puerto de la Creu de Perves', 107.7, 5.7, '2'), ('Coll de l’Espina', 141.5, 7.1, '2'), ('Cerler', 188, 12.1, '1')], s=[('Benasque', 174)]),
    'vuelta-2025-8': dict(L=163.5, c=[], s=[('Peñaflor', 121)]),
    'vuelta-2025-9': dict(L=195.5, c=[('Valdezcaray', 195.5, 13, '1')], s=[('Santo Domingo de la Calzada', 165.5)]),
    'vuelta-2025-10': dict(L=175.3, c=[('Alto de las Coronas', 127.7, 7.7, '3'), ('El Ferial Larra Belagua', 175.3, 9.4, '1')], s=[('Isaba', 153)]),
    'vuelta-2025-11': dict(L=157.4, c=[('Alto de Laukiz', 5, 3.9, '3'), ('Alto de Sollube', 26.2, 7.2, '3'), ('Balcón de Bizkaia', 63.2, 4.3, '3'), ('Alto de Morga', 86.1, 8.2, '3'), ('Alto del Vivero', 104.4, 4.2, '2'), ('Alto del Vivero', 133.3, 4.2, '2'), ('Alto de Pike', 149.6, 2.3, '3')], s=[('Bilbao', 119.6)]),
    'vuelta-2025-12': dict(L=144.9, c=[('Puerto de Alisas', 41.4, 8.6, '2'), ('Collada de Brenes', 122, 7, '1')], s=[('Barros', 103.2)]),
    'vuelta-2025-13': dict(L=202.7, c=[('Alto La Mozqueta', 153.6, 6.3, '1'), ('Alto del Cordal', 181.6, 5.5, '1'), ('Alto de L’Angliru', 202.7, 12.4, 'HC')], s=[('La Vega', 175)]),
    'vuelta-2025-14': dict(L=135.9, c=[('L’Alto Tenebreo', 69.5, 5.8, '3'), ('Puertu de San Llaurienzu', 102.1, 10.1, '1'), ('La Farrapona', 135.9, 16.9, '1')], s=[('Entragu', 89.9)]),
    'vuelta-2025-15': dict(L=167.8, c=[('Puerto A Garganta', 16.5, 16.5, '1'), ('Alto de Barbeitos', 54.7, 11.9, '2')], s=[('', 133.1)]),
    'vuelta-2025-16': dict(L=167.9, c=[('Alto de San Antoñino', 82.9, 9, '3'), ('Alto da Groba', 109.8, 11.3, '1'), ('Alto de Prado', 144.5, 4.3, '2'), ('Castro de Herville', 167.9, 8.2, '2')], s=[('Couso', 136.7)]),
    'vuelta-2025-17': dict(L=143.2, c=[('Paso de las Traviesas', 75.1, 7.8, '3'), ('Alto de El Morredero', 143.2, 8.8, '1')], s=[('Ponferrada', 116.2)]),
    'vuelta-2025-19': dict(L=161.9, c=[], s=[('Salamanca', 103)]),
    'vuelta-2025-20': dict(L=165.6, c=[('Alto de la Escondida', 13.6, 9, '3'), ('Puerto de La Paradilla', 26.4, 5.8, '3'), ('Alto del León', 59, 7, '2'), ('Puerto de Navacerrada', 115.8, 6.9, '1'), ('Bola del Mundo', 165.6, 13.1, 'HC')], s=[('Cercedilla', 127.6)]),
    'vuelta-2025-21': dict(L=111.6, c=[], s=[('Madrid', 65.2)]),
    # Dauphiné 2025, 6e étape, et Tour Auvergne – Rhône-Alpes 2026 : profils officiels
    'dauph-2025-6': dict(c=[('Côte de Villy-le-Pelloux', -91.7, .8, '4', 8.1), ('Col des Fleuries', -67.7, 5.1, '3', 4.4), ('Côte du Mont-Saxonnex', -39.1, 5.4, '1', 8.7), ('Côte de Domancy', -6.2, 2.4, '2', 8.6), ('Côte de la Cry', -.01, 2.7, '2')], s=[('La Grangeat', -19.2)]),
    'dauph-2026-1': dict(L=146.2, c=[('Col de l’Arzelier', 39.8, 8.6, '2', 5.7), ('Côte de Seyssins', 72.8, 2.6, '3', 6), ('Côte de Quaix-en-Chartreuse', 94.4, 2.3, '2', 9.2), ('Col de Vence', 102.2, 5.1, '2', 6), ('Côte de Rousset', 125.3, 8.2, '1', 7.6)], s=[('Monestier-de-Clermont', 22.3)]),
    # le tracé contourne le col de Chatain et la Croix de Toutes Aures (km 23 et 35) : pas de ligne sur du plat
    'dauph-2026-2': dict(L=234.3, c=[('Col Robert Marchand', 125.7, 10.9, '2', 4.4), ('Côte des Baraques', 203.3, 4.2, '2', 6.6), ('Côte de Saint-Vidal', 222.5, 2, '3', 7.4)], s=[('Saint-Bonnet-le-Froid', 142.5)]),
    'dauph-2026-4': dict(L=167.4, c=[('Col de la Croix de l’Arbre', 14.6, 4, '4', 4.1), ('Côte du Temple', 67.3, 5.7, '3', 4.5), ('Côte de Chougoirand', 77.9, 7.8, '2', 5.5), ('Col des Limites', 92.4, 3.7, '3', 5.5), ('Côte de Lérigneux', 104.7, 1.7, '4', 4.4), ('Côte de Roche-en-Forez', 109.6, 2.1, '4', 4.5)], s=[('Arlanc', 52.6)]),
    'dauph-2026-5': dict(L=195.8, c=[('Côte de la Croix-Blanche', 3, 3, '4', 5), ('Col de la Gachet', 7.5, 1.6, '4', 4.4)], s=[('Blacé', 108.7)]),
    'dauph-2026-6': dict(L=182.3, c=[('Côte du Châtelard', 83.5, 4.3, '3', 5.7), ('Col du Granier', 98.3, 8, '2', 5.7), ('Côte d’Héry-sur-Ugine', 173.2, 11.5, '1', 5.1), ('Côte de Crest-Voland', 182.3, 5.9, '1')], s=[('Les Échelles', 76)]),
    'dauph-2026-7': dict(L=133.6, c=[('Col du Banchet', 5.1, 5.1, '2', 5.7), ('Col de la Crusille', 13.8, 2.9, '4', 4), ('Côte de Saint-Maurice-de-Rotherens', 24.2, 4.9, '2', 7.1), ('Lacets du Grand Colombier', 76.2, 7, '1', 8.4), ('Col de Richemond', 111.2, 7.7, '2', 6), ('Grand Colombier', 133.6, 8.4, 'HC')], s=[('Chanay', 95.6)]),
    'dauph-2026-8': dict(L=120.1, c=[('Col du Pré', 10.4, 6.9, '1', 10.1), ('Montée de Bisanne', 43.1, 11.4, 'HC', 7.7), ('Col des Aravis', 73.4, 7, '1', 6.8), ('Plateau de Solaison', 120.1, 11.3, 'HC')], s=[('Les Glières', 66.2)]),
    # Tour Down Under : profils officiels, côtes sans catégorie ; dernière étape, circuit de 4,5 km : les tours des sprints et du grimpeur ne sont pas dits
    'tdu-2025-1': dict(L=150.7, c=[('Kangaroo Creek Reservoir', 11.2, None, '', 5), ('Berry Hill', 77.9, None, '', 6.9), ('Berry Hill', 121.3, None, '', 6.9)], s=[('Williamstown', 40.8), ('Birdwood', 99.7)]),
    'tdu-2025-2': dict(L=128.8, c=[(MENGLERS, 6.9, None, '', 6.9), (MENGLERS, 56.5, None, '', 6.9), (MENGLERS, 105.9, None, '', 6.9)], s=[('Greenock', 31.1), ('Greenock', 80.4)]),
    'tdu-2025-3': dict(L=147.5, c=[('Ashton', 9.9, None, '', 5), ('Knotts Hill', 106.8, None, '', 7.5), ('Knotts Hill', 141.8, None, '', 7.5)], s=[('Echunga', 39.1), ('Uraidla', 112.7)]),
    'tdu-2025-4': dict(L=157.2, c=[('Parawa Hill', 86.7, None, '', 7), ('Nettle Hill', 136.2, None, '', 8.1)], s=[('Snapper Point', 34.6), ('Yankalilla', 71)]),
    'tdu-2025-5': dict(L=145.7, c=[('Wickhams Hill', 21.5, None, '', 6.9), ('Willunga Hill', 123, None, '', 7.4), ('Willunga Hill', 145.7, None, '')], s=[('Snapper Point', 56.3), ('Snapper Point', 96.7)]),
    'tdu-2025-6': dict(L=90, c=[('Montefiore Hill', 42.6, None, '', None, 'est')]),
    'tdu-2026-1': dict(c=[(MENGLERS, w, 2.1, '', 3.9) for w in (-74.8, -43.2, -11.8)], s=[('Lyndoch', -107.6), ('Angaston', -50), ('Angaston', -18.9)]),
    'tdu-2026-2': dict(L=149, c=[('Ashton', 10, None, '', 4), ('Corkscrew Road', 74.6, None, '', 9.7), ('Corkscrew Road', 135.2, None, '', 9.7)], s=[('Lobethal', 49.8), ('Uraidla', 87.5)]),
    'tdu-2026-3': dict(c=[('Wickhams Hill', -107.9, None, '', 7), ('Summit Road', -24.4, None, '', 6.9)], s=[('Meadows', -82.3), ('Echunga', -39.9)]),
    'tdu-2026-4': dict(L=176, c=[('Willunga Hill', 49.8, None, '', 7.4), ('Willunga Hill', 153.7, None, '', 7.4), ('Willunga Hill', 176, None, '')], s=[('Snapper Point', 86.3), ('Snapper Point', 126.6)]),
    'tdu-2026-5': dict(L=170, c=[(n, w, None, '', 3.7) for n, w in zip(['Stirling'] * 4, (20.5, 63.3, 106.2, 149))], s=[('Heathfield', 45.2), ('Heathfield', 130.2)]),
    # UAE Tour 2026 : profils officiels ; l'épreuve n'a pas de classement de la montagne
    'uae-2026-1': dict(L=144, c=[], s=[('Liwa', 54.3), ('', 117.9)]), 'uae-2026-3': dict(L=183, c=[], s=[('Ras Al Khaimah', 103.4), ('', 158.5)]),
    'uae-2026-4': dict(L=182, c=[], s=[('Munay', 58.6), ('', 134.6)]), 'uae-2026-5': dict(L=166, c=[], s=[('Al Meydan Racecourse', 31.3), ('Al Qudra Cycle Track', 106.4)]),
    'uae-2026-6': dict(L=168, c=[], s=[('', 53.6), ('Green Mubazzarah', 154.1)]), 'uae-2026-7': dict(L=149, c=[], s=[('Yas Marina Circuit', 29.1), ('Sorbonne Abu Dhabi', 105.9)]),
    # Tirreno – Adriatico : profils et horaires officiels, côtes sans catégorie
    'ta-2025-2': dict(L=192, c=[('Canneto', 129.3, None, '')], s=[('Casino di Terra', 111.8)]),
    'ta-2025-3': dict(L=239, c=[('Passo del Lume Spento', 75.3, None, ''), ('La Foce', 112.5, None, ''), ('Valico di Colfiorito', 234.9, None, '')], s=[('Castel del Piano', 170.1)]),
    'ta-2025-4': dict(L=190, c=[('Forca della Civita', 13.8, None, ''), ('Valico La Crocetta', 104.3, None, '')], s=[('Ovindoli', 127.1)]),
    'ta-2025-5': dict(L=205, c=[('Santa Marciana', 128.1, None, ''), ('Salita di Barbanti', 178.4, None, ''), ('Monterolo', 197.5, None, '')], s=[('Barbara', 146.2)]),
    'ta-2025-6': dict(L=163, c=[('Crispiero', 108.7, None, ''), ('Frontignano', 163, None, '')], s=[('Pieve Torina', 133.4)]),
    'ta-2025-7': dict(L=147, c=[('Santa Maria della Fede', 45.3, None, '')], s=[('San Benedetto del Tronto', 103.4)]),
    'ta-2026-2': dict(L=206, c=[('Castelnuovo Val di Cecina', 148.3, None, ''), ('San Gimignano', 206, None, '')], s=[('Pomarance', 134)]),
    'ta-2026-3': dict(L=225, c=[('Todi', 83, None, '')], s=[('Quattrostrade', 158)]),
    'ta-2026-4': dict(L=213, c=[('Ovindoli', 36, None, ''), ('Valico delle Capannelle', 100.2, None, ''), ('Castellalto', 164.3, None, ''), ('Tortoreto', 200.4, None, '')], s=[('Mosciano Sant’Angelo', 185.1)]),
    'ta-2026-5': dict(L=184, c=[('Monte delle Cesane', 90.9, None, ''), ('Monte della Mattera', 138.7, None, ''), ('Santuario Beato Sante', 160.8, None, ''), ('Santuario Beato Sante', 182.4, None, '')], s=[('Saltara', 117.8)]),
    'ta-2026-6': dict(L=188, c=[('Sassotetto', 65.9, None, ''), ('Camerino', 129.5, None, ''), ('Camerino', 158.6, None, ''), ('Camerino', 188, None, '')], s=[('Sarnano', 51.3)]),
    'ta-2026-7': dict(L=142, c=[('Ripatransone', 52, None, '')], s=[('San Benedetto del Tronto', 98.4)]),
    # Tour de Catalogne : horaires officiels
    'cat-2025-1': dict(L=178.6, c=[('Coll de Begur', 30.7, None, '3'), ('Santa Pellaia', 65.2, None, '3')], s=[('Palafrugell', 16.8), ('La Bisbal d’Empordà', 43.5), ('Llagostera', 136.7)]),
    'cat-2025-2': dict(L=177.3, c=[('Puig del Pení', 78.2, None, '3'), ('Sant Pere de Rodes', 97.3, None, '1')], s=[('Medinyà', 10.6), ('L’Escala', 39.8), ('Garriguella', 107.4)]),
    'cat-2025-3': dict(L=218.6, c=[('Coll d’Estenalles', 58, None, '2'), ('Coll de la Batallola', 154.5, None, '3'), ('Coll de la Creueta', 184.7, None, 'HC'), ('La Molina', 218.6, None, '1')], s=[('Molins de Rei', 14.3), ('Horta d’Avinyó', 89.4)]),
    'cat-2025-4': dict(L=188.7, c=[('Turó del Puig', 126.8, None, '2'), ('Montserrat', 188.7, None, '1')], s=[('Manresa', 12.2), ('Torà', 61)]),
    'cat-2025-5': dict(L=172, c=[('Coll de la Font', 29.3, None, '3')], s=[('Móra la Nova', 56.2), ('L’Aldea', 145.7)]),
    'cat-2025-6': dict(L=159, c=[('Coll de la Batallola', 63.8, None, '3'), ('Coll de Pradell', 99.7, None, 'HC'), ('Collada de Sant Isidre', 132, None, '1'), ('Queralt', 159, None, '1')], s=[('Gironella', 5.1), ('Berga', 152)]),
    'cat-2025-7': dict(c=[('Montjuïc', w, None, '2') for w in (-42.5, -34.5, -26.7, -18.9, -11.1, -3.3)], s=[('Viladecans', -79.7), ('Barcelona', -46.7)]),
    'cat-2026-1': dict(L=172.7, c=[('Alt de Romanyà', 8, None, '3'), ('Sant Hilari Sacalm', 74.9, None, '1')], s=[('Salt', 36), ('Arbúcies', 86.3), ('Hostalric', 102.7)]),
    'cat-2026-2': dict(L=167.4, c=[('Coll del Purgatori', 18.3, None, '3')], s=[('Peralada', 60.9), ('Besalú', 108.9), ('Olot', 133.9)]),
    'cat-2026-3': dict(L=159.4, c=[('Coll de les Llebres', 34, None, '1'), ('Capafonts', 49.6, None, '2'), ('Coll Roig', 114.9, None, '3')], s=[('Cornudella de Montsant', 66.8), ('Reus', 144.7)]),
    'cat-2026-4': dict(L=173, c=[('Coll de Parpers', 8.5, None, '3'), ('Sant Feliu de Codines', 41.9, None, '2'), ('Vallter', 172.8, None, 'HC')], s=[('Granollers', 19), ('Olost', 90.6), ('Sant Joan de les Abadesses', 136.6)]),
    'cat-2026-5': dict(L=155.3, c=[('Port del Comte – Colldarnat', 32.7, None, '1'), ('Coll de Josa', 65.2, None, '2'), ('Coll de Fumanya', 93.1, None, '1'), ('Collada Sobirana', 119.4, None, '1'), ('Coll de Pal', 155.3, None, 'HC')], s=[('Bagà', 135.1)]),
    'cat-2026-6': dict(L=158.2, c=[('Coll de la Batallola', 63.3, None, '3'), ('Coll de Pradell', 98.4, None, 'HC'), ('Collada de Sant Isidre', 131.5, None, '1'), ('Queralt', 158, None, '1')], s=[('Pedraforca', 108.9), ('Berga', 152.4)]),
    'cat-2026-7': dict(L=95.1, c=[('Montjuïc', w, None, '2') for w in (42.5, 50.4, 58.2, 66.1, 73.9, 81.8, 89.7)], s=[('Viladecans', 13.7), ('Castelldefels', 17.4), ('Barcelona', 48)]),
    # Tour du Pays basque : horaires et profils officiels
    'itz-2025-2': dict(L=196.3, c=[('Alto de la Oliva', 53.6, 4.9, '3', 4.6)], s=[('Lodosa', 134.65), ('Allo', 155.25)]),
    'itz-2025-3': dict(L=156.6, c=[('Meaga', 16.1, 2.8, '3', 4.1), ('Andazarrate', 38.9, 13.9, '3', 2.6), ('Alkiza', 49.8, 3.9, '3', 6.6), ('Santa Ageda', 68.8, 9, '2', 6.9), ('Mandubia', 87.5, 5.3, '2', 5.3), ('Gaintza', 119.4, 2.2, '3', 12.1), ('Lazkaomendi', 150.9, 1.4, '3', 10)], s=[('Beasain', 111), ('Alegia', 135.4)]),
    'itz-2025-4': dict(L=169.6, c=[('Asentzio', 44.2, 9.4, '3', 3.8), ('Muniketagane', 72.3, 2.9, '3', 7.3), ('Bizkaiko Begiratokia', 80.9, 2, '3', 4.3), ('Gontzagaraigana', 87.8, 2.6, '3', 6.5), ('Lekoitzegane', 98.9, 3.4, '3', 7.6), ('Milloi', 117.4, 3.5, '3', 4), ('Izua', 158.6, 3.5, '1', 10.6)], s=[('Mijoa Auzoa', 129.6), ('Elgoibar', 149.3)]),
    'itz-2025-5': dict(L=172.3, c=[('Las Campas', 18.3, 1.4, '3', 8.2), ('Sarasola', 60, 2.9, '3', 3.5), ('Aretxabalgane', 90.7, 4.6, '3', 5.4), ('Errigoiti', 104.5, 4.8, '3', 4)], s=[('Arteaga', 115.7), ('Forua', 151.8)]),
    'itz-2025-6': dict(L=153.4, c=[('Elkorrieta', 13.4, 2.6, '3', 6.7), (AZURKI, 24.9, 5, '1', 7.4), (KRABELIN, 46.7, 5, '1', 9.6), ('Trabakua', 68.7, 3.3, '3', 7.1), ('Karabieta', 88.2, 6.6, '2', 6.7), ('Izua', 115.6, 4.1, '1', 9.2), ('Trabakua', 135.4, 3.3, '3', 7.1)], s=[('Eibar', 109.4), ('Markina-Xemein', 126.7)]),
    'itz-2026-2': dict(L=164.1, c=[('Etxauri', 14, 6.7, '2', 6.5), ('Zuarrarrate', 87.4, 7.2, '3', 4.8), ('Aldatz', 101.6, 4.7, '3', 3.7), ('San Miguel de Aralar', 144.6, 9.5, '1', 7.7)], s=[('Lekunberri', 94.9), ('Irurtzun', 122.7)]),
    'itz-2026-3': dict(L=152.8, c=[('Barrerilla', 81.3, 5, '2', 6.6), ('Bikotx-Gane', 120.8, 8, '2', 4.9), ('Sarasola', 128, 2, '3', 5.6)], s=[('Altube', 91.1), ('Zubialde', 133.5)]),
    'itz-2026-4': dict(L=167.2, c=[('Aretxabalgane', 12.4, 4.6, '3', 5.4), ('San Pelaio', 48.4, 5.6, '3', 4.4), ('Jata', 59.2, 4.6, '3', 5.8), ('Unbe', 75.7, 2.3, '3', 7.2), ('Vivero', 107.2, 7.9, '3', 4.5), ('Vivero', 138.8, 4.3, '3', 8.2), ('Legina', 158.4, 3.2, '2', 8)], s=[('Galdakao', 99), ('Urrejola', 154.3)]),
    'itz-2026-5': dict(L=176.2, c=[('Elkorrieta', 13.4, 2.6, '3', 6.7), (AZURKI, 24.7, 5.1, '1', 7.4), ('Etumeta', 50, 4.4, '3', 7.6), ('Kalbario', 87.1, 2.2, '3', 8), (KRABELIN, 108.9, 5, '1', 9.6), ('Trabakua', 131.7, 3.3, '3', 7.1), ('Izua', 149.3, 4.1, '1', 9.2), ('Urkaregi', 163.7, 5.2, '3', 4.7)], s=[('Markina-Xemein', 122.4), ('Eibar', 143.1)]),
    'itz-2026-6': dict(L=135.4, c=[('Asentzio', 6.9, 5.4, '3', 6.7), ('Elosua', 34, 7.2, '2', 7.5), ('Azkarate', 50, 3.1, '3', 6.3), ('Elosua', 79, 7.2, '2', 7.5), ('Azkarate', 94.8, 3.1, '3', 6.3), ('Asentzio', 126.2, 7.3, '2', 5.1)], s=[('Elgoibar', 58.2), ('Elgoibar', 103.2)]),
    # Tour de Romandie 2025 : profils officiels ; « Chicco d'Oro », sprint à part
    'rom-2025-1': dict(L=194.4, c=[('Grindel', 28.2, 2.8, '3', 6), ('Mont-Crosin', 92, 2.45, '3', 6.9), ('Col des Pontins', 102.2, 4, '2', 8.5), ('Chaumont', 118.5, 3, '2', 11.9)], s=[('Sorvilier', 67.2), ('Salavaux', 155.3), (CHICCO, 169.2, 'rb')]),
    'rom-2025-2': dict(L=157, c=[('Col de la Tourne', 14.2, 11.2, '2', 6.5), ('Mauborget', 42.2, 9.9, '2', 5.4), ('Les Grattes', 88.5, 7.1, '3', 6.2), ('Chaumont', 109.1, 3, '2', 11.9)], s=[('Coffrane', 93.5), ('Cornaux', 129.3), (CHICCO, 133, 'rb')]),
    'rom-2025-3': dict(L=183.1, c=[('Montcherand', 18.6, 4.5, '3', 4), ('Cossonay', 54.5, 2.25, '3', 5.9), ('Cossonay', 107.3, 2.25, '3', 5.9), ('Col du Mollendruz', 143.2, 14.6, '2', 3.4)], s=[('Apples', 92), (CHICCO, 158.1, 'rb'), ('Apples', 167.4)]),
    'rom-2025-4': dict(L=127.4, c=[('Anzère', 22.4, 14.6, '1', 6.9), ('Lens', 35.3, 3.5, '3', 6.5), ('Nax', 76.4, 11.4, '1', 6.9), ('Suen', 84.2, 5.8, '3', 5.1), ('Thyon 2000', 127, 20.8, '1', 7.6)], s=[('Grône', 64.7), ('Vex', 99.3), (CHICCO, 108.6, 'rb')]),
    # Tour de Suisse : profils officiels ; « kilomètre Tissot », un sprint au début, un à la fin
    'suisse-2025-1': dict(L=129.4, c=[('Adligenswilerstrasse', 6.5, 3.8, '3'), ('Michaelskreuzstrasse', 24.5, None, '2'), ('Adligenswilerstrasse', 96.7, 3.8, '2'), ('Michaelskreuzstrasse', 114.7, None, '2')], s=tissot(80.6) + [('Küssnacht', 90.8)]),
    'suisse-2025-2': dict(L=177, c=[('Guggisberg', 126.7, None, '2'), ('Heitenried', 140.5, None, '3'), ('Rechthalten', 160.8, None, '3')], s=[('', 117.2)] + tissot(146.8)),
    'suisse-2025-3': dict(L=195.6, c=[('Knolhusen', 178.4, None, '2'), ('Büriswilen', 185.3, None, '3')], s=tissot(130.3) + [('Appenzell', 154.3)]),
    'suisse-2025-4': dict(L=193.2, c=[('Sufers', 129.6, None, '3'), ('Splügenpass', 146, None, '1')], s=tissot(137.3) + [('Chiavenna', 185.1)]),
    'suisse-2025-5': dict(L=183.5, c=[('Julierpass', 23.3, None, '1'), ('San Bernardino', 117.5, None, '1'), ('Castaneda', 161.8, None, '1'), ('Castaneda', 181.6, None, '1')], s=[('', 106.1)] + tissot(149.2)),
    'suisse-2025-6': dict(L=186.7, c=[('Wildhaus', 52.7, None, '2'), ('Hemberg', 75.4, None, '2')], s=[('', 129.2)] + tissot(151.2)),
    'suisse-2025-7': dict(L=207.3, c=[('Schwändi', 112.1, None, '2'), ('Bürgenstock', 190.2, None, '2'), ('Emmetten', 207.3, None, '3')], s=tissot(124) + [('', 155.5)]),
    'suisse-2026-1': dict(L=144, c=[('Buglio in Monte', 61, None, '2'), ('Triangia', 82.1, None, '2'), ('Ponte in Valtellina', 127.2, None, '3'), ('Bordighi', 139.5, None, '3')], s=tissot(69.7) + [('', 134.9)]),
    'suisse-2026-2': dict(L=157.7, c=[('Monte Ceneri', 16.3, None, '2'), ('Fanghi', 144.1, None, '3'), ('Via Consiglio Mezzano', 149.5, None, '3')], s=tissot(112.7) + [('Cugnasco', 134.7)]),
    'suisse-2026-3': dict(L=157.4, c=[('Wildhaus', 37, None, '1'), ('Schwägalp', 63, None, '1')], s=[('Rüthi', 115.6)] + tissot(140.3)),
    'suisse-2026-5': dict(L=150.7, c=[('Col de la Croix', 8.8, None, '2'), ('Col de la Croix', 58.3, None, 'HC'), ('Col de la Croix', 108.8, None, 'HC')], s=tissot(95.7) + [('Ollon', 141)]),
    # Renewi Tour : profils officiels ; « kilomètre vert », trois sprints en un kilomètre ; « Flandrien », sprints du classement de la combativité ; pas de classement de la montagne
    'renewi-2025-1': dict(L=182.6, c=[], s=[(FLANDRIEN, 48.3, 'rb'), (FLANDRIEN, 129.8, 'rb')] + vert(-25.3)), 'renewi-2025-2': dict(L=172.7, c=[], s=[(FLANDRIEN, 14.8, 'rb'), (FLANDRIEN, 114.5, 'rb')] + vert(-19.1)),
    'renewi-2025-3': dict(L=181.8, c=[], s=[(FLANDRIEN, 25.9, 'rb'), (FLANDRIEN, 120.9, 'rb')] + vert(-28.9)), 'renewi-2025-4': dict(L=198.5, c=[], s=[(FLANDRIEN, 51.2, 'rb'), (FLANDRIEN, 111.7, 'rb')] + vert(-56.4)),
    'renewi-2025-5': dict(L=184.7, c=[], s=[(FLANDRIEN, 75.6, 'rb'), (FLANDRIEN, 135, 'rb')] + vert(-22)),
    'renewi-2026-1': dict(L=188.3, c=[], s=[(FLANDRIEN, 130.5, 'rb'), (FLANDRIEN, 146.1, 'rb')] + vert(-21.7)), 'renewi-2026-2': dict(L=173.9, c=[], s=[(FLANDRIEN, 14.8, 'rb'), (FLANDRIEN, 115.7, 'rb')] + vert(-19.1)),
    'renewi-2026-3': dict(L=184.6, c=[], s=[(FLANDRIEN, 119.2, 'rb')] + vert(-28.5)), 'renewi-2026-4': dict(L=187.3, c=[], s=[(FLANDRIEN, 59.8, 'rb'), (FLANDRIEN, 129.5, 'rb')] + vert(-24.7)),
    'renewi-2026-5': dict(L=185, c=[], s=[(FLANDRIEN, 136.1, 'rb')] + vert(-23)),
}
