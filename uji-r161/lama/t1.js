/* sisi web: APK baru tiruan (bgHold dst. disimulasikan) & APK lama tiruan */
const L=require('./lib.js');const sl=ms=>new Promise(r=>setTimeout(r,ms));let pass=0,fail=0;const ok=(n,c,x)=>{if(c){pass++;console.log('OK  ',n)}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,900))}};
const U='http://127.0.0.1:8765/sseditor/index.html?notabs=1';
const FAKE=(neu)=>{const T={},J={},LOG=[];window.__LOG=LOG;let n=0;window.__F={mode:'ok',ms:900,allow:true};
  const N={version:()=>neu?'1.9':'1.8',incoming:()=>'',treeList:()=>'[]',fsList:()=>'[]',fsAllowed:()=>true,fsRoot:()=>'/sd',fsRecent:(id)=>setTimeout(()=>__divaRecent(id,[]),5),authResult:()=>'',openUrl:u=>LOG.push(['openUrl',u.slice(0,40)]),
   pick:(id,mode,name)=>{LOG.push(['pick',mode,name]);setTimeout(()=>{const t='t'+(++n);T[t]={name,d:[]};__divaPick(id,{token:t,name,size:0})},50)},
   fsCreate:(d,name)=>{const t='t'+(++n);T[t]={name,d:[]};return JSON.stringify({token:t,name,id:d+'/'+name})},temp:name=>{const t='t'+(++n);T[t]={name,d:[]};return t},
   begin:t=>{if(!T[t])return'File tidak dikenal';T[t].d=[];LOG.push(['begin',t]);return'ok'},chunk:(t,b)=>{T[t].d.push(atob(b).length);return'ok'},end:t=>{LOG.push(['end',t,T[t].d.reduce((a,b)=>a+b,0)]);return'ok'}};
  if(neu)Object.assign(N,{bgHold:nm=>{LOG.push(['hold',nm]);return'h'+(++n)},bgText:(h,nm,tx,p)=>{LOG.push(['text',nm,tx,p]);return true},bgEnd:(h,m)=>LOG.push(['endhold',m]),bgAsk:nm=>LOG.push(['ask',nm]),notifOk:()=>__F.allow,
   spoolNew:nm=>{const t='s'+(++n);T[t]={name:nm,d:[]};return t},spoolDrop:t=>delete T[t],
   saveDevice:(s,t,nm)=>{const j='j'+(++n);J[j]={t0:Date.now(),size:T[s].d.reduce((a,b)=>a+b,0)};LOG.push(['device',nm,J[j].size]);return j},
   saveDrive:(s,js)=>{const j='j'+(++n);J[j]={t0:Date.now(),size:T[s].d.reduce((a,b)=>a+b,0),q:JSON.parse(js)};LOG.push(['drive',J[j].q,J[j].size]);return j},
   saveStatus:j=>{const x=J[j],r=Date.now()-x.t0<__F.ms;const m=__F.mode;if(r)return JSON.stringify({s:'run',sent:x.size/2,total:x.size,wait:m==='wait',msg:'',code:0,result:''});
     if(m==='401'){__F.mode='ok';return JSON.stringify({s:'err',msg:'Login Google Drive sudah habis masa berlakunya',code:401})}
     if(m==='err')return JSON.stringify({s:'err',msg:'Penyimpanan Google Drive penuh',code:403});return JSON.stringify({s:'ok',sent:x.size,total:x.size,result:x.q?'{"id":"NEWID","name":"'+x.q.name+'"}':'',msg:'',code:0})}});
  window.DivaNative=N;try{localStorage.setItem('gdTok',JSON.stringify({t:'TOK',exp:Date.now()+3e6}));localStorage.setItem('gdCid','"x.apps.googleusercontent.com"')}catch(e){}};
const open=async(b,neu)=>{const pg=await L.page(b,{w:384,h:854,mobile:true});await pg.evaluateOnNewDocument(FAKE,neu);await pg.goto(U,{waitUntil:'domcontentloaded'});await sl(5000);
  await pg.evaluate(async()=>{const r=await fetch('pola/7S-lengan-pendek.zprj');await openZprj(new File([await r.blob()],'desain-A.zprj'));setDirty(true)});await sl(1500);return pg};
const log=pg=>pg.evaluate(()=>{const l=__LOG.slice();__LOG.length=0;return l});
(async()=>{const b=await L.launch();
{const pg=await open(b,true);await log(pg);
 /* Drive */
 await pg.evaluate(()=>{FS.zprj.n='desain-A';FS.zprj.named=true;FS.zprj.drive={id:'FID',name:'desain-A.zprj',parent:'P'};$('#szsel')&&0;window.__szT=typeof szTag=='function'?szTag:null;if(window.__szT)szTag=()=>'';__F.ms=2500;setDirty(true);window.__p=doSave(false)});
 let mid=null;for(let i=0;i<200&&!mid;i++){await sl(100);mid=await pg.evaluate(()=>/Mengunggah ke Drive/.test($('#busyt').textContent)&&!$('#busy').hidden?{t:$('#busyt').textContent,dirty:DIRTY}:null)}
 ok('tanda belum disimpan tetap ada selama unggah',mid&&mid.dirty===true,mid);
 await pg.evaluate(()=>window.__p);let l=await log(pg);const dr=l.find(x=>x[0]==='drive');
 ok('Drive: diserahkan ke layanan Android (PATCH file yang sama, token, gambar kecil)',dr&&dr[1].method==='PATCH'&&/files\/FID\?/.test(dr[1].url)&&dr[1].token==='TOK'&&dr[1].meta.length>1&&dr[2]>1e5,l.map(x=>x[0]));
 ok('penahan dimulai sebelum file disiapkan, dilepas setelah diserahkan',l.findIndex(x=>x[0]==='hold')<l.findIndex(x=>x[0]==='begin')&&l.filter(x=>x[0]==='endhold').length===1&&!l.find(x=>x[0]==='endhold')[1],l.map(x=>x[0]+':'+x[1]));
 let s=await pg.evaluate(()=>({d:DIRTY,svr:$('#svr').textContent,busy:$('#busy').hidden,dr:FS.zprj.drive}));ok('selesai: tanda hilang, status Tersimpan',!s.d&&/Tersimpan/.test(s.svr)&&s.busy&&s.dr.id==='NEWID',s);
 /* gagal */
 await pg.evaluate(async()=>{setDirty(true);__F.mode='err';__F.ms=500;await doSave(false)});l=await log(pg);s=await pg.evaluate(()=>({d:DIRTY,m:$('#msvf').hidden,t:$('#svfm').textContent}));
 ok('gagal: tanda tetap, pesan tampil, tidak ada notifikasi dobel',s.d&&!s.m&&/penuh/.test(s.t)&&!l.some(x=>x[0]==='endhold'&&x[1]),{s,l:l.filter(x=>x[0]==='endhold')});
 await pg.evaluate(()=>{$('#msvf').hidden=true});
 /* 401 → login ulang → coba lagi */
 await pg.evaluate(()=>{__F.mode='401';window.__p=doSave(false);const t=setInterval(()=>{if(__LOG.some(x=>x[0]==='openUrl')){clearInterval(t);DivaNative.authResult=()=>'access_token=TOK2&expires_in=3600';__gdAuth()}},100)});await pg.evaluate(()=>window.__p);l=await log(pg);
 s=await pg.evaluate(()=>DIRTY);ok('login habis: masuk lagi lalu tersimpan',!s&&l.filter(x=>x[0]==='drive').length===2&&l.filter(x=>x[0]==='drive')[1][1].token==='TOK2',l.map(x=>x[0]));
 /* login hampir habis: diperbarui sebelum menyiapkan */
 await pg.evaluate(()=>{setDirty(true);window.__p=(async()=>{await doSave(false)})()});await pg.evaluate(()=>window.__p);await log(pg);
 /* perangkat */
 await pg.evaluate(async()=>{setDirty(true);__F.mode='ok';FS.zprj.drive=null;const w=doSave(true);await new Promise(r=>setTimeout(r,500));$('#fbsys').click();await w});l=await log(pg);s=await pg.evaluate(()=>({d:DIRTY,svr:$('#svr').textContent}));
 ok('perangkat: ditulis layanan Android',l.some(x=>x[0]==='device'&&x[2]>1e5)&&!s.d&&/Tersimpan/.test(s.svr),{l:l.map(x=>x[0]),s});
 /* aplikasi di latar: tick tidak tertahan, gagal saat menyiapkan → notifikasi */
 await pg.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true})});
 const tk=await pg.evaluate(async()=>{const t=performance.now();for(let i=0;i<200;i++)await tick();return performance.now()-t});ok('jeda antar langkah tidak memakai timer saat di latar',tk<1000,tk);
 await pg.evaluate(async()=>{const o=zprjBlob;zprjBlob=async()=>{throw new Error('memori tidak cukup')};await doSave(false);zprjBlob=o});l=await log(pg);
 ok('gagal saat menyiapkan → notifikasi gagal',l.some(x=>x[0]==='endhold'&&/memori/.test(x[1])),l.map(x=>x.slice(0,2)));
 await pg.evaluate(()=>{$('#msvf').hidden=true});
 await pg.evaluate(async()=>{setDirty(true);await doSave(false)});l=await log(pg);ok('simpan ulang di latar berhasil',l.some(x=>x[0]==='device')&&!(await pg.evaluate(()=>DIRTY)),l.map(x=>x[0]));
 await pg.evaluate(()=>{delete document.hidden});
 /* PDF */
 await pg.evaluate(async()=>{const w=exportPDF(true);await new Promise(r=>setTimeout(r,500));$('#fbsys').click();await w});await sl(2500);l=await log(pg);ok('PDF: penahan + ditulis layanan, penahan dilepas',l.some(x=>x[0]==='hold')&&l.some(x=>x[0]==='device'&&/pdf$/.test(x[1]))&&l.filter(x=>x[0]==='hold').length===l.filter(x=>x[0]==='endhold').length&&!l.some(x=>x[0]==='endhold'&&x[1]),l.map(x=>x.slice(0,2)));
 /* Edit pola */
 const pe=await pg.evaluate(async()=>{peOpen();const r=await fetch('pola/7S-lengan-pendek.zprj');await peAdd([new File([await r.blob()],'A.zprj')]);await peSaveProj(true);return{d:PE.dirty}});l=await log(pg);ok('Edit pola: susunan disimpan lewat layanan',!pe.d&&l.some(x=>x[0]==='device'&&/dvapola$/.test(x[1]))&&l.at(-1)[0]==='endhold',l.map(x=>x.slice(0,2)));
 await pg.evaluate(()=>peExport());l=await log(pg);ok('Edit pola: PDF lewat layanan',l.some(x=>x[0]==='device'&&/pdf$/.test(x[1])),l.map(x=>x.slice(0,2)));
 /* notifikasi mati */
 ok('tanpa error',!pg.__errs.filter(e=>!/Failed to load resource|save fail|memori|penuh|masa berlaku/.test(e)).length,pg.__errs);await pg.close()}
{const pg=await open(b,true);const t=await pg.evaluate(async()=>{__F.allow=false;const w=doSave(true);await new Promise(r=>setTimeout(r,500));$('#fbsys').click();let m='';for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,50));if(/Notifikasi/.test($('#toast').textContent)){m=$('#toast').textContent;break}}await w;return m});ok('notifikasi dimatikan → diberi tahu',/dimatikan/.test(t),t);await pg.close()}
/* APK lama */
{const pg=await open(b,false);await log(pg);await pg.evaluate(async()=>{const w=doSave(true);await new Promise(r=>setTimeout(r,500));$('#fbsys').click();await w});let l=await log(pg);let s=await pg.evaluate(()=>DIRTY);ok('APK lama: simpan ke perangkat seperti sebelumnya',!s&&l.some(x=>x[0]==='end'&&x[2]>1e5)&&!l.some(x=>/hold|device/.test(x[0])),l.map(x=>x[0]));
 await pg.evaluate(async()=>{const X=XMLHttpRequest;window.fetch=async(u,o)=>{__LOG.push(['fetch',String(u).slice(0,60),o&&o.method]);return new Response('{}',{status:200,headers:{Location:'http://x/up'}})};window.XMLHttpRequest=function(){return{upload:{},open(m,u){__LOG.push(['xhr',m,u])},setRequestHeader(){},send(b){__LOG.push(['send',b.size]);this.status=200;this.responseText='{"id":"Q","name":"a.zprj"}';setTimeout(()=>this.onload(),50)}}};
  setDirty(true);FS.zprj.h=null;FS.zprj.dev=null;if(typeof szTag=='function')szTag=()=>'';FS.zprj.drive={id:'FID',name:FS.zprj.n+'.zprj',parent:'P'};FS.zprj.named=true;await doSave(false);XMLHttpRequest=X});l=await log(pg);s=await pg.evaluate(()=>DIRTY);ok('APK lama: unggah Drive seperti sebelumnya',!s&&l.some(x=>x[0]==='xhr'&&x[1]==='PUT'),l);await pg.close()}
console.log('LULUS',pass,'GAGAL',fail);await b.close()})().catch(e=>{console.error(e);process.exit(1)});
