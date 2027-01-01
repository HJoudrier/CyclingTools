"""Réécoute les voix enregistrées : chaque fichier est retranscrit par Gemini, puis comparé au texte. Montre les phrases avalées, changées ou dites deux fois.
Les nombres et les noms propres sont souvent écrits autrement : à relire, puis refaire avec « voix.py --net --seules id1,id2 ».

    python3 tools/ecouter.py --projet <identifiant du projet> [--seules id1,id2] [--recentes <minutes>] [--langue en]
"""
import argparse, base64, difflib, json, re, time, unicodedata, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
import voix

p = argparse.ArgumentParser()
p.add_argument('--projet', required=True)
p.add_argument('--seules', default='')
p.add_argument('--recentes', type=float, default=0, help='seulement les fichiers de moins de tant de minutes')
p.add_argument('--langue', choices=list(voix.LANGUES), default='fr')
A = p.parse_args()
voix.LANGUE[0] = A.langue
SEULES = set(filter(None, A.seules.split(',')))
SON = lambda r: voix.LANGUES[A.langue][0] / f"{r['id']}.mp3"
L = [r for r in voix.lignes() if SON(r).exists() and (not SEULES or r['id'] in SEULES) and (not A.recentes or time.time() - SON(r).stat().st_mtime < 60 * A.recentes)]


TETE = {'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + voix.os.environ['GOOGLE_JETON']} if voix.os.environ.get('GOOGLE_JETON') else {})}


def num(m):
    n=int(m)
    if A.langue=='en':
        u='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(); t='twenty thirty forty fifty sixty seventy eighty ninety'.split()
        return u[n] if n<20 else t[n//10-2]+(' '+u[n%10] if n%10 else '') if n<100 else u[n//100]+' hundred' if n<1000 and n%100==0 else m
    U='zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize'.split()
    if n<17: return U[n]
    if n<20: return 'dix '+U[n-10]
    if n<70: d,u=divmod(n,10); return {2:'vingt',3:'trente',4:'quarante',5:'cinquante',6:'soixante'}[d]+('' if not u else ' et un' if u==1 else ' '+U[u])
    return {75:'soixante quinze',100:'cent',200:'deux cents',300:'trois cents'}.get(n,m)
def norm(s):
    s=s.lower().replace('’',"'").replace('œ','oe')
    if A.langue=='en': s=re.sub(r'(\d+) ?km\b',r'\1 kilometres',re.sub(r'(\d+) ?m\b',r'\1 metres',s))
    s=re.sub(r'(\d+) ?(min|mn)\b',r'\1 minutes',s); s=re.sub(r'(\d+) ?s\b',r'\1 secondes',s); s=re.sub(r'(\d+) ?km\b',r'\1 kilomètres',s); s=re.sub(r'(\d+) ?m\b',r'\1 mètres',s)
    s=re.sub(r'\d+',lambda m:num(m[0]),s); s=''.join(c for c in unicodedata.normalize('NFD',s) if not unicodedata.combining(c)); s=re.sub(r'[^a-z]+',' ',s).split()
    return [re.sub(r'(ent|es|s|e|x|t|z|r)$','',w) or w for w in s]
def un(r):
    b=base64.b64encode(SON(r).read_bytes()).decode()
    c={'contents':[{'role':'user','parts':[{'inlineData':{'mimeType':'audio/mpeg','data':b}},{'text':'Transcris mot pour mot cet enregistrement en '+{'fr':'français','en':'anglais'}[A.langue]+', hésitations et mots répétés compris. Seulement la transcription.'}]}]}
    for k in range(6):
        try:
            a=json.load(urllib.request.urlopen(urllib.request.Request(f'https://aiplatform.googleapis.com/v1beta1/projects/{A.projet}/locations/global/publishers/google/models/gemini-3.8-flash:generateContent',json.dumps(c).encode(),TETE),timeout=60))
            T=a['candidates'][0]['content']['parts'][-1]['text'].strip(); break
        except urllib.error.HTTPError as e:
            if e.code in (401,403): return r,f'REFUS {e.code}',0
        except Exception: pass
        time.sleep(4*(k+1))
    else: return r,'(pas de réponse)',0
    return r,T,difflib.SequenceMatcher(None,''.join(norm(r['text'])),''.join(norm(T)),autojunk=False).ratio()
with ThreadPoolExecutor(24) as ex: R=list(ex.map(un,L))
bad=sorted([x for x in R if x[2]<0.97],key=lambda x:x[2]); print(len(R),'vérifiées,',len(bad),'à regarder')
for r,T,q in bad: print(f"{q:.2f} {r['id']}\n   écrit : {r['text']}\n   dit   : {T}")
