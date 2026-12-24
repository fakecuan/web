const L=require('./lib.js');const sl=ms=>new Promise(r=>setTimeout(r,ms));const fs=require('fs');
let pass=0,fail=0;const ok=(n,c,x)=>{if(c){pass++;console.log('OK  ',n)}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,600))}};
const U='http://127.0.0.1:8765/sseditor/index.html';
/* desain awal: 7S lengan pendek + gambar biru di badan depan, logo merah di badan belakang, gambar hijau di lengan kiri */
const SETUP=async()=>{const r=await fetch('pola/7S-lengan-pendek.zprj');await openZprj(new File([await r.blob()],'desain-A.zprj'));
  const mk=(w,h,col)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle=col;x.fillRect(0,0,w,h);return c.toDataURL('image/png')};
  window.__src={f:mk(1200,600,'#0066ff'),b:mk(500,500,'#ff2200'),s:mk(300,700,'#11aa33'),g:mk(400,400,'#ff00aa')};
  const o=projObj();const lay=(src,x,y,s)=>({src,x,y,s,sx:1,sy:1,r:0,fx:0,fy:0,rep:0,bg:0});
  o.parts.torsoF.layers=[lay(__src.f,.5,.4,.6)];o.parts.torsoB.layers=[lay(__src.b,.5,.3,.3)];if(o.parts.sleeveL)o.parts.sleeveL.layers=[lay(__src.s,.5,.5,.5)];
  Object.values(o.parts).forEach(p=>p.base='#223344');applyProject(o);await new Promise(r=>setTimeout(r,800));return Object.keys(P)};
(async()=>{const b=await L.launch();
/* ---------- A. PC tanpa tab ---------- */
{const pg=await L.page(b,{w:1366,h:768});await pg.goto(U+'?notabs=1',{waitUntil:'domcontentloaded'});await sl(5000);
 const ids=await pg.evaluate(SETUP);await pg.evaluate(()=>{FS.zprj.n='desain-A'});console.log('ids awal',ids.join(','));
 /* file pola "custom" buatan: hasil simpan desain lain (grafis pink) + grafis diberi nama seperti buatan CLO + avatar 7S tetap ada */
 const info=await pg.evaluate(async()=>{const keep=projObj();const o=projObj();Object.values(o.parts).forEach(p=>{p.layers=[];p.base='#ffffff'});o.parts.torsoF.layers=[{src:__src.g,x:.3,y:.3,s:.3,sx:1,sy:1,r:0,fx:0,fy:0,rep:0,bg:0}];o.parts.torsoB.layers=[{src:__src.g,x:.6,y:.6,s:.4,sx:1,sy:1,r:0,fx:0,fy:0,rep:0,bg:0}];applyProject(o);await new Promise(r=>setTimeout(r,600));
   const bl=await zprjBlob();let st=CLO.readZprj(new Uint8Array(await bl.arrayBuffer()));const gl=st.pac.get('mapPatternEditor').get('listMVGraphic');let n=0;
   gl.all().forEach(g=>{const el=g.get('mapElement');['qsName','qsNameUTF8'].forEach(k=>{if(el.has(k))el.set(k,'Logo dari CLO '+(++n))})});
   st.pac.get('listGraphicStyle').all().forEach(s=>{const el=s.get('mapElement');['qsName','qsNameUTF8'].forEach(k=>{if(el.has(k))el.set(k,'Gaya CLO')})});
   const out=CLO.writeZprj(st,[],st.design,null,{keepOld:true});window.__cust=new File([out],'POLA CUSTOM L.zprj');
   const st2=CLO.readZprj(out);applyProject(keep);await new Promise(r=>setTimeout(r,600));
   return{gl:st2.pac.get('mapPatternEditor').get('listMVGraphic').length,refs:CLO.cloGfxRefs(st2.pac).length,avt:Object.keys(st2.files).filter(k=>/\.avt$/.test(k)).length,design:!!st2.design,size:out.length}});
 console.log('file custom uji',JSON.stringify(info));ok('file uji punya grafis CLO + avatar + data desain',info.gl>0&&info.avt>0&&info.design,info);
 const opts=await pg.evaluate(()=>[...$('#szsel').options].map(o=>o.value+'='+o.textContent));ok('pilihan Custom ada di ukuran',opts.some(x=>x.startsWith('__cust=Custom')),opts);
 await pg.evaluate(()=>{window.showOpenFilePicker=async()=>[{getFile:async()=>window.__cust}]});
 await pg.select('#szsel','__cust');await sl(6000);
 const r=await pg.evaluate(()=>{const s=$('#szsel');const L=id=>P[id]?P[id].layers.map(l=>l.src===__src.f?'biru':l.src===__src.b?'merah':l.src===__src.s?'hijau':l.src===__src.g?'PINK':'lain'):null;
   return{val:s.value,txt:s.options[s.selectedIndex]&&s.options[s.selectedIndex].textContent,cust:SZCUST,cur:CURSIZE,avg:!!avg,avb:$('#avb').hidden,avt:Object.keys(ZP.files).filter(k=>/\.avt$/.test(k)).length,
     gl:ZP.pac.get('mapPatternEditor').get('listMVGraphic').length,pg:ZP.patterns.reduce((a,p)=>a+(p.gfx||[]).length,0),design:!!ZP.design,F:L('torsoF'),B:L('torsoB'),S:L('sleeveL'),base:P.torsoF.base,last:window.__szcLast,name:FS.zprj.n}});
 console.log(JSON.stringify(r));
 ok('Custom terpilih dan tampil nama file',r.val===''&&r.txt==='Custom · POLA CUSTOM L'&&r.cust&&r.cur==='',r);
 ok('avatar file custom tidak dimuat',!r.avg&&r.avb&&r.avt===0,r);
 ok('grafis file custom dibuang (pac + pola)',r.gl===0&&r.pg===0&&!r.design,r);
 ok('gambar editor pindah ke pola custom (badan depan/belakang/lengan)',JSON.stringify(r.F)=='["biru"]'&&JSON.stringify(r.B)=='["merah"]'&&JSON.stringify(r.S)=='["hijau"]',r);
 ok('warna dasar ikut',r.base==='#223344',r.base);
 ok('nama simpan tetap nama desain',r.name==='desain-A',r.name);
 /* simpan .zprj → baca ulang */
 const sv=await pg.evaluate(async()=>{const bl=await zprjBlob();const st=CLO.readZprj(new Uint8Array(await bl.arrayBuffer()));const gl=st.pac.get('mapPatternEditor').get('listMVGraphic');
   const names=gl.all().map(g=>g.get('mapElement').get('qsName'));return{avt:Object.keys(st.files).filter(k=>/\.avt$/.test(k)).length,names,clo:names.filter(n=>/dari CLO/.test(n)).length,refs:CLO.cloGfxRefs(st.pac).length,design:!!(st.design&&st.design.parts),dl:st.design?Object.entries(st.design.parts).filter(([k,v])=>(v.layers||[]).length).map(([k,v])=>k+':'+v.layers.length):[],size:bl.size}});
 console.log(JSON.stringify(sv));
 ok('file simpanan: tanpa avatar & tanpa grafis lama, gambar editor ada',sv.avt===0&&sv.clo===0&&sv.refs===0&&sv.design&&sv.dl.sort().join()==='sleeveL:1,torsoB:1,torsoF:1',sv);
 await pg.screenshot({path:'/home/claude/t146/pc-custom.png'});
 /* kembali ke ukuran biasa */
 await pg.evaluate(()=>{const s=$('#szsel');s.value='7S';s.dispatchEvent(new Event('change'))});await sl(8000);
 const z=await pg.evaluate(()=>({cust:SZCUST,cur:CURSIZE,opts:[...$('#szsel').options].filter(o=>/^Custom ·/.test(o.textContent)).length,F:P.torsoF.layers.length}));ok('pilih ukuran biasa: Custom hilang, desain tetap',!z.cust&&z.cur==='7S'&&z.opts===0&&z.F===1,z);
 ok('PC tanpa error',!pg.__errs.filter(e=>!/Failed to load resource/.test(e)).length,pg.__errs);await pg.close()}
/* ---------- B. HP (tanpa showOpenFilePicker): pemilih file biasa, pola jersey ---------- */
{const pg=await L.page(b,{w:412,h:915,mobile:true});await pg.evaluateOnNewDocument(()=>{delete window.showOpenFilePicker});await pg.goto(U+'?notabs=1',{waitUntil:'domcontentloaded'});await sl(5000);
 await pg.evaluate(SETUP);
 const [fc]=await Promise.all([pg.waitForFileChooser({timeout:8000}),pg.select('#szsel','__cust')]);
 await fc.accept([(process.env.GITHUB_WORKSPACE||'/home/claude/web')+'/sseditor/pola/jersey/JERSEY_M_ANAK.zprj']);await sl(6000);
 const r=await pg.evaluate(()=>{const L=id=>P[id]?P[id].layers.length:null;return{ids:Object.keys(P),txt:$('#szsel').options[$('#szsel').selectedIndex].textContent,F:L('torsoF'),B:L('torsoB'),S:L('sleeveL'),last:window.__szcLast,avg:!!avg}});
 console.log(JSON.stringify(r));
 ok('HP: pola jersey custom dipakai lewat pemilih file',r.txt==='Custom · JERSEY_M_ANAK'&&r.ids.join()==='sleeveL,sleeveR,torsoF,torsoB,collar',r);
 ok('HP: gambar pindah, gambar tanpa pasangan dilaporkan 0',r.F===1&&r.B===1&&r.S===1&&r.last.lost===0,r);
 await pg.screenshot({path:'/home/claude/t146/hp-custom.png'});
 ok('HP tanpa error',!pg.__errs.filter(e=>!/Failed to load resource/.test(e)).length,pg.__errs);await pg.close()}
/* ---------- C. APK tiruan: penjelajah file aplikasi terbuka ---------- */
{const pg=await L.page(b,{w:384,h:854,mobile:true});await pg.evaluateOnNewDocument(()=>{window.DivaNative=new Proxy({},{get:(t,k)=>k==='incoming'?()=>'':k==='version'?()=>'1.8':k==='treeList'?()=>'[]':()=>''})});
 await pg.goto(U+'?notabs=1',{waitUntil:'domcontentloaded'});await sl(5000);
 await pg.evaluate(()=>{const s=$('#szsel');s.value='__cust';s.dispatchEvent(new Event('change'))});await sl(800);
 const r=await pg.evaluate(()=>({open:!$('#mfb').hidden,t:$('#fbt').textContent,mode:fbMode(),val:$('#szsel').value}));ok('APK: penjelajah file terbuka untuk pola custom',r.open&&r.t==='Pilih pola custom (.zprj)'&&r.mode==='cust'&&r.val!=='__cust',r);
 await pg.screenshot({path:'/home/claude/t146/apk-browser.png'});
 const [fc]=await Promise.all([pg.waitForFileChooser({timeout:8000}),pg.click('#fbsys')]);await fc.accept([(process.env.GITHUB_WORKSPACE||'/home/claude/web')+'/sseditor/pola/jersey/JERSEY_M_ANAK.zprj']);await sl(4000);
 const r3=await pg.evaluate(()=>({open:!$('#mfb').hidden,txt:$('#szsel').options[$('#szsel').selectedIndex].textContent}));ok('APK: tombol Pemilih file sistem dipakai untuk Custom',!r3.open&&r3.txt==='Custom · JERSEY_M_ANAK',r3);
 await pg.evaluate(()=>{const s=$('#szsel');s.value='__cust';s.dispatchEvent(new Event('change'))});await sl(600);
 await pg.screenshot({path:'/home/claude/t146/apk-browser.png'});
 /* file dari penjelajah → dipakai */
 await pg.evaluate(async()=>{$('#fbx').click();const r=await fetch('pola/jersey/JERSEY_L_DEWASA.zprj');await szCustomOpen(new File([await r.blob()],'JERSEY_L_DEWASA.zprj'))});await sl(2500);
 const r2=await pg.evaluate(()=>({txt:$('#szsel').options[$('#szsel').selectedIndex].textContent}));ok('APK: pola dari penjelajah dipakai',r2.txt==='Custom · JERSEY_L_DEWASA',r2);
 ok('APK tanpa error',!pg.__errs.filter(e=>!/Failed to load resource/.test(e)).length,pg.__errs);await pg.close()}
/* ---------- D. mode tab (PC): pilihan Custom ada di editor tab ---------- */
{const pg=await L.page(b,{w:1366,h:768});await pg.goto(U,{waitUntil:'domcontentloaded'});await sl(9000);
 const fr=pg.frames().find(f=>/[?&]tab=/.test(f.url()));const opts=fr?await fr.evaluate(()=>[...$('#szsel').options].map(o=>o.value)):null;ok('mode tab: pilihan Custom ada',!!opts&&opts.includes('__cust'),opts);
 ok('mode tab tanpa error',!pg.__errs.filter(e=>!/Failed to load resource/.test(e)).length,pg.__errs);await pg.close()}
console.log('LULUS',pass,'GAGAL',fail);await b.close()})().catch(e=>{console.error(e);process.exit(1)});
