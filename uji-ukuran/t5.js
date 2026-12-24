/* r152 (yang dipakai RIFKI sekarang): layar macet lalu aplikasi ditutup paksa → isi tab kembali? */
const fs=require('fs');const T=require('./lib2.js'),{sl,ok,wait}=T;const D='/tmp/pf-mct-'+process.pid;
const src=fs.readFileSync(__dirname+'/t1.js','utf8');const FAKE=eval('('+src.slice(src.indexOf('const FAKE=')+11,src.indexOf('const open=async')).trim().replace(/;$/,'')+')');
const Q=T.U.replace('index.html','lama152.html')+'?apk=1';const buka=async b=>{const pg=await T.page(b,{w:384,h:780,mobile:true,dpr:1});await pg.evaluateOnNewDocument(FAKE,true);await pg.goto(Q,{waitUntil:'domcontentloaded'});return pg};
(async()=>{let b=await T.launch(D),pg=await buka(b);let t=await wait(async()=>{const x=await T.tabs(pg);return x.length&&x});const A=t[0].id;let f=await T.fr(pg)(A);await sl(800);
 await T.open(f,'pola/Jersey-Dewasa-lengan-pendek.zprj','KENZIE.zprj',[600,400,'#ff0066']);
 const n0=await f.evaluate(()=>{setDirty(true);histCommit();return JSON.stringify(Object.entries(P).map(([i,p])=>[i,p.layers.length]))});
 /* langsung (belum sempat cadangan berkala) tekan Unduh PNG → macet */
 await f.evaluate(()=>{__F.ms=300;pvBlob=new Blob([new Uint8Array(3.1e6)]);$('#pdl').click()});await sl(4000);ok('r152: layar memang macet',await f.evaluate(()=>!$('#busy').hidden&&/Tersimpan/.test($('#toast').textContent)));
 /* pindah ke layar daftar aplikasi = halaman tersembunyi, lalu dimatikan */
 await f.evaluate(()=>{Object.defineProperty(document,'visibilityState',{get:()=>'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'))});await sl(1500);await T.kill(b);
 b=await T.launch(D);pg=await buka(b);const a=await wait(async()=>{const x=await T.tabs(pg);return x.length&&x});f=await T.fr(pg)(A);await wait(()=>f.evaluate(()=>!!window.__tabRestored));await sl(1200);
 const n1=await f.evaluate(()=>JSON.stringify(Object.entries(P).map(([i,p])=>[i,p.layers.length])));ok('ditutup paksa: isi tab kembali, tetap bertanda belum disimpan',n1===n0&&a.find(x=>x.id===A).dirty,[n0,n1,a]);await T.kill(b);process.exit(0)})().catch(e=>{console.log('ERR',e.stack);process.exit(1)});
