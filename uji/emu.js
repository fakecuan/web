const{execSync,execFileSync}=require('child_process'),fs=require('fs'),crypto=require('crypto');const PKG='com.fakecuan.divaskate',sl=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const T00=Date.now();const ok=(n,c,x)=>{process.stdout.write('['+Math.round((Date.now()-T00)/1000)+'s] ');if(c){pass++;console.log('##OK  ',n)}else{fail++;console.log('##FAIL',n,x===undefined?'':(typeof x=='string'?x:JSON.stringify(x)).slice(0,1500))}};
const adb=(...a)=>{try{return execFileSync('adb',a,{maxBuffer:3e8,encoding:'utf8',timeout:60000})}catch(e){return 'ERR '+(e.stdout||'')+(e.stderr||e.message)}},sh=s=>adb('shell',s);
const shot=n=>{try{fs.mkdirSync('hasil',{recursive:true});fs.writeFileSync('hasil/'+n+'.png',execFileSync('adb',['exec-out','screencap','-p'],{maxBuffer:5e7}))}catch(e){console.log('shot',e.message)}};
const pid=()=>sh('pidof '+PKG).trim().split(' ')[0];
let ws=null,mid=0,W={};
async function attach(){for(let i=0;i<60;i++){try{const p=pid();adb('forward','tcp:9333','localabstract:webview_devtools_remote_'+p);const l=await(await fetch('http://127.0.0.1:9333/json')).json();const t=l.find(x=>/game\/index/.test(x.url));if(t){ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});W={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&W[d.id]){W[d.id](d);delete W[d.id]}};return}}catch(e){}await sl(1000)}throw new Error('tidak bisa menyambung ke WebView')}
const cdp=(method,params={})=>new Promise((res,rej)=>{const id=++mid;W[id]=res;ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(W[id]){delete W[id];rej(new Error('CDP timeout '+method))}},90000)});
const until=async(f,ms,step=500)=>{const t=Date.now();for(;;){let v=null;try{v=await f()}catch(e){}if(v)return v;if(Date.now()-t>ms)return null;await sl(step)}};
const notifs=()=>{const d=sh('dumpsys notification --noredact');const out=[];for(const b of d.split('NotificationRecord(').slice(1)){if(!b.includes('pkg='+PKG))continue;const g=k=>(new RegExp('android\\.'+k+'=(?:String|SpannableString|CharSequence) \\(([^\\n]*)\\)').exec(b)||[])[1]||'';const o={t:g('title'),x:g('text'),ch:(/channel=(\S+)/.exec(b)||[])[1]};if(!out.some(q=>q.t===o.t&&q.x===o.x))out.push(o)}return out};
const crypto2=crypto,REL='rel/';
const publish=(apk,code,extra={})=>{fs.mkdirSync(REL,{recursive:true});const b=fs.readFileSync(apk);fs.writeFileSync(REL+'DivaSkate.apk',b);fs.writeFileSync(REL+'version.json',JSON.stringify(Object.assign({versionCode:code,versionName:'1.'+code,size:b.length,sha256:crypto2.createHash('sha256').update(b).digest('hex'),notes:'Catatan uji versi baru.'},extra)))};
const dump=()=>{sh('uiautomator dump /sdcard/u.xml');return sh('cat /sdcard/u.xml')};
const texts=x=>[...x.matchAll(/ text=(?:"([^"]+)"|'([^']+)')/g)].map(m=>m[1]||m[2]).join(' | ');
const seen=async(re,ms=30000)=>{let x='';const r=await until(()=>{x=dump();return re.test(texts(x))?texts(x):null},ms,700);if(!r)console.log('##LAYAR',texts(x).slice(0,800));return r};
const tap=async(re,ms=30000)=>{let x='';return until(()=>{x=dump();for(const m of x.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g))if(re.test(m[1])){sh('input tap '+((+m[2]+ +m[4])>>1)+' '+((+m[3]+ +m[5])>>1));return m[1]||1}return null},ms,700)};
const ver=()=>(/versionName=(\S+)/.exec(sh('dumpsys package '+PKG))||[])[1];
const top=async code=>{const d=await cdp('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true});return d.result.result&&d.result.result.value};
const upd=()=>sh('am start -n '+PKG+'/.UpdateActivity'),stop=()=>sh('am force-stop '+PKG),front=()=>sh('am start -n '+PKG+'/.MainActivity'),home=()=>sh('input keyevent HOME');
const INSTALL=/^(Update|Install)$/i,ASK=/(Do you want to (update|install)|Update this app)/i;

const st=()=>top(`(function(){var v=document.getElementById('gameVer'),a=document.getElementById('app');return v&&a?(v.style.display==='block'?'UTAMA':'LAIN')+'|'+a.className:'x'})()`);
const klik=id=>top(`(function(){var b=document.getElementById('${id}');if(!b)return 0;b.click();return 1})()`);
const siap=()=>until(async()=>{const s=await st();return /UTAMA/.test(s||'')?s:null},120000,1500);
const mulai=async()=>{front();await attach();const s=await siap();await sl(4000);return s};
const LS=()=>top(`JSON.stringify(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)]))`);
const buka=async()=>{await top(`(()=>{const a=document.createElement('a');a.id='ujiA';a.href='http://127.0.0.1:8765/rel/DivaSkate.apk';a.target='_blank';a.rel='noopener';a.textContent='TAUTAN UJI';a.style.cssText='position:fixed;left:20px;top:45%;z-index:99999;background:#fff;color:#000;font-size:30px;padding:20px';document.body.append(a);return 1})()`);await sl(800);const r=await tap(/TAUTAN UJI/);await sl(500);return r};
(async()=>{const GR=process.env.GR,API=+process.env.API;sh('logcat -G 16M');sh('settings put global package_verifier_enable 0');sh('settings put secure immersive_mode_confirmations confirmed');sh('settings put global stay_on_while_plugged_in 3');
 ok('terpasang 1.16',ver()==='1.16',ver());
 if(GR==='a'){
 fs.rmSync(REL,{recursive:true,force:true});
 console.log('game',await mulai());ok('game bawaan terbuka',/v2\./.test(await top(`document.getElementById('gameVer').textContent`)),await top(`document.getElementById('gameVer').textContent`));ok('label versi aplikasi terbaca game',/Aplikasi 1\.16/.test(await top(`document.getElementById('gameVer').textContent`)));
 console.log('layar',await st());shot('0-menu');
 const jl=sh('dumpsys jobscheduler | grep -E "JOB.*divaskate"');ok('cek berkala baru terjadwal, yang lama dibatalkan',/9311/.test(jl)&&!/9301/.test(jl),jl);
 /* tombol kembali di menu utama */
 sh('input keyevent BACK');await sl(1200);const tp=sh('dumpsys activity activities | grep -m1 topResumedActivity').trim();ok('INFO tombol kembali sekali di menu tidak menutup aplikasi',/divaskate/.test(tp),tp);
 stop();await sl(500);await mulai();
 await top(`localStorage.setItem('uji_lama','A1');1`);await sl(9000);
 publish('baru.apk',17);stop();front();
 const dl=await seen(/Versi baru tersedia/,90000);ok('jendela versi baru: nomor, catatan, tombol',dl&&/versi 1\.17/.test(dl)&&/memakai 1\.16/.test(dl)&&/Catatan uji/.test(dl)&&/Perbarui/i.test(dl)&&/Nanti/i.test(dl),dl);await sl(3000);shot('1-jendela');
 await tap(/^Nanti$/i);await sl(1000);stop();await mulai();await sl(6000);ok('setelah Nanti: tidak muncul lagi',!/Versi baru tersedia/.test(texts(dump())));
 const l0=await LS();await top(`localStorage.setItem('uji_terakhir','B2');1`);
 await buka();const pm=await seen(/tak dikenal/);ok('link APK di Kabar membuka layar update, izin dijelaskan',pm,pm);shot('2-izin');
 await tap(/Buka pengaturan/i);await sl(3000);shot('3-pengaturan');ok('saklar izin Android',await tap(/^Allow from this source$/i));await sl(1500);sh('input keyevent BACK');await sl(1200);shot('4-unduh');
 const c=await seen(ASK,60000);ok('terunduh lalu layar pasang Android muncul',c,c);shot('5-pasang');
 await tap(/^Cancel$/i);ok('dibatalkan: versi lama tetap, bisa coba lagi',await seen(/dibatalkan.*Coba lagi/i)&&ver()==='1.16',ver());shot('6-batal');
 await tap(/^Coba lagi$/i);await seen(ASK,60000);await tap(INSTALL);
 ok('terpasang 1.17',await until(()=>ver()==='1.17',60000,1000),ver());await sl(4000);
 const n=await until(()=>notifs().find(x=>/sudah diperbarui ke 1\.17/.test(x.t)),20000);ok('notifikasi selesai',n,notifs());sh('cmd statusbar expand-notifications');await sl(1500);shot('7-selesai');
 ok('ketuk notifikasi membuka game',await tap(/sudah diperbarui ke 1\.17/));await sl(3000);await attach();await siap();await sl(4000);const l1=await LS();shot('8-terbuka-lagi');
 const A=new Map(JSON.parse(l0)),B=new Map(JSON.parse(l1));ok('data game tetap',B.get('uji_lama')==='A1'&&[...A.keys()].every(k=>B.has(k)),[...A.keys()].filter(k=>!B.has(k)));ok('data yang ditulis tepat sebelum update tetap',B.get('uji_terakhir')==='B2',l1.slice(0,300));console.log('kunci data',[...B.keys()].join(' ').slice(0,600));
 ok('versi baru terbaca game',/Aplikasi 1\.17/.test(await top(`document.getElementById('gameVer').textContent`)));ok('jendela tidak muncul lagi',!/Versi baru tersedia/.test(texts(dump())));
 await buka();ok('sudah versi terbaru',await seen(/sudah versi terbaru \(1\.17\)/i,20000));
 }else{
 sh('appops set '+PKG+' REQUEST_INSTALL_PACKAGES allow');
 for(const [f,x,re,t] of [['baru.apk',{sha256:'0'.repeat(64)},/tidak utuh/,'file rusak ditolak'],['palsu.apk',{},/Tanda tangan versi baru tidak cocok/,'kunci lain ditolak'],['lain.apk',{},/bukan aplikasi ini/,'aplikasi lain ditolak'],['dasar.apk',{},/bukan versi yang lebih baru/,'versi lama ditolak']]){publish(f,17,x);upd();ok(t,await seen(re));stop()}
 fs.rmSync(REL,{recursive:true});upd();ok('tanpa server: pesan jelas',await seen(/Periksa koneksi internet/));shot('b1-tanpa-server');stop();ok('tetap 1.16',ver()==='1.16');
 /* jendela tidak memotong balapan */
 publish('baru.apk',17);fs.writeFileSync(REL+'tahan','1');console.log('game',await mulai());await klik('hRace');await sl(1500);await klik('hPlay');await sl(8000);
 let s=await st();ok('balapan berjalan (app.playing)',/LAIN.*playing/.test(s),s);fs.rmSync(REL+'tahan');let muncul=false;for(let i=0;i<6;i++){await sl(3000);if(/Versi baru/.test(texts(dump())))muncul=true}
 s=await st();ok('saat balapan jendela tidak muncul',!muncul&&/LAIN.*playing/.test(s),s);shot('b2-balapan');
 await klik('offlineExit');await sl(1500);await klik('exYes');await sl(1500);console.log('keluar',await st());for(let i=0;i<4&&!/UTAMA/.test(await st());i++){await top('__divaBack();1');await sl(1500)}ok('kembali ke menu utama: jendela muncul',await seen(/Versi baru tersedia/,20000));shot('b3-menu');await tap(/^Nanti$/i);await sl(800);
 /* cek berkala di latar */
 home();await sl(1000);console.log(sh('cmd jobscheduler run -f '+PKG+' 9311'));const n=await until(()=>notifs().find(x=>/Diva Skate 1\.17 sudah ada/.test(x.t)),30000);ok('notifikasi versi baru',n,notifs());sh('cmd statusbar expand-notifications');await sl(1500);shot('b4-notifikasi');
 ok('ketuk notifikasi',await tap(/Diva Skate 1\.17 sudah ada/));ok('layar pasang Android muncul',await seen(ASK,60000));await tap(INSTALL);ok('terpasang 1.17',await until(()=>ver()==='1.17',60000,1000),ver());
 }
 console.log('##LULUS',pass,'GAGAL',fail);process.exit(0)})().catch(e=>{console.log('##ERROR',e.stack);shot('error-'+process.env.GR);console.log('##LAYAR',texts(dump()).slice(0,800));console.log(adb('logcat','-d','-t','600').split('\n').filter(x=>/divaskate|AndroidRuntime|PackageInstaller|FATAL/i.test(x)).join('\n').slice(-5000));console.log('##LULUS',pass,'GAGAL',fail);process.exit(0)});