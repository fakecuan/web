{const BK=bwLib(),MAR=[['#6e0f1e','Marun'],['#0f8f8c','Toska'],['#7b4a2b','Cokelat'],['#f3e3c3','Krem'],['#c9a227','Emas']];
  const S={on:false,ad:null,balls:[],cur:null,dst:null,mem:new Set(),scope:'all',ids:new Set(),skip:new Set(),range:1,even:0,busy:false,old:false,tok:0,items:[],g:null,none:new Set()};
  const esc=t=>String(t==null?'':t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const imW=im=>im.naturalWidth||im.width,imH=im=>im.naturalHeight||im.height;
  const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
  const pct=v=>v>=.01?Math.round(v*100)+'%':'<1%';
  /* ---- gambar kecil untuk pratinjau; piksel aslinya disimpan supaya ganti warna berkali-kali tetap dari gambar asli ---- */
  let PV=new WeakMap();
  function pvBase(im){let b=PV.get(im);if(b)return b;const w=imW(im),h=imH(im),M=hrCoarse()?520:800,k=Math.min(1,M/Math.max(w,h)),c=ieCanvas(Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k))),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0,c.width,c.height);
    b={d:x.getImageData(0,0,c.width,c.height),out:new Map()};PV.set(im,b);return b}
  function pvMake(im,o,k){const b=pvBase(im);let r=b.out.get(k);if(r)return r;const w=b.d.width,h=b.d.height,c=ieCanvas(w,h),q=new ImageData(new Uint8ClampedArray(b.d.data),w,h),n=BK.run(o,q.data);c.getContext('2d').putImageData(q,0,0);c.naturalWidth=w;c.naturalHeight=h;r={c,n:n/(w*h)};b.out.clear();b.out.set(k,r);return r}
  /* ---- hitungan ukuran penuh: per potongan baris, di Web Worker (kalau tidak bisa, di halaman) ---- */
  let WK=null;const PJ=new Map();let JN=0;
  function wk(){if(WK!==null)return WK;try{const u=URL.createObjectURL(new Blob(['const BK=('+bwLib.toString()+')();onmessage=e=>{const{i,o,d}=e.data,a=new Uint8ClampedArray(d),n=BK.run(o,a);postMessage({i,n,d},[d])}'],{type:'text/javascript'}));WK=new Worker(u);
      WK.onmessage=e=>{const j=PJ.get(e.data.i);PJ.delete(e.data.i);if(j)j.res(e.data)};WK.onerror=e=>{e.preventDefault&&e.preventDefault();WK=false;PJ.forEach(j=>j.rej(new Error('worker')));PJ.clear()}}catch(e){WK=false}return WK}
  async function strip(o,d){const w=wk();if(w){try{const c=d.slice();const r=await new Promise((res,rej)=>{const i=++JN;PJ.set(i,{res,rej});w.postMessage({i,o,d:c.buffer},[c.buffer])});return{n:r.n,d:new Uint8ClampedArray(r.d)}}catch(e){}}await tick();return{n:BK.run(o,d),d}}
  /* gambar → PNG baru ukuran asli (tanpa kompresi yang mengurangi mutu), atau null kalau warnanya tidak ada di gambar itu */
  async function recolor(im,o,prog){const w=imW(im),h=imH(im),c=ieCanvas(w,h),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0);let n=0;const R=Math.max(16,Math.floor(3e6/w));
    for(let y=0;y<h;y+=R){const q=Math.min(R,h-y),r=await strip(o,x.getImageData(0,y,w,q).data);if(r.n){n+=r.n;x.putImageData(new ImageData(r.d,w,q),0,y)}prog&&prog(Math.min(1,(y+q)/h))}
    if(n<Math.max(4,w*h*2e-5)){c.width=c.height=0;return null}const b=await new Promise(r=>c.toBlob(r,'image/png'));c.width=c.height=0;if(!b)throw new Error('memori tidak cukup untuk gambar '+w+' × '+h+' px');return b}
  const nearest=(c,W,H)=>{const s=Math.min(1,190/Math.max(W,H)),k=ieCanvas(Math.max(8,Math.round(W*s)),Math.max(8,Math.round(H*s))),x=k.getContext('2d',{willReadFrequently:true});x.imageSmoothingEnabled=false;x.drawImage(c,0,0,k.width,k.height);return[k,x]};

  /* ===== editor skinsuit ===== */
  const ED={pe:false,
    pcs:()=>Object.keys(P).filter(id=>P[id].m.visible).map(id=>({id,name:NAME[id]||id})),
    sample(id){const p=P[id],[k,x]=nearest(p.cv,p.cv.width,p.cv.height);try{x.globalCompositeOperation='destination-in';x.drawImage(mask(id).m,0,0,k.width,k.height)}catch(e){}const u=pUnit(p);return{id,w:u*u*p.cv.height/p.cv.width/(k.width*k.height),d:x.getImageData(0,0,k.width,k.height).data}},
    thumb(id,k){const p=P[id],W=p.cv.width,H=p.cv.height,x=k.getContext('2d'),s=Math.min(k.width/W,k.height/H);const t=ieCanvas(k.width,k.height),y=t.getContext('2d');const a=[(k.width-W*s)/2,(k.height-H*s)/2,W*s,H*s];y.drawImage(p.cv,...a);try{y.globalCompositeOperation='destination-in';y.drawImage(mask(id).m,...a)}catch(e){}x.clearRect(0,0,k.width,k.height);x.drawImage(t,0,0)},
    items(){const m=new Map();ED.pcs().forEach(({id})=>P[id].layers.forEach(L=>{if(!ready(L))return;const k=ED.key(L);let e=m.get(k);if(!e){e={k,ids:new Set(),L,name:L.t=='txt'?'Teks "'+String(L.txt||'').slice(0,16)+'"':'Gambar'};m.set(k,e)}e.ids.add(id)}));return[...m.values()]},
    key:L=>L.t=='txt'?'t:'+[L.txt,L.f,L.c,L.sc,L.sw].join('|'):'i:'+L.src,
    changes:(it,o,k)=>it.L.t=='txt'?BK.mapHex(o,it.L.c)!==it.L.c||(it.L.sw>0&&BK.mapHex(o,it.L.sc)!==it.L.sc):pvMake(it.L.img,o,k).n>.002,
    itThumb(it,x,w,h,o,k){if(it.L.t=='txt'){const c=o?BK.mapHex(o,it.L.c):it.L.c;x.fillStyle=BK.lab(...BK.hexRgb(c))[0]>.6?'#2a2a30':'#eee';x.fillRect(0,0,w,h);x.font='20px "'+it.L.f+'",sans-serif';const m=x.measureText(it.L.txt).width||1,f=Math.min(30,20*(w-6)/m);x.font=f+'px "'+it.L.f+'",sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle=c;x.fillText(it.L.txt,w/2,h/2);return}
      const im=o?pvMake(it.L.img,o,k).c:it.L.img,s=Math.min(w/imW(im),h/imH(im));x.drawImage(im,(w-imW(im)*s)/2,(h-imH(im)*s)/2,imW(im)*s,imH(im)*s)},
    draw(o,k,on,skip){Object.keys(P).forEach(id=>{const p=P[id],c=p.cv.getContext('2d'),W=p.cv.width,H=p.cv.height,t=o&&on(id);if(!p.m.visible)return;c.fillStyle=t?BK.mapHex(o,p.base):p.base;c.fillRect(0,0,W,H);
        p.layers.forEach(L=>{let l=L;if(t&&ready(L)&&!skip.has(ED.key(L))){if(L.t=='txt')l={...L,c:BK.mapHex(o,L.c),sc:BK.mapHex(o,L.sc)};else{const q=pvMake(L.img,o,k).c;TCACHE.delete(q);l={...L,img:q}}}drawLayer(c,l,W,H)});p.tx.needsUpdate=true})},
    async ready(){for(let i=0;i<60&&Object.values(P).some(p=>p.layers.some(L=>L.t!='txt'&&L.img&&L.src&&!ready(L)));i++)await new Promise(r=>setTimeout(r,100))},
    images(on,skip){const m=new Map();Object.keys(P).forEach(id=>{if(on(id))P[id].layers.forEach(L=>{if(L.t!='txt'&&ready(L)&&L.src&&!skip.has(ED.key(L)))m.set(L.src,L.img)})});return m},
    async make(b){const src=await new Promise((r,j)=>{const f=new FileReader();f.onload=()=>r(f.result);f.onerror=()=>j(f.error);f.readAsDataURL(b)});const im=await loadImg(src);if(!im)throw new Error('gambar hasil tidak bisa dibuka');return{src,img:im}},
    commit(o,on,skip,res){clearTimeout(hT);histCommit();const ch=new Set(),ids=new Set(),grp=new Map();const nk=new Map();
      Object.keys(P).forEach(id=>P[id].layers.forEach(L=>{const g=lgk(L);if(g)(grp.get(g)||grp.set(g,[]).get(g)).push(L);if(!on(id)||skip.has(ED.key(L)))return;
        if(L.t=='txt'){const c=BK.mapHex(o,L.c),s=BK.mapHex(o,L.sc);if(c!==L.c||s!==L.sc){ch.add([L,()=>{L.c=c;L.sc=s;delete L.tk}]);ids.add(id)}return}
        const r=res.get(L.src);if(r){ch.add([L,()=>{L.img=r.img;L.src=r.src;delete L.clo;let k=nk.get(r.src);if(!k){k=libKey(r.src);nk.set(r.src,k)}L.lk=k}]);ids.add(id)}}));
      /* gambar/teks tertaut: kalau hanya sebagian yang diganti, yang diganti jadi kelompok tautan sendiri supaya edit berikutnya tidak merambat ke pola yang tidak diceklis */
      const cl=new Set([...ch].map(c=>c[0]));let cut=0;grp.forEach(A=>{const a=A.filter(L=>cl.has(L));if(!a.length||a.length===A.length)return;cut++;const v=lnNew();a.forEach(L=>L.ln=v)});
      ch.forEach(c=>c[1]());Object.keys(P).forEach(id=>{if(!on(id))return;const b=BK.mapHex(o,P[id].base);if(b!==P[id].base){P[id].base=b;ids.add(id)}});
      /* pasangan kiri-kanan yang warnanya jadi beda: Mirror copy dimatikan supaya warna tidak disamakan lagi */
      const mir=[];Object.keys(PAIR).forEach(id=>{const q=PAIR[id];if(!P[id]||!P[q]||!mirOn(id)||!ids.has(id)||on(q))return;MIR[pk(id)]=0;mir.push(NAME[id])});
      hLock=false;Object.keys(P).forEach(paint);$('#cdot').style.background=P0().base;clearTimeout(hT);histCommit();try{libRender()}catch(e){}
      return{n:[...ids].filter(id=>P[id].m.visible).length,mir,cut}},
    undo:()=>histGo(-1),restore(){Object.keys(P).forEach(paint)}};

  /* ===== Edit pola ===== */
  const PEA={pe:true,
    groups:()=>PE.groups.map((gr,g)=>({g,name:gr.num+'. '+gr.name})).filter(x=>peLive().some(Q=>Q.g===x.g)),
    live:()=>peLive().filter(Q=>S.g==null||Q.g===S.g),
    pcs(){const L=PEA.live(),many=S.g==null&&PEA.groups().length>1;return L.map(Q=>({id:Q.i,name:(many?PE.groups[Q.g].num+' · ':'')+String(Q.name).replace(/_/g,' ')}))},
    plot(Q,k,o){const pts=peOutline(Q,8);let x0=1e18,x1=-1e18,y0=1e18,y1=-1e18;pts.forEach(q=>{x0=Math.min(x0,q[0]);x1=Math.max(x1,q[0]);y0=Math.min(y0,q[1]);y1=Math.max(y1,q[1])});
      const m=o?1:0,s=Math.min((k.width-2*m)/(x1-x0||1),(k.height-2*m)/(y1-y0||1)),x=k.getContext('2d',{willReadFrequently:true}),V=[s,0,0,0,-s,0,(k.width-(x1-x0)*s)/2-x0*s,(k.height-(y1-y0)*s)/2+y1*s,1];x.clearRect(0,0,k.width,k.height);x.save();pePath(x,pts.map(q=>peM(V,q)));x.fillStyle=bwFab(Q);x.fill();x.clip();
      const t=PE_TOV;PE_TOV=1.2/s;try{PE.gfx.forEach(G=>{if(G.pi===Q.i)peTileMos(Q,G).forEach(Mo=>peDrawImg(x,G,peMul(V,Mo)))})}finally{PE_TOV=t}x.restore();return s},
    sample(id){const Q=PE.pats[id],b=(()=>{const a=peOutline(Q,8);return[Math.max(...a.map(q=>q[0]))-Math.min(...a.map(q=>q[0])),Math.max(...a.map(q=>q[1]))-Math.min(...a.map(q=>q[1]))]})(),s=160/Math.max(b[0],b[1],1),k=ieCanvas(Math.max(8,Math.round(b[0]*s)),Math.max(8,Math.round(b[1]*s))),r=PEA.plot(Q,k);return{id,w:1/(r*r),d:k.getContext('2d').getImageData(0,0,k.width,k.height).data}},
    thumb(id,k){PEA.plot(PE.pats[id],k,1)},
    ok:G=>!!(G&&G.key&&!G.tag&&!G.stag&&!G.grain&&PE.imgs[G.key]&&PE.imgs[G.key].im&&PE.imgs[G.key].im.naturalWidth),
    key:G=>'g:'+G.key,
    items(){const m=new Map(),L=new Set(PEA.live().map(Q=>Q.i));PE.gfx.forEach(G=>{if(!L.has(G.pi)||!PEA.ok(G))return;const k=PEA.key(G);let e=m.get(k);if(!e){e={k,ids:new Set(),G,im:PE.imgs[G.key].im,name:G.logo?'Logo DIVA':G.txt?'Teks "'+String(G.txt.t||'').slice(0,16)+'"':'Gambar'};m.set(k,e)}e.ids.add(G.pi)});return[...m.values()]},
    changes:(it,o,k)=>pvMake(it.im,o,k).n>.002,
    itThumb(it,x,w,h,o,k){const im=o?pvMake(it.im,o,k).c:it.im,s=Math.min(w/imW(im),h/imH(im));x.drawImage(im,(w-imW(im)*s)/2,(h-imH(im)*s)/2,imW(im)*s,imH(im)*s)},
    draw(o,k,on,skip){window.__bwPv=o?{fab:Q=>PEA.in(Q.i)&&on(Q.i)?BK.mapHex(o,Q.fab):Q.fab,img:(G,im)=>PEA.in(G.pi)&&on(G.pi)&&PEA.ok(G)&&!skip.has(PEA.key(G))?pvMake(im,o,k).c:im}:null;peDraw()},
    in:i=>S.g==null||(PE.pats[i]&&PE.pats[i].g===S.g),
    async ready(){await Promise.all(PE.gfx.map(G=>PE.imgs[G.key]&&PE.imgs[G.key].im?peImgReady(PE.imgs[G.key].im):0))},
    /* susunan sebelum "Siapkan untuk print" ikut diganti, supaya "Batalkan siap print" dan Preview 3D memakai warna yang sama */
    pre(on){const out=[];PE.groups.forEach((gr,g)=>{if(!gr||!gr.pre||(S.g!=null&&g!==S.g))return;const cur=PE.pats.filter(Q=>Q.g===g);if(!cur.length)return;const off=Math.min(...cur.map(Q=>Q.i))-gr.pre.base,nm=new Set(cur.filter(Q=>!Q.del&&on(Q.i)).map(Q=>Q.name));
        const hit=new Set();gr.pre.pats.forEach(Q=>{const c=PE.pats[Q.i+off];if((c&&!c.del&&on(c.i))||nm.has(Q.name))hit.add(Q.i)});out.push({gr,hit})});return out},
    images(on,skip){const m=new Map(),add=G=>{if(PEA.ok(G)&&!G.logo&&!skip.has(PEA.key(G)))m.set(G.key,PE.imgs[G.key].im)};PE.gfx.forEach(G=>{const Q=PE.pats[G.pi];if(Q&&!Q.del&&PEA.in(G.pi)&&on(G.pi))add(G)});PEA.pre(on).forEach(({gr,hit})=>gr.pre.gfx.forEach(G=>{if(hit.has(G.pi))add(G)}));return m},
    async make(b){const key='bw'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);peImgReg(key,new Uint8Array(await b.arrayBuffer()),'image/png');await peImgReady(PE.imgs[key].im);if(!PE.imgs[key].im.naturalWidth)throw new Error('gambar hasil tidak bisa dibuka');return{key}},
    async commit(o,on,skip,res){const lg=new Map();for(const G of PE.gfx){if(!G.logo||!G.lc||!PEA.in(G.pi)||!on(G.pi)||skip.has(PEA.key(G)))continue;const c=BK.mapHex(o,G.lc);if(c!==G.lc)lg.set(G,[c,await peLogoKey(c)])}
      const pre=PEA.pre(on);pePush();const ids=new Set(),put=G=>{if(skip.has(PEA.key(G)))return false;const l=lg.get(G);if(l){G.lc=l[0];G.key=l[1];return true}if(G.logo)return false;const r=res.get(G.key);if(!r)return false;G.key=r.key;if(G.txt){G.txt={...G.txt,c:BK.mapHex(o,G.txt.c),sc:BK.mapHex(o,G.txt.sc)}}return true};
      PE.gfx.forEach(G=>{const Q=PE.pats[G.pi];if(Q&&!Q.del&&PEA.in(G.pi)&&on(G.pi)&&put(G))ids.add(G.pi)});PE.pats.forEach(Q=>{if(Q.del||!PEA.in(Q.i)||!on(Q.i))return;const f=BK.mapHex(o,Q.fab);if(f!==Q.fab){Q.fab=f;ids.add(Q.i)}});
      pre.forEach(({gr,hit})=>{gr.pre.gfx.forEach(G=>{if(hit.has(G.pi))put(G)});gr.pre.pats.forEach(Q=>{if(hit.has(Q.i))Q.fab=BK.mapHex(o,Q.fab)})});
      for(const k in PE_THEME)delete PE_THEME[k];PE_LGG=-1;PE.gsel=null;PE.dirty=true;PE._chg=(PE._chg||0)+1;peDraw();return{n:ids.size,mir:[],cut:0}},
    undo:()=>peUndo(),restore(){window.__bwPv=null;peDraw()}};
  function bwFab(Q){return window.__bwPv?window.__bwPv.fab(Q):Q.fab}window.bwFab=bwFab;

  /* ===== panel ===== */
  const el=document.createElement('section');el.id='bwp';el.hidden=true;el.setAttribute('aria-label','Ganti warna desain');document.body.appendChild(el);
  el.innerHTML='<div class="bwh"><b>Ganti warna</b><button type="button" id="bwun" class="bwi" title="Undo" aria-label="Undo"><svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg></button><button type="button" id="bwx" class="bwi" aria-label="Tutup">✕</button></div><div class="bwb"><label id="bwgr" hidden>Skinsuit <select id="bwg"></select></label><small id="bwt"></small><div id="bwl"></div><div id="bwe" hidden></div></div><div class="bwf" hidden><button type="button" id="bwn">Batal</button><button type="button" id="bwo" class="pri">Terapkan</button></div>';
  const q=s=>el.querySelector(s);
  const on=id=>S.scope==='all'||S.ids.has(id);
  const spec=()=>{const b=S.cur;if(!b||!S.dst||same(S.dst,b.hex))return null;const mem=S.balls.filter(x=>x!==b&&S.mem.has(x.hex)),fix=S.balls.filter(x=>x!==b&&!S.mem.has(x.hex));return BK.prep({src:b.c,dst:BK.hexRgb(S.dst),mem:mem.map(x=>x.c),fix:fix.map(x=>x.c),soft:b.soft,range:S.range,even:S.even})};
  const sk=()=>[S.cur&&S.cur.hex,S.dst,[...S.mem].join(),S.range,S.even].join('/');
  async function scan(){const t=++S.tok;S.cur=null;S.dst=null;S.scope='all';S.ids.clear();S.skip.clear();S.range=1;S.even=0;q('#bwe').hidden=true;q('.bwf').hidden=true;S.balls=[];q('#bwl').innerHTML='';q('#bwt').textContent='Membaca warna desain…';
    if(S.ad.pe){window.__bwPv=null;const G=PEA.groups(),s=q('#bwg');q('#bwgr').hidden=G.length<2;s.innerHTML=G.map(g=>'<option value="'+g.g+'">'+esc(g.name)+'</option>').join('')+'<option value="">Semua skinsuit</option>';if(S.g!=null&&!G.some(g=>g.g===S.g))S.g=G.length?G[0].g:null;s.value=S.g==null?'':String(S.g)}else q('#bwgr').hidden=true;
    await S.ad.ready();await tick();if(t!==S.tok||!S.on)return;S.ad.restore();const sm=[];for(const p of S.ad.pcs()){sm.push(S.ad.sample(p.id));if(sm.length%12===0){await tick();if(t!==S.tok||!S.on)return}}
    S.balls=BK.palette(sm);q('#bwt').textContent=S.balls.length?'Warna di desain. Ketuk bola yang mau diganti.':'Belum ada warna di desain.';balls()}
  function balls(){q('#bwl').innerHTML=S.balls.map((b,i)=>'<button type="button" class="bwc'+(b.main?'':' s')+(b===S.cur?' on':'')+'" data-b="'+i+'" title="'+b.hex+' · '+pct(b.share)+'" aria-label="Warna '+b.hex+', '+pct(b.share)+' dari desain" aria-pressed="'+(b===S.cur)+'"><i style="background:'+(b===S.cur&&S.dst&&!same(S.dst,b.hex)?'linear-gradient(135deg,'+b.hex+' 50%,'+S.dst+' 50%)':b.hex)+'"></i></button>').join('')}
  function pick(b){S.cur=b;S.dst=b.hex;S.range=1;S.even=0;S.skip.clear();S.mem=new Set(BK.related(S.balls,b).map(x=>x.hex));q('#bwt').textContent='Pilih warna penggantinya.';balls();form();go()}
  function form(){const b=S.cur,e=q('#bwe');if(!b){e.hidden=true;q('.bwf').hidden=true;return}const rel=BK.related(S.balls,b),sim=BK.similar(S.balls,b),cols=[...COLORS.slice(0,5),MAR[0],...COLORS.slice(5),...MAR.slice(1)].filter((c,i,a)=>a.findIndex(d=>d[0]===c[0])===i);
    const oth=S.balls.filter(x=>x.main&&x!==b).slice(0,7);
    e.innerHTML='<div class="bwr"><i class="bwd" style="background:'+b.hex+'"></i><span>→</span><label class="bwd bwn" style="background:'+S.dst+'" title="Pilih warna bebas"><input type="color" id="bwci" value="'+S.dst+'" aria-label="Warna baru"></label><input type="text" id="bwhx" value="'+S.dst+'" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Kode warna"><button type="button" id="bwhold" title="Tahan untuk melihat warna sebelumnya">Lihat lama</button></div>'
     +'<div class="bws ln">'+cols.map(c=>'<button type="button" data-c="'+c[0]+'" title="'+c[1]+'" aria-label="'+c[1]+'" style="background:'+c[0]+'"></button>').join('')+''+(oth.length?'<span class="bwv"></span>'+oth.map(x=>'<button type="button" data-c="'+x.hex+'" title="Dari desain '+x.hex+'" style="background:'+x.hex+'"></button>').join(''):'')+'</div>'
     +'<div class="bwg" role="radiogroup" aria-label="Pola yang diubah"><button type="button" role="radio" data-sc="all">Semua pola</button><button type="button" role="radio" data-sc="some">Pola tertentu</button></div><div id="bwpl" hidden></div>'
     +(rel.length||sim.length?'<div class="bwm"><small>Ikut berubah bersama</small>'+[...rel,...sim].map(x=>'<label title="'+x.hex+'"><input type="checkbox" data-m="'+x.hex+'"'+(S.mem.has(x.hex)?' checked':'')+'><i style="background:'+x.hex+'"></i></label>').join('')+'</div>':'')
     +'<div id="bwil"></div>'
     +'<details id="bwad"><summary>Pengaturan halus</summary><label>Rentang warna <input type="range" id="bwrg" min="40" max="250" step="5" value="100"><output>100%</output></label><small>Lebih besar: warna yang agak berbeda ikut berubah.</small><label>Ratakan <input type="range" id="bwev" min="0" max="100" step="5" value="0"><output>0%</output></label><small>Lebih besar: beda tipis antar gambar disamakan, tapi detail motif berkurang.</small></details>';
    e.hidden=false;q('.bwf').hidden=false;scope();q('#bwo').disabled=true}
  function scope(){el.querySelectorAll('[data-sc]').forEach(b=>{const v=b.dataset.sc===S.scope;b.classList.toggle('on',v);b.setAttribute('aria-checked',v)});const L=q('#bwpl');L.hidden=S.scope==='all';if(L.hidden){L.innerHTML='';return}
    const pc=S.ad.pcs(),has=p=>{const b=S.cur;return [b,...S.balls.filter(x=>S.mem.has(x.hex))].reduce((s,x)=>s+(x.n[p.id]||0),0)};
    L.innerHTML='<div class="bwa"><small></small><button type="button" data-al="1">Pilih semua</button><button type="button" data-al="0">Kosongkan</button></div><div class="bwp2">'+pc.map(p=>{const h=has(p);return'<label class="'+(h<.002?'no':'')+'"><input type="checkbox" data-p="'+esc(p.id)+'"'+(S.ids.has(p.id)?' checked':'')+'><canvas width="72" height="72" data-tc="'+esc(p.id)+'"></canvas><span>'+esc(p.name)+'</span>'+(h<.002?'<em>tidak ada warna ini</em>':'')+'</label>'}).join('')+'</div>';thumbs();count()}
  const pid=v=>S.ad.pe?+v:v;
  function count(){const s=q('.bwa small');if(s)s.textContent=S.ids.size?S.ids.size+' pola diceklis':S.ad.pe?'Ceklis pola yang mau diubah':'Ceklis pola, atau ketuk bagiannya di 3D';const o=spec();q('#bwo').disabled=S.busy||!o||(S.scope!=='all'&&!S.ids.size)}
  function thumbs(){el.querySelectorAll('canvas[data-tc]').forEach(c=>{try{S.ad.thumb(pid(c.dataset.tc),c)}catch(e){}})}
  /* daftar gambar & teks yang ikut berubah: bisa dimatikan satu per satu (mis. logo sponsor) */
  function itemsUI(o,k){const L=q('#bwil');if(!L)return;if(!o){L.innerHTML='';S.items=[];return}const A=S.ad.items().filter(it=>[...it.ids].some(on)&&S.ad.changes(it,o,k));S.items=A;
    L.innerHTML=A.length?'<small>Gambar & teks yang ikut berubah. Ketuk untuk mengecualikan, misalnya logo sponsor.</small><div class="bwit">'+A.map((it,i)=>'<button type="button" data-it="'+i+'" class="'+(S.skip.has(it.k)?'off':'')+'" aria-pressed="'+!S.skip.has(it.k)+'" title="'+esc(it.name)+'"><canvas width="96" height="96"></canvas></button>').join('')+'</div>':(S.scope==='all'||S.ids.size?'<small>Warna ini hanya ada di warna kain.</small>':'');
    [...L.querySelectorAll('[data-it]')].forEach((b,i)=>{try{const x=b.firstChild.getContext('2d'),it=A[i];S.ad.itThumb(it,x,96,96,S.skip.has(it.k)?null:o,k)}catch(e){}})}
  let T=0;
  function go(){clearTimeout(T);T=setTimeout(run,60);count()}
  async function run(){if(!S.on||S.busy)return;const t=++S.tok,o=S.old?null:spec(),k=sk();
    if(o)for(const im of new Set(S.ad.items().map(it=>S.ad.pe?it.im:it.L.img).filter(Boolean))){pvMake(im,o,k);await new Promise(r=>setTimeout(r));if(t!==S.tok||!S.on||S.busy)return}
    try{S.ad.draw(o,k,on,S.skip)}catch(e){console.warn('pratinjau warna',e)}thumbs();if(!S.old)itemsUI(o,k)}
  function setDst(h){h=h.toLowerCase();S.dst=h;const c=q('#bwci'),x=q('#bwhx');if(c){c.value=h;c.parentNode.style.background=h}if(x&&document.activeElement!==x)x.value=h;balls();go()}
  async function apply(){const o=spec();if(!o||S.busy||(S.scope!=='all'&&!S.ids.size))return;S.busy=true;S.tok++;count();const A=S.ad,sel1=on,done=()=>{S.busy=false;count()};
    try{const M=A.images(sel1,S.skip),res=new Map();
      for(const im of M.values())if(!ieCanvasOk(imW(im),imH(im))){done();await dvaAsk('Ada gambar '+imW(im)+' × '+imH(im)+' px yang terlalu besar untuk memori perangkat ini. Supaya ukuran aslinya tetap utuh, ganti warnanya di PC. Belum ada yang diubah.',{ok:'Mengerti',info:1});go();return}
      let i=0;for(const[k,im]of M){const n=++i;busy('Mengganti warna '+n+'/'+M.size+'…',(n-1)/M.size*100);await tick();const b=await recolor(im,o,f=>busy('Mengganti warna '+n+'/'+M.size+'…',(n-1+f*.8)/M.size*100));if(b)res.set(k,await A.make(b))}
      window.__bwPv=null;const r=await A.commit(o,sel1,S.skip,res);busy(null);const to=S.dst;S.busy=false;
      if(!r.n){toast('Tidak ada yang berubah');await scan();return}
      toastUndo('Warna diganti di '+r.n+' pola'+(r.mir.length?'. Mirror copy '+r.mir.join(', ').toLowerCase()+' dimatikan supaya kiri dan kanan bisa beda':''),()=>{A.undo();if(S.on)scan()});await scan();S.last=to}
    catch(e){busy(null);S.busy=false;console.error(e);A.restore();toast('Gagal mengganti warna, desain tidak berubah: '+((e&&e.message)||e));go()}}
  function open(pe){if(S.on)return;S.ad=pe?PEA:ED;if(pe){if(!peLive().length){toast('Tambah file .zprj dulu');return}const G=PEA.groups(),s=Object.keys(peSelLines());S.g=G.length>1?(PE.gsel&&PE.pats[PE.gsel.pi]?PE.pats[PE.gsel.pi].g:s.length&&PE.pats[+s[0]]?PE.pats[+s[0]].g:G[0].g):null;S.view={...PE.view};PE.gsel=null}
    else{try{if(sel)select(null)}catch(e){}$('#libp').hidden=true;document.querySelectorAll('.pop').forEach(p=>p.hidden=true)}
    S.on=true;PV=new WeakMap();el.hidden=false;document.body.classList.add('bwmode');requestAnimationFrame(()=>{if(pe)peFit();else fitBox()});scan()}
  function close(){if(!S.on||S.busy)return;S.on=false;S.tok++;clearTimeout(T);el.hidden=true;document.body.classList.remove('bwmode');window.__bwPv=null;S.cur=null;PV=new WeakMap();if(S.ad.pe){PE.view=S.view;requestAnimationFrame(()=>peDraw())}else fitBox();S.ad.restore()}
  function back(){if(S.cur){S.cur=null;S.dst=null;S.tok++;S.ad.draw(null,'',on,S.skip);q('#bwe').hidden=true;q('.bwf').hidden=true;q('#bwt').textContent='Warna di desain. Ketuk bola yang mau diganti.';balls()}else close()}
  q('#bwx').onclick=close;q('#bwn').onclick=back;q('#bwo').onclick=apply;q('#bwun').onclick=()=>{if(S.busy)return;if(toastUndo.hide)toastUndo.hide();S.ad.undo();if(S.ad.pe)scan()};
  q('#bwg').onchange=e=>{S.g=e.target.value===''?null:+e.target.value;scan()};
  q('#bwl').onclick=e=>{const b=e.target.closest('[data-b]');if(b&&!S.busy){const x=S.balls[+b.dataset.b];if(x!==S.cur)pick(x)}};
  q('#bwe').addEventListener('click',e=>{if(S.busy)return;const c=e.target.closest('[data-c]');if(c){setDst(c.dataset.c);return}const s=e.target.closest('[data-sc]');if(s){S.scope=s.dataset.sc;scope();go();if(S.scope==='some')requestAnimationFrame(()=>{const b=q('.bwb'),g=q('.bwg');b.scrollTo({top:b.scrollTop+g.getBoundingClientRect().top-b.getBoundingClientRect().top-6,behavior:'smooth'})});return}
    const a=e.target.closest('[data-al]');if(a){S.ids=new Set(a.dataset.al==='1'?S.ad.pcs().map(p=>p.id):[]);scope();go();return}
    const i=e.target.closest('[data-it]');if(i){const it=S.items[+i.dataset.it];if(it){S.skip.has(it.k)?S.skip.delete(it.k):S.skip.add(it.k);go()}}});
  q('#bwe').addEventListener('input',e=>{if(S.busy)return;const t=e.target;if(t.id==='bwci')setDst(t.value);else if(t.id==='bwhx'){let v=t.value.trim();if(v&&v[0]!=='#')v='#'+v;if(/^#[0-9a-f]{6}$/i.test(v))setDst(v)}
    else if(t.id==='bwrg'){S.range=t.value/100;t.nextElementSibling.textContent=t.value+'%';go()}else if(t.id==='bwev'){S.even=t.value/100;t.nextElementSibling.textContent=t.value+'%';go()}
    else if(t.dataset.m){t.checked?S.mem.add(t.dataset.m):S.mem.delete(t.dataset.m);go()}else if(t.dataset.p){t.checked?S.ids.add(pid(t.dataset.p)):S.ids.delete(pid(t.dataset.p));go()}});
  {const h=v=>{if(S.old===v||!S.on)return;S.old=v;run()};q('#bwe').addEventListener('pointerdown',e=>{if(e.target.id==='bwhold'){e.preventDefault();h(true)}});['pointerup','pointercancel'].forEach(n=>addEventListener(n,()=>{if(S.old)h(false)},true));q('#bwe').addEventListener('contextmenu',e=>{if(e.target.id==='bwhold')e.preventDefault()})}
  /* tombol: bulat di kanan atas (editor) dan di baris menu (Edit pola) */
  const IC='<svg viewBox="0 0 24 24"><circle cx="8" cy="9" r="5" style="fill:#e8701a;stroke:none"/><circle cx="16.500" cy="8" r="4" style="fill:#1f6fd1;stroke:none"/><circle cx="14" cy="16.500" r="4.600" style="fill:#6e0f1e;stroke:none"/></svg>';
  $('#libb').insertAdjacentHTML('afterend','<button class="chip rb" id="bwb" title="Ganti warna desain" aria-label="Ganti warna desain">'+IC+'</button>');$('#bwb').onclick=()=>open(false);
  {const m=$('#pemot');if(m){m.insertAdjacentHTML('afterend','<button id="pebw" title="Ganti satu warna di semua pola atau pola yang diceklis">🎨 Ganti warna</button>');$('#pebw').onclick=()=>open(true)}}
  /* 3D: ketuk bagian = ceklis bagian itu, bukan membuka panel bagian */
  {const _s=select;select=function(id){if(S.on&&!S.ad.pe){if(id&&S.cur&&!S.busy){if(S.scope==='all'){S.scope='some';S.ids.clear()}S.ids.has(id)?S.ids.delete(id):S.ids.add(id);scope();go()}return}return _s.apply(this,arguments)}}
  {const _f=fitBox;fitBox=function(){_f.apply(this,arguments);if(S.on&&!S.ad.pe&&matchMedia('(max-width:639px),(orientation:portrait)').matches)box.style.bottom=Math.min(el.offsetHeight,innerHeight*.62)-10+'px'};new ResizeObserver(()=>{if(S.on){if(S.ad.pe)peDraw();else fitBox()}}).observe(el);addEventListener('resize',()=>fitBox())}
  /* Undo/Redo saat panel terbuka: daftar bola dibaca ulang */
  {const _h=histGo;histGo=function(){if(S.busy)return;const r=_h.apply(this,arguments);if(S.on&&!S.ad.pe)scan();return r}}
  document.addEventListener('keydown',e=>{if(!S.on||($('#dvask')&&!$('#dvask').hidden))return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();back();return}
    if(S.ad.pe&&!e.target.closest('input,select')&&(e.ctrlKey||e.metaKey)&&/^[zy]$/i.test(e.key)){e.preventDefault();e.stopImmediatePropagation();if(S.busy)return;(e.key.toLowerCase()==='y'||e.shiftKey)?peRedo():peUndo();scan()}},true);
  {const _b=window.__divaBack;window.__divaBack=function(){if(S.on&&!($('#dvask')&&!$('#dvask').hidden)){if(!S.busy)back();return'handled'}return _b?_b.apply(this,arguments):'exit'}}
  window.__bw={S,open,close,BK,pick:h=>{const L=BK.lab(...BK.hexRgb(h));pick(S.balls.reduce((a,x)=>BK.ld(x.L,L)<BK.ld(a.L,L)?x:a))},setDst,apply};
  const css=document.createElement('style');css.textContent=`
#bwp{position:fixed;z-index:690;left:0;right:0;bottom:0;max-height:min(62vh,560px);background:#fff;color:#20242b;border-radius:18px 18px 0 0;box-shadow:0 -8px 30px #0003;display:flex;flex-direction:column;font:14px system-ui,sans-serif;padding-bottom:env(safe-area-inset-bottom)}
#bwp[hidden],#bwp [hidden]{display:none!important}
#bwp button{font:inherit;color:inherit;cursor:pointer}
#bwp .bwh{display:flex;align-items:center;gap:6px;padding:10px 12px 4px 16px}#bwp .bwh b{flex:1;font-size:16px}
#bwp .bwi{width:38px;height:38px;border:0;border-radius:50%;background:#f1f2f4;display:flex;align-items:center;justify-content:center}#bwp .bwi svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
#bwp .bwb{overflow-y:auto;overscroll-behavior:contain;padding:2px 16px 12px;display:flex;flex-direction:column;gap:10px;flex:1 1 auto;min-height:0}
#bwp small{color:#626a76;font-size:12.5px;line-height:1.4}
#bwgr{display:flex;gap:8px;align-items:center;font-weight:600}#bwgr select{flex:1;min-width:0;height:38px;border:1px solid #cfd5dd;border-radius:9px;background:#fff;font:inherit}
#bwl{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#bwp .bwc{width:48px;height:48px;padding:3px;border:2px solid transparent;border-radius:50%;background:none;flex:none}#bwp .bwc.s{width:38px;height:38px}
#bwp .bwc i{display:block;width:100%;height:100%;border-radius:50%;box-shadow:inset 0 0 0 1px #0003,inset 0 -5px 9px #0002}#bwp .bwc.on{border-color:var(--ac)}
#bwe{display:flex;flex-direction:column;gap:12px;border-top:1px solid #e6e8ec;padding-top:12px}
#bwp .bwr{display:flex;align-items:center;gap:8px}#bwp .bwd{width:42px;height:42px;border-radius:50%;box-shadow:inset 0 0 0 1px #0003;flex:none}
#bwp .bwn{position:relative;overflow:hidden;outline:2px solid var(--ac);outline-offset:2px;cursor:pointer}#bwp .bwn input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
#bwhx{width:88px;height:40px;border:1px solid #cfd5dd;border-radius:9px;padding:0 8px;font:600 15px ui-monospace,monospace;margin-left:4px}
#bwp #bwhold{margin-left:auto;height:40px;padding:0 12px;border:1px solid #cfd5dd;border-radius:9px;background:#fff;font-weight:600;font-size:13px;touch-action:none;user-select:none;-webkit-user-select:none;white-space:nowrap}
#bwp .bws{display:flex;flex-wrap:wrap;gap:7px;align-items:center}#bwp .bwv{flex:none;width:1px;height:26px;background:#cfd5dd;margin:0 3px}#bwp .bws button{width:32px;height:32px;border-radius:50%;border:0;box-shadow:inset 0 0 0 1px #0003;padding:0}
#bwp .bwm{display:flex;flex-wrap:wrap;gap:10px;align-items:center}#bwp .bwm label{display:flex;align-items:center;gap:5px;min-height:36px}#bwp .bwm i{width:26px;height:26px;border-radius:50%;box-shadow:inset 0 0 0 1px #0003}
#bwp input[type=checkbox]{width:20px;height:20px;accent-color:var(--ac);margin:0;flex:none}
#bwp .bwg{display:flex;border:1px solid #cfd5dd;border-radius:10px;overflow:hidden;flex:none}#bwp .bwg button{flex:1;min-height:42px;border:0;background:#fff;font-weight:600}#bwp .bwg button+button{border-left:1px solid #cfd5dd}#bwp .bwg button.on{background:#20242b;color:#fff}
#bwp .bwa{display:flex;gap:8px;align-items:center;margin-bottom:8px}#bwp .bwa small{flex:1}#bwp .bwa button{min-height:36px;border:0;background:none;color:#a8480b;font-weight:600;padding:0 6px}
#bwp .bwp2{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}
#bwp .bwp2 label{display:grid;grid-template-columns:20px 44px 1fr;align-items:center;gap:7px;border:1px solid #dfe3e8;border-radius:10px;padding:6px 8px;min-height:56px;cursor:pointer;font-size:13px;line-height:1.25}#bwp .bwp2 label:has(:checked){border-color:var(--ac);background:#fff6ef}
#bwp .bwp2 canvas{width:44px;height:44px}#bwp .bwp2 span{overflow-wrap:anywhere}#bwp .bwp2 .no{opacity:.6}#bwp .bwp2 em{grid-column:3;font-style:normal;font-size:11px;color:#626a76;margin-top:-6px}
#bwp .bwit{display:flex;gap:8px;overflow-x:auto;padding:8px 0 2px;scrollbar-width:thin}#bwp .bwit button{position:relative;width:56px;height:56px;border:2px solid var(--ac);border-radius:10px;padding:0;background:repeating-conic-gradient(#e9eaee 0 25%,#fff 0 50%) 0 0/12px 12px;flex:none;overflow:hidden}#bwp .bwit canvas{width:100%;height:100%;display:block}
#bwp .bwit button::after{content:'✓';position:absolute;right:2px;bottom:2px;width:18px;height:18px;border-radius:50%;background:var(--ac);color:#fff;font:700 12px/18px system-ui;text-align:center}#bwp .bwit .off{border-color:#c3c8d0}#bwp .bwit .off canvas{opacity:.45}#bwp .bwit .off::after{content:'✕';background:#6b7280}
#bwad{border-top:1px solid #e6e8ec;padding-top:8px}#bwad summary{min-height:32px;cursor:pointer;font-weight:600}#bwad label{display:grid;grid-template-columns:104px 1fr 44px;align-items:center;gap:8px;min-height:38px}#bwad input{width:100%;accent-color:var(--ac)}#bwad output{text-align:right;font-variant-numeric:tabular-nums}#bwad small{display:block}
#bwp .bwf{display:flex;gap:10px;padding:10px 16px 12px;border-top:1px solid #e6e8ec}#bwp .bwf button{flex:1;min-height:46px;border-radius:11px;border:1px solid #cfd5dd;background:#fff;font-weight:700}#bwp .bwf .pri{background:var(--ac);border-color:var(--ac);color:#fff}#bwp .bwf button:disabled{opacity:.45;cursor:default}
@media (max-width:639px){#bwp .bws.ln{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:2px 16px}#bwp .bws.ln button{flex:none;width:36px;height:36px}#bwe{gap:10px}}
body.bwmode #tl,body.bwmode #tr,body.bwmode #bar,body.bwmode #tip,body.bwmode #trmenu{display:none!important}
body.bwmode #dvundo,body.bwmode #toast{bottom:auto;top:calc(14px + env(safe-area-inset-top))}
body.bwmode.pemode #pe{padding-bottom:min(58vh,540px)}body.bwmode #pe .pebar{display:none!important}body.bwmode #pehint{display:none}
@media (orientation:landscape) and (min-width:640px){#bwp{right:auto;top:0;width:348px;max-height:none;border-radius:0;box-shadow:6px 0 24px #0002;padding-left:env(safe-area-inset-left)}body.bwmode:not(.pemode) #view{left:348px;bottom:0!important}body.bwmode.pemode #pe{padding-bottom:0;padding-left:348px}#bwp .bwp2{grid-template-columns:1fr 1fr}#bwp .bwp2 label{grid-template-columns:20px 38px 1fr;padding:6px}#bwp .bwp2 canvas{width:38px;height:38px}}
`;document.head.appendChild(css)}
