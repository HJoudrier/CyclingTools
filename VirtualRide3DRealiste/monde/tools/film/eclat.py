# efface, image par image, l'éclat blanc qui flotte à droite dans la vue subjective (plan « yeux », 1600x900) ; lancé par tourner.js
import os; D_=os.path.dirname(os.path.abspath(__file__)); os.makedirs(D_+'/travail',exist_ok=True); os.chdir(D_+'/travail')
import subprocess as sp,numpy as np
W,H=1600,900
r=sp.Popen(['ffmpeg','-v','error','-i','plans/yeux.mp4','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=sp.PIPE)
w=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1600x900','-r','30','-i','-','-c:v','libx264','-crf','12','-preset','fast','-pix_fmt','yuv420p','plans/yeux_net.mp4'],stdin=sp.PIPE)
n=0;tot=0
while True:
    b=r.stdout.read(W*H*3)
    if len(b)<W*H*3: break
    f=np.frombuffer(b,np.uint8).reshape(H,W,3).copy()
    x0,x1=1122,1262; z=f[630:,x0:x1].astype(float); med=np.median(z,axis=1,keepdims=True)
    m=(z.sum(2)-med.sum(2))>36
    for y in range(m.shape[0]):
        k=np.flatnonzero(m[y])
        k=k[(k>6)&(k<x1-x0-7)]
        if not len(k): continue
        a,c=max(0,k[0]-5),min(x1-x0-1,k[-1]+5)
        if c-a>70: continue
        t=np.linspace(0,1,c-a+1)[:,None]; z[y,a:c+1]=z[y,a]*(1-t)+z[y,c]*t; tot+=1
    f[630:,x0:x1]=z.clip(0,255).astype(np.uint8); w.stdin.write(f.tobytes()); n+=1
w.stdin.close(); w.wait(); print(n,'images',tot,'lignes')
os.replace('plans/yeux_net.mp4','plans/yeux.mp4')
