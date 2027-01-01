# Musique originale du film : 120 bpm, 174 s, fa majeur / ré mineur. Tout est synthétisé ici.
import os; D_=os.path.dirname(os.path.abspath(__file__)); os.makedirs(D_+'/travail',exist_ok=True); os.chdir(D_+'/travail')
import numpy as np, sys
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR=44100; DUR=176.0; N=int(SR*DUR); rng=np.random.default_rng(7)
B=.5; BAR=2.0
bus={k:np.zeros((N,2)) for k in('pad','arp','bass','drum','lead','fx')}
f=lambda m:440*2**((m-69)/12)
def filt(x,fc,kind='low',o=2): return sosfilt(butter(o,np.clip(np.array(fc)/(SR/2),1e-4,.99),kind,output='sos'),x,axis=0)
def put(b,x,t,g=1,pan=0):
    i=int(t*SR)
    if i>=N: return
    if x.ndim==1:
        a=(pan+1)*np.pi/4; x=np.stack([x*np.cos(a),x*np.sin(a)],1)*1.2
    n=min(len(x),N-i); bus[b][i:i+n]+=x[:n]*g
def env(n,a,d,s,r):
    a,d,r=int(a*SR),int(d*SR),int(r*SR); e=np.full(n,float(s)); a=min(a,n); e[:a]=np.linspace(0,1,a)
    k=min(d,n-a); e[a:a+k]=np.linspace(1,s,k) if k>0 else e[a:a+k]; r=min(r,n); e[-r:]*=np.linspace(1,0,r); return e
def saw(fr,n,ph=0):
    t=np.arange(n)/SR; p=(fr*t+ph)%1; dt=fr/SR; y=2*p-1
    m=p<dt; q=p[m]/dt; y[m]-=2*q-q*q-1
    m=p>1-dt; q=(p[m]-1)/dt; y[m]-=q*q+2*q+1
    return y
C={}
def supersaw(m,d,det=.11,v=5):
    n=int(d*SR); k=(m,n,det,v)
    if k not in C:
        L=np.zeros(n);R=np.zeros(n)
        for i in range(v):
            x=saw(f(m+det*(i-(v-1)/2)*2/(v-1)),n,rng.random()); p=i/(v-1); L+=x*(1-p*.8); R+=x*(.2+p*.8)
        C[k]=np.stack([L,R],1)/v
    return C[k]
def pluck(m,d=.5,br=1.):
    k=('p',m,d,br)
    if k not in C:
        n=int(d*SR); t=np.arange(n)/SR; fr=f(m); y=sum(np.sin(2*np.pi*fr*h*t+h)*np.exp(-t*(5+3.2*h/br))/h**1.1 for h in range(1,12) if fr*h<15000)
        C[k]=y*np.minimum(1,t/.002)*env(n,.001,.01,1,.03)*.5
    return C[k]
def bell(m,d=2.2):
    n=int(d*SR); t=np.arange(n)/SR; fr=f(m); return sum(a*np.sin(2*np.pi*fr*h*t)*np.exp(-t*k) for h,a,k in((1,1,1.6),(2.01,.45,2.6),(3.0,.25,4),(5.4,.12,7)))*np.minimum(1,t/.004)*.35
def kick():
    t=np.arange(int(.42*SR))/SR; ph=2*np.pi*np.cumsum(46+130*np.exp(-t*34))/SR; return np.tanh(1.6*np.sin(ph)*np.exp(-t*7))+.25*rng.standard_normal(len(t))*np.exp(-t*420)
def clap():
    t=np.arange(int(.3*SR))/SR; e=sum(np.where(t>=o,np.exp(-(t-o)*k),0) for o,k in((0,160),(.011,160),(.022,20))); return filt(filt(rng.standard_normal(len(t)),900,'high'),7000)*e*.6
def snare():
    t=np.arange(int(.26*SR))/SR; return .5*np.sin(2*np.pi*190*t)*np.exp(-t*26)+filt(rng.standard_normal(len(t)),1500,'high')*np.exp(-t*19)*.5
def hat(o=0):
    t=np.arange(int((.28 if o else .06)*SR))/SR; return filt(rng.standard_normal(len(t)),7500,'high',4)*np.exp(-t*(13 if o else 75))*.5
def tom(fr=82):
    t=np.arange(int(.9*SR))/SR; ph=2*np.pi*np.cumsum(fr*(1+.7*np.exp(-t*22)))/SR; return np.tanh(1.5*np.sin(ph)*np.exp(-t*4.6))+.18*filt(rng.standard_normal(len(t)),900)*np.exp(-t*20)
def impact():
    t=np.arange(int(3.6*SR))/SR; ph=2*np.pi*np.cumsum(34+60*np.exp(-t*9))/SR; return 1.2*np.sin(ph)*np.exp(-t*1.5)+filt(rng.standard_normal(len(t)),2600)*np.exp(-t*2.4)*.7
def crash():
    t=np.arange(int(3*SR))/SR; x=np.stack([rng.standard_normal(len(t)),rng.standard_normal(len(t))],1); return filt(x,4200,'high')*(np.exp(-t*1.7))[:,None]*.35
def riser(d):
    n=int(d*SR); k=np.linspace(0,1,n); x=rng.standard_normal((n,2)); y=np.zeros((n,2)); st=2048
    for i in range(0,n,st): # bruit qui s'ouvre
        fc=300+9000*(i/n)**2; y[i:i+st]=filt(x[max(0,i-400):i+st],[fc*.6,min(fc*1.6,19000)],'band')[-len(x[i:i+st]):]
    return y*(k**2.2)[:,None]*.9
def whoosh(d=.9):
    n=int(d*SR); k=np.linspace(0,1,n); x=filt(rng.standard_normal((n,2)),[300,3800],'band'); e=np.sin(np.pi*k**1.4)**2; p=np.stack([1-k*.7,.3+k*.7],1); return x*e[:,None]*p*.6
K,CL,SN,H,HO,IM=kick(),clap(),snare(),hat(),hat(1),impact(); TM=[tom(x) for x in(64,82,104,128)]
# --- accords : Si b, Fa, Do, Ré m
CH=[(46,[58,62,65,70]),(41,[57,60,65,69]),(48,[55,60,64,67]),(50,[57,62,65,69])]
VIC=[(41,[57,60,65,69]),(48,[55,60,64,67]),(50,[57,62,65,69]),(46,[58,62,65,70])]
def ch(b):
    return VIC[(b-74)%4] if b>=74 else CH[b%4]
TH=[[(74,3),(77,3),(81,2)],[(84,4),(81,2),(77,2)],[(79,3),(76,3),(79,2)],[(81,6),(77,1),(76,1)],[(74,3),(77,3),(82,2)],[(84,4),(86,2),(84,2)],[(88,3),(86,3),(84,2)],[(86,8)]]
TV=[[(81,3),(84,3),(89,2)],[(88,3),(84,3),(79,2)],[(86,3),(89,3),(86,2)],[(86,2),(84,2),(82,2),(84,2)]]
def lead(b,th,g,oct=0,d2=True):
    t=b*BAR
    for m,l in th:
        d=l*.25; n=int((d+.12)*SR); x=supersaw(m+oct,d+.12,.13,5)*env(n,.02,.12,.75,.12)[:,None]; x=filt(x,3600)
        put('lead',x,t,g); 
        if d2: put('lead',filt(supersaw(m-12+oct,d+.12,.1,5),2200)*env(n,.03,.1,.8,.12)[:,None],t,g*.7)
        t+=d
# --- sections : (première mesure, dernière exclue)
for nb in range(0,84):
    b=nb if nb<46 else nb-8 if nb<52 else nb-6; root,nt=ch(b); t=nb*BAR; sec='intro' if b<6 else 'A' if b<14.5 else 'B' if b<31 else 'A2' if b<46 else 'C' if b<55 else 'course' if b<68 else 'sprint' if b<74 else 'vic'
    # nappe
    fc={'intro':900+220*b,'A':2400,'B':1500,'A2':2000,'C':1000+120*(b-46),'course':2200,'sprint':2600+250*(b-68),'vic':5200}[sec]
    for m in nt:
        n=int(2.35*SR); put('pad',filt(supersaw(m,2.35),fc)*env(n,.35 if sec=='intro' else .06,.3,.8,.35)[:,None],t,.16 if sec!='vic' else .2)
    if sec=='vic':
        for m in nt: put('pad',filt(supersaw(m+12,2.3),6000)*env(int(2.3*SR),.03,.3,.7,.3)[:,None],t,.09)
    # arpège
    seq=[0,1,2,3,2,1,2,3] ; st=.25 if sec in('intro','C') else .125
    for i in range(int(BAR/st)):
        m=nt[seq[i%8]]+12; g={'intro':.2+.02*b,'A':.17,'B':.19,'A2':.17,'C':.22,'course':.16,'sprint':.2,'vic':.17}[sec]
        put('arp',pluck(m+(12 if i%8 in(3,7) and sec!='intro' else 0),.5,1.5 if sec in('A','course','sprint','vic') else 1),t+i*st,g*(1 if i%4==0 else .75),.5*np.sin(i*1.7+b))
    if sec=='intro' and b%2==0: put('arp',bell(nt[3]+12),t+.0,.35,-.2); put('arp',bell(nt[2]+12),t+1.5,.22,.3)
    if sec=='C':
        for i in range(8): put('drum',filt(H,9000,'low'),t+i*.25,.22 if i%2 else .34,.4)     # tic-tac
        for i in(0,3,6): put('bass',filt(saw(f(root-12),int(.3*SR)),500)*env(int(.3*SR),.005,.2,.2,.05),t+i*.25,.3)
    # basse
    if sec in('A','B','A2','course','sprint','vic'):
        for i in range(8):
            n=int(.24*SR); m=root-12+(12 if i%4==3 else 0); x=saw(f(m),n)+.8*np.sin(2*np.pi*f(m)*np.arange(n)/SR); put('bass',filt(x,520 if sec=='B' else 850)*env(n,.004,.12,.55,.04),t+i*.25,.3)
    # batterie
    if sec in('A','A2','course','sprint','vic','B'):
        for q in range(4):
            if not(sec=='B' and q in(1,3)): put('drum',K,t+q*B,.72)
            if q%2: put('drum',CL,t+q*B,.42,0); 
            if sec!='B' and q%2: put('drum',SN,t+q*B,.28)
        for i in range(16 if sec in('course','sprint','A','vic') else 8):
            s=BAR/(16 if sec in('course','sprint','A','vic') else 8); put('drum',H,t+i*s,(.2 if i%2 else .12)*(1.2 if sec=='vic' else 1),.35*(-1)**i)
        for q in range(4):
            if sec in('A','vic','sprint','course'): put('drum',HO,t+q*B+.25,.18,.2)
    if sec in('course','sprint'):
        for i,k,g in((0,0,.5),(3,1,.34),(6,2,.34),(8,0,.5),(11,1,.34),(13,2,.3),(14,3,.34)): put('drum',TM[k],t+i*.125,g,(k-1.5)*.3)
    if sec=='sprint':
        for i in range(16): put('drum',SN,t+i*.125,.05+.035*(b-68)*(1+i/16),.1)
# thème
for b in range(8): lead(6+b,TH[b],.15)
for b in range(8): lead(36+b,TH[b],.1,0,False); lead(44+b,TH[b],.13)
for b in range(8): lead(62+b,TH[b],.15)
for b in range(2): lead(70+b,TH[4+b],.15,0)
for b in range(4): lead(80+b,TV[b],.2)
# accord final tenu (156 → 163)
for m in [29,41,53,57,60,65,69,72,77]:
    d=7.; n=int(d*SR); put('pad',filt(supersaw(m,d),3600)*(env(n,.02,1,.8,3)*np.exp(-np.arange(n)/SR*.35))[:,None],168,.17)
for i,m in enumerate([65,69,72,77,81,84,89]): put('arp',bell(m+12,3),168+i*.125,.3,(i-3)*.2)
# accents
for t,g in((12,.9),(36,.4),(54,.5),(104,.5),(122,.9),(160,1.25),(168,1.)): put('fx',IM,t,g); put('fx',crash(),t,1*g)
for t in(29,62,80,92,131,149): put('fx',crash(),t,.5)
for a,b_ in((8,12),(33,36),(52,54),(116,122),(145,149),(153,160)): put('fx',riser(b_-a),a,.55)
for t in(8,16,21,24,29,36,40,46,50,58,62,68,72,76,80,84,88,92,99,104,109,114,127,131,137,141,146,149,155,158): put('fx',whoosh(),t-.5,.35)
# creux juste avant la ligne d'arrivée
# --- mixage
t=np.arange(N)/SR; duck=np.ones(N)
gain=np.ones(N); gain[int(104*SR):int(121.5*SR)]=1.7; gain[int(160*SR):int(168*SR)]=1.25; gain=np.convolve(gain,np.ones(4000)/4000,'same')
for b in range(6,84):
    if 52<=b<61: continue
    for q in range(4):
        i=int((b*BAR+q*B)*SR); n=int(.3*SR); duck[i:i+n]=np.minimum(duck[i:i+n],.45+.55*np.linspace(0,1,n)**.7)
L=int(2.6*SR); ir=rng.standard_normal((L,2))*np.exp(-np.arange(L)/SR*2.5)[:,None]; ir=filt(filt(ir,250,'high'),6500); ir/=np.sqrt((ir**2).sum(0))
def rev(x,g): return x+np.stack([fftconvolve(x[:,c],ir[:,c])[:N] for c in(0,1)],1)*g
dly=lambda x,d,g:(x+np.vstack([np.zeros((int(d*SR),2)),x[:-int(d*SR),::-1]])*g)
mix=rev(bus['pad'],.35)*duck[:,None]*1.0+rev(dly(bus['arp'],.375,.35),.3)*(.5+.5*duck[:,None])+bus['bass']*duck[:,None]+rev(dly(bus['lead'],.25,.22),.35)*(.6+.4*duck[:,None])+rev(bus['drum'],.06)+rev(bus['fx'],.3)
mix=mix*gain[:,None]; mix=filt(mix,28,'high'); mix/=np.percentile(np.abs(mix),99.7); mix=np.tanh(mix*.95)*.82
mix[-int(1.5*SR):]*=np.linspace(1,0,int(1.5*SR))[:,None]
wavfile.write('musique.wav',SR,(mix*32767).astype(np.int16)); 
for a in range(0,162,6): print(a,round(20*np.log10(np.sqrt((mix[a*SR:(a+6)*SR]**2).mean())+1e-9),1),end=' | ')
