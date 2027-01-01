# assemble : plans étalonnés -> segments 1080p ; puis calque graphique, puis son
import os; D_=os.path.dirname(os.path.abspath(__file__)); os.makedirs(D_+'/travail',exist_ok=True); os.chdir(D_+'/travail')
import subprocess,sys
from concurrent.futures import ThreadPoolExecutor
G=open('../etalonnage.txt').read().strip(); os.makedirs('seg',exist_ok=True)
# (début, fin, plan ou None pour un écran, départ dans le plan), en secondes
L=[(0, 8, 'aube', 0), (8, 12, 'lac', 0.9), (12, 16, 'face', 0), (16, 21, 'dedans', 0.3), (21, 24, 'roues', 0), (24, 29, 'frotte', 0), (29, 36, None, 0), (36, 40, 'survol', 0), (40, 46, None, 0), (46, 50, 'alpes', 0), (50, 54, 'paves', 0), (54, 58, 'piste1', 0), (58, 62, 'piste2', 0), (62, 68, None, 0), (68, 72, 'femmes', 0), (72, 76, 'village', 0), (76, 80, 'route', 0), (80, 84, None, 0), (84, 88, 'yeux', 0), (88, 92, 'poursuite', 0), (92, 122, None, 0), (122, 127, 'danseuse', 0), (127, 131, 'profil', 0), (131, 137, 'attaque', 0), (137, 141, 'seul', 0), (141, 146, 'descente', 0), (146, 149, 'virage', 0), (149, 155, 'sprint', 0), (155, 158, 'coude', 0), (158, 161, 'ligne', 0.1), (161, 174, 'victoire2', 0)]
def images(f): return int(subprocess.run(['ffprobe','-v','error','-select_streams','v','-count_packets','-show_entries','stream=nb_read_packets','-of','csv=p=0',f],capture_output=True,text=True).stdout or 0)
def seg(x):
    i,(a,b,p,s)=x; f=f'seg/{i:02d}.mp4'; n=round((b-a)*30)
    enc=['-an','-r','30','-frames:v',str(n),'-c:v','libx264','-preset','veryfast','-crf','12','-pix_fmt','yuv420p','-video_track_timescale','15360',f]
    if p is None: c=['-f','lavfi','-i','color=0x181428:s=1920x1080:r=30',*enc]
    else:
        src=f'plans/{p}.mp4'
        if os.path.exists(f) and os.path.getmtime(f)>max(os.path.getmtime(src),os.path.getmtime('../etalonnage.txt')) and images(f)==n: return
        pre='setpts=N/30/TB,' if p=='victoire2' else f'trim=start={s},setpts=PTS-STARTPTS,'
        c=['-i',src,'-filter_complex',f'[0:v]{pre}tpad=stop_mode=clone:stop_duration=3,fps=30,format=gbrp,scale=1920:1080:flags=lanczos,{G},format=yuv420p',*enc]
    c[-1]=f+'.part.mp4'; subprocess.run(['ffmpeg','-v','error','-y',*c],check=True); os.replace(f+'.part.mp4',f)
    k=images(f); assert k==n,(f,k,n) # un segment trop court décalerait tout le reste
only=sys.argv[1:] 
J=[(i,x) for i,x in enumerate(L) if x[2] is None or os.path.exists(f'plans/{x[2]}.ok')]
with ThreadPoolExecutor(2) as e: list(e.map(seg,J))
print(len(J),'/',len(L),'segments')
manque=sorted({x[2] for x in L if x[2]}-{x[2] for _,x in J})
if 'final' in only and manque: sys.exit('plans à filmer : '+' '.join(manque))
if 'final' in only:
    open('seg/l.txt','w').write(''.join(f"file '{i:02d}.mp4'\n" for i in range(len(L))))
    subprocess.run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i','seg/l.txt','-framerate','30','-i','calque/%05d.png','-i','mix.wav','-filter_complex','[0:v][1:v]overlay=format=gbrp,format=yuv420p,split[v][w];[w]scale=1280:720:flags=lanczos[l]','-map','[v]','-map','2:a','-r','30','-t','174','-c:v','libx264','-preset','medium','-crf','18','-maxrate','14M','-bufsize','28M','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-c:a','aac','-b:a','256k','-movflags','+faststart','-metadata','title=Wattlas','wattlas-promo.mp4','-map','[l]','-map','2:a','-r','30','-t','174','-c:v','libx264','-preset','medium','-crf','21','-maxrate','3500k','-bufsize','7M','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-c:a','aac','-b:a','192k','-movflags','+faststart','-metadata','title=Wattlas','wattlas-promo-720p.mp4'],check=True)
