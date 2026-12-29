const{execSync,execFileSync}=require('child_process'),fs=require('fs'),crypto=require('crypto');const PKG='com.fakecuan.divaskate',sl=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const T00=Date.now();const ok=(n,c,x)=>{process.stdout.write('['+Math.round((Date.now()-T00)/1000)+'s] ');if(c){pass++;console.log('##OK  ',n)}else{fail++;console.log('##FAIL',n,x===undefined?'':(typeof x=='string'?x:JSON.stringify(x)).slice(0,1500))}};
const adb=(...a)=>{try{return execFileSync('adb',a,{maxBuffer:3e8,encoding:'utf8',timeout:60000})}catch(e){return 'ERR '+(e.stdout||'')+(e.stderr||e.message)}},sh=s=>adb('shell',s);
const shot=n=>{try{fs.mkdirSync('hasil',{recursive:true});fs.writeFileSync('hasil/'+n+'.png',execFileSync('adb',['exec-out','screencap','-p'],{maxBuffer:5e7}))}catch(e){console.log('shot',e.message)}};
const pid=()=>sh('pidof '+PKG).trim().split(' ')[0];
let ws=null,mid=0,W={};
async function attach(){for(let i=0;i<60;i++){try{const p=pid();adb('forward','tcp:9333','localabstract:webview_devtools_remote_'+p);const l=await(await fetch('http://127.0.0.1:9333/json')).json();const t=l.find(x=>/game\/index/.test(x.url));if(t){ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;ws.onclose=()=>j(new Error('tutup'));setTimeout(()=>j(new Error('lama')),15000)});W={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&W[d.id]){W[d.id](d);delete W[d.id]}};return}}catch(e){}await sl(1000)}throw new Error('tidak bisa menyambung ke WebView')}
const cdp=(method,params={})=>new Promise((res,rej)=>{const id=++mid;W[id]=res;ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(W[id]){delete W[id];rej(new Error('CDP timeout '+method))}},90000)});
const until=async(f,ms,step=500)=>{const t=Date.now();for(;;){let v=null;try{v=await f()}catch(e){}if(v)return v;if(Date.now()-t>ms)return null;await sl(step)}};
const notifs=()=>{const d=sh('dumpsys notification --noredact');const out=[];for(const b of d.split('NotificationRecord(').slice(1)){if(!b.includes('pkg='+PKG))continue;const g=k=>(new RegExp('android\\.'+k+'=(?:String|SpannableString|CharSequence) \\(([^\\n]*)\\)').exec(b)||[])[1]||'';const o={t:g('title'),x:g('text'),ch:(/channel=(\S+)/.exec(b)||[])[1]};if(!out.some(q=>q.t===o.t&&q.x===o.x))out.push(o)}return out};
const crypto2=crypto,REL='rel/';
const publish=(apk,code,extra={})=>{fs.mkdirSync(REL,{recursive:true});const b=fs.readFileSync(apk);fs.writeFileSync(REL+'DivaSkate.apk',b);fs.writeFileSync(REL+'version.json',JSON.stringify(Object.assign({versionCode:code,versionName:'1.'+code,size:b.length,sha256:crypto2.createHash('sha256').update(b).digest('hex'),notes:'Catatan uji versi baru.'},extra)))};
/* berkas lama dihapus dulu: kalau dump gagal (layar terus bergerak), jangan sampai isi layar sebelumnya yang terbaca */
let gagalDump=0;const dump0=()=>{for(let i=0;i<4;i++){sh('rm -f /sdcard/u.xml');sh('uiautomator dump /sdcard/u.xml');const x=sh('cat /sdcard/u.xml 2>/dev/null');if(/<hierarchy/.test(x))return x;gagalDump++}return ''};
/* jumlah jendela Android milik MainActivity: 1 = game saja, 2 = ada dialog di atasnya */
const nJendela=()=>new Set((sh('dumpsys window windows').match(/Window #\d+ Window\{\S+ u0 com\.fakecuan\.divaskate\/com\.fakecuan\.divaskate\.MainActivity\}/g)||[]).map(x=>/Window\{(\S+)/.exec(x)[1])).size;
/* dialog "Pixel Launcher isn't responding" milik HP tiruan menutupi layar: tutup dulu */
const dump=()=>{let x=dump0();for(let i=0;i<3&&/isn.{1,6}t responding/.test(x);i++){const m=/text="(?:Close app|Wait)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(x);console.log('##INFO dialog macet HP tiruan ditutup');if(m)sh('input tap '+((+m[1]+ +m[3])>>1)+' '+((+m[2]+ +m[4])>>1));execSync('sleep 1');x=dump0()}return x};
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
const mulai=async()=>{for(let i=0;i<5;i++){front();await sl(3500);dump();if(/divaskate/.test(sh('dumpsys activity activities | grep -m1 topResumedActivity')))break;console.log('##INFO aplikasi belum di depan, dibuka lagi')}await attach();const s=await siap();await sl(4000);return s};
const LS=()=>top(`JSON.stringify(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)]))`);
const buka=async()=>{await top(`(()=>{const a=document.createElement('a');a.id='ujiA';a.href='http://127.0.0.1:8765/rel/DivaSkate.apk';a.target='_blank';a.rel='noopener';a.textContent='TAUTAN UJI';a.style.cssText='position:fixed;left:20px;top:45%;z-index:99999;background:#fff;color:#000;font-size:30px;padding:20px';document.body.append(a);return 1})()`);await sl(800);const r=await tap(/TAUTAN UJI/);await sl(500);return r};
const KEJADIAN=()=>adb('logcat','-d','-b','events,system,crash').split('\n').filter(x=>/divaskate|nexuslauncher|am_anr|am_crash|am_kill|am_low/i.test(x)).slice(-90).map(x=>'##KEJ '+x.slice(0,260)).join('\n');
(async()=>{const GR=process.env.GR,API=+process.env.API;sh('logcat -G 16M');sh('settings put global package_verifier_enable 0');sh('settings put secure immersive_mode_confirmations confirmed');sh('settings put global stay_on_while_plugged_in 3');
 const V0=GR==='a'||GR==='b'||GR==='r'?'1.17':'1.18';ok('terpasang '+V0,ver()===V0,ver());
 if(GR==='i'||GR==='n'){
 const U=async c=>{const d=await cdp('Runtime.evaluate',{expression:'__UJI('+JSON.stringify(c)+')',awaitPromise:true,returnByValue:true});if(d.result.exceptionDetails)throw new Error(c.slice(0,80)+' => '+JSON.stringify(d.result.exceptionDetails.exception||{}).slice(0,300));return d.result.result&&d.result.result.value};
 const depan=()=>/divaskate/.test(sh('dumpsys activity activities | grep -m1 topResumedActivity')),pref=f=>sh('cat /data/data/'+PKG+'/shared_prefs/'+f+'.xml 2>/dev/null');
 const lbl=()=>top(`(document.getElementById('gameVer')||{textContent:''}).textContent`),verIsi=async()=>(/v([0-9.]+)/.exec(await lbl().catch(()=>'')||'')||[])[1];
 const isi=v=>fs.copyFileSync('isi-'+v+'.html',REL+'isi.html'),log=()=>{try{return fs.readFileSync(REL+'log.txt','utf8').trim().split('\n')}catch(e){return[]}},potong=()=>{try{fs.unlinkSync(REL+'log.txt')}catch(e){}};
 const jendela=()=>texts(dump()),tidak=async(re,ms)=>{const t=Date.now();while(Date.now()-t<ms){if(nJendela()>1)return 'dialog terbuka: '+jendela().slice(0,300);const x=jendela();if(re.test(x))return x.slice(0,300);await sl(1500)}return ''};
 const kabar=v=>new RegExp('Game sudah diperbarui ke v'+v.replace('.','\\.')),nIsi=v=>notifs().find(x=>x.t==='Diva Skate v'+v+' sudah ada');
 fs.mkdirSync(REL,{recursive:true});
 if(GR==='n'){
  /* APK asli 1.18 dengan alamat sungguhan */
  console.log('game',await mulai());const v=await verIsi();ok('game terbuka',!!v,v);await sl(12000);
  let p=pref('isi_game');ok('cek isi ke GitHub Pages: ETag tersimpan',/name="etag">[^<]{6,}/.test(p)&&/name="ver">2\./.test(p),p);const e1=p;
  ok('tanpa kabar karena tidak ada versi baru',!(await tidak(/sudah diperbarui|Versi baru tersedia/,8000)));shot('n1');
  home();await sl(2000);sh('cmd netpolicy set metered-network AndroidWifi true');console.log('##INFO',sh('cmd jobscheduler run -f '+PKG+' 7101').trim());await sl(15000);
  p=pref('kabar_isi');ok('cek di latar jalan',/name="cek"/.test(p),p);ok('tanpa notifikasi',!notifs().some(x=>/sudah ada/.test(x.t)),notifs());
  front();await sl(5000);ok('dibuka kembali: tetap di game',depan()&&(await verIsi())===v);ok('tidak ada yang berubah',pref('isi_game').includes((/name="ver">([^<]+)/.exec(e1)||[])[1]));
 }else{
 const A='2.24',B='9.25',C='9.26',D='9.27',E='9.28',F='9.29';
 isi(A);potong();console.log('game',await mulai());ok('game '+A,(await verIsi())===A,await verIsi());await sl(6000);
 ok('pertama dibuka: isi dicek, tanpa kabar',log().includes('isi 200')&&!(await tidak(/sudah diperbarui|Versi baru/,6000)),log());ok('patokan tersimpan',/name="tahu">2\.24</.test(pref('kabar_isi')),pref('kabar_isi'));
 potong();stop();await sl(500);await mulai();await sl(4000);ok('dibuka lagi: server menjawab tidak berubah',log().includes('isi 304')&&!log().includes('isi 200'),log());
 /* dibuka kembali dari latar */
 await sl(8000);const p0=pid();home();await sl(3000);isi(B);potong();front();const d1=await seen(kabar(B),90000);
 ok('dibuka kembali: jendela kabar versi baru',d1&&/Kabar Uji 9\.25/.test(d1)&&/Catatan uji pertama, dengan tebal dan tanda 'petik'|petik/.test(d1)&&!/<b>/.test(d1),d1);ok('dialog terhitung sebagai jendela kedua',nJendela()===2,nJendela());ok('aplikasi yang sama, bukan dibuka dari awal',pid()===p0&&log().includes('isi 200'),[p0,pid(),log()]);await sl(1500);shot('i1-kabar');
 ok('game yang berjalan memang versi baru',(await verIsi())===B,await verIsi());await sl(6000);ok('jendela tidak hilang sendiri',kabar(B).test(jendela()));
 sh('input keyevent BACK');await sl(1500);ok('tombol kembali menutup jendela saja',depan()&&!kabar(B).test(jendela()));
 home();await sl(11000);front();ok('dibuka kembali: tidak muncul lagi',!(await tidak(/sudah diperbarui/,14000)));
 stop();await mulai();ok('dibuka dari awal: tidak muncul lagi',!(await tidak(/sudah diperbarui/,14000))&&(await verIsi())===B);
 /* balapan */
 await sl(6000);await U(`cfg.race='500';cfg.mode='kasual';initRace();1`);await sl(9000);let s=await U('state');isi(C);potong();await top(`DivaApp.cekIsi();1`);await sl(12000);const s1=[];let muncul='';for(let i=0;i<7;i++){muncul=muncul||(await tidak(/diperbarui|Versi baru/,2500));s1.push(await U('state'))}
 ok('saat balapan: isi baru diunduh, tidak ada jendela, balapan jalan terus',log().includes('isi 200')&&!muncul&&s1.every(x=>/race|count|runup|done/.test(x))&&(await U('GAME_VER'))===B,[s,s1,muncul,log()]);shot('i2-balapan');
 await U(`gamePaused=false;menu();1`);const d2=await seen(kabar(C),90000);ok('kembali ke menu: diperbarui lalu dikabarkan',d2&&(await verIsi())===C,d2);await tap(/^Oke$/i);await sl(1500);ok('Oke menutup jendela',!kabar(C).test(jendela()));
 /* jendela tidak tinggal di atas balapan */
 /* notifikasi, jaringan berbayar: hanya ujung berkas */
 await sl(9000);home();await sl(2000);console.log('##INFO',sh('cmd netpolicy list wifi-networks').trim().slice(0,200));sh('cmd netpolicy set metered-network AndroidWifi true');await sl(1500);const mtr=sh('dumpsys connectivity | grep -c "NOT_METERED"').trim();isi(D);potong();
 sh('cmd jobscheduler run -f '+PKG+' 7101');const n1=await until(()=>nIsi(D),40000,1500);ok('aplikasi tertutup: notifikasi versi baru',n1&&/Kabar Uji 9\.27/.test(n1.x),[n1,notifs(),log()]);console.log('##INFO unduhan latar (jaringan berbayar)',mtr,log().join(' , '));const ujung=log().some(x=>/^isi 206/.test(x));ok('jaringan berbayar: hanya ujung berkas',ujung&&!log().includes('isi 200'),log());
 sh('cmd statusbar expand-notifications');await sl(1500);shot('i3-notifikasi');sh('service call notification 1');sh('cmd statusbar collapse');await sl(500);
 potong();sh('cmd jobscheduler run -f '+PKG+' 7101');await sl(12000);ok('pengecekan berikutnya: tidak berubah, tidak dikabarkan lagi',!nIsi(D)&&log().includes('isi 304')&&!log().some(x=>/206|200/.test(x)),[notifs(),log()]);
 potong();front();const baruD=await until(async()=>(await verIsi())===D,90000,1500);ok('dibuka: isi diunduh dan dipakai',baruD&&log().includes('isi 200'),[await verIsi(),log()]);ok('sudah diberi tahu lewat notifikasi: tanpa jendela',!(await tidak(/sudah diperbarui ke v/,12000)));
 /* notifikasi, WiFi: isi langsung diunduh */
 await sl(6000);home();await sl(2000);sh('cmd netpolicy set metered-network AndroidWifi false');await sl(1500);isi(E);potong();sh('cmd jobscheduler run -f '+PKG+' 7101');const n2=await until(()=>nIsi(E),40000,1500);ok('WiFi: notifikasi dan isi sudah diunduh',n2&&log().includes('isi 200'),[n2,log()]);
 sh('cmd statusbar expand-notifications');await sl(1500);ok('ketuk notifikasi membuka game',await tap(/Diva Skate v9\.28 sudah ada/,20000)&&await until(depan,15000));ok('game langsung versi baru',await until(async()=>(await verIsi())===E,60000,1500),await verIsi());ok('notifikasi hilang',await until(()=>!nIsi(E),15000));await sl(8000);
 /* APK baru dan isi baru bersamaan, saat dibuka kembali */
 home();await sl(11000);isi(F);publish('baru19.apk',19);potong();front();const d3=await seen(/Versi baru tersedia/,90000);ok('dibuka kembali: jendela APK baru',d3&&/versi 1\.19/.test(d3)&&/memakai 1\.18/.test(d3),d3);shot('i4-apk');
 let tinggal=true;for(let i=0;i<10;i++){await sl(2000);if(!/Versi baru tersedia/.test(jendela()))tinggal=false}ok('jendela APK tetap saat game memuat ulang di belakangnya',tinggal&&(await verIsi())===F,[tinggal,await verIsi()]);
 await tap(/^Nanti$/i);const d4=await seen(kabar(F),40000);ok('sesudah itu baru kabar isi game, satu per satu',d4&&!/Versi baru tersedia/.test(d4),d4);
 /* permainan dimulai selagi jendela terbuka */
 await U(`cfg.race='500';cfg.mode='kasual';initRace();1`);ok('balapan mulai: jendela menutup sendiri',await until(()=>!kabar(F).test(jendela()),25000,1000));await sl(3000);await U(`gamePaused=false;menu();1`);ok('di menu muncul lagi',await seen(kabar(F),30000));await sl(1500);const kt=await tap(/^Oke$/i);await sl(2000);const sisa=jendela();ok('Oke menutup jendela itu',!/sudah diperbarui ke v|Versi baru tersedia/.test(sisa),[kt,sisa.slice(0,300)]);
 home();await sl(8000);front();const lg=await tidak(/Versi baru tersedia|sudah diperbarui ke v/,14000);ok('APK: setelah Nanti tidak muncul lagi',!lg,lg);
 /* server mati, isi rusak */
 fs.writeFileSync(REL+'isi.html','<html>rusak</html>');fs.unlinkSync(REL+'version.json');stop();await mulai();await sl(6000);ok('isi rusak ditolak, game tetap jalan',(await verIsi())===F&&!(await tidak(/sudah diperbarui|Versi baru/,6000)));
 await sl(3000);const nb=await top('1');sh('input keyevent BACK');await sl(2500);ok('menu utama: sekali tekan kembali tetap di game',depan());shot('i5-akhir');
 }
 }else
 if(GR==='p'){
 /* semua popup dan layar game, dengan tombol kembali HP sungguhan */
 const U=async c=>{const d=await cdp('Runtime.evaluate',{expression:'__UJI('+JSON.stringify(c)+')',awaitPromise:true,returnByValue:true});if(d.result.exceptionDetails)throw new Error(c.slice(0,80)+' => '+JSON.stringify(d.result.exceptionDetails.exception||{}).slice(0,300));return d.result.result&&d.result.result.value};
 const depan=()=>/divaskate/.test(sh('dumpsys activity activities | grep -m1 topResumedActivity'));
 const bk=async(w=900)=>{await top('window.__n=0;1');sh('input keyevent BACK');await until(()=>top('window.__n'),6000,150);await sl(w);return top('window.__n')};
 const S=async()=>JSON.parse(await U(`JSON.stringify({st:state,mm:!!menuMain,pop:['notificationModal','friendActionModal','inviteModal','conversationHistoryModal','directChatModal','exitConfirm','readyPrompt','newsModal'].filter(i=>document.getElementById(i)),ov:$('overlay').style.display,h:$('dialog').textContent.replace(/\\s+/g,' ').slice(0,60)})`));
 const utama=async()=>{await U(`gamePaused=false;online=false;olRoom=null;RKM.on=false;for(const i of ['notificationModal','friendActionModal','inviteModal','conversationHistoryModal','directChatModal','exitConfirm','readyPrompt','newsModal'])closeModalById(i);menu();1`);await sl(500)};
 console.log('game',await mulai());for(let i=0;i<8;i++){await sl(2500);const d=depan();console.log('di depan',i,d);if(!d){console.log(KEJADIAN());front();await sl(3000)}}ok('game v2.08',/v2\.08/.test(await top(`document.getElementById('gameVer').textContent`)));
 await top(`window.__n=0;{const o=window.__divaBack;window.__divaBack=function(){window.__n++;const r=o.apply(this,arguments);window.__r=r;return r}}1`);
 await U(`rpc=async()=>({ok:false,err:'uji'});roomApi=async()=>null;ensureLobby=async()=>null;refreshNotifications=async()=>{};1`);
 const akun=()=>U(`acct={name:'UJI',token:'x',profile:normProfile({name:'UJI'})};1`);
 const coba=async(nama,buka,cek,w)=>{try{await utama();await U(buka+';1');await sl(w||700);const a=await S();const n=await bk();const b=await S();const c=cek(a,b);ok(nama,c&&n===1&&depan(),[a,b,n])}catch(e){ok(nama,false,e.message)}};
 const hilang=id=>(a,b)=>a.pop.includes(id)&&!b.pop.includes(id)&&b.mm;
 await coba('Pemberitahuan (berita)',`document.querySelector('#newsCard [data-nw]').click()`,hilang('newsModal'));shot('p1');
 await akun();
 await coba('Pesan dan notifikasi',`showNotifications()`,hilang('notificationModal'));
 await coba('Riwayat percakapan',`showConversationHistory()`,hilang('conversationHistoryModal'));
 await coba('Chat pribadi',`openDirectChat('BUDI')`,hilang('directChatModal'));
 await coba('Pop up pemain',`bestPlayerTap('BUDI')`,hilang('friendActionModal'));
 await coba('Pop up teman',`showFriendAction('BUDI','')`,hilang('friendActionModal'));
 await coba('Ajakan main',`showInviteModal('BUDI','abcde','Room')`,hilang('inviteModal'));
 await coba('Pemain belum siap',`window.__go=0;showReadyPrompt(['BUDI'],()=>{window.__go=1})`,hilang('readyPrompt'));ok('  tidak ikut melanjutkan',!(await top('window.__go')));
 await coba('Pertanyaan keluar',`window.__ya=0;confirmExit('uji',()=>{window.__ya=1})`,hilang('exitConfirm'));ok('  tidak ikut keluar',!(await top('window.__ya')));
 await utama();await U(`showConversationHistory();openDirectChat('BUDI');showFriendAction('BUDI','');1`);await sl(500);const urut=[(await S()).pop];for(let i=0;i<3;i++){await bk(500);urut.push((await S()).pop)}
 ok('tiga popup bertumpuk: yang paling atas dulu',JSON.stringify(urut)===JSON.stringify([['friendActionModal','conversationHistoryModal','directChatModal'],['conversationHistoryModal','directChatModal'],['directChatModal'],[]]),urut);
 await utama();await U(`MF.open=true;mfApply();1`);await bk();ok('panel teman online tertutup',!(await U('MF.open'))&&(await S()).mm&&depan());
 await utama();await U(`$('audioExpand').click();1`);await sl(300);const au=await U(`$('audioDock').classList.contains('expanded')`);await bk();ok('pengaturan suara tertutup',au&&!(await U(`$('audioDock').classList.contains('expanded')`))&&(await S()).mm);
 const HM=(await S(await utama())).h;const keUtama=(a,b)=>a.h!==HM&&b.h===HM&&b.mm&&b.st==='menu',pindah=(a,b)=>a.h!==HM&&a.h!==b.h;
 for(const [n,c] of [['Aturan',`showHelp('aturan')`],['Kontrol',`showHelp('kontrol')`],['Pilih lomba',`menuKasual()`],['RANKED',`menuRanked()`],['Waktu terbaik',`menuBest200()`],['Misi & statistik',`openCareerMenu()`],['Kucing & Anjing: pilih lokasi',`menuTagLoc()`],['Edit avatar dan peralatan',`avatarScreen()`]])await coba(n,c,n==='Kucing & Anjing: pilih lokasi'?pindah:keUtama);
 for(const [n,c] of [['Buat room',`createRoomScreen()`],['Password room',`joinPwScreen({nm:'A',c:'abcde'})`],['Cari room',`roomSearchScreen()`],['Cari teman',`friendSearchScreen()`],['Edit profil',`editProfileScreen()`],['Daftar room',`roomListScreen()`],['RANKED: cari lawan gagal',`rkFail()`],['Menyambung ke room (tanpa tombol)',`state='joining';olDialog('<h1>Menyambung</h1>',true)`]])await coba(n,c,pindah);
 await U('acct=null;1');await coba('Masuk / daftar',`authScreen('login')`,pindah);await akun();
 await utama();await U(`rkSeekBox('A','B','<div id="rkMsgJ">uji</div>');state='menu';menuMain=false;1`);await bk();ok('RANKED: lawan ketemu, tidak keluar sendiri',!(await S()).mm&&depan()&&await U(`!!$('rkMsgJ')`));
 for(const [n,c] of [['Ruang online',`online=true;olRoom={leave(){},presence(){},peers(){return[]}};state='lobby';menuMain=false;olDialog('<h1>ROOM</h1>',true)`]]){await utama();await U(c+';1');await bk();const s1=await S();await bk();const s2=await S();ok(n+': bertanya dulu, lalu bisa batal',s1.pop.includes('exitConfirm')&&!s2.pop.length&&s2.st==='lobby',[s1,s2])}
 await utama();await U(`state='hub';confirmExit('uji',()=>{});1`);await bk();const hb=await S();ok('Plaza online: popup ditutup dulu',!hb.pop.length&&hb.st==='hub',hb);
 /* balapan */
 await utama();await U(`cfg.race='500';cfg.mode='kasual';setTrack('oval');initRace();1`);await sl(7000);
 let s=await S();await bk();let s1=await S();await bk();let s2=await S();ok('Balapan: bertanya, lalu kembali menutup pertanyaan',/race|count/.test(s.st)&&s1.pop.includes('exitConfirm')&&!s2.pop.length&&/race|count/.test(s2.st),[s,s1,s2]);shot('p2');
 await U(`openPauseMenu();1`);await sl(400);const jp=await U('gamePaused');await bk();s=await S();ok('Balapan dijeda: kembali melanjutkan',jp&&!(await U('gamePaused'))&&/race|count/.test(s.st)&&s.ov==='none',s);
 await bk();await klik('exYes');await sl(900);s=await S();ok('Balapan: YA, KELUAR ke menu utama',s.mm&&!s.pop.length,s);
 await U(`cfg.race='300';initRace();1`);await sl(6000);await U(`player.finished=true;endRace(true);1`);await sl(1500);s=await S();await bk();s1=await S();ok('Hasil balapan: kembali ke menu utama',s.st==='done'&&s1.mm,[s,s1]);
 await utama();await U(`startGrandPrix();1`);await sl(6000);await U(`player.finished=true;endRace(true);1`);await sl(2500);s=await S();await bk();s1=await S();await bk();s2=await S();ok('RANKED di antara seri: bertanya dulu',s1.pop.includes('exitConfirm')&&!s2.pop.length&&s2.st==='done'&&s2.h===s.h,[s,s1,s2]);shot('p3');
 await bk();await klik('exYes');await sl(900);s=await S();ok('RANKED: YA, KELUAR ke menu utama',s.mm,s);
 /* Kucing & Anjing */
 await utama();await U(`tagStartCasual();1`);await until(()=>U('TAGX.on'),30000,1000);await sl(5000);await bk();s1=await S();await bk();s2=await S();ok('Kucing & Anjing: bertanya, lalu menutup pertanyaan',s1.pop.includes('exitConfirm')&&!s2.pop.length&&await U('TAGX.on'),[s1,s2]);shot('p4');
 await U(`document.getElementById('tagHost').shadowRoot.getElementById('result').style.display='flex';1`);await bk(2000);s=await S();ok('Kucing & Anjing, layar hasil: ke menu',!(await U('TAGX.on'))&&depan(),s);
 /* Kota Bebas */
 for(const m of ['kota','gw']){await utama();await U(`$('hKota').click();1`);await sl(1500);
  if(m==='kota'){const pk=await U('!!KOTA.pick');await bk();ok('Kota Bebas: pilih denah tertutup',pk&&!(await U('!!KOTA.pick'))&&(await S()).mm);await U(`$('hKota').click();1`);await sl(1500)}
  await U(`document.getElementById('owPickHost').shadowRoot.querySelector('[data-m=${m}]').click();1`);const on=await until(()=>U('KOTA.on&&!KOTA.busy&&!!KOTA.api'),120000,2000);await sl(4000);
  await U(`{const b=document.getElementById('owHost').shadowRoot.getElementById('go');b&&b.click()}1`);await sl(5000);
  await U(`showFriendAction('BUDI','');1`);await bk(2000);s=await S();const k0=!s.pop.length&&await U('KOTA.on');await bk(2000);s1=await S();await bk(2000);s2=await S();ok('Kota Bebas '+m+': popup, tanya keluar, lalu menutup pertanyaan',on&&k0&&s1.pop.includes('exitConfirm')&&!s2.pop.length&&await U('KOTA.on'),[on,k0,s1,s2]);shot('p5-'+m);
  await bk(2000);await klik('exYes');await sl(4000);s=await S();ok('Kota Bebas '+m+': keluar ke menu utama',!(await U('KOTA.on'))&&s.mm&&depan(),s)}
 /* menu utama */
 await utama();await sl(2500);await bk();ok('Menu utama: sekali tekan tetap di game',depan()&&(await S()).mm);await sl(2500);let kali=0;for(;kali<4&&depan();kali++){sh('input keyevent 4 && sleep 0.3 && input keyevent 4');await sl(3500)}ok('Menu utama: dua kali tekan menutup game',!depan());
 }else
 if(GR==='q'){
 /* APK 1.18 dari rilis, isi game 2.25 sungguhan dari GitHub Pages */
 const lbl=()=>top(`(document.getElementById('gameVer')||{textContent:''}).textContent`);
 console.log('game',await mulai());console.log('##INFO versi awal',await lbl());const d=await seen(/Game sudah diperbarui ke v/,150000);console.log('##INFO isi jendela',(d||'').slice(0,900));ok('kabar isi game sungguhan',d&&/diperbarui ke v2\.25/.test(d),d);await sl(1500);shot('q1');
 ok('game yang berjalan 2.25',/v2\.25/.test(await lbl()),await lbl());await tap(/^Oke$/i);await sl(2000);stop();await mulai();await sl(9000);ok('dibuka lagi: tanpa kabar',nJendela()===1&&/v2\.25/.test(await lbl()));shot('q2');
 }else
 if(GR==='r'){
 console.log('game',await mulai());await top(`localStorage.setItem('uji_nyata','C3');1`);
 const d=await seen(/Versi baru tersedia/,60000);ok('jendela dari rilis sungguhan',d&&/versi 1\.18/.test(d)&&/memakai 1\.17/.test(d)&&/pemberitahuan/.test(d),d);await sl(1500);shot('n1-jendela');
 await tap(/^Perbarui$/i);await seen(/tak dikenal/);await tap(/Buka pengaturan/i);await sl(3000);await tap(/^Allow from this source$/i);await sl(1500);sh('input keyevent BACK');
 ok('terunduh dari GitHub, layar pasang muncul',await seen(ASK,90000));shot('n2-pasang');await tap(INSTALL);ok('terpasang 1.18',await until(()=>ver()==='1.18',60000,1000),ver());
 ok('notifikasi selesai',await until(()=>notifs().find(x=>/sudah diperbarui ke 1\.18/.test(x.t)),20000),notifs());await sl(1500);console.log('game',await mulai());
 ok('data tetap',(await top(`localStorage.getItem('uji_nyata')`))==='C3');ok('label',/Aplikasi 1\.18/.test(await top(`document.getElementById('gameVer').textContent`)),await top(`document.getElementById('gameVer').textContent`));
 sh('input keyevent BACK');await sl(2500);ok('tombol kembali tidak menutup game',/divaskate/.test(sh('dumpsys activity activities | grep -m1 topResumedActivity')));shot('n3-sesudah');
 }else if(GR==='k'){
 /* tombol kembali di APK 1.17 */
 fs.rmSync(REL,{recursive:true,force:true});const depan=()=>/divaskate/.test(sh('dumpsys activity activities | grep -m1 topResumedActivity')),aktif=()=>sh('dumpsys activity activities | grep -m1 topResumedActivity').trim();
 const bk=async(w=1800)=>{await top('window.__n=0;1');sh('input keyevent BACK');await sl(w);return top('window.__n')};
 const pasang=()=>top(`if(!window.__psg){window.__psg=1;window.__n=0;const o=window.__divaBack;window.__divaBack=function(){window.__n++;return o.apply(this,arguments)}}1`);
 console.log('game',await mulai());await pasang();
 let n=await bk();ok('menu utama: sekali tekan tidak menutup game',depan()&&n===1,[n,aktif()]);shot('k1-menu');await sl(1500);
 await klik('hRace');await sl(1200);const a0=await st();n=await bk();ok('PILIH LOMBA: kembali ke menu utama',/LAIN/.test(a0)&&/UTAMA/.test(await st())&&n===1,[a0,await st(),n]);
 await top(`document.querySelector('#newsCard [data-nw]').click();1`);await sl(1200);const ada=await top(`!!document.getElementById('newsModal')`);n=await bk();console.log('##INFO popup berita: terbuka',ada,'sesudah kembali masih terbuka',await top(`!!document.getElementById('newsModal')`));ok('popup berita: game tidak tertutup',ada&&depan()&&n===1,[ada,n]);shot('k2-popup');await top(`(document.querySelector('#newsModal [data-x]')||{click(){}}).click();1`);await sl(2500);
 await klik('hRace');await sl(1200);await klik('hPlay');await sl(8000);n=await bk();const ex=await top(`!!document.getElementById('exitConfirm')`);ok('saat balapan: muncul tanya keluar, game tidak tertutup',/playing/.test(await st())&&ex&&depan()&&n===1,[await st(),ex,n]);shot('k3-balapan');
 n=await bk();console.log('##INFO tanya keluar saat balapan: sesudah kembali lagi masih terbuka',await top(`!!document.getElementById('exitConfirm')`));ok('tekan lagi: game tetap terbuka',depan()&&n===1,n);
 await klik('exYes');await sl(1500);for(let i=0;i<4&&!/UTAMA/.test(await st());i++){await bk()}ok('keluar balapan lewat tombol kembali sampai menu utama',/UTAMA/.test(await st())&&depan(),await st());
 await sl(2500);await klik('hKota');const kota=await until(()=>top(`!!document.getElementById('owHost')&&!document.getElementById('kotaLoad')`),90000,2000);await sl(4000);
 await top(`(()=>{const r=document.getElementById('owHost').shadowRoot;const b=r.getElementById('go');if(b)b.click();return !!b})()`);await sl(5000);
 n=await bk(3500);const k1=await top(`!!document.getElementById('exitConfirm')`);ok('Kota Bebas: muncul tanya keluar, game tidak tertutup',kota&&k1&&depan()&&n===1,[kota,k1,n]);shot('k4-kota');
 n=await bk(3500);ok('Kota Bebas: kembali lagi menutup pertanyaan',!(await top(`!!document.getElementById('exitConfirm')`))&&depan()&&await top(`!!document.getElementById('owHost')`),n);
 await bk(3500);await klik('exYes');await sl(4000);ok('Kota Bebas: keluar ke menu utama',!(await top(`!!document.getElementById('owHost')`))&&/UTAMA/.test(await st())&&depan(),await st());
 await sl(2500);await buka();ok('layar update terbuka',await until(()=>/UpdateActivity/.test(aktif()),15000));await sl(1500);sh('input keyevent BACK');await sl(2000);ok('layar update: kembali ke game',/MainActivity/.test(aktif()),aktif());
 await top(`(document.getElementById('ujiA')||{remove(){}}).remove();1`);await sl(2500);let kali=0;for(;kali<4&&depan();kali++){await sl(2500);console.log('##INFO layar',await st().catch(()=>'-'));const t=Date.now();sh('input keyevent 4 && sleep 0.3 && input keyevent 4');console.log('##INFO ketukan',kali+1,Date.now()-t,'ms');await sl(3500)}ok('menu utama: dua kali tekan menutup game (percobaan '+kali+')',!depan(),aktif());
 publish('baru18.apk',18);front();ok('jendela versi baru muncul',await seen(/Versi baru tersedia/,90000));sh('input keyevent BACK');await sl(2000);ok('jendela versi baru: kembali menutup jendela saja',depan()&&!/Versi baru tersedia/.test(texts(dump())),aktif());
 }else
 if(GR==='a'){
 fs.rmSync(REL,{recursive:true,force:true});
 console.log('game',await mulai());ok('game bawaan terbuka',/v2\./.test(await top(`document.getElementById('gameVer').textContent`)),await top(`document.getElementById('gameVer').textContent`));ok('label versi aplikasi terbaca game',/Aplikasi 1\.17/.test(await top(`document.getElementById('gameVer').textContent`)));
 console.log('layar',await st());shot('0-menu');
 const jl=sh('dumpsys jobscheduler | grep -E "JOB.*divaskate"');ok('cek berkala baru terjadwal, yang lama dibatalkan',/9311/.test(jl)&&!/9301/.test(jl),jl);
 stop();await sl(500);await mulai();
 await top(`localStorage.setItem('uji_lama','A1');1`);await sl(9000);
 publish('baru.apk',18);stop();front();
 const dl=await seen(/Versi baru tersedia/,90000);ok('jendela versi baru: nomor, catatan, tombol',dl&&/versi 1\.18/.test(dl)&&/memakai 1\.17/.test(dl)&&/Catatan uji/.test(dl)&&/Perbarui/i.test(dl)&&/Nanti/i.test(dl),dl);await sl(3000);shot('1-jendela');
 await tap(/^Nanti$/i);await sl(1000);stop();await mulai();await sl(6000);ok('setelah Nanti: tidak muncul lagi',nJendela()===1&&!/Versi baru tersedia/.test(texts(dump())),[nJendela(),texts(dump()).slice(0,300)]);
 const l0=await LS();await top(`localStorage.setItem('uji_terakhir','B2');1`);
 await buka();const pm=await seen(/tak dikenal/);ok('link APK di Kabar membuka layar update, izin dijelaskan',pm,pm);shot('2-izin');
 await tap(/Buka pengaturan/i);await sl(3000);shot('3-pengaturan');ok('saklar izin Android',await tap(/^Allow from this source$/i));await sl(1500);sh('input keyevent BACK');await sl(1200);shot('4-unduh');
 const c=await seen(ASK,60000);ok('terunduh lalu layar pasang Android muncul',c,c);shot('5-pasang');
 await tap(/^Cancel$/i);ok('dibatalkan: versi lama tetap, bisa coba lagi',await seen(/dibatalkan.*Coba lagi/i)&&ver()==='1.17',ver());shot('6-batal');
 await tap(/^Coba lagi$/i);await seen(ASK,60000);await tap(INSTALL);
 ok('terpasang 1.18',await until(()=>ver()==='1.18',60000,1000),ver());await sl(4000);
 const n=await until(()=>notifs().find(x=>/sudah diperbarui ke 1\.18/.test(x.t)),20000);ok('notifikasi selesai',n,notifs());sh('cmd statusbar expand-notifications');await sl(1500);shot('7-selesai');
 ok('ketuk notifikasi membuka game',await tap(/sudah diperbarui ke 1\.18/));await sl(3000);await attach();await siap();await sl(4000);const l1=await LS();shot('8-terbuka-lagi');
 const A=new Map(JSON.parse(l0)),B=new Map(JSON.parse(l1));ok('data game tetap',B.get('uji_lama')==='A1'&&[...A.keys()].every(k=>B.has(k)),[...A.keys()].filter(k=>!B.has(k)));ok('data yang ditulis tepat sebelum update tetap',B.get('uji_terakhir')==='B2',l1.slice(0,300));console.log('kunci data',[...B.keys()].join(' ').slice(0,600));
 ok('versi baru terbaca game',/Aplikasi 1\.18/.test(await top(`document.getElementById('gameVer').textContent`)));ok('jendela tidak muncul lagi',!/Versi baru tersedia/.test(texts(dump())));
 sh('input keyevent BACK');await sl(2000);ok('1.18: sekali tekan kembali di menu tidak menutup game',/divaskate/.test(sh('dumpsys activity activities | grep -m1 topResumedActivity')));await sl(1500);
 await buka();ok('sudah versi terbaru',await seen(/sudah versi terbaru \(1\.18\)/i,20000));
 }else{
 sh('appops set '+PKG+' REQUEST_INSTALL_PACKAGES allow');
 for(const [f,x,re,t] of [['baru.apk',{sha256:'0'.repeat(64)},/tidak utuh/,'file rusak ditolak'],['palsu.apk',{},/Tanda tangan versi baru tidak cocok/,'kunci lain ditolak'],['lain.apk',{},/bukan aplikasi ini/,'aplikasi lain ditolak'],['dasar.apk',{},/bukan versi yang lebih baru/,'versi lama ditolak']]){publish(f,18,x);upd();ok(t,await seen(re));stop()}
 fs.rmSync(REL,{recursive:true});upd();ok('tanpa server: pesan jelas',await seen(/Periksa koneksi internet/));shot('b1-tanpa-server');stop();ok('tetap 1.17',ver()==='1.17');
 /* jendela tidak memotong balapan */
 publish('baru.apk',18);fs.writeFileSync(REL+'tahan','1');console.log('game',await mulai());await klik('hRace');await sl(1500);await klik('hPlay');await sl(8000);
 let s=await st();ok('balapan berjalan (app.playing)',/LAIN.*playing/.test(s),s);fs.rmSync(REL+'tahan');let muncul=false;for(let i=0;i<6;i++){await sl(3000);if(nJendela()>1||/Versi baru/.test(texts(dump())))muncul=true}
 s=await st();ok('saat balapan jendela tidak muncul',!muncul&&/LAIN.*playing/.test(s),s);shot('b2-balapan');
 await klik('offlineExit');await sl(1500);await klik('exYes');await sl(1500);console.log('keluar',await st());for(let i=0;i<4&&!/UTAMA/.test(await st());i++){await top('__divaBack();1');await sl(1500)}ok('kembali ke menu utama: jendela muncul',await seen(/Versi baru tersedia/,20000));shot('b3-menu');await tap(/^Nanti$/i);await sl(800);
 /* cek berkala di latar */
 home();await sl(1000);console.log(sh('cmd jobscheduler run -f '+PKG+' 9311'));const n=await until(()=>notifs().find(x=>/Diva Skate 1\.18 sudah ada/.test(x.t)),30000);ok('notifikasi versi baru',n,notifs());sh('cmd statusbar expand-notifications');await sl(1500);shot('b4-notifikasi');
 ok('ketuk notifikasi',await tap(/Diva Skate 1\.18 sudah ada/));ok('layar pasang Android muncul',await seen(ASK,60000));await tap(INSTALL);ok('terpasang 1.18',await until(()=>ver()==='1.18',60000,1000),ver());
 }
 console.log('##INFO dump gagal',gagalDump);console.log('##LULUS',pass,'GAGAL',fail);process.exit(0)})().catch(e=>{console.log('##ERROR',e.stack);console.log(KEJADIAN());shot('error-'+process.env.GR);console.log('##LAYAR',texts(dump()).slice(0,800));console.log(adb('logcat','-d','-t','600').split('\n').filter(x=>/divaskate|AndroidRuntime|PackageInstaller|FATAL/i.test(x)).join('\n').slice(-5000));console.log('##LULUS',pass,'GAGAL',fail);process.exit(0)});