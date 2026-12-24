/* ================= r160: ukuran pola (mm) dari garis pola CLO: titik sudut dicari dari bentuk garisnya, jadi berlaku juga untuk pola & kategori milik pengguna.
   Semua angka = garis pola (tanpa kampuh). Bagian yang tidak ada / tidak dikenali → null (ditampilkan "tidak ada"), tidak pernah ditebak. ================= */
/* garis luar satu pola, tegak (y ke atas), dalam mm: {p:[[x,y,sudut?]…], box} */
function ukGaris(pt,turn){const[a,b,c,d,e,f]=pt.aff,D=a*d-b*c,inv=q=>[(d*(q[0]-e)-c*(q[1]-f))/D,(-b*(q[0]-e)+a*(q[1]-f))/D];let o=[],cur=null;
  const add=(q,v)=>{const l=o[o.length-1];if(l&&Math.hypot(l[0]-q[0],l[1]-q[1])<.05){l[2]=l[2]||v;return}o.push([q[0],q[1],v])};
  pt.path.forEach(s=>{if(s[0]==='M'){cur=inv(s[1]);add(cur,1);return}const B=inv(s[s.length-1]);if(s[0]==='C'){const p=inv(s[1]),q=inv(s[2]);for(let i=1;i<48;i++){const t=i/48,u=1-t;add([u*u*u*cur[0]+3*u*u*t*p[0]+3*u*t*t*q[0]+t*t*t*B[0],u*u*u*cur[1]+3*u*u*t*p[1]+3*u*t*t*q[1]+t*t*t*B[1]],0)}}add(B,1);cur=B});
  if(o.length>1&&Math.hypot(o[0][0]-o[o.length-1][0],o[0][1]-o[o.length-1][1])<.05)o.pop();
  for(let k=0;k<((turn||0)%4+4)%4;k++)o=o.map(q=>[-q[1],q[0],q[2]]);
  let A=0;o.forEach((q,i)=>{const r=o[(i+1)%o.length];A+=q[0]*r[1]-r[0]*q[1]});if(A<0)o.reverse();/* berlawanan arah jarum jam */
  const xs=o.map(q=>q[0]),ys=o.map(q=>q[1]);return{p:o,n:o.length,x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)}}
/* arah bagian: putaran kelipatan 90° supaya "atas" (atau pangkal lengan) benar-benar di atas, dibaca dari bentuk 3D-nya */
function ukPutar(pt,val){let n=pt.tex.length/2,mx=0,my=0,mv=0;const v=new Float64Array(n);for(let i=0;i<n;i++){v[i]=val(pt.pos[3*i],pt.pos[3*i+1],pt.pos[3*i+2]);mx+=pt.tex[2*i]/n;my+=pt.tex[2*i+1]/n;mv+=v[i]/n}
  let xx=0,xy=0,yy=0,xv=0,yv=0;for(let i=0;i<n;i++){const x=pt.tex[2*i]-mx,y=pt.tex[2*i+1]-my,w=v[i]-mv;xx+=x*x;xy+=x*y;yy+=y*y;xv+=x*w;yv+=y*w}
  const D=xx*yy-xy*xy;if(!(D>0))return 0;const gx=(xv*yy-yv*xy)/D,gy=(yv*xx-xv*xy)/D;return Math.round((Math.PI/2-Math.atan2(gy,gx))/(Math.PI/2))}
const ukD=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
/* sudut cembung (belokan > 18°): [{i,x,y,t}] urut keliling */
function ukSudut(G){const p=G.p,n=G.n,R=[];const far=(i,s)=>{let j=i,d=0;while(d<6){const k=(j+s+n)%n;d+=ukD(p[j],p[k]);j=k;if(j===i)break}return p[j]};
  for(let i=0;i<n;i++){if(!p[i][2])continue;const a=far(i,-1),b=far(i,1),u=Math.atan2(p[i][1]-a[1],p[i][0]-a[0]),w=Math.atan2(b[1]-p[i][1],b[0]-p[i][0]);let t=(w-u)*180/Math.PI;while(t>180)t-=360;while(t<-180)t+=360;if(t>18)R.push(Object.assign([p[i][0],p[i][1]],{i,x:p[i][0],y:p[i][1],t}))}return R}
/* titik potong garis tegak x dengan garis luar: [{y,i,q}] dari atas ke bawah */
function ukTegak(G,x){const p=G.p,n=G.n,R=[];for(let i=0;i<n;i++){const a=p[i],b=p[(i+1)%n];if((a[0]<=x)===(b[0]<=x))continue;const t=(x-a[0])/(b[0]-a[0]);R.push({x,y:a[1]+t*(b[1]-a[1]),i,t})}return R.sort((a,b)=>b.y-a.y)}
/* panjang menyusuri garis luar dari titik A ke B ({i,t}), arah s=+1/-1 */
function ukSusur(G,A,B,s){const p=G.p,n=G.n,P=q=>{const a=p[q.i],b=p[(q.i+1)%n],t=q.t||0;return[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]};const ps=[P(A)];let k=s>0?(A.i+1)%n:(A.t?A.i:(A.i-1+n)%n);const end=s>0?B.i:(B.t?(B.i+1)%n:B.i);
  if(!(A.i===B.i&&(B.t||0)>=(A.t||0)===(s>0)))for(let c=0;c<=n;c++){ps.push(p[k]);if(k===end)break;k=(k+s+n)%n}ps.push(P(B));let L=0;for(let i=1;i<ps.length;i++)L+=ukD(ps[i-1],ps[i]);return{L,ps}}
/* titik pada jarak L menyusuri garis luar dari titik sudut ke-i */
function ukMaju(G,i,s,L){const p=G.p,n=G.n;let j=i;for(let c=0;c<n;c++){const k=(j+s+n)%n,d=ukD(p[j],p[k]);if(L<=d){const t=d?L/d:0;return[p[j][0]+t*(p[k][0]-p[j][0]),p[j][1]+t*(p[k][1]-p[j][1])]}L-=d;j=k}return null}
function ukBadan(G){const C=ukSudut(G),xc=(G.x0+G.x1)/2,H=G.y1-G.y0,o={G,xc};
  const sd=s=>{const S=C.filter(c=>(c.x-xc)*s>0),nk=S.filter(c=>c.y>G.y1-H*.3).sort((a,b)=>b.y-a.y||Math.abs(a.x-xc)-Math.abs(b.x-xc))[0],up=S.filter(c=>c.y>G.y0+H*.35),ua=up.sort((a,b)=>Math.abs(b.x-xc)-Math.abs(a.x-xc))[0];if(!nk||!ua||nk===ua)return null;
    const sh=S.filter(c=>c!==nk&&c!==ua&&c.y>ua.y+H*.05&&c.y<=nk.y+1&&Math.abs(c.x-xc)>Math.abs(nk.x-xc)).sort((a,b)=>b.y-a.y)[0]||null,bt=S.filter(c=>c.y<ua.y-H*.2).sort((a,b)=>Math.abs(b.x-xc)-Math.abs(a.x-xc))[0]||null;return{nk,ua,sh,bt}};
  o.r=sd(1);o.l=sd(-1);if(!o.r||!o.l)return null;o.nk=ukTegak(G,xc)[0]||null;const b=ukTegak(G,xc);o.bc=b[b.length-1]||null;return o}
function ukLengan(G){const C=ukSudut(G),H=G.y1-G.y0,xc=(G.x0+G.x1)/2,o={G};const w=s=>C.filter(c=>(c.x-xc)*s>0&&c.y>G.y0+H*.15).sort((a,b)=>(b.x-a.x)*s)[0],b=s=>C.filter(c=>c.y<G.y0+H*.15&&(c.x-xc)*s>0).sort((a,b)=>a.y-b.y||(b.x-a.x)*s)[0];
  o.a=w(-1);o.b=w(1);o.c=b(-1);o.d=b(1);if(!o.a||!o.b||!o.c||!o.d)return null;let t=G.p[0];G.p.forEach(q=>{if(q[1]>t[1])t=q});const v=ukTegak(G,Math.max(G.x0+.01,Math.min(G.x1-.01,t[0])));o.top=t;o.bot=[t[0],Math.min(...v.map(q=>q.y))];return o}
/* kaki: titik selangkangan = titik terluar kiri & kanan; sudut atas = sudut paling tajam di tiap sisi; ujung bawah = dua sudut terbawah */
function ukKaki(G,pt,zOf){const o=ukLengan(G);if(!o)return null;const C=ukSudut(G),xc=(G.x0+G.x1)/2,up=s=>C.filter(c=>(c.x-xc)*s>0&&c.y>Math.max(o.a.y,o.b.y)+(G.y1-Math.max(o.a.y,o.b.y))*.4).sort((a,b)=>b.t-a.t)[0];o.ul=up(-1);o.ur=up(1);if(!o.ul||!o.ur)return null;
  /* sudut depan = yang posisi 3D-nya lebih ke depan */const zl=zOf(o.ul),zr=zOf(o.ur);o.fr=zl>zr?o.ul:o.ur;o.bk=zl>zr?o.ur:o.ul;return o}
function ukUkur(st,kind){const ids=mapPatternIds(st.patterns),pt=(...a)=>{for(const id of a){const i=ids.indexOf(id);if(i>=0&&st.patterns[i].visible!==false&&st.patterns[i].path.length>2)return st.patterns[i]}return null},R={v:{},g:{}},V=R.v,g=R.g;
  const F=pt('torsoF'),B=pt('torsoB'),S=pt('sleeveR','longR','sleeveL','longL'),L=pt('legR','legL'),K=pt('cuffR','cuffL'),N=pt('collar');const tegak=p=>ukGaris(p,ukPutar(p,(x,y)=>y)),T=(n,f)=>{try{return f()}catch(e){console.warn('ukur',n,e);return null}};
  const f=F&&T('depan',()=>ukBadan(tegak(F))),b=B&&T('belakang',()=>ukBadan(tegak(B)));g.f=f;g.b=b;
  /* pola badan terbelah (mis. ritsleting): lebarnya bukan lebar penuh */
  const wd=o=>o?ukD(o.l.ua,o.r.ua):null;let wf=wd(f),wb=wd(b);if(wf&&wb){if(wf<wb*.7){wf=null;R.belah='depan'}else if(wb<wf*.7){wb=null;R.belah='belakang'}}
  V.dadaD=wf;V.dadaB=wb;V.dada=wf&&wb?wf+wb:null;const bw=o=>o&&o.l.bt&&o.r.bt?ukD(o.l.bt,o.r.bt):null;V.bawahD=wf&&bw(f);V.bawahB=wb&&bw(b);V.bawah=V.bawahD&&V.bawahB?V.bawahD+V.bawahB:null;
  R.raglan=!!(f&&b&&!f.r.sh&&!f.l.sh&&!b.r.sh&&!b.l.sh);const bs=[b,f].find(o=>o&&o.l.sh&&o.r.sh);V.bahu=bs&&!R.belah?ukD(bs.l.sh,bs.r.sh):null;R.bahuDi=bs===b?'b':'f';
  /* panjang badan: dari ujung leher (samping) lurus ke bawah */
  const down=o=>{if(!o)return null;let s=o.r.nk.y>=o.l.nk.y-2?o.r:o.l;/* titik teratas pola, juga bila bukan sudut */if(o.G.y1>s.nk.y+.5){const t=o.G.p.reduce((a,q)=>q[1]>a[1]?q:a),z=t[0]>=o.xc?o.r:o.l;s=o[z===o.r?'r':'l']={...z,nk:{x:t[0],y:t[1]}}}const x=s.nk.x+(s===o.r?.02:-.02),q=ukTegak(o.G,x),e=q[q.length-1];return e?{s:s===o.r?1:-1,x:s.nk.x,y:s.nk.y,e,L:s.nk.y-e.y}:null};
  g.df=T('pj depan',()=>down(f));g.db=T('pj belakang',()=>down(b));V.badanD=g.df&&g.df.L;V.badanB=g.db&&g.db.L;
  let cen=[0,0,0];[F,B].forEach(p=>{if(p){const n=p.pos.length/3;for(let i=0;i<n;i++)for(let a=0;a<3;a++)cen[a]+=p.pos[3*i+a]/n/((F&&B)?2:1)}});
  const s=S&&(F||B)&&T('lengan',()=>ukLengan(ukGaris(S,ukPutar(S,(x,y)=>y-Math.abs(x-cen[0])))));g.s=s;
  if(s){V.lengan=s.top[1]-s.bot[1];V.lenganAtas=ukD(s.a,s.b);V.lenganUjung=ukD(s.c,s.d);R.panjang=(s.G.y1-s.G.y0)>1.3*(s.G.x1-s.G.x0)}
  const k=L&&T('kaki',()=>{const tn=ukPutar(L,(x,y)=>y),G=ukGaris(L,tn);const zOf=q=>{let bd=1e9,z=0;const n=L.tex.length/2;for(let i=0;i<n;i++){let x=L.tex[2*i],y=L.tex[2*i+1];for(let r=0;r<((tn%4)+4)%4;r++)[x,y]=[-y,x];const d=(x-q.x)**2+(y-q.y)**2;if(d<bd){bd=d;z=L.pos[3*i+2]}}return z};return ukKaki(G,L,zOf)});g.k=k;
  const c=K&&T('lis',()=>{const G=ukGaris(K,ukPutar(K,(x,y)=>y)),m=(G.y0+G.y1)/2,e=s=>{const q=G.p.filter(p=>p[2]&&(p[1]-m)*s>0);const l=q.slice().sort((a,b)=>a[0]-b[0]);return[l[0],l[l.length-1]]};return{G,atas:e(1),bawah:e(-1),H:G.y1-G.y0}});g.c=c;V.lis=c&&c.H;
  if(k){V.paha=ukD(k.a,k.b);const ks=(p,q)=>Math.min(ukSusur(k.G,{i:p.i},{i:q.i},1).L,ukSusur(k.G,{i:p.i},{i:q.i},-1).L);V.dalam=(ks(k.a,k.c)+ks(k.b,k.d))/2+(c?c.H:0);V.kakiUjung=c?ukD(...c.bawah):ukD(k.c,k.d)}
  /* leher → lis kaki: garis lurus di badan, diteruskan di titik jahitan yang sama pada pola kaki, lalu lis */
  const total=(o,d,cr,nm)=>{if(!o||!d||!k||R.belah===nm)return null;const G=o.G,q=ukTegak(G,o.xc),c0=q[q.length-1],w=[1,-1].map(s=>ukSusur(G,c0,d.e,s)).sort((a,b)=>a.L-b.L)[0],oth=cr===k.ul?k.ur:k.ul,dir=[1,-1].map(s=>[s,ukSusur(k.G,{i:cr.i},{i:oth.i},s).L]).sort((a,b)=>a[1]-b[1])[0];
    if(w.L>dir[1])return null;const Q=ukMaju(k.G,cr.i,dir[0],w.L);if(!Q)return null;const v=ukTegak(k.G,Q[0]),y=Math.min(...v.map(a=>a.y));if(!isFinite(y))return null;const sel=cr===k.ul?k.a:k.b;return{sel,LS:Q[1]>sel.y?d.L+Q[1]-sel.y:null,L:d.L+(Q[1]-y)+(c?c.H:0),badan:d.L,kaki:Q[1]-y,lis:c?c.H:0,Q,y,w:w.L}};
  g.tf=T('total depan',()=>total(f,g.df,k&&k.fr,'depan'));g.tb=T('total belakang',()=>total(b,g.db,k&&k.bk,'belakang'));V.totalD=g.tf&&g.tf.L;V.totalB=g.tb&&g.tb.L;V.selD=g.tf&&g.tf.LS;V.selB=g.tb&&g.tb.LS;
  /* sisi luar kaki: dari titik samping (ujung setengah tepi bawah badan depan) lurus ke bawah + lis */
  if(k&&f&&f.r.bt&&!R.belah)T('kaki luar',()=>{const G=f.G,q=ukTegak(G,f.xc),c0=q[q.length-1],w=Math.min(ukSusur(G,c0,{i:f.r.bt.i},1).L,ukSusur(G,c0,{i:f.r.bt.i},-1).L),oth=k.fr===k.ul?k.ur:k.ul,dir=[1,-1].map(s=>[s,ukSusur(k.G,{i:k.fr.i},{i:oth.i},s).L]).sort((a,b)=>a[1]-b[1])[0];R.jahit=[w,dir[1]];if(w>=dir[1])return;const Q=ukMaju(k.G,k.fr.i,dir[0],w),y=Math.min(...ukTegak(k.G,Q[0]).map(a=>a.y));g.luar={Q,y};V.luar=Q[1]-y+(c?c.H:0)});
  if(N)T('leher',()=>{const G=ukGaris(N,ukPutar(N,(x,y)=>y)),a=G.x1-G.x0,h=G.y1-G.y0;g.n=G;V.leher=Math.max(a,h);V.lisLeher=Math.min(a,h)});
  return R}
