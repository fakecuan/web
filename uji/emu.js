const{execSync,execFileSync}=require('child_process'),fs=require('fs'),crypto=require('crypto');const PKG='com.fakecuan.divaskinsuit',sl=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const T00=Date.now();const ok=(n,c,x)=>{process.stdout.write('['+Math.round((Date.now()-T00)/1000)+'s] ');if(c){pass++;console.log('##OK  ',n)}else{fail++;console.log('##FAIL',n,x===undefined?'':(typeof x=='string'?x:JSON.stringify(x)).slice(0,1500))}};
const adb=(...a)=>{try{return execFileSync('adb',a,{maxBuffer:3e8,encoding:'utf8',timeout:60000})}catch(e){return 'ERR '+(e.stdout||'')+(e.stderr||e.message)}},sh=s=>adb('shell',s);
const shot=n=>{try{fs.mkdirSync('hasil',{recursive:true});fs.writeFileSync('hasil/'+n+'.png',execFileSync('adb',['exec-out','screencap','-p'],{maxBuffer:5e7}))}catch(e){console.log('shot',e.message)}};
const pid=()=>sh('pidof '+PKG).trim().split(' ')[0];
const get=async u=>(await fetch('http://127.0.0.1:8801'+u)).text(),dlog=async c=>JSON.parse(await get('/log'+(c?'?clear=1':'')));
let ws=null,mid=0,W={};
async function attach(){for(let i=0;i<60;i++){try{const p=pid();adb('forward','tcp:9333','localabstract:webview_devtools_remote_'+p);const l=await(await fetch('http://127.0.0.1:9333/json')).json();const t=l.find(x=>/sseditor/.test(x.url));if(t){ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});W={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&W[d.id]){W[d.id](d);delete W[d.id]}};return}}catch(e){}await sl(1000)}throw new Error('tidak bisa menyambung ke WebView')}
const cdp=(method,params={})=>new Promise((res,rej)=>{const id=++mid;W[id]=res;ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(W[id]){delete W[id];rej(new Error('CDP timeout '+method))}},90000)});
async function ev(code,wait=true){const e=`(function(){var f=[].slice.call(document.querySelectorAll('iframe')).find(function(x){return !x.classList.contains('off')});var w=f?f.contentWindow:window;return w.eval(${JSON.stringify(code)})})()`;const d=await cdp('Runtime.evaluate',{expression:e,awaitPromise:wait,returnByValue:true});if(d.result&&d.result.exceptionDetails)throw new Error('JS: '+JSON.stringify(d.result.exceptionDetails.exception||d.result.exceptionDetails).slice(0,500));return d.result&&d.result.result&&d.result.result.value}
const until=async(f,ms,step=500)=>{const t=Date.now();for(;;){let v=null;try{v=await f()}catch(e){}if(v)return v;if(Date.now()-t>ms)return null;await sl(step)}};
const notifs=()=>{const d=sh('dumpsys notification --noredact');const out=[];for(const b of d.split('NotificationRecord(').slice(1)){if(!b.includes('pkg='+PKG))continue;const g=k=>(new RegExp('android\\.'+k+'=(?:String|SpannableString|CharSequence) \\(([^\\n]*)\\)').exec(b)||[])[1]||'';const o={t:g('title'),x:g('text'),ch:(/channel=(\S+)/.exec(b)||[])[1]};if(!out.some(q=>q.t===o.t&&q.x===o.x))out.push(o)}return out};
const fg=()=>/isForeground=true/.test(sh('dumpsys activity services '+PKG)),home=()=>{sh('input keyevent HOME')},other=()=>sh('am start -a android.settings.SETTINGS'),front=()=>sh(`am start -n ${PKG}/.MainActivity`),clearN=()=>sh('cmd notification cancel_all 2>/dev/null; service call notification 1');
const siap=()=>until(()=>ev(`typeof doSave=='function'&&typeof openZprj=='function'&&document.readyState=='complete'&&!!window.__bgSave`),60000,1000);
async function start(){front();await attach();if(!await siap())throw new Error('halaman tidak siap');
 await ev(`localStorage.setItem('gdTok',JSON.stringify({t:'TOK',exp:Date.now()+3e6}));localStorage.setItem('gdCid','"x"');1`);await cdp('Page.enable');await cdp('Page.reload');await sl(3000);if(!await siap())throw new Error('halaman tidak siap (2)');if(!await ev(`!!localStorage.getItem('gdTok')`))throw new Error('token uji hilang')}
async function load(name){await ev(`(async()=>{const r=await fetch('pola/7S-lengan-pendek.zprj');await openZprj(new File([await r.blob()],'${name}.zprj'));await new Promise(r=>setTimeout(r,1500));if(typeof szTag=='function')szTag=()=>'';const c=document.createElement('canvas');c.width=c.height=1500;const x=c.getContext('2d'),d=x.createImageData(1500,1500);for(let i=0;i<d.data.length;i++)d.data[i]=i%4==3?255:Math.random()*256;x.putImageData(d,0,0);const o=projObj();o.parts.torsoF.layers=[{src:c.toDataURL('image/png'),x:.5,y:.4,s:.6,sx:1,sy:1,r:0,fx:0,fy:0,rep:0,bg:0}];applyProject(o);await new Promise(r=>setTimeout(r,2500));FS.zprj.n='${name}';FS.zprj.named=true;setDirty(true);return 1})()`)}
const toDrive=n=>ev(`FS.zprj.h=null;FS.zprj.dev=null;FS.zprj.drive={id:'FILE_${n}',name:'${n}.zprj',parent:'root'};FS.zprj.n='${n}';FS.zprj.named=true;setDirty(true);1`);
const go=()=>ev(`window.__b0=zprjBlob;zprjBlob=async function(){const b=await __b0();window.__h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('');zprjBlob=__b0;return b};window.__done=0;window.__bgQuiet=1;doSave(false).then(()=>{window.__done=1});1`,false);
const diag=async t=>{console.log('##DIAG',t);let v=null;try{v=await Promise.race([ev(`JSON.stringify({busy:$('#busy').hidden?0:$('#busyt').textContent,done:window.__done,dirty:DIRTY,sv:SVBUSY,hid:document.hidden,svr:$('#svr').textContent,msv:$('#msvf').hidden?0:$('#svfm').textContent,toast:$('#toast').textContent,n:FS.zprj.n,dr:FS.zprj.drive,err:window.__e})`),sl(8000).then(()=>'tidak menjawab')])}catch(e){v=e.message}console.log('##DIAG hal',v);console.log('##DIAG notif',JSON.stringify(notifs()),'pid',pid(),'fg',fg());console.log('##DIAG top',sh('dumpsys activity activities | grep -m1 topResumedActivity').trim());
 const L=adb('logcat','-d','-b','all').split('\n').filter(x=>/am_kill|am_proc_died|am_crash|lowmemorykiller|lmkd|FATAL|AndroidRuntime|cr_AwContents|RenderProcess|ForegroundService|divaskinsuit.*(died|kill|ANR)/i.test(x)&&!/am_pss/.test(x));console.log(L.slice(-25).map(x=>'##LOG '+x.slice(0,300)).join('\n'))};
const crypto2=crypto,REL='situs/rel/';
const publish=(apk,code,extra={})=>{fs.mkdirSync(REL,{recursive:true});const b=fs.readFileSync(apk);fs.writeFileSync(REL+'DivaSkateSkinsuit.apk',b);fs.writeFileSync(REL+'version.json',JSON.stringify(Object.assign({versionCode:code,versionName:'1.'+code,size:b.length,sha256:crypto2.createHash('sha256').update(b).digest('hex'),notes:'Catatan uji versi baru.'},extra)))};
const dump=()=>{sh('uiautomator dump /sdcard/u.xml');return sh('cat /sdcard/u.xml')};
const texts=x=>[...x.matchAll(/ text=(?:"([^"]+)"|'([^']+)')/g)].map(m=>m[1]||m[2]).join(' | ');
const seen=async(re,ms=30000)=>{let x='';const r=await until(()=>{x=dump();return re.test(texts(x))?texts(x):null},ms,700);if(!r)console.log('##LAYAR',texts(x).slice(0,800));return r};
const tap=async(re,ms=30000)=>{let x='';return until(()=>{x=dump();for(const m of x.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g))if(re.test(m[1])){sh('input tap '+((+m[2]+ +m[4])>>1)+' '+((+m[3]+ +m[5])>>1));return m[1]||1}return null},ms,700)};
const tapSwitch=()=>until(()=>{const x=dump(),m=/<node [^>]*?class="android.widget.Switch"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(x);if(!m)return null;sh('input tap '+((+m[1]+ +m[3])>>1)+' '+((+m[2]+ +m[4])>>1));return 1},20000);
const ver=()=>(/versionName=(\S+)/.exec(sh('dumpsys package '+PKG))||[])[1];
const top=async code=>{const d=await cdp('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true});return d.result.result&&d.result.result.value};
const upd=()=>{adb('root');return sh('am start -n '+PKG+'/.UpdateActivity')};
const INSTALL=/^(Update|Install)$/i;
(async()=>{const GR=process.env.GR[0];sh('logcat -G 16M');sh('appops set '+PKG+' MANAGE_EXTERNAL_STORAGE allow');sh('pm grant '+PKG+' android.permission.POST_NOTIFICATIONS');sh('settings put global stay_on_while_plugged_in 3');sh('settings put global package_verifier_enable 0');
 await get('/ctl');ok('terpasang 1.10',ver()==='1.10',ver());
 if(GR==='a'){
 await start();ok('tidak ada bilah Unduh lama di halaman',await ev(`!document.querySelector('#apkupd')`));
 await load('UJI TAB');/* desain berubah, belum disimpan */
 await top(`__TABS.add({kind:'ed'});1`);await sl(8000);await ev(`(async()=>{const r=await fetch('pola/7S-lengan-pendek.zprj');await openZprj(new File([await r.blob()],'TAB DUA.zprj'));return 1})()`);await sl(1000);
 const tabs=()=>top(`JSON.stringify(__TABS.info().map(t=>({t:t.title,d:t.dirty})))`);const t0=await tabs();console.log('tab sebelum',t0);
 await sl(4000);sh('am force-stop '+PKG);publish('baru.apk',11);await sl(1000);front();
 const dl=await seen(/Versi baru tersedia/,60000);ok('jendela "Versi baru tersedia" muncul dengan nomor versi + catatan',dl&&/1\.11/.test(dl)&&/terpasang 1\.10/.test(dl)&&/Catatan uji/.test(dl),dl);shot('1-jendela');
 await attach();await siap();await sl(3000);
 /* ubah sesuatu tepat sebelum memperbarui */
 await ev(`FS.zprj.n='UBAH TERAKHIR';FS.zprj.named=true;setDirty(true);1`);
 ok('tekan Perbarui',await tap(/^Perbarui$/i));const pm=await seen(/tak dikenal/);ok('pertama kali: menjelaskan izin',pm,pm);shot('2-izin');
 await tap(/Buka pengaturan/i);await sl(2500);shot('3-pengaturan');ok('saklar izin Android',await tap(/^Allow from this source$/i));await sl(1200);sh('input keyevent BACK');
 let c=await seen(/Do you want to (update|install)/i,60000);ok('terunduh sendiri lalu layar pasang Android muncul',c,c);shot('4-pasang');
 await tap(/^Cancel$/i);ok('dibatalkan: versi lama tetap, bisa coba lagi',await seen(/dibatalkan.*Coba lagi/i)&&ver()==='1.10',ver());
 await tap(/^Coba lagi$/i);await seen(/Do you want to (update|install)/i,60000);await tap(INSTALL);
 ok('terpasang 1.11',await until(()=>ver()==='1.11',60000,1000),ver());await sl(4000);shot('5-sesudah');
 const n=await until(()=>notifs().find(x=>/sudah diperbarui ke 1\.11/.test(x.t)),20000);ok('notifikasi selesai',n,notifs());
 console.log('proses setelah pasang',pid(),sh('dumpsys activity activities | grep -m1 topResumedActivity').trim());
 front();await attach();await siap();await sl(3000);const t1=await tabs();console.log('tab sesudah',t1);const A=JSON.parse(t0),B=JSON.parse(t1);ok('semua tab terbuka lagi, titik belum disimpan tetap',B.length===A.length&&B.some(t=>/UJI TAB/.test(t.t)&&t.d),t1);
 ok('perubahan terakhir ikut tercadangkan',B.some(t=>/UBAH TERAKHIR/.test(t.t)&&t.d),t1);ok('sudah terbaru: jendela tidak muncul lagi',!/Versi baru tersedia/.test(texts(dump())));
 sh('am force-stop '+PKG);upd();ok('sudah versi terbaru',await seen(/sudah versi terbaru \(1\.11\)/i,20000));
 }else{
 sh('appops set '+PKG+' REQUEST_INSTALL_PACKAGES allow');
 if(GR==='b'){
 /* file bermasalah */
 publish('baru.apk',11,{sha256:'0'.repeat(64)});upd();ok('file tidak utuh ditolak',await seen(/tidak utuh/));sh('am force-stop '+PKG);
 publish('palsu.apk',11);upd();ok('kunci lain ditolak',await seen(/Tanda tangan versi baru tidak cocok/));sh('am force-stop '+PKG);
 publish('lain.apk',11);upd();ok('aplikasi lain ditolak',await seen(/bukan aplikasi ini/));sh('am force-stop '+PKG);
 publish('lama.apk',11);upd();ok('versi lama ditolak',await seen(/bukan versi yang lebih baru/));sh('am force-stop '+PKG);
 fs.rmSync(REL,{recursive:true});upd();ok('tanpa server: pesan jelas',await seen(/Periksa koneksi internet/));sh('am force-stop '+PKG);
 ok('tetap 1.10',ver()==='1.10');
 }
 /* cek berkala */
 await start();publish('baru.apk',11);home();await sl(1000);const jl=sh('dumpsys jobscheduler | grep -E "JOB.*divaskinsuit"');ok('cek berkala terjadwal, yang lama dibatalkan',/9311/.test(jl)&&!/9301/.test(jl),jl);
 console.log(sh('cmd jobscheduler run -f '+PKG+' 9311'));const n=await until(()=>notifs().find(x=>/Versi 1\.11 sudah ada/.test(x.t)),30000);ok('notifikasi versi baru',n,notifs());sh('cmd statusbar expand-notifications');await sl(1500);shot('6-notifikasi');
 /* simpan sedang berjalan */
 const LG=()=>console.log(adb('logcat','-d','-b','all').split('\n').filter(x=>/START u0|wm_(create|new_intent|restart|resume|task_to_front)|UpdateActivity|cmp=com.fakecuan|Background activity/i.test(x)).slice(-25).map(x=>'##LOG '+x.slice(20,330)).join('\n'));
 if(GR==='c'){await sl(3000);ok('ketuk notifikasi (tanpa simpanan)',await tap(/Versi 1\.11 sudah ada/));await sl(3000);LG();shot('c1');ok('layar pasang Android muncul',await seen(/Do you want to (update|install)/i,40000));LG();await tap(INSTALL);ok('terpasang 1.11',await until(()=>ver()==='1.11',60000,1000),ver());const q=await until(()=>notifs().find(x=>/sudah diperbarui/.test(x.t)),20000);ok('notifikasi selesai',q,notifs());shot('c2');console.log('##LULUS',pass,'GAGAL',fail);process.exit(0)}
 sh('cmd statusbar collapse');front();await sl(1500);await load('UJI DRIVE');await get('/ctl?rate=350');await dlog(1);await toDrive('UJI DRIVE');await go();await until(async()=>(await dlog()).some(x=>x.ev==='put'),120000);
 home();await sl(500);sh('cmd statusbar expand-notifications');await sl(4000);shot('d1');ok('ketuk notifikasi',await tap(/Versi 1\.11 sudah ada/));await sl(1500);shot('d2');LG();if(!/UpdateActivity/.test(sh('dumpsys activity activities | grep -m1 topResumedActivity'))){console.log('##LOG buka langsung');upd()}
 const w=await seen(/Menunggu file selesai disimpan/,15000);ok('menunggu simpanan selesai',w&&!(await dlog()).some(x=>x.ev==='done'),[w,(await dlog()).map(x=>x.ev)]);shot('7-menunggu');
 const cf=await seen(/Do you want to (update|install)/i,120000);const d=(await dlog()).find(x=>x.ev==='done');ok('layar pasang baru muncul setelah file selesai diunggah utuh',cf&&d&&d.size===d.want,d);
 await tap(INSTALL);ok('terpasang 1.11',await until(()=>ver()==='1.11',60000,1000),ver());ok('tidak ada notifikasi gagal simpan',!notifs().some(x=>/Gagal/.test(x.t)),notifs());
 }
 console.log('##LULUS',pass,'GAGAL',fail);process.exit(0)})().catch(async e=>{console.log('##ERROR',e.stack.split('\n').slice(0,1)+' '+(ws&&ws.readyState));console.log(adb('logcat','-d','-b','all').split('\n').filter(x=>/am_kill|am_proc_died|am_proc_start|am_crash|am_anr|FATAL|lowmemorykiller.*[Kk]ill|has died|RenderProcess|render process|wm_finish_activity|wm_set_resumed|Force stopping/i.test(x)).slice(-45).map(x=>'##LOG '+x.slice(0,300)).join('\n'));console.log('##LOG',sh('cat /proc/meminfo | head -3').replace(/\n/g,' '));shot('error');console.log('##LAYAR',texts(dump()).slice(0,800));console.log(adb('logcat','-d','-t','400').split('\n').filter(x=>/divaskin|AndroidRuntime|PackageInstaller|ActivityTaskManager/i.test(x)).join('\n').slice(-6000));console.log('##LULUS',pass,'GAGAL',fail);process.exit(0)});
