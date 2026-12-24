/* ================= r159: UKURAN — atur pola semua ukuran & kategori: unduh, ubah (ganti file), hapus, tambah, kembalikan =================
   Pola bawaan tidak pernah diubah atau dihapus dari situs; yang disimpan hanya perubahan pengguna (lihat UK di atas). */
if(!window.__TABPE){(function(){
  const he=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const MODEL={s:'Lengan pendek',l:'Lengan panjang',rs:'Raglan pendek',rl:'Raglan panjang',j:'Jersey pendek',jl:'Jersey panjang'};
  const mName=k=>MODEL[k]||KNAME[k]||'',full=(k,id)=>id+' · '+mName(k),fz=b=>!b?'':b<1048576?Math.max(1,Math.round(b/1024))+' KB':(b/1048576).toFixed(1).replace('.',',')+' MB',fd=t=>t?new Date(t).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}):'';
  /* file bawaan untuk model|ukuran */
  const base=(k,id)=>{if(ukIsCat(k))return null;if(k==='j'||k==='jl'){const e=JSZ0[id];return e&&e[k==='jl'?'l':'s']||null}const S=(SZRAW||[]).find(x=>x.id===id);return S&&S[k]||null};
  const baseIds=k=>k==='j'||k==='jl'?JSZ_ORDER0.filter(x=>base(k,x)):SKK.includes(k)?(SZRAW||[]).filter(x=>x[k]).map(x=>x.id):[];
  const list=k=>{const a=new Set(baseIds(k));Object.keys(UK.s.items).forEach(x=>{const[q,id]=x.split('|');if(q!==k)return;const it=UK.s.items[x];if(it.ver)a.add(id);else if(it.del)a.delete(id)});return[...a].sort(szCmp)};
  const V={k:'s',hi:'',tr:false};
  const css=document.createElement('style');css.textContent=`
#mukr{z-index:40}#mukf{z-index:42}body:has(#mukr:not([hidden])) #toast{z-index:90}
#mukr .mbox{width:min(96vw,720px);max-width:none;height:min(92vh,860px);padding:0;gap:0;overflow:hidden}
#mukr .hdr{display:flex;align-items:center;gap:8px;padding:12px 12px 10px 16px}#mukr .hdr b{flex:1;font-size:18px}#mukr .hdr button,#mukf .hdr button{flex:none;width:38px;height:38px;border:0;border-radius:50%;background:#f1f0f3;font-size:16px;cursor:pointer}
#mukr .mods{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:0 12px 10px;border-bottom:1px solid #ecebef}
#mukr .mods button{min-height:40px;padding:4px 6px;border:1px solid #e0dee5;border-radius:11px;background:#fff;font:500 13px/1.2 system-ui,sans-serif;color:inherit;cursor:pointer;overflow-wrap:anywhere}
#mukr .mods button.on{background:var(--ac);border-color:var(--ac);color:#fff;font-weight:600}#mukr .mods button.nw{border-style:dashed;border-color:#c9c6d0;color:#a8480b;font-weight:600}
#mukr .lst{flex:1;overflow-y:auto;padding:0 12px 14px;overscroll-behavior:contain}
#mukr .cat{display:flex;align-items:center;gap:6px;padding:10px 4px 2px}#mukr .cat b{flex:1;min-width:0;font-size:15px;overflow-wrap:anywhere}
#mukr .rw{display:flex;align-items:center;gap:8px;padding:9px 4px;border-bottom:1px solid #f1f0f3}#mukr .rw.hi{background:#fff3ea;border-radius:10px}
#mukr .rw>div:first-child{flex:1;min-width:0}#mukr .rw b{display:block;font-size:16px;overflow-wrap:anywhere}#mukr .rw small{font-size:12px;overflow-wrap:anywhere}#mukr .rw i{font-style:normal;color:#a8480b;font-weight:600}
#mukr .ac{flex:none;display:flex;gap:5px}#mukr .ac button,#mukr .cat button{min-height:38px;padding:0 11px;border:0;border-radius:10px;background:#f1f0f3;font:600 13px system-ui,sans-serif;color:inherit;cursor:pointer}#mukr .ac button.d,#mukr .cat button.d{color:#c62828}
#mukr .rw[data-t] b{font-size:14.5px}#mukr .emp{padding:30px 12px;text-align:center;color:var(--mu)}#mukr .nt{margin:10px 4px 0;padding:9px 11px;border-radius:10px;background:#fff1e3;color:#7a3a0a;font-size:13px;display:flex;align-items:center;gap:8px}#mukr .nt span{flex:1}#mukr .nt button{flex:none;min-height:34px;padding:0 12px;border:0;border-radius:9px;background:var(--ac);color:#fff;font:600 13px system-ui,sans-serif}
#mukr .trh{display:block;width:100%;margin-top:14px;padding:12px 4px;border:0;background:none;text-align:left;font:600 14px system-ui,sans-serif;color:#55555e;cursor:pointer}
#mukr .ft{padding:10px 12px calc(10px + env(safe-area-inset-bottom));border-top:1px solid #ecebef}#mukr .ft button,#mukf .pri2{width:100%;min-height:46px;border:0;border-radius:13px;background:var(--ac);color:#fff;font:600 15px system-ui,sans-serif;cursor:pointer}
#mukf .mbox{width:min(94vw,440px);overflow:auto;gap:12px;padding:16px}#mukf .hdr{display:flex;align-items:center;gap:8px}#mukf .hdr b{flex:1;font-size:17px;overflow-wrap:anywhere}
#mukf label{display:flex;flex-direction:column;gap:5px;font:600 13px system-ui,sans-serif}#mukf input,#mukf select{height:44px;border:1px solid #d9d7de;border-radius:11px;padding:0 12px;font:16px system-ui,sans-serif;background:#fff;color:inherit;min-width:0}
#mukf .er{color:#c62828;font-size:13px}#mukf .sec{width:100%;min-height:44px;border:1px solid #d9d7de;border-radius:12px;background:#fff;font:600 14px system-ui,sans-serif;color:inherit;cursor:pointer;padding:6px 12px;overflow-wrap:anywhere}#mukf .pri2:disabled{opacity:.45;cursor:default}
#mukf ol{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:4px;font-size:14px}#mukf .ln{border-top:1px solid #ecebef;padding-top:12px;display:flex;gap:8px;align-items:flex-end}#mukf .ln label{flex:1}#mukf .ln .sec{width:auto;flex:none}
@media(max-width:600px){#mukr{padding:0}#mukr .mbox{width:100vw;height:100%;max-height:none;border-radius:0;padding-top:env(safe-area-inset-top)}#mukr .ac button{padding:0 9px}}
`;document.head.appendChild(css);
  const md=document.createElement('div');md.id='mukr';md.className='modal';md.hidden=true;const fm=document.createElement('div');fm.id='mukf';fm.className='modal';fm.hidden=true;
  /* sebelum penjelajah file, supaya tombol Back menutup yang paling atas dulu */
  $('#mfb').before(md,fm);
  let fmDone=null;const fmClose=v=>{fm.hidden=true;const d=fmDone;fmDone=null;if(d)d(v)};
  [md,fm].forEach(m=>m.addEventListener('click',e=>{if(e.target===m||e.target.closest('[data-x]')){if(m===fm)fmClose(null);else m.hidden=true}}));
  document.addEventListener('keydown',e=>{if(e.key!=='Escape'||md.hidden||!$('#mfb').hidden||!$('#busy').hidden||dvaAsk.cur)return;e.stopPropagation();if(!fm.hidden)fmClose(null);else md.hidden=true},true);
  /* ---- Terhapus: pola bawaan yang dihapus, file pengguna yang tidak dipakai lagi, kategori ---- */
  function trash(){const s=UK.s,used=new Set(Object.values(s.items).map(i=>i.ver).filter(Boolean)),dead=c=>ukIsCat(c)&&(!s.cats[c]||s.cats[c].del),T=[];
    Object.keys(s.cats).forEach(c=>{const x=s.cats[c];if(x.del)T.push({ty:'cat',c,t:x.t,n:'Kategori '+x.name,d:ukSizesOf(c).join(', ')||'tanpa ukuran'})});
    Object.keys(s.items).forEach(key=>{const[k,id]=key.split('|'),it=s.items[key];if(it.del&&base(k,id))T.push({ty:'base',k,id,t:it.t,n:full(k,id),d:'Pola bawaan'})});
    Object.keys(s.vers).forEach(v=>{const x=s.vers[v],[k,id]=String(x.key).split('|');if(used.has(v)||dead(k))return;T.push({ty:'ver',v,k,id,t:x.x||x.t,n:full(k,id),d:[s.items[x.key]&&s.items[x.key].ver?'Versi lama':'Pola Anda',x.name,fz(x.size)].filter(Boolean).join(' · ')})});
    return T.sort((a,b)=>b.t-a.t)}
  function draw(){if(md.hidden)return;const s=UK.s,cats=ukCats();if(ukIsCat(V.k)&&!cats.includes(V.k))V.k='s';const k=V.k,ids=list(k),T=trash(),sc=md.querySelector('.lst'),top=sc?sc.scrollTop:0;
    const row=id=>{const it=ukItem(k,id),v=it&&it.ver&&(s.vers[it.ver]||{}),b=base(k,id);
      return'<div class="rw'+(V.hi===ukKey(k,id)?' hi':'')+'" data-id="'+he(id)+'"><div><b>'+he(id)+'</b><small>'+(v?'<i>'+(b?'Sudah Anda ubah':'Pola Anda')+'</i> · '+he([fd(v.t),fz(v.size)].filter(Boolean).join(' · ')):'Bawaan')+'</small></div><div class="ac"><button type="button" data-a="dl">Unduh</button><button type="button" data-a="ed">Ubah</button><button type="button" class="d" data-a="rm">Hapus</button></div></div>'};
    md.innerHTML='<div class="mbox" role="dialog" aria-modal="true" aria-label="Ukuran pola"><div class="hdr"><b>Ukuran pola</b><button type="button" data-x aria-label="Tutup">✕</button></div>'
      +'<div class="mods">'+Object.keys(MODEL).concat(cats).map(x=>'<button type="button" data-k="'+x+'" class="'+(x===k?'on':'')+'" aria-pressed="'+(x===k)+'">'+he(mName(x))+'</button>').join('')+'<button type="button" class="nw">+ Kategori</button></div><div class="lst">'
      +(ukIsCat(k)?'<div class="cat"><b>'+he(mName(k))+'</b><button type="button" data-c="nm">Ubah nama</button><button type="button" class="d" data-c="rm">Hapus kategori</button></div>':'')
      +(UK.err?'<div class="nt"><span>Penyimpanan di perangkat ini tidak bisa dibuka, jadi perubahan ukuran belum bisa disimpan.</span></div>':'')
      +(SZFAIL&&SKK.includes(k)?'<div class="nt"><span>Daftar ukuran bawaan belum termuat. Periksa internet.</span><button type="button" class="rt">Coba lagi</button></div>':'')
      +(ids.length?ids.map(row).join(''):'<div class="emp">'+(ukIsCat(k)?'Kategori ini belum punya ukuran. Tambahkan yang pertama dengan file pola .zprj.':'Belum ada ukuran di model ini.')+'</div>')
      +(T.length?'<button type="button" class="trh" aria-expanded="'+V.tr+'">'+(V.tr?'▾':'▸')+' Terhapus ('+T.length+')</button>'+(V.tr?T.map((x,i)=>'<div class="rw" data-t="'+i+'"><div><b>'+he(x.n)+'</b><small>'+he([x.d,fd(x.t)].filter(Boolean).join(' · '))+'</small></div><div class="ac"><button type="button" data-a="re">Kembalikan</button>'+(x.ty==='base'?'':'<button type="button" class="d" data-a="xx">Hapus permanen</button>')+'</div></div>').join(''):''):'')
      +'</div><div class="ft"><button type="button" class="ad">+ Tambah ukuran '+he(MODEL[k]?mName(k).toLowerCase():mName(k))+'</button></div></div>';
    md.querySelector('.lst').scrollTop=top;
    md.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{V.k=b.dataset.k;V.hi='';md.querySelector('.lst').scrollTop=0;draw()});
    md.querySelector('.nw').onclick=()=>catForm();md.querySelector('.ad').onclick=()=>addForm();
    const rt=md.querySelector('.rt');if(rt)rt.onclick=()=>loadSizes(1);
    const th=md.querySelector('.trh');if(th)th.onclick=()=>{V.tr=!V.tr;draw();if(V.tr){const h=md.querySelector('.trh');h&&h.scrollIntoView({block:'start'})}};
    md.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>b.dataset.c==='nm'?catForm(k):catDel(k));
    md.querySelectorAll('.rw [data-a]').forEach(b=>b.onclick=()=>{const r=b.closest('.rw'),a=b.dataset.a;if(r.dataset.t!=null)return a==='re'?back(T[+r.dataset.t]):purge(T[+r.dataset.t]);const id=r.dataset.id;a==='dl'?dl(k,id):a==='ed'?edForm(k,id):rm(k,id)})}
  UK.cbs.push(draw);
  /* ---- simpan perubahan ---- */
  const why=e=>/Quota/i.test((e&&e.name)||'')?'Penyimpanan perangkat penuh.':((e&&e.message)||String(e));
  async function edit(fn){try{await ukEdit(fn);UK.err=null;return true}catch(e){console.error(e);toast('Perubahan belum tersimpan: '+why(e));return false}}
  const leave=(s,key)=>{const it=s.items[key];if(it&&it.ver&&s.vers[it.ver])s.vers[it.ver].x=Date.now()};
  function put(s,key,F){const v=ukNew();leave(s,key);s.vers[v]={key,name:F.name,size:F.blob.size,t:Date.now()};s.items[key]={ver:v,t:Date.now()};return v}
  /* ---- unduh ---- */
  async function getFile(k,id){const n=ukName(k,id)+'.zprj',it=ukItem(k,id);if(it&&it.ver){const t=await ukTpl(k,id);return t?new File([t.file],n):null}
    const f=base(k,id);if(!f)throw new Error('Pola tidak ditemukan');
    if(k==='j'||k==='jl'){let er;for(const b of['pola/jersey/','https://fakecuan.github.io/web/sseditor/pola/jersey/']){try{const r=await fetch(b+f);if(!r.ok)throw new Error(r.status);return new File([await r.blob()],n)}catch(e){er=e}}throw er}
    return new File([await buildSizeTpl(f)],n)}
  async function dl(k,id){let f=null;try{busy('Menyiapkan pola '+full(k,id)+'…',1);f=await getFile(k,id)}catch(e){toast('Pola '+full(k,id)+' belum bisa diunduh: '+(/fetch|network/i.test(e.message)?'periksa internet':e.message));return}finally{busy(null)}
    if(!f)return;const r=await saveFile(f.name,f);if(r!==true&&r!=='declined'&&r)toast(r)}
  /* ---- pilih & periksa file pola ---- */
  const inp=()=>new Promise(res=>{const i=document.createElement('input');i.type='file';i.id='fukr';i.accept='.zprj,.zip,application/zip,application/octet-stream';i.style.display='none';document.body.appendChild(i);const d=f=>{i.remove();res(f||null)};i.onchange=()=>d(i.files&&i.files[0]);i.oncancel=()=>d(null);i.click()});
  async function pick(t){if(typeof window.fbOpen=='function'){const p=window.fbOpen('ukr');$('#fbt').textContent=t;const r=await p;if(!r)return null;if(r!=='sys')return r.file}
    if(canOpenPick()&&!window.FORCEDL){try{const[h]=await showOpenFilePicker({multiple:false,types:[{description:'Pola CLO (.zprj)',accept:{'application/octet-stream':['.zprj','.zip']}}]});return await h.getFile()}catch(e){if(e&&e.name==='AbortError')return null;console.warn('pemilih pola',e)}}
    return inp()}
  /* baca file: harus pola CLO; beri peringatan kalau model lengannya tidak cocok. Isi file disimpan apa adanya (tanpa kompres) */
  async function check(f,k){if(!/\.(zprj|zip)$/i.test(f.name||''))throw new Error('Pilih file pola .zprj (CLO).');let u=new Uint8Array(await f.arrayBuffer()),name=f.name;
    if(/\.zip$/i.test(name)){let z=null;try{z=fflate.unzipSync(u,{filter:x=>/\.zprj$/i.test(x.name)})}catch(e){}const n=z&&Object.keys(z)[0];if(n){u=z[n];name=n.split('/').pop()}}
    let st;try{st=CLO.readZprj(u)}catch(e){throw new Error('File ini tidak bisa dibaca sebagai pola CLO.')}if(!st.patterns.length)throw new Error('File ini tidak berisi pola.');
    const ids=mapPatternIds(st.patterns),W=[],i=['longL','longR','sleeveL','sleeveR'].map(x=>ids.indexOf(x)).find(x=>x>=0);
    if(!ids.includes('torsoF')||!ids.includes('torsoB'))W.push('Badan depan atau belakang tidak dikenali di file ini, jadi gambar bisa tidak ikut pindah.');
    if(!ukIsCat(k)){const lg=ids.includes('longL')||ids.includes('longR'),wl=k==='l'||k==='rl'||k==='jl';if(i>=0&&lg!==wl)W.push('File ini terbaca lengan '+(lg?'panjang':'pendek')+', padahal Anda memilih '+mName(k).toLowerCase()+'.');
      if(i>=0&&SKK.includes(k)&&lg===wl){let xm=1e9;const p=st.patterns[i].pos;for(let q=0;q<p.length;q+=3)xm=Math.min(xm,Math.abs(p[q]));if((xm<65)!==(k[0]==='r'))W.push('File ini terbaca lengan '+(xm<65?'raglan':'biasa, bukan raglan')+'.')}}
    return{blob:new Blob([u],{type:'application/octet-stream'}),name,W}}
  async function pickCheck(t,k){const f=await pick(t);if(!f)return null;try{busy('Memeriksa file pola…');await tick();return await check(f,k)}catch(e){const m=e.message;setTimeout(()=>dvaAsk(m,{info:true}),50);return null}finally{busy(null)}}
  async function store(key,F){try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist().catch(()=>{})}catch(e){}
    return edit((s,P)=>{P(put(s,key,F),F.blob)})}
  /* desain yang sedang terbuka memakai ukuran ini → tawarkan pola barunya */
  const inUse=(k,id)=>!!ZP&&curKind()===k&&CURSIZE===id;
  async function offerUse(k,id){if(!inUse(k,id))return;if(await dvaAsk('Desain yang terbuka sekarang masih memakai pola '+full(k,id)+' yang lama.\n\nPakai pola barunya di desain ini?',{ok:'Pakai pola baru',cancel:'Nanti'})!==true)return;md.hidden=true;await switchModel(k,true)}
  /* ---- form ---- */
  function form(html){fm.innerHTML='<div class="mbox" role="dialog" aria-modal="true">'+html+'</div>';fm.hidden=false;return fm.querySelector('.mbox')}
  const hd=t=>'<div class="hdr"><b>'+he(t)+'</b><button type="button" data-x aria-label="Tutup">✕</button></div>';
  function sizeName(v,k){let n=String(v||'').trim().toUpperCase().replace(/\s+/g,' ');if(k==='j'||k==='jl')n=n.replace(/^DEWASA\s+/,'');if(!n)return{e:'Tulis nama ukurannya.'};if(n.length>20)return{e:'Nama ukuran paling panjang 20 huruf.'};
    if(!/^[A-Z0-9][A-Z0-9 .+\-]*$/.test(n))return{e:'Pakai huruf, angka, spasi, titik, + atau - saja.'};if(/(^| )(LS|RAGLAN)$/.test(n))return{e:'Tidak perlu menulis LS atau Raglan, modelnya sudah dipilih.'};return{n}}
  function addForm(){const ks=Object.keys(MODEL).concat(ukCats());let F=null;
    const b=form(hd('Tambah ukuran')+'<label>Nama ukuran<input id="ukn" autocomplete="off" spellcheck="false" maxlength="24" placeholder="misalnya XXL"></label><label>Model atau kategori<select id="ukm">'+ks.map(x=>'<option value="'+x+'"'+(x===V.k?' selected':'')+'>'+he(mName(x))+'</option>').join('')+'</select></label><button type="button" class="sec" id="ukp">Pilih file pola .zprj</button><small class="er" id="uke" hidden></small><button type="button" class="pri2" id="ukgo">Tambah</button>');
    const n=b.querySelector('#ukn'),m=b.querySelector('#ukm'),er=t=>{const x=b.querySelector('#uke');x.textContent=t||'';x.hidden=!t};
    const warn=()=>{er(F&&F.W.length?F.W.join(' '):'')};
    b.querySelector('#ukp').onclick=async()=>{const r=await pickCheck('Pilih file pola .zprj',m.value);if(!r)return;F=r;b.querySelector('#ukp').textContent='File: '+r.name+' (ganti)';warn()};
    m.onchange=async()=>{if(F){const g=new File([F.blob],F.name);try{F=await check(g,m.value)}catch(e){}warn()}};
    b.querySelector('#ukgo').onclick=async()=>{const k=m.value,r=sizeName(n.value,k);if(r.e){er(r.e);n.focus();return}if(list(k).includes(r.n)){er(full(k,r.n)+' sudah ada. Tutup ini, lalu pakai Ubah di baris '+r.n+'.');return}if(!F){er('Pilih dulu file polanya.');return}
      if(F.W.length&&await dvaAsk(F.W.join('\n')+'\n\nTetap tambahkan sebagai '+full(k,r.n)+'?',{ok:'Tetap tambahkan'})!==true)return;
      if(!await store(ukKey(k,r.n),F))return;fmClose(1);V.k=k;V.hi=ukKey(k,r.n);draw();show();toast(full(k,r.n)+' ditambahkan dan sudah ada di pilihan ukuran')};
    if(matchMedia('(pointer:fine)').matches)n.focus()}
  const show=()=>{const h=md.querySelector('.rw.hi');if(h)h.scrollIntoView({block:'center'})};
  function edForm(k,id){const it=ukItem(k,id),mine=!!(it&&it.ver),b0=base(k,id);
    const b=form(hd('Ubah '+full(k,id))+'<ol><li>Unduh polanya.</li><li>Ubah di CLO, lalu simpan sebagai .zprj.</li><li>Pilih file hasilnya di sini.</li></ol><button type="button" class="sec" id="ukd">Unduh pola ini</button><button type="button" class="pri2" id="ukp">Pilih file hasil ubahan</button>'
      +(mine&&b0?'<button type="button" class="sec" id="ukb">Kembalikan pola bawaan</button>':'')+(mine&&!b0?'<div class="ln"><label>Nama ukuran<input id="ukn" autocomplete="off" spellcheck="false" maxlength="24" value="'+he(id)+'"></label><button type="button" class="sec" id="uks">Ganti nama</button></div>':'')+'<small class="er" id="uke" hidden></small>');
    const er=t=>{const x=b.querySelector('#uke');x.textContent=t||'';x.hidden=!t};
    b.querySelector('#ukd').onclick=()=>dl(k,id);
    b.querySelector('#ukp').onclick=async()=>{const F=await pickCheck('Pilih file hasil ubahan '+full(k,id),k);if(!F)return;
      if(await dvaAsk('Ganti pola '+full(k,id)+' dengan "'+F.name+'"?'+(F.W.length?'\n\n'+F.W.join('\n'):'')+'\n\nDesain yang sudah disimpan tidak berubah.'+(mine?' Pola sebelumnya pindah ke Terhapus.':' Pola bawaan bisa dikembalikan kapan saja.'),{ok:'Ganti pola'})!==true)return;
      if(!await store(ukKey(k,id),F))return;fmClose(1);V.hi=ukKey(k,id);draw();toast('Pola '+full(k,id)+' sudah diganti');await offerUse(k,id)};
    const ub=b.querySelector('#ukb');if(ub)ub.onclick=async()=>{if(await dvaAsk('Kembalikan '+full(k,id)+' ke pola bawaan?\n\nPola Anda pindah ke Terhapus dan masih bisa dipakai lagi.',{ok:'Kembalikan'})!==true)return;const key=ukKey(k,id);if(!await edit(s=>{leave(s,key);s.items[key]={base:1,t:Date.now()}}))return;fmClose(1);toast(full(k,id)+' kembali ke pola bawaan');await offerUse(k,id)};
    const us=b.querySelector('#uks');if(us)us.onclick=async()=>{const r=sizeName(b.querySelector('#ukn').value,k);if(r.e){er(r.e);return}if(r.n===id){fmClose(1);return}if(list(k).includes(r.n)){er(full(k,r.n)+' sudah ada.');return}
      const a=ukKey(k,id),z=ukKey(k,r.n);if(!await edit(s=>{const i=s.items[a];if(!i||!i.ver)throw new Error('ukuran ini baru saja berubah, coba lagi');s.items[z]={ver:i.ver,t:Date.now()};s.vers[i.ver].key=z;s.items[a]={del:1,t:Date.now()}}))return;
      if(inUse(k,id)){CURSIZE=r.n;try{localStorage.setItem('szCur',r.n)}catch(e){}szUI()}fmClose(1);V.hi=z;draw();show();toast(id+' sekarang bernama '+r.n)}}
  async function rm(k,id){if(await dvaAsk('Hapus '+full(k,id)+' dari daftar ukuran?\n\nBisa dikembalikan dari Terhapus. Desain yang sudah disimpan tidak berubah.',{ok:'Hapus',danger:true})!==true)return;const key=ukKey(k,id);if(await edit(s=>{leave(s,key);s.items[key]={del:1,t:Date.now()}}))toast(full(k,id)+' dihapus dari daftar')}
  async function back(x){if(x.ty==='cat'){const nm=UK.s.cats[x.c].name;if(ukCats().some(c=>UK.s.cats[c].name.toLowerCase()===nm.toLowerCase())){toast('Sudah ada kategori bernama '+nm+'. Ganti nama yang itu dulu.');return}if(await edit(s=>{delete s.cats[x.c].del;s.cats[x.c].t=Date.now()})){V.k=x.c;V.hi='';draw();toast('Kategori '+nm+' dikembalikan')}return}
    const key=ukKey(x.k,x.id);if(x.ty==='ver'&&list(x.k).includes(x.id)&&await dvaAsk(full(x.k,x.id)+' sekarang ada polanya. Ganti dengan versi ini?',{ok:'Ganti'})!==true)return;
    if(await edit(s=>{leave(s,key);s.items[key]=x.ty==='base'?{base:1,t:Date.now()}:{ver:x.v,t:Date.now()}})){V.k=x.k;V.hi=key;draw();show();toast(full(x.k,x.id)+' dikembalikan');if(x.ty==='ver')await offerUse(x.k,x.id)}}
  async function purge(x){if(await dvaAsk('Hapus permanen '+x.n+'?\n\nFile polanya tidak bisa dikembalikan lagi.',{ok:'Hapus permanen',danger:true})!==true)return;
    if(await edit((s,P,D)=>{const go=v=>{delete s.vers[v];D(v)};if(x.ty==='ver'){if(Object.values(s.items).some(i=>i.ver===x.v))throw new Error('pola ini sedang dipakai');go(x.v);return}
      Object.keys(s.vers).forEach(v=>{if(s.vers[v].key.startsWith(x.c+'|'))go(v)});Object.keys(s.items).forEach(i=>{if(i.startsWith(x.c+'|'))delete s.items[i]});delete s.cats[x.c]}))toast(x.n+' dihapus permanen')}
  /* ---- kategori ---- */
  function catForm(c){const old=c?UK.s.cats[c].name:'';const b=form(hd(c?'Ubah nama kategori':'Kategori baru')+'<label>Nama kategori<input id="ukn" autocomplete="off" maxlength="24" placeholder="misalnya Baju sepeda" value="'+he(old)+'"></label><small class="er" id="uke" hidden></small><button type="button" class="pri2" id="ukgo">'+(c?'Simpan nama':'Buat kategori')+'</button>');
    const n=b.querySelector('#ukn'),er=t=>{const x=b.querySelector('#uke');x.textContent=t;x.hidden=!t};
    const go=async()=>{const v=n.value.trim().replace(/\s+/g,' ');if(!v){er('Tulis nama kategorinya.');return}if(!/^[\p{L}\p{N}][\p{L}\p{N} .+\-]*$/u.test(v)){er('Pakai huruf, angka, spasi, titik, + atau - saja.');return}
      const lo=v.toLowerCase();if(Object.values(MODEL).concat(['raglan','ls','jersey']).some(x=>x.toLowerCase()===lo)||ukCats().some(x=>x!==c&&UK.s.cats[x].name.toLowerCase()===lo)){er('Kategori '+v+' sudah ada.');return}if(sizeName(v,'s').n&&new RegExp('^(1[0-2]S|[1-9]S|XS|S|M|L|XL|XXL|[2-9]XL)$','i').test(v)){er('Itu nama ukuran. Pakai nama kategori, misalnya Baju sepeda.');return}
      if(v===old){fmClose(1);return}const id=c||'u:'+ukNew();
      if(!await edit(s=>{const x=s.cats[id]||{old:[]};if(c)x.old=[...new Set([...(x.old||[]),old])];x.name=v;x.t=Date.now();delete x.del;s.cats[id]=x}))return;fmClose(1);V.k=id;V.hi='';draw();toast(c?'Nama kategori diganti':'Kategori '+v+' dibuat. Tambahkan ukuran pertamanya.')};
    b.querySelector('#ukgo').onclick=go;n.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go()}};n.focus()}
  async function catDel(c){const n=ukSizesOf(c).length,nm=UK.s.cats[c].name;if(await dvaAsk('Hapus kategori '+nm+(n?' beserta '+n+' ukurannya':'')+'?\n\nBisa dikembalikan dari Terhapus. Desain yang sudah disimpan tidak berubah.',{ok:'Hapus',danger:true})!==true)return;if(await edit(s=>{s.cats[c].del=1;s.cats[c].t=Date.now()})){V.k='s';draw();toast('Kategori '+nm+' dihapus dari daftar')}}
  UK.open=()=>{const k=curKind();V.k=MODEL[k]||ukCats().includes(k)?k:'s';V.hi='';V.tr=false;md.hidden=false;draw();if(CURSIZE&&ukGone(CURSIZE)===false){V.hi='';const r=[...md.querySelectorAll('.rw[data-id]')].find(x=>x.dataset.id===CURSIZE);if(r)r.scrollIntoView({block:'center'})}};
  $('#bukr').onclick=()=>UK.open();
  window.__ukr={V,list,trash,check,store,base,draw};
})()}
