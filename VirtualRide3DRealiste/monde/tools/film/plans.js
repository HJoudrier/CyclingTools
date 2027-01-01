// Les plans du film : monde, durée (s), coureurs, caméra (position c, visée l, focale mm), en fonction du temps t.
// Relu par studio.js à chaque demande ; l'ordre et la durée à l'écran sont dans montage.py.
const M='demo=marmottes&seed=1234&doy=196&n=1&at=700',T='demo=tdf-2026-20@24&seed=1234&doy=205&n=1&at=8600',C='demo=campagne&seed=1234&doy=180&n=1&at=2400',R='demo=pr-2026@20&doy=102&n=1&at=3000',V='pyr&piste=1';
const Z=250; // début du tracé
const run=(s0,v)=>t=>Z+s0+v*t;
const B=(s0,v)=>({s0,base:run(s0,v),v0:v});
module.exports={
 // ---- ouverture
 aube:{world:T,dur:8,...B(12985,10.5),hour:18.9,near:1800,cast:f=>[f.me({ds:-900}),...f.bunch(44,{cols:4,seed:3})],star:'p3_0',
  cam:(t,f)=>{const k=f.ss(t/8),s=Z+13000;return{c:[s-90+34*k,60-22*k,44-22*k],l:[s+150-20*k,-120+50*k,8-6*k],mm:f.mix(22,27,k),f:11,shake:.1}}},
 lac:{world:T,dur:5,...B(13110,10.5),hour:18.6,near:1800,cast:f=>[f.me({ds:-900}),...f.bunch(44,{cols:4,seed:3})],star:'p3_0',
  cam:(t,f)=>{const s=f.base(t);return{c:[s-22+t*1.5,34-t*2.2,13-t*1.2],l:[s-2,-30,2.5],mm:27,f:9,shake:.2}}},
 face:{world:M,dur:4,...B(980,11.5),hour:16,cast:f=>[f.me({ds:-3.6,l0:.5}),...f.bunch(38,{cols:5,seed:5})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+17-t*.7,-1.6+t*.25,.75],l:[s+2,.1,1.0],mm:62,f:2.8,shake:.7}}},
 // ---- dans le peloton
 dedans:{world:M,dur:5.5,...B(1250,13),hour:17.4,cast:f=>[f.me({ds:-3.3,l0:-.35}),...f.bunch(44,{cols:5,seed:11,gap:.68,jitter:1.6})],
  cam:(t,f)=>{const s=f.base(t);return{c:[s-10.4+t*.9,.33+.16*Math.sin(t*.9),1.62],l:[s-1+t*.9,-.1,1.05],mm:21,f:5.6,shake:1.5,roll:.02*Math.sin(t*1.1)}}},
 roues:{world:M,dur:3,...B(1420,13.5),hour:17.4,cast:f=>[f.me({ds:-5.6,l0:1.3}),...f.bunch(40,{cols:5,seed:13,jitter:1.3})],
  cam:(t,f)=>{const s=f.base(t);return{c:[s-7.5+t*1.5,2.55,.42],l:[s-3.6+t*1.3,.5,.62],mm:26,f:4,shake:1.6}}},
 frotte:{world:M,dur:5,...B(1700,13),hour:17.6,cast:f=>[f.me({ds:0,l0:0,j:.3}),{...f.bunch(1,{seed:21})[0],ds:-.15,l0:.62,j:.2},...f.bunch(30,{cols:5,seed:22,ds0:-2.3,gap:.64,jitter:1.4})],
  move:(r,t)=>{const h=Math.sin(t*2.6)*Math.exp(-((t-2.2)**2)/2.5);return r.id==='me'?{lat:.13*h}:r.id==='p21_0'?{lat:-.17*Math.abs(h)}:{}},
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+5.2-t*.35,-1.5+t*.3,1.25],l:[s-.1,.3,1.08],mm:42,f:2.8,shake:1.1}}},
 // ---- parcours tracé → monde
 survol:{world:M,dur:4,...B(5590,12),hour:9,near:1800,cast:f=>[f.me({ds:0}),...f.bunch(38,{cols:4,seed:3})],
  cam:(t,f)=>{const k=f.ss(t/5),s=f.base(t);return{c:[s-62+22*k,16-12*k,33-9*k],l:[s+58,-26+16*k,2],mm:f.mix(21,26,k),f:11,shake:.15}}},
 village:{world:C,dur:4,...B(1690,12),hour:18.9,near:1800,cast:f=>[f.me({ds:-900}),...f.bunch(38,{cols:4,seed:3})],star:'p3_0',
  cam:(t,f)=>{const s=Z+1700+t*7;return{c:[s-60,-40+t*2,27-t*1.6],l:[s+60,110,0],mm:23,f:11,shake:.1}}},
 // ---- World Tour
 alpes:{world:T,dur:4,...B(13050,10),hour:18.2,near:1600,cast:f=>[f.me({ds:-900}),...f.bunch(32,{cols:4,seed:41,names:MEN,pos:'hoods'})],star:'p41_0',
    cam:(t,f)=>{const s=f.foc.s;return{c:[s+13-t*.6,-3.6+t*.3,1.5+t*.35],l:[s-1,.2,1.25],mm:36,f:5.6,shake:.5}}},
 paves:{world:R,dur:4,...B(3300,12),hour:16.8,near:900,cast:f=>[f.me({ds:-900}),...f.bunch(26,{cols:3,seed:51,names:MEN,gap:.72,pos:'hoods',row:2.3})],star:'p51_0',
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+12-t*.9,-1.7,.55],l:[s,.1,1.0],mm:44,f:2.8,shake:2.6}}},
 // ---- adversaires
 femmes:{world:C,dur:4,...B(700,11.5),hour:18.6,near:900,cast:f=>[f.me({ds:-900}),...f.bunch(34,{cols:5,seed:61,names:WOMEN,sex:'f'})],star:'p61_0',
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+8.5-t*1.5,-3.6,1.15],l:[s-1-t*.9,0,1.05],mm:38,f:3.2,shake:.7}}},
 route:{world:C,dur:4,...B(6180,9.2),hour:18.4,near:900,cast:f=>[f.me({ds:0,l0:.1,pos:'hoods'}),...[0,1,2].map(i=>({...f.bunch(1,{seed:71+i})[0],ds:[3.2,-2.9,6.2][i],l0:[.9,.85,-.2][i],pos:'hoods'}))],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+1.5-t*.5,-5.4,1.5],l:[s+1.7,.2,1.0],mm:30,f:5,shake:.5}}},
 // ---- home trainer / jeu
 yeux:{world:M,dur:4,...B(5640,15),hour:9,mode:'rider',near:1500,cast:f=>[f.me({ds:0,l0:.3,pos:'hoods'}),...f.bunch(12,{cols:3,seed:81,ds0:13,gap:.95,row:2.8})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s-.1,f.foc.lat,1.66],l:[s+9,f.foc.lat*.6,-.9],mm:15,f:8,near:.34,shake:1.2}}},
 poursuite:{world:M,dur:4,...B(6150,13),hour:17.6,cast:f=>[f.me({ds:0,l0:.3}),...f.bunch(14,{cols:4,seed:83,ds0:13})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s-4.6,-.25,1.85],l:[s+12,.1,.9],mm:21,f:6,shake:.6}}},
 // ---- la course
 danseuse:{world:M,dur:5,...B(3050,5.4),hour:17.9,near:1100,cast:f=>[f.me({ds:0,l0:-.3,pos:'stand',P:400}),...f.bunch(5,{cols:2,seed:91,ds0:-1.9,gap:1.0,pos:'stand',P:390,row:2.1}),...f.bunch(16,{cols:3,seed:92,ds0:-9,gap:.9,pos:'hoods'})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+6.2-t*.35,-2.1+t*.28,.7+.1*t],l:[s-.2,.05,1.18],mm:36,f:3.2,shake:.8}}},
 profil:{world:M,dur:4,...B(4620,5.6),hour:18.2,near:1500,cast:f=>[f.me({ds:0,l0:-1.1,pos:'stand',P:410}),...f.bunch(6,{cols:2,seed:95,ds0:-1.9,gap:.8,lat0:-1,pos:'stand',P:390,row:2.1})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+.8+t*.3,3.2,.8],l:[s-.9,-1,1.2],mm:24,f:5.6,shake:.5}}},
 attaque:{world:M,dur:6,...B(4900,6.4),hour:18.3,near:1100,cast:f=>[f.me({ds:-2.6,l0:1.2,pos:'hoods'}),...f.bunch(16,{cols:3,seed:101,gap:.85,pos:'hoods'})],
  move:(r,t,f)=>{if(r.id!=='me')return t>3.2&&r.ds>-3?{pos:'stand',P:420,ds:.35*(t-3.2)**2*.5}:{};const u=Math.max(0,t-1.1);return{pos:u>0?'sprint':'hoods',P:u>0?900:300,ds:u<3?.62*u*u:.62*9+3.72*(u-3),lat:-.5*f.ss((t-1.9)/2)+.35*f.ss(u/.7)}},
  cam:(t,f)=>{const b=f.base(t),s=f.mix(b-1.2,f.foc.s,f.ss((t-1.3)/1.5));return{c:[s+8.5-.3*t,-1.7,1.05],l:[s-.6,.45,1.12],mm:f.mix(34,40,f.ss(t/5)),f:3.2,shake:1}}},
 seul:{world:M,dur:4,...B(5290,8),hour:18.4,near:1600,cast:f=>[f.me({ds:0,l0:.1,pos:'aero'}),...f.bunch(18,{cols:3,seed:111,ds0:-42,gap:.85})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+10+t*.5,-3.4-t*1.1,1.5+t*1.1],l:[s-7,.3,1.6],mm:30,f:8,shake:.4}}},
 descente:{world:M,dur:5,...B(5900,19),hour:18.5,near:1300,cast:f=>[f.me({ds:0,l0:0,pos:'tuck',P:0}),...f.bunch(4,{cols:1,seed:121,ds0:-7,row:4,pos:'drops',P:0})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s-3.6,.5*Math.sin(t*.7),1.0],l:[s+10,0,.5],mm:18,f:8,shake:2,roll:.03*Math.sin(t*.9)}}},
 virage:{world:M,dur:3,...B(6320,18),hour:18.5,near:1300,cast:f=>[f.me({ds:0,l0:0,pos:'drops',P:0}),...f.bunch(4,{cols:1,seed:123,ds0:-7,row:4,pos:'drops',P:0})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+6.5,1.9,.8],l:[s,.1,.85],mm:27,f:5,shake:1.6}}},
 sprint:{world:M,dur:6,...B(7150,17.5),hour:16,near:900,cast:f=>[f.me({ds:-2.2,l0:.15,pos:'sprint',P:1150}),...f.bunch(7,{cols:4,seed:131,gap:.95,pos:'sprint',P:1100,row:2.6,jitter:2}),...f.bunch(14,{cols:4,seed:132,ds0:-7,gap:.8,pos:'drops',P:600})],
  move:(r,t,f)=>r.id==='me'?{pos:'sprint',ds:3.1*f.ss(t/5.5)}:{},
  cam:(t,f)=>{const s=f.base(t);return{c:[s+13-t*.55,-1.3+t*.1,.7],l:[s-.4,.1,1.0],mm:54,f:2.8,shake:1.4}}},
 coude:{world:M,dur:3,...B(7290,18),hour:16,near:900,cast:f=>[f.me({ds:-.5,l0:-.5,pos:'sprint',P:1150}),...f.bunch(6,{cols:3,seed:135,gap:.95,lat0:1.1,pos:'sprint',P:1100,row:2.6,jitter:2})],
  move:(r,t)=>r.id==='me'?{pos:'sprint',ds:.5*t}:{},
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+3.3-t*.35,-2.35+t*.12,.95],l:[s-.35,.5,1.0],mm:25,f:3.2,shake:1.8}}},
 ligne:{world:M,dur:3.1,s0:7300,base:t=>Z+7644-36+17.2*t,v0:17,hour:16,near:900,cast:f=>[f.me({ds:0,l0:-.3,pos:'sprint',P:1150}),...f.bunch(6,{cols:3,seed:137,ds0:-1.3,gap:1,pos:'sprint',P:1100,row:2.7,jitter:1.5})],cel:'Les bras au ciel',
  move:(r,t)=>r.id==='me'?{pos:'sprint',...(t>1.9?{toLine:5,pl:1}:{})}:{},
  cam:(t,f)=>{const e=f.sEnd,k=f.ss((t-.2)/2.3);const c=e+25+1.5*k,d=Math.max(4,c-f.foc.s);return{c:[c,-2,1.1],l:[f.foc.s,f.foc.lat*.6+.1,1.2],mm:Math.min(230,24*f.mix(.34,.66,k)*d/1.8),f:4.5,shake:.5}}},
 victoire:{world:M,dur:7,...B(7160,9),hour:16,near:900,rim:2.2,cast:f=>[f.me({ds:0,l0:0,pos:'hoods',P:120}),...f.bunch(6,{cols:3,seed:141,ds0:-11,gap:1.1,pos:'hoods',P:100,row:3})],cel:'Les bras en V',
  move:(r,t)=>r.id==='me'?{pos:'hoods',...(t>-.9?{toLine:5,pl:1}:{})}:{},
  cam:(t,f)=>{const s=f.foc.s,k=f.ss(t/7);return{c:[s+6.4-2.6*k,-1.5+1.1*k,1.0+.35*k],l:[s,0,1.25+.12*k],mm:f.mix(34,42,k),f:2.8,shake:.4}}},
 // ---- vélodrome
 piste1:{world:V,dur:4,s0:0,base:t=>40+16.5*t,v0:16.5,cast:f=>[f.me({ds:-4,l0:.7,pos:'drops'}),...f.bunch(12,{cols:2,seed:151,lat0:1.2,gap:1,row:2.1,pos:'drops'})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s-6.5,2.6,2.3],l:[s+7,1.0,.7],mm:21,shake:.6}}},
 piste2:{world:V,dur:4,s0:0,base:t=>95+16.5*t,v0:16.5,cast:f=>[f.me({ds:-.5,l0:.8,pos:'drops'}),...f.bunch(14,{cols:2,seed:153,lat0:1.6,gap:1,row:2.1,pos:'drops'})],
  cam:(t,f)=>{const s=f.foc.s;return{c:[s+8-t*.5,-1.6,1.1],l:[s,1,1.0],mm:34,shake:.7}}},
};
// le ralenti final : le même plan, filmé à 50 images/s et monté à 30
module.exports.victoire2={...module.exports.victoire,fps:50};
