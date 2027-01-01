// Un « studio » : le monde 3D chargé une fois, qui filme les plans demandés en HTTP (lancé par tourner.js).
//   node studio.js <sortie> --monde "demo=marmottes&…" --port 9001 [--q haute]
//   curl "http://127.0.0.1:9001/?plans=sprint&taille=1600x900&fps=30"        -> <sortie>/sprint.mp4
//   curl "http://127.0.0.1:9001/?plans=sprint&images=0.1,0.5,0.9"            -> photos d'essai à 10, 50 et 90 % du plan
//   curl -G "http://127.0.0.1:9001/" --data-urlencode "js=return L.length"   -> valeur lue dans la page
// page.js, coureurs.js et plans.js sont relus à chaque demande : on retouche un plan sans recharger le monde.
const fs=require('fs'),http=require('http'),{spawn}=require('child_process');const {chromium}=require('playwright');const {servir}=require('./serveur.js');
const [,,out,...R]=process.argv,o={};for(let i=0;i<R.length;i+=2)o[R[i].slice(2)]=R[i+1];
const [w,h]=(o.taille||'960x540').split('x').map(Number),q=o.q||'haute';
(async()=>{fs.mkdirSync(out,{recursive:true});const site=await servir();
const world=o.monde;
const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const pg=await b.newPage({viewport:{width:w,height:h}});pg.on('pageerror',e=>console.log('ERR',String(e.stack||e).slice(0,600)));pg.on('console',m=>{if(m.type()==='error'&&!/404/.test(m.text()))console.log('CON',m.text().slice(0,400))});
const t0=Date.now(),T=()=>((Date.now()-t0)/1000).toFixed(0)+'s';
await pg.goto(`${site.url}VirtualRide3DRealiste/monde/index.html?capture=1&scale=1&style=anime&q=${q}&${world}`);
if(/piste=1/.test(world)){await pg.waitForFunction(()=>window.VR3R&&VR3R.driver);await pg.evaluate(()=>{VR3R.driver.onCourse({piste:true,key:'f',name:'Vélodrome',seed:5,me:{name:'Toi',color:'#ff6a1a'},nations:{},fans:[['#ff6a1a','#ffffff','#1d1a2b'],['#1f5fbf','#ffffff','#d8262f'],['#1d8a4f','#ffffff','#d8262f'],['#f2c230','#111111','#d8262f']]})})}
await pg.waitForFunction(()=>window.VR3R&&VR3R.ready,null,{timeout:280000,polling:300});

async function inject(){await pg.addScriptTag({content:fs.readFileSync(__dirname+'/page.js','utf8')});await pg.evaluate(()=>FILM.init());
 await pg.addScriptTag({content:'window.PLANS=(()=>{const module={exports:{}};'+fs.readFileSync(__dirname+'/coureurs.js','utf8')+fs.readFileSync(__dirname+'/plans.js','utf8')+';return module.exports})()'})}
let busy=Promise.resolve();
http.createServer((r,s)=>{const u=new URL(r.url,'http://x'),g=k=>u.searchParams.get(k);
 const job=busy.then(async()=>{const L=[];if(g('js'))return JSON.stringify(await pg.evaluate('(()=>{const W=VR3R.world,P=W.path,R=W.route,L=W.landscape,A=VR3R;'+g('js')+'})()'))+'\n';const t00=Date.now();try{await pg.setViewportSize((([a,b])=>({width:+a,height:+b}))((g('taille')||'960x540').split('x')));await pg.waitForTimeout(150);await inject();
  for(const id of g('plans').split(',')){const dur=await pg.evaluate(i=>PLANS[i].dur,id);const ms=await pg.evaluate(i=>FILM.load(PLANS[i]),id);const t1=Date.now();
   if(g('images')){let prev=0;for(const k of g('images').split(',')){const tt=+k*dur,n=Math.max(1,Math.round((tt-prev)*12));prev=tt;
     const d=await pg.evaluate(async([n,dt])=>{for(let i=0;i<n-1;i++)FILM.lite(dt);await new Promise(r=>setTimeout(r,120));FILM.lite(1e-3);FILM.step(1e-3);return FILM.frame(1e-3)},[n,1/12]);fs.writeFileSync(`${out}/${id}_${k}.jpg`,Buffer.from(d.split(',')[1],'base64'))}L.push(id+' terrain '+ms+' '+(Date.now()-t1)+'ms')}
   else{const F=+(g('fps')||30),f=`${out}/${id}`,ff=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-framerate',F,'-c:v','mjpeg','-i','-','-c:v','libx264','-preset','veryfast','-crf','14','-pix_fmt','yuv420p',f+'.tmp.mp4'],{stdio:['pipe','inherit','inherit']});
    const n=Math.round(dur*F);for(let i=0;i<n;i++){const d=await pg.evaluate(dt=>FILM.frame(dt),1/F);if(!ff.stdin.write(Buffer.from(d.split(',')[1],'base64')))await new Promise(r=>ff.stdin.once('drain',r))}
    ff.stdin.end();await new Promise(r=>ff.on('close',r));fs.renameSync(f+'.tmp.mp4',f+'.mp4');const m=id+' '+n+' images '+((Date.now()-t1)/n).toFixed(0)+' ms/image';console.log(m,T());L.push(m)}}
  }catch(e){L.push('ERREUR '+String(e.stack||e).slice(0,500))}return L.join('\n')+'\n'+((Date.now()-t00)/1000).toFixed(0)+' s\n'});
 busy=job.catch(()=>{});job.then(x=>s.end(x))}).listen(+o.port,'127.0.0.1',()=>console.log('pret',T()))
})().catch(e=>{console.error(e);process.exit(1)})
