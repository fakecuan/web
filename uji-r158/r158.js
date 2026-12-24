/* r158: bilah bawah tanpa Ganti pola & Tanda nomor. node r158.js hp|pc */
const T=require('./lib2.js'),L=require('./lib.js'),{sl,ok,wait}=T,fs=require('fs'),G=process.argv[2],H='hasil/';fs.mkdirSync(H,{recursive:true});
const src=fs.readFileSync(__dirname+'/t1.js','utf8');const FAKE=eval('('+src.slice(src.indexOf('const FAKE=')+11,src.indexOf('const open=async')).trim().replace(/;$/,'')+')');
(async()=>{const hp=G==='hp',b=await T.launch('/tmp/pf-'+G);const D=require('./drive.js')();
 const pg=await L.page(b,hp?{w:384,h:800,mobile:true,drive:D}:{w:1366,h:768});if(hp){await pg.setViewport({width:384,height:800,isMobile:true,hasTouch:true,deviceScaleFactor:2});await pg.evaluateOnNewDocument(FAKE,true)}
 await pg.goto(T.U.replace('index.html',process.env.HAL||'index.html')+(hp?'?apk=1':''),{waitUntil:'domcontentloaded'});const t=await wait(async()=>{const x=await T.tabs(pg);return x.length&&x},40000);const f=await T.fr(pg)(t.find(x=>x.act).id);await sl(1500);
 await T.open(f,'pola/7S-lengan-pendek.zprj','Uji 7S.zprj',[900,700,'#ff0066']);await sl(1500);
 const bar=()=>f.evaluate(()=>{const B=$('#bar');return{hidden:B.hidden,sw:B.scrollWidth,cw:B.clientWidth,x:B.getBoundingClientRect().left,r:B.getBoundingClientRect().right,iw:innerWidth,more:B.classList.contains('more'),k:[...B.children].filter(e=>e.offsetWidth).map(e=>{const r=e.getBoundingClientRect();return[e.id||e.className,e.innerText.trim(),Math.round(r.left),Math.round(r.right)]})}});
 let s=await bar();console.log(JSON.stringify(s));const tx=s.k.map(x=>x[1]).join('|');
 ok('Ganti pola & Tanda nomor hilang',!/Ganti pola|Tanda nomor/.test(tx)&&await f.evaluate(()=>!$('#bmotif')&&!$('#btanda')),tx);
 ok('tombol lain tetap ada',/Baru/.test(tx)&&/Buka/.test(tx)&&/Simpan/.test(tx)&&/Edit pola/.test(tx)&&/Export/.test(tx),tx);
 const ks=s.k.map(x=>x[0]);ok('tidak ada garis pemisah ganda / di ujung',!ks.some((k,i)=>k==='bsep'&&(i===0||i===ks.length-1||ks[i+1]==='bsep')),ks);
 ok('jarak antar tombol rapat dan tidak bertumpuk',s.sw>s.cw+1||s.k.every((k,i)=>!i||(k[2]-s.k[i-1][3]>=0&&k[2]-s.k[i-1][3]<=10)),s.k);
 ok('bilah di dalam layar',s.x>=0&&s.r<=s.iw+1,s);
 await pg.screenshot({path:H+G+'-bilah.png'});await f.evaluate(()=>{$('#bar').scrollLeft=9999});await sl(300);await pg.screenshot({path:H+G+'-bilah-ujung.png'});if(hp&&process.argv[3]!=='x'){await pg.setViewport({width:412,height:915,isMobile:true,hasTouch:true,deviceScaleFactor:2});await sl(600);await f.evaluate(()=>{$('#bar').scrollLeft=0});await sl(200);await pg.screenshot({path:H+'hp412-bilah.png'});await pg.setViewport({width:384,height:800,isMobile:true,hasTouch:true,deviceScaleFactor:2});await sl(500)}
 const kl=q=>f.evaluate(q=>{const e=document.querySelector(q),r=e.getBoundingClientRect();e.click();return r.width>0},q);const vis=q=>f.evaluate(q=>{const e=document.querySelector(q);return !!e&&!e.hidden&&e.offsetWidth>0},q);
 await kl('#exp');ok('Export terbuka',await wait(()=>vis('#mch'),4000));ok('label versi r158',await f.evaluate(()=>/r158/.test($('#appver').textContent)));await f.evaluate(()=>$('#mch [data-x]').click());
 await kl('#bnew');ok('Baru terbuka',await wait(()=>vis('#mnew'),4000));await f.evaluate(()=>$('#mnew [data-x]').click());
 if(hp){await kl('#bopen');ok('Buka: ditanya tab baru / ganti isi',await wait(()=>vis('#dvask'),4000));await kl('#dvaskn');ok('Buka: penjelajah file',await wait(()=>vis('#mfb'),4000));await f.evaluate(()=>$('#fbx').click());await kl('#bsaveas');ok('Simpan sebagai terbuka',await wait(async()=>await vis('#mfb')||await vis('#mname')||await vis('#mfmt'),6000)||await f.evaluate(()=>[...document.querySelectorAll('.modal')].some(m=>!m.hidden)));await f.evaluate(()=>document.querySelectorAll('.modal').forEach(m=>{if(!m.hidden){const x=m.querySelector('[data-x],#ncan');x&&x.click()}}));await sl(600)}
 else{await f.evaluate(()=>{window.showOpenFilePicker=undefined});await kl('#bopen');ok('Buka: ditanya tab baru / ganti isi',await wait(()=>vis('#dvask'),4000));const[c]=await Promise.all([pg.waitForFileChooser({timeout:6000}).catch(()=>null),f.$('#dvaskn').then(h=>h.click())]);ok('Buka: pemilih file',!!c);if(c)await c.cancel()}
 /* Custom di daftar ukuran */
 await f.evaluate(()=>{const s=$('#szsel');s.value='__cust';s.dispatchEvent(new Event('change',{bubbles:true}))});await sl(900);
 ok('Custom di daftar ukuran masih ada',await f.evaluate(()=>!!document.querySelector('#szsel option[value=__cust]')));if(hp){ok('Custom membuka penjelajah file',await vis('#mfb'));await f.evaluate(()=>$('#fbx').click())}
 /* fitur (kode) masih jalan tanpa tombol */
 const r=await f.evaluate(async()=>{const q=await fetch('pola/7S-lengan-panjang.zprj');const F=new File([await q.blob()],'lain.zprj');const a=P.torsoF.layers.length,TT=[];new MutationObserver(()=>TT.push($('#toast').textContent)).observe($('#toast'),{childList:true,subtree:true,characterData:true});await importMotif(F);await new Promise(r=>setTimeout(r,1500));return[a,P.torsoF.layers.length,TT.join(' / '),typeof tandaRun]});ok('kode Ganti pola & Tanda nomor tetap utuh',r[0]>0&&r[1]===r[0]&&/Pola diganti/.test(r[2])&&r[3]==='function',r);
 /* Edit pola */
 await kl('#bpe');const e=await wait(async()=>{const x=await T.tabs(pg);return x.length>1&&x},15000);ok('Edit pola terbuka di tab sendiri',!!e,e);await sl(1500);await pg.screenshot({path:H+G+'-editpola.png'});
 ok('tanpa error',!T.errs(pg).length,T.errs(pg));T.sum(G);await T.kill(b);process.exit(0)})().catch(e=>{console.log('GAGAL',e.stack);process.exit(1)});
