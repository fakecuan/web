/* hitungan bola warna: dipakai di halaman, di Web Worker, dan di uji Node. Tanpa DOM. */
function bwLib(){
  const S3=Math.sqrt(3)/2,DEG=180/Math.PI;
  const LIN=new Float32Array(256);for(let i=0;i<256;i++){const v=i/255;LIN[i]=v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)}
  const lab=(r,g,b)=>{r=LIN[r<0?0:r>255?255:r|0];g=LIN[g<0?0:g>255?255:g|0];b=LIN[b<0?0:b>255?255:b|0];
    const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
    return[.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]};
  /* hitam pekat dan hampir hitam terlihat sama di kain: terangnya disamakan untuk mengukur kedekatan warna netral */
  const nk=L=>L[0]<.24?[.24,L[1],L[2]]:L;
  const ld=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  /* bidang warna: qa,qb = arah & kekuatan warna (0 = abu-abu), linear terhadap RGB, jadi campuran warna tetap campuran */
  const qv=c=>[c[0]-.5*(c[1]+c[2]),S3*(c[1]-c[2])];
  const gy=c=>(c[0]+c[1]+c[2])/3;
  const ang=(q)=>Math.atan2(q[1],q[0])*DEG;
  const dA=(a,b)=>{let d=(a-b)%360;if(d>180)d-=360;if(d<-180)d+=360;return d};
  const ss=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  const CLO=26;/* di bawah ini warna dianggap hampir netral */
  /* sp.soft: {hex bola tetap: 1} = tersambung gradasi dengan warna yang diganti
     sp: {src,dst,mem:[[r,g,b]…] senada yang ikut, fix:[…] bola lain yang tetap, range:1, even:0} */
  function prep(sp){
    const c0=sp.src,c1=sp.dst,u0=qv(c0),u1=qv(c1),C0=Math.hypot(...u0),C1=Math.hypot(...u1),rg=sp.range||1;
    const o={c0,c1,g0:gy(c0),g1:gy(c1),C0,C1,even:sp.even||0,l0:nk(lab(...c0)),neutral:C0<CLO,rg};
    const mem=[c0,...(sp.mem||[])],fix=sp.fix||[];o.memL=mem.map(c=>lab(...c));
    if(o.neutral){o.memL=o.memL.map(nk);o.anc=[...fix,[0,0,0],[255,255,255]].map(c=>nk(lab(...c))).filter(l=>o.memL.every(m=>ld(l,m)>.06));return o}
    const a0=ang(u0),k=C1/C0,t=C1>1?dA(ang(u1),a0)/DEG:0;o.a0=a0;o.k=k;o.co=Math.cos(t)*k;o.si=Math.sin(t)*k;o.cmax=C1*1.25;
    /* batas arah warna di tiap sisi: rata (ikut penuh) lalu memudar halus sampai bola tetangga */
    const side=[1,-1].map(s=>{let P=14*rg,E=46*rg,far=0;mem.forEach(c=>{const q=qv(c);if(Math.hypot(...q)<CLO)return;const d=dA(ang(q),a0)*s;if(d>far)far=d});P=Math.max(P,far+4);E=Math.max(E,P+22);
      let nb=1e9,sf=0;fix.forEach(c=>{const q=qv(c),C=Math.hypot(...q);if(C<CLO)return;const d=dA(ang(q),a0)*s;if(d>far+7&&d<nb){nb=d;sf=sp.soft&&sp.soft[rgbHex(c)]?1:0}});
      if(nb<1e9){E=sf?nb*.99:Math.min(E*1.6,nb*.97);P=Math.min(P,far+(nb-far)*(sf?.04:.25))}return[Math.min(P,150),Math.min(E,179),sf]});
    [o.P1,o.E1,o.S1]=side[0];[o.P2,o.E2,o.S2]=side[1];o.d1=C1>1?[u1[0]/C1,u1[1]/C1]:[0,0];
    /* bola lain yang searah (warna senada yang ditahan) atau hampir netral (krem, abu kecokelatan): ditahan menurut kedekatan */
    o.anc=fix.filter(c=>{const q=qv(c),C=Math.hypot(...q);const d=dA(ang(q),a0);if(C<CLO){const l=lab(...c)[0];return C>=11&&l>.36&&l<.94&&Math.abs(d)<60}return d>=0?d<=Math.max(7,o.P1):-d<=Math.max(7,o.P2)}).map(c=>lab(...c)).filter(l=>o.memL.every(m=>ld(l,m)>.03));
    return o}
  /* bobot 0..1 menurut jarak ke warna yang diganti dibanding warna yang ditahan */
  function near(o,L){let d0=1e9;for(const m of o.memL){const d=(L[0]-m[0])**2+(L[1]-m[1])**2+(L[2]-m[2])**2;if(d<d0)d0=d}d0/=o.rg*o.rg;let w=1;for(const a of o.anc){const d=(L[0]-a[0])**2+(L[1]-a[1])**2+(L[2]-a[2])**2,t=d/(d+d0+1e-9);if(t<w)w=t}return ss(w*1.12-.06)}
  /* satu warna → warna baru (tulis ke out, 0..255 tanpa dibulatkan) */
  function map1(o,r,g,b,out){
    const Y=(r+g+b)/3,qa=r-.5*(g+b),qb=S3*(g-b),C=Math.sqrt(qa*qa+qb*qb);let L=null;
    if(o.neutral){L=nk(lab(r,g,b));let w=near(o,L);if(w>0&&C>10)w*=1-ss((C-10)/60);out[0]=r+w*(o.c1[0]-o.c0[0]);out[1]=g+w*(o.c1[1]-o.c0[1]);out[2]=b+w*(o.c1[2]-o.c0[2]);
      if(o.even&&w>0){const k=o.even*w*(1-ss((ld(L,o.l0)-.06)/.16));for(let i=0;i<3;i++)out[i]+=(o.c1[i]-out[i])*k}return w}
    if(C<.5){out[0]=r;out[1]=g;out[2]=b;return 0}
    const d=dA(Math.atan2(qb,qa)*DEG,o.a0),P=d>=0?o.P1:o.P2,E=d>=0?o.E1:o.E2,ad=d<0?-d:d;
    let m=1;if(ad>=E)m=0;else if(ad>P){const t=(ad-P)/(E-P);m=(d>=0?o.S1:o.S2)?1-(.6*t+.4*ss(t)):1-ss(t)}if(m<=0){out[0]=r;out[1]=g;out[2]=b;return 0}
    if(o.anc.length){L=lab(r,g,b);m*=near(o,L)}
    const al=C/o.C0,ag=al>2.6?2.6:al;let y=Y+m*ag*(o.g1-o.g0);
    const nC=C*o.k,lim=Math.max(o.cmax,C);/* selisih arah warna dalam keluarga dipertahankan separuhnya, supaya hasil dekat dengan warna yang dipilih */
    let na=.5*(o.co*qa-o.si*qb+nC*o.d1[0]),nb=.5*(o.si*qa+o.co*qb+nC*o.d1[1]);if(nC>lim){const f=lim/nC;na*=f;nb*=f}
    let A=qa+m*(na-qa),B=qb+m*(nb-qb);
    let R=y+2/3*A,G=y-A/3+B/(2*S3),Bl=y-A/3-B/(2*S3);
    if(o.even){if(!L)L=lab(r,g,b);const k=o.even*m*(1-ss((ld(L,o.l0)-.06)/.16));R+=(o.c1[0]-R)*k;G+=(o.c1[1]-G)*k;Bl+=(o.c1[2]-Bl)*k}
    out[0]=R;out[1]=G;out[2]=Bl;return m*Math.min(1,al)}
  const b8=v=>v<=0?0:v>=255?255:(v+.5)|0;
  /* piksel RGBA di tempat; hasil = jumlah piksel yang benar-benar berubah */
  function run(o,d){const t=[0,0,0];let n=0,lr=-1,lg=-1,lb=-1,x=0,y=0,z=0,ch=false;
    for(let i=0;i<d.length;i+=4){if(!d[i+3])continue;const r=d[i],g=d[i+1],b=d[i+2];
      if(r!==lr||g!==lg||b!==lb){lr=r;lg=g;lb=b;map1(o,r,g,b,t);x=b8(t[0]);y=b8(t[1]);z=b8(t[2]);ch=Math.abs(x-r)+Math.abs(y-g)+Math.abs(z-b)>3}
      if(ch){d[i]=x;d[i+1]=y;d[i+2]=z;n++}}return n}
  const hexRgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const rgbHex=c=>'#'+c.map(v=>b8(v).toString(16).padStart(2,'0')).join('');
  function mapHex(o,h){if(!/^#[0-9a-f]{6}$/i.test(h||''))return h;const t=[0,0,0],c=hexRgb(h);map1(o,...c,t);const n=rgbHex(t);const e=hexRgb(n);return Math.abs(e[0]-c[0])+Math.abs(e[1]-c[1])+Math.abs(e[2]-c[2])>3?n:h}
  /* ---- warna utama ---- pieces: [{id, w (bobot luas per titik), d (RGBA)}] → bola: {c,hex,share,fam,main,n:{id:share}} */
  function palette(pieces){
    const H=new Map();let tot=0;
    pieces.forEach(p=>{const d=p.d;for(let i=0;i<d.length;i+=4){if(d[i+3]<200)continue;const k=(d[i]>>3)<<10|(d[i+1]>>3)<<5|(d[i+2]>>3);let b=H.get(k);if(!b){b=[0,0,0,0];H.set(k,b)}b[0]+=p.w;b[1]+=d[i]*p.w;b[2]+=d[i+1]*p.w;b[3]+=d[i+2]*p.w;tot+=p.w}});
    if(!tot)return[];
    const B=[...H.values()].map(b=>{const c=[b[1]/b[0],b[2]/b[0],b[3]/b[0]],q=qv(c),C=Math.hypot(...q);return{w:b[0]/tot,c,L:lab(...c),C,a:C>1?ang(q):0}});
    /* puncak kepadatan (rata-rata tetangga dekat) */
    const mode=(S,ok,sc)=>{let best=null,bv=-1;const T=S.length>1400?S.slice().sort((a,b)=>b.w-a.w).slice(0,1400):S;for(const s of T){if(ok&&!ok(s))continue;let v=0;for(const u of T){const e=(u.L[0]-s.L[0])**2+(u.L[1]-s.L[1])**2+(u.L[2]-s.L[2])**2;if(e<.0036)v+=u.w*(1-e/.0036)}if(sc)v*=sc(s);if(v>bv){bv=v;best=s}}
      if(!best)return null;let W=0,c=[0,0,0];for(const u of T){const e=ld(u.L,best.L);if(e<.03){W+=u.w;for(let i=0;i<3;i++)c[i]+=u.c[i]*u.w}}return{c:c.map(v=>Math.round(v/W)),v:bv}};
    const near=(S,L,r)=>S.reduce((s,u)=>s+(ld(u.L,L)<r?u.w:0),0),balls=[];let fam=0;
    const add=(c,f,main)=>{const hex=rgbHex(c);if(balls.some(x=>x.hex===hex))return;balls.push({c,hex,L:lab(...c),fam:f,main,share:0,n:{}})};
    /* warna jelas: dikelompokkan menurut arah warna */
    const ch=B.filter(b=>b.C>=CLO),cw=ch.reduce((s,b)=>s+b.w,0);
    if(cw>.004){const N=120,h=new Float64Array(N);ch.forEach(b=>{const x=((b.a%360)+360)%360/3;h[Math.floor(x)%N]+=b.w*Math.min(1,b.C/80)});
      let s=h;for(let t=0;t<2;t++){const o=new Float64Array(N);for(let i=0;i<N;i++)for(let k=-2;k<=2;k++)o[i]+=s[(i+k+N)%N]*[1,4,6,4,1][k+2]/16;s=o}
      let pk=[];for(let i=0;i<N;i++){const l=s[(i-1+N)%N],r=s[(i+1)%N];if(s[i]>0&&s[i]>l&&s[i]>=r)pk.push(i)}
      const gap=(a,b)=>{let d=(b-a+N)%N;return d},vmin=(a,b)=>{let v=1e9;for(let i=a;i!==b;i=(i+1)%N)if(s[i]<v)v=s[i];return v};
      for(;pk.length>1;){let w=-1,ws=1e9;for(let i=0;i<pk.length;i++){const a=pk[i],b=pk[(i+1)%pk.length],g=gap(a,b)*3,v=vmin(a,b),m=Math.min(s[a],s[b]),q=v/m;if(g<9||(q>.72&&g<30)){const sc=g-q*30;if(sc<ws){ws=sc;w=i}}}if(w<0)break;const j=(w+1)%pk.length;pk.splice(s[pk[w]]<s[pk[j]]?w:j,1)}
      const hd=(b,m)=>Math.abs(dA(b.a,m)),mains=[];
      /* puncak arah warna = satu keluarga; gradasi lebar tanpa jeda (merah–oranye–kuning) mendapat bola tambahan tiap ±14° */
      const cen=pk.map(i=>i*3+1.5),wa=b=>b.w*Math.min(1,b.C/80);
      const ctr=cen.flatMap(a=>{const r=ch.filter(b=>cen.every(x=>x===a||hd(b,x)>hd(b,a))&&hd(b,a)<40).map(b=>[dA(b.a,a),b]).sort((x,y)=>x[0]-y[0]),W=r.reduce((s,x)=>s+wa(x[1]),0);if(!W)return[a];let c=0,lo=null,hi=0,mid=0;for(const[d,b]of r){c+=wa(b);if(lo===null&&c>=W*.07)lo=d;if(c<=W*.93)hi=d;}
        const w=hi-lo;for(let x=lo;x<=hi;x+=1)mid=Math.max(mid,r.reduce((s,[d,b])=>s+(Math.abs(d-x)<=4?wa(b):0),0));if(w<14||mid>W*.62)return[a];const n=Math.min(4,Math.round(w/20)+1),k=Math.max(2,n);return[...Array(k)].map((_,i)=>a+lo+1+(w-2)*i/(k-1))});
      ctr.forEach((a,_,Z)=>{const lim=Z.length>cen.length?5:13,S=ch.filter(b=>hd(b,a)<lim);if(S.reduce((s,b)=>s+b.w,0)<.004)return;const mx=Math.max(...S.filter(b=>b.w>cw*.0003).map(b=>b.C),1),M=mode(S,b=>b.C>mx*.4,b=>Math.pow(b.C/mx,1.5))||mode(S);if(M)mains.push({c:M.c,a:ang(qv(M.c))})});
      for(let t=0;t<6;t++){const S=ch.filter(b=>mains.every(m=>hd(b,m.a)>=14));const mx=Math.max(...S.filter(b=>b.w>cw*.0003).map(b=>b.C),1),M=S.length&&mode(S,null,b=>Math.pow(b.C/mx,1.5));if(!M||S.reduce((s,b)=>s+(ld(b.L,lab(...M.c))<.09?b.w:0),0)<Math.max(.008,cw*.02))break;const a=ang(qv(M.c));if(mains.some(m=>Math.abs(dA(a,m.a))<13))break;mains.push({c:M.c,a})}
      mains.forEach(m=>{const S=ch.filter(b=>mains.every(x=>x===m||hd(b,x.a)>hd(b,m.a))&&hd(b,m.a)<30),W=S.reduce((s,b)=>s+b.w,0);if(!W)return;fam++;const pick=[m.c];add(m.c,fam,true);m.b=balls[balls.length-1];
        for(let t=0;t<3;t++){const x=mode(S,b=>hd(b,m.a)<14&&pick.every(c=>ld(b.L,lab(...c))>.17));if(!x)break;const L=lab(...x.c),sh=near(S,L,.07);if(sh<W*.1||sh<.006)break;pick.push(x.c);add(x.c,fam,false)}});
      /* dua keluarga bersebelahan yang tersambung gradasi (tidak ada jeda di antaranya) → peralihannya dibuat perlahan */
      const sm=mains.map(m=>[((m.a%360)+360)%360/3,m]).sort((a,b)=>a[0]-b[0]);if(sm.length>1)sm.forEach(([x,m],i)=>{const[y,n]=sm[(i+1)%sm.length],a=Math.floor(x)%N,b=Math.floor(y)%N;if(m===n||gap(a,b)*3>75||!m.b||!n.b)return;if(vmin(a,b)>.5*Math.min(s[a],s[b])){(m.b.soft=m.b.soft||{})[n.b.hex]=1;(n.b.soft=n.b.soft||{})[m.b.hex]=1}})}
    /* hampir netral: hitam, abu-abu, putih, krem */
    const nt=B.filter(b=>b.C<CLO),pick=[];
    for(let t=0;t<5;t++){const m=mode(nt,b=>pick.every(c=>ld(nk(b.L),nk(lab(...c)))>.13));if(!m)break;const L=lab(...m.c);if(near(nt,L,.06)<.006){break}pick.push(m.c);fam++;add(m.c,fam,true)}
    /* porsi tiap bola di tiap bagian */
    const T=new Map();const idx=(r,g,b)=>{const k=(r>>3)<<10|(g>>3)<<5|(b>>3);let v=T.get(k);if(v===undefined){const L=lab(r,g,b);let m=1e9;v=-1;balls.forEach((x,i)=>{const e=ld(L,x.L);if(e<m){m=e;v=i}});T.set(k,v)}return v};
    pieces.forEach(p=>{const d=p.d;let n=0;const c=new Float64Array(balls.length);for(let i=0;i<d.length;i+=4){if(d[i+3]<200)continue;const v=idx(d[i],d[i+1],d[i+2]);if(v>=0)c[v]++;n++}balls.forEach((x,i)=>{if(n){x.n[p.id]=c[i]/n;x.share+=c[i]*p.w/tot}})});
    const fs={};balls.forEach(x=>fs[x.fam]=(fs[x.fam]||0)+x.share);const neu=x=>Math.hypot(...qv(x.c))<CLO?1:0;
    return balls.sort((a,b)=>neu(a)-neu(b)||fs[b.fam]-fs[a.fam]||a.fam-b.fam||(b.main-a.main)||b.share-a.share).slice(0,18)}
  /* bola lain dalam keluarga yang sama: ikut (senada) secara bawaan kecuali kekuatannya jauh lebih besar */
  function related(balls,b){const C=Math.hypot(...qv(b.c));if(C<CLO)return[];const a=ang(qv(b.c));return balls.filter(x=>x!==b&&(x.fam===b.fam||rap(x,b,a)))}
  /* dua bola dari satu gradasi yang arah warnanya hampir sama (mis. emas tua–emas muda): bawaan ikut */
  const rap=(x,b,a)=>!!(b.soft&&b.soft[x.hex]&&Math.abs(dA(ang(qv(x.c)),a))<13);
  /* arah warna berdekatan tapi bola sendiri (oranye–kuning tua): ditawarkan, bawaan tidak ikut */
  function similar(balls,b){const q=qv(b.c);if(Math.hypot(...q)<CLO)return[];const a=ang(q);return balls.filter(x=>x.fam!==b.fam&&!rap(x,b,a)&&Math.hypot(...qv(x.c))>=CLO&&Math.abs(dA(ang(qv(x.c)),a))<27)}
  return{prep,map1,run,mapHex,palette,related,similar,hexRgb,rgbHex,lab,ld,nk,qv,ang,CLO}}
if(typeof module!=='undefined')module.exports=bwLib;
