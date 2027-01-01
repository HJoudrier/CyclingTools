# mixage : musique + commentateurs du jeu (fichiers enregistrés) + foule + vent et roues
import os; D_=os.path.dirname(os.path.abspath(__file__)); os.makedirs(D_+'/travail',exist_ok=True); os.chdir(D_+'/travail')
import numpy as np, subprocess
from scipy.io import wavfile
from scipy.signal import butter,sosfilt,resample_poly
SR=44100; D=174; N=SR*D; M=D_+'/../../sons/'; rng=np.random.default_rng(3)
def lire(f,ch=1):
    r=subprocess.run(['ffmpeg','-v','error','-i',f,'-f','f32le','-ac',str(ch),'-ar',str(SR),'-'],capture_output=True,check=True).stdout; x=np.frombuffer(r,np.float32).astype(float); return x.reshape(-1,ch)
filt=lambda x,fc,k: sosfilt(butter(2,np.array(fc)/(SR/2),k,output='sos'),x,axis=0)
VOIX=[(1,'m16efo88'),(8.5,'mphk73j'),(12.6,'cy55igt'),(16.6,'c2fxqjw'),(20.9,'rttp4q2'),(25.3,'c13diwl4'),(30.2,'m1vsyq46'),(37.2,'m1ff5owu'),(41.6,'m143fxnb'),(46.6,'c1m21c9f'),(50.4,'m767wi7'),(54.4,'m16c6sv6'),(58.2,'mg2oj9x'),(64.2,'cong1ne'),(68.4,'c1nfl27p'),(76.5,'r1b15bgp'),(80.5,'chykdcg'),(84.4,'cyn7vfc'),(89,'mo36b4u'),(93.4,'cpnl9bh'),(100.2,'c1c0sd79'),(105.2,'cumdpr5'),(110.2,'cry0ral'),(115.4,'cn4uzer'),(123,'r96go9p'),(127.3,'czxx6tu'),(132.3,'m1ywr5zn'),(135.4,'c11gem0z'),(137.6,'mlpel98'),(141.2,'mxjyqg5'),(143.6,'cmpsz7u'),(147.1,'m8h46tu'),(149.3,'mfupmdk'),(152.25,'m1b6uhza'),(154.9,'mzxzhn5'),(157.6,'m10qktyv'),(160.15,'mw7j6g5'),(163.1,'c1x9vobu'),(167.7,'c1tl1xs7')]
v=np.zeros((N,1)); fin=0
for t,i in VOIX:
    x=lire(M+'voix/'+i+'.mp3'); a=np.abs(x).max(); act=x[np.abs(x)>a*.05]; x=x*(.12/np.sqrt((act**2).mean()))
    d=len(x)/SR
    if t<fin-.02: print('CHEVAUCHE',i,t,'précédent finit à',round(fin,2))
    fin=t+d; k=int(t*SR); v[k:k+len(x)]+=x[:N-k]
v=filt(v,90,'high'); v=np.tanh(v*2.2)/2.2
def boucle(f,n):
    x=lire(M+f); return np.tile(x,(n//len(x)+1,1))[:n]
am=np.zeros((N,2))
def pose(x,a,b,g,fi=.4,fo=.4):
    i,j=int(a*SR),min(N,int(b*SR)); n=j-i; x=x[:n]; e=np.ones(len(x)); p,q=int(fi*SR),int(fo*SR); e[:p]*=np.linspace(0,1,p); e[-q:]*=np.linspace(1,0,q); am[i:i+len(x)]+=(x if x.shape[1]==2 else np.repeat(x,2,1))*e[:,None]*g
def route(d,v): # souffle du vent et roulement
    n=int(d*SR); w=filt(rng.standard_normal((n,2)),[120,900],'band'); r=filt(rng.standard_normal((n,2)),[1800,5200],'band'); t=np.arange(n)/SR; m=1+.35*np.sin(2*np.pi*.7*t)+.2*np.sin(2*np.pi*1.9*t); return (w*.5+r*.11)*m[:,None]*v
def roueLibre(d,f): # cliquetis
    n=int(d*SR); x=np.zeros(n); p=SR/f
    for i in np.arange(0,n-200,p): i=int(i); x[i:i+160]+=np.sin(np.arange(160)*.62)*np.exp(-np.arange(160)/22)
    return np.repeat(x[:,None],2,1)
for a,b,g in((8,12,.05),(12,16,.12),(16,21,.16),(21,24,.24),(24,29,.18),(36,40,.06),(46,50,.1),(50,54,.16),(54,62,.12),(68,72,.12),(76,80,.08),(84,92,.13),(122,131,.07),(131,137,.1),(137,141,.1),(141,149,.3),(149,160,.2)): pose(route(b-a,1),a,b,g,.08,.08)
pose(roueLibre(5,62),141,146,.05,.05,.05); pose(roueLibre(3,48),146,149,.04,.05,.05)
n=rng.standard_normal((int(4*SR),2)); t=np.arange(len(n))/SR; pose(filt(n,[60,420],'band')*(.5+.5*np.sign(np.sin(2*np.pi*23*t)))[:,None],50,54,.25,.05,.05) # pavés
for f,a,b,g in(('clameur.mp3',54,62,.3),('clameur.mp3',88,92,.07),('clameur.mp3',122,137,.07),('clameur.mp3',149,160,.3),('clameur.mp3',159.6,174,.55),('applaudissements.mp3',160,172,.25)): pose(boucle(f,int((b-a)*SR)),a,b,g,.7 if a!=159.6 else .25,2.5 if b>=172 else .3)
pose(lire(M+'bravo.mp3'),160,168,.4,.1,1)
for f,a,g in(('oiseau-1.mp3',.3,.3),('oiseau-3.mp3',4.2,.2),('vache-1.mp3',36.6,.18),('mouton-1.mp3',38.3,.16)): x=lire(M+f); pose(x[:int(3.5*SR)],a,a+min(3.5,len(x)/SR),g,.05,.3)
def moy(x,k):
    c=np.cumsum(np.concatenate([np.zeros(k//2+1),x,np.zeros(k-k//2)])); return (c[k:]-c[:-k])[:len(x)]/k
sr,m=wavfile.read('musique.wav'); m=m[:N]/32768
env=np.abs(v[:,0]); k=int(.12*SR); env=moy(env,k); on=np.clip(env/.03,0,1); k=int(.3*SR); on=moy(on,k)
duck=(1-.52*on)[:,None]
x=m*.62*duck+am*(1-.3*on)[:,None]+np.repeat(v,2,1)*1.55
x=np.tanh(x*1.05)/1.02; x[-int(1.2*SR):]*=np.linspace(1,0,int(1.2*SR))[:,None]
wavfile.write('mix.wav',SR,(np.clip(x,-.98,.98)*32767).astype(np.int16))
vr=np.sqrt((v[env>.02]**2).mean())*1.55; mr=np.sqrt(((m*.62*duck)[env>.02]**2).mean()); print('voix/musique dB',round(20*np.log10(vr/mr),1))
