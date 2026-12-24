const pp=require('puppeteer-core');const U='http://127.0.0.1:8765';const G=process.argv[2];const HP=G==='hp';
let bad=0;const ok=(n,c,x)=>{console.log((c?'OK ':'GAGAL ')+n+(c?'':' => '+JSON.stringify(x)));if(!c)bad++};const eq=(n,a,b)=>ok(n,JSON.stringify(a)===JSON.stringify(b),a);
const zz=ms=>new Promise(r=>setTimeout(r,ms));const get=async p=>(await fetch(U+p)).json();
(async()=>{
 const b=await pp.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox'],headless:true});const errs=[];
 const open=async()=>{const c=await b.createBrowserContext();await c.overridePermissions(U,['clipboard-read','clipboard-write','clipboard-sanitized-write']);const g=await c.newPage();
  await g.setViewport(HP?{width:412,height:915,isMobile:true,hasTouch:true,deviceScaleFactor:2}:{width:1536,height:864});
  g.on('pageerror',e=>errs.push(e.message));g.on('console',m=>{if(m.type()==='error'&&!/ERR_|404/.test(m.text()))errs.push(m.text())});await g.goto(U+'/admin/');await g.type('#password','uji');await g.click('#loginBtn');await g.waitForSelector('[data-invoice]',{timeout:15000});return g};
 const g=await open();
 const tap=async s=>{await g.waitForSelector(s,{visible:true});await g.$eval(s,e=>e.scrollIntoView({block:'center'}));await zz(80);await g.click(s);await zz(250)};
 const put=async(s,v)=>{await g.click(s,{clickCount:3});await g.keyboard.press('Backspace');if(v)await g.type(s,v)};
 const clip=()=>g.evaluate(()=>navigator.clipboard.readText());const toast=()=>g.$eval('#toast',e=>e.textContent);const cell=id=>g.$eval('[data-price="'+id+'"]',e=>e.closest('td').innerText);
 const shot=n=>g.screenshot({path:'hasil/'+(HP?'HP':'PC')+' - '+n+'.png'});const stats=()=>g.$eval('#stats',e=>e.innerText.replace(/\s+/g,' '));
 const st0=await stats();ok('omzet awal: manual 560+600, otomatis 320',st0.includes('Rp1.480.000'),st0);
 ok('urutan tombol: total, Edit harga, Copy invoice',await g.$eval('[data-price="p1"]',e=>{const i=e.nextElementSibling;return i.matches('[data-invoice]')&&i.getBoundingClientRect().top>e.getBoundingClientRect().top&&e.closest('td').innerText.indexOf('Belum ditagih')<e.closest('td').innerText.indexOf('Edit harga')}));
 ok('tidak ada geser samping',HP?await g.evaluate(()=>document.documentElement.scrollWidth<=innerWidth):true);
 eq('satu tombol edit per pesanan, semua status',await g.$$eval('#ordersBody tr',l=>l.map(r=>[r.querySelectorAll('[data-edit]').length,[...r.querySelectorAll('[data-edit]')].every(b=>b.offsetWidth>0)]).every(x=>x[0]===1&&x[1])),true);
 // rekening pertama kali
 await tap('[data-invoice="p1"]');ok('pertama kali minta rekening',await g.$eval('#bankModal',e=>!e.classList.contains('hidden')));await shot('isi rekening');
 await g.type('#bankName','Bank Contoh');await g.type('#bankNo','0000123456');await g.type('#bankOwner','Nama Contoh');await tap('#saveBank');await zz(500);
 const tail='\n\nREKENING PEMBAYARAN\nBank: Bank Contoh\nNo. Rekening: 0000123456\nAtas Nama: Nama Contoh\n\nTerima kasih telah memesan di D.VA SKATE 🙏';
 eq('invoice tanpa DP dan ongkir',await clip(),'TAGIHAN D.VA SKATE\n\nNama: Contoh Satu\nNo. HP: 081200000001\n\nDETAIL PESANAN\n\n1. Ukuran 8S – Lengan Pendek: 1 pcs\n\nRINCIAN BIAYA\n\n- Skinsuit: Rp300.000\n\nTotal keseluruhan: Rp300.000\n\nSISA TAGIHAN: Rp300.000'+tail);
 const raw=JSON.stringify(await get('/__raw'));ok('rekening tersimpan terkunci',!raw.includes('0000123456')&&!raw.includes('Bank Contoh')&&raw.includes('"invoice"'));
 // edit harga p1
 await tap('[data-price="p1"]');eq('hanya lengan pendek',await g.$$eval('[data-kind]',l=>l.map(x=>x.dataset.kind+x.value)),['pendek300.000']);
 await put('#priceDp','150000');await put('#priceOngkir','23300');eq('titik ribuan',await g.$eval('#priceDp',e=>e.value),'150.000');await shot('Edit harga');
 if(HP)ok('dialog muat di layar',await g.$eval('#priceModal .dialog',e=>e.scrollWidth<=e.clientWidth));
 await tap('#savePrice');await zz(400);await tap('[data-invoice="p1"]');
 eq('invoice sama dengan contoh',await clip(),'TAGIHAN D.VA SKATE\n\nNama: Contoh Satu\nNo. HP: 081200000001\n\nDETAIL PESANAN\n\n1. Ukuran 8S – Lengan Pendek: 1 pcs\n\nRINCIAN BIAYA\n\n- Skinsuit: Rp300.000\n- Ongkir: Rp23.300\n\nTotal keseluruhan: Rp323.300\nDP sudah dibayar: Rp150.000\n\nSISA TAGIHAN: Rp173.300'+tail);
 const contoh=await clip();await zz(100);await shot('tombol di pesanan');ok('masih Belum ditagih + sisa',/Belum ditagih/.test(await cell('p1'))&&/Sisa Rp173\.300/.test(await cell('p1')),await cell('p1'));
 eq('omzet tidak berubah oleh DP/ongkir',await stats(),st0);
 // banyak jenis, harga khusus
 await tap('[data-price="p2"]');eq('tiga jenis',await g.$$eval('[data-kind]',l=>l.map(x=>x.dataset.kind)),['pendek','panjang','rok']);await put('#price-pendek','280000');await shot('Edit harga tiga jenis');await tap('#savePrice');await zz(400);await tap('[data-invoice="p2"]');
 const t2=await clip();ok('invoice banyak jenis',t2.includes('1. Ukuran 2S – Lengan Pendek: 2 pcs\n2. Ukuran XS – Lengan Panjang: 2 pcs\n3. Ukuran M – Lengan Panjang + Rok: 1 pcs')&&t2.includes('- Skinsuit Lengan Pendek (2 pcs x Rp280.000): Rp560.000\n- Skinsuit Lengan Panjang (2 pcs x Rp320.000): Rp640.000\n- Skinsuit Lengan Panjang + Rok: Rp350.000\n\nTotal keseluruhan: Rp1.550.000')&&t2.includes('No. HP: 081200000002'),t2);
 // total manual
 await tap('[data-price="p3"]');eq('manual satu jenis jadi per pcs',await g.$eval('#price-pendek',e=>e.value),'280.000');await put('#priceOngkir','20000');await tap('#savePrice');await zz(400);
 let o=await get('/__open');eq('manual tetap bila harga tidak diubah',[o.p3.total_amount,o.p3.ongkir,o.p3.admin_note,o.p3.prices],[560000,20000,'catatan lama',undefined]);eq('omzet tetap',await stats(),st0);
 await tap('[data-price="p4"]');ok('catatan total manual',await g.$eval('#priceNote',e=>!e.classList.contains('hidden')));await tap('#cancelPrice');await tap('[data-invoice="p4"]');ok('invoice total manual',(await clip()).includes('- Skinsuit: Rp600.000\n\nTotal keseluruhan: Rp600.000'));
 await tap('[data-price="p4"]');await put('#price-panjang','310000');await tap('#savePrice');await zz(400);o=await get('/__open');eq('harga diubah mengganti manual',[o.p4.total_amount,o.p4.prices],[null,{panjang:310000}]);ok('omzet ikut harga baru',(await stats()).includes('Rp1.490.000'),await stats());
 // batas
 await tap('[data-price="p8"]');await put('#priceDp','900000');await tap('#savePrice');ok('DP kebesaran ditolak',/DP lebih besar/.test(await toast())&&!(await get('/__open')).p8.dp);await tap('#cancelPrice');
 await tap('[data-invoice="p7"]');ok('ukuran kosong ditolak',/Ukuran pesanan masih kosong/.test(await toast()));
 ok('pengingat DP pesanan lama',/Pesanan lama #\d+ punya DP Rp100\.000/.test(await cell('p6')),await cell('p6'));
 // penulisan ulang lain tidak menghilangkan harga
 await tap('[data-edit="p1"]');await zz(200);await g.select('#editStatus','Selesai');await g.type('#editNote','uji');await tap('#saveEdit');await zz(700);
 o=await get('/__open');eq('Edit order menjaga DP dan ongkir',[o.p1.dp,o.p1.ongkir,o.p1.admin_note,o.p1._status],[150000,23300,'uji','Selesai']);ok('omzet p1 tanpa ongkir',(await stats()).includes('Rp1.790.000'),await stats());
 await g.$eval('[data-po="p2"]',e=>{e.value='PO UJI';e.dispatchEvent(new Event('change',{bubbles:true}))});await zz(400);o=await get('/__open');eq('No. PO menjaga harga khusus',[o.p2.po_number,o.p2.prices],['PO UJI',{pendek:280000}]);ok('pengganti tetap tertaut',o.p6.replaces==='p5');
 // laporan
 await tap('[data-tab="reportView"]');ok('laporan omzet sama',(await g.$eval('#reportView',e=>e.innerText)).includes('Rp1.790.000'));await tap('[data-tab="ordersView"]');
 // perangkat lain
 const g2=await open();await zz(500);ok('perangkat lain melihat sisa',/Sisa Rp173\.300/.test(await g2.$eval('[data-price="p1"]',e=>e.closest('td').innerText)));await g2.$eval('[data-invoice="p1"]',e=>e.click());await zz(400);ok('perangkat lain tidak minta rekening',(await g2.evaluate(()=>navigator.clipboard.readText())).includes('0000123456'));
 // LS = lengan panjang
 {const cp=await clip();await tap('[data-price="p9"]');eq('LS: Edit harga hanya lengan panjang',await g.$$eval('[data-kind]',l=>l.map(x=>x.dataset.kind+x.value)),['panjang320.000']);await tap('#cancelPrice');
 await tap('[data-invoice="p9"]');const t=await clip();ok('LS: invoice',t!==cp&&t.includes('1. Ukuran 8S – Lengan Panjang: 1 pcs')&&t.includes('- Skinsuit: Rp320.000')&&t.includes('SISA TAGIHAN: Rp320.000'),t);ok('LS: ringkasan',/1 lengan panjang/.test(await cell('p9')),await cell('p9'));
 await g.select('[data-status="p9"]','Selesai');await zz(400);ok('LS: total Rp320.000',(await cell('p9')).includes('Rp320.000'),await cell('p9'));ok('LS: omzet +320.000',(await stats()).includes('Rp2.110.000'),await stats());await g.$eval('[data-price="p9"]',e=>e.closest('tr').scrollIntoView({block:'start'}));await zz(2800);await shot('LS dan satu tombol edit');
 await tap('[data-tab="reportView"]');ok('LS: laporan',(await g.$eval('#reportView',e=>e.innerText)).includes('Rp2.110.000'));await tap('[data-tab="ordersView"]');
 await tap('[data-price="p10"]');eq('LS: harga khusus lama terbawa',await g.$$eval('[data-kind]',l=>l.map(x=>x.dataset.kind+x.value)),['panjang310.000']);await put('#price-panjang','320000');await tap('#savePrice');await zz(400);const q=await get('/__open');eq('LS: harga biasa lagi',[q.p10.prices],[undefined]);await tap('[data-invoice="p10"]');ok('LS: invoice harga baru',(await clip()).includes('- Skinsuit: Rp320.000'))}
 // ongkir tidak masuk laporan mana pun
 {const semua=async()=>{const r={stat:await stats()};await tap('[data-tab="reportView"]');await g.$eval('#rpMonth',y=>{y.value=[...y.options].filter(o=>!o.disabled).pop().value;y.dispatchEvent(new Event('change',{bubbles:true}))});await zz(300);
   r.laporan=await g.$eval('#reportView',e=>e.innerText);await tap('[data-tab="customersView"]');r.pelanggan=await g.$eval('#customersView',e=>e.innerText);await tap('[data-tab="ordersView"]');
   r.csv=await g.evaluate(async()=>{const o=URL.createObjectURL;let b;URL.createObjectURL=x=>{b=x;return 'blob:x'};const c=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=()=>{};document.getElementById('exportBtn').click();URL.createObjectURL=o;HTMLAnchorElement.prototype.click=c;return b.text()});return r};
 const a=await semua();ok('laporan rinci terbuka',a.laporan.includes('Detail laporan')&&a.laporan.includes('Contoh Delapan'),a.laporan.slice(0,300));ok('CSV berisi pesanan',a.csv.includes('Contoh Delapan')&&a.csv.includes('"320000"'));
 await tap('[data-price="p8"]');await put('#priceOngkir','25000');await put('#priceDp','100000');await tap('#savePrice');await zz(400);const z=await semua();
 for(const k in a)ok('ongkir 25.000 + DP tidak mengubah '+k,a[k]===z[k],z[k].slice(0,300));ok('ongkir tetap di invoice',(await tap('[data-invoice="p8"]'),(await clip()).includes('- Ongkir: Rp25.000\n\nTotal keseluruhan: Rp345.000')))}
 // tanpa clipboard API
 ok('salin cadangan',await g.evaluate(async()=>{Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});let t='';document.addEventListener('copy',()=>{t=document.activeElement.value||''},{once:true});document.querySelector('[data-invoice="p1"]').click();await new Promise(r=>setTimeout(r,300));return t.includes('SISA TAGIHAN: Rp173.300')}));
 // kosongkan lagi
 await tap('[data-price="p1"]');await put('#priceDp','');await put('#priceOngkir','');await tap('#savePrice');await zz(400);o=await get('/__open');eq('dikosongkan',[o.p1.dp,o.p1.ongkir],[undefined,undefined]);
 // aturan database menolak: simpan di perangkat
 await get('/__seed');await get('/__deny');const g3=await open();await g3.$eval('[data-invoice="p1"]',e=>e.click());await zz(300);await g3.type('#bankName','Bank Lokal');await g3.type('#bankNo','0000999');await g3.type('#bankOwner','Contoh');await g3.click('#saveBank');await zz(500);ok('ditolak: tetap tersalin',(await g3.evaluate(()=>navigator.clipboard.readText())).includes('Bank: Bank Lokal'));
 await g3.reload();await g3.waitForSelector('[data-invoice]');await zz(500);await g3.$eval('[data-invoice="p2"]',e=>e.click());await zz(400);ok('ditolak: masih ada setelah muat ulang',(await g3.evaluate(()=>navigator.clipboard.readText())).includes('Bank: Bank Lokal'));
 if(HP){const fs=require('fs'),im=n=>'data:image/png;base64,'+fs.readFileSync('hasil/HP - '+n+'.png').toString('base64');const q=await b.newPage();await q.setViewport({width:1400,height:1000,deviceScaleFactor:1.5});
  await q.setContent('<body style="margin:0;background:#eceaf0;font-family:system-ui;padding:28px;box-sizing:border-box;width:1400px"><div style="display:flex;gap:28px;align-items:flex-start">'+[['1. Tekan Edit harga','Edit harga'],['2. Tekan Copy invoice','tombol di pesanan']].map(([t,n])=>'<div><b style="font-size:20px">'+t+'</b><img style="display:block;width:412px;margin-top:12px;border-radius:18px;box-shadow:0 6px 24px #0002" src="'+im(n)+'"></div>').join('')+'<div style="flex:1"><b style="font-size:20px">3. Tempel di WhatsApp</b><pre style="margin:12px 0 0;background:#d9fdd3;border-radius:14px;padding:18px;font:15px/1.45 system-ui;white-space:pre-wrap">'+contoh+'</pre></div></div></body>');await zz(500);await q.screenshot({path:'hasil/Contoh hasil.png',fullPage:true})}
 eq('tanpa galat halaman',errs,[]);console.log(bad?'ADA GAGAL '+bad:'SEMUA LULUS');await b.close();process.exit(bad?1:0)})().catch(e=>{console.log('GAGAL jalan '+e.stack);process.exit(1)});
