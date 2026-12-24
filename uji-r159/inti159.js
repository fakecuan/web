/* ---------- r159: ukuran & kategori milik pengguna (tab Ukuran). Pola bawaan di pola/ TIDAK pernah diubah: perubahan disimpan terpisah (IndexedDB sknUkuran)
   lalu digabung ke daftar ukuran. Kunci = model|ukuran ("s|XL", "jl|ANAK L", "u:ab12|XL"); u:… = kategori buatan pengguna.
   items: {ver} pola pengguna · {del} dihapus · {base} kembali ke bawaan. vers: semua file pola pengguna yang masih ada (yang tidak dipakai = "Terhapus"). ---------- */
let SZRAW=null;const JSZ0=JSON.parse(JSON.stringify(JSZ)),JSZ_ORDER0=JSZ_ORDER.slice(),SKK=['s','l','rs','rl'];
const UK={s:{v:1,items:{},vers:{},cats:{}},cbs:[],err:null};UKON=true;
const ukNew=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7),ukKey=(k,id)=>k+'|'+id,ukIsCat=k=>/^u:/.test(k||'');
const ukItem=(k,id)=>UK.s.items[ukKey(k,id)]||null,ukHas=(k,id)=>{const u=ukItem(k,id);return !!(u&&u.ver)};
const ukCats=()=>Object.keys(UK.s.cats).filter(c=>!UK.s.cats[c].del).sort((a,b)=>UK.s.cats[a].name.localeCompare(UK.s.cats[b].name,'id'));
const ukSizesOf=k=>Object.keys(UK.s.items).filter(x=>x.startsWith(k+'|')&&UK.s.items[x].ver).map(x=>x.slice(k.length+1)).sort(szCmp);
/* urutan ukuran: anak 12S…2S, dewasa XS…5XL, jersey ANAK … lebih dulu, nama lain paling akhir */
function szRank(id){const A=['XS','S','M','L','XL'];let m,b=0;if(m=/^ANAK\s+(.+)$/.exec(id)){b=-1000;id=m[1]}if(m=/^(\d+)S$/.exec(id))return b-(+m[1]);const i=A.indexOf(id);if(i>=0)return b+i+1;if(id==='XXL')return b+7;if(id==='XXXL')return b+8;if(m=/^(\d+)XL$/.exec(id))return b+5+(+m[1]);return 9000}
function szCmp(a,b){return szRank(a)-szRank(b)||a.localeCompare(b,'id',{numeric:true})}
function ukDB(){return new Promise((res,rej)=>{const r=indexedDB.open('sknUkuran',1);r.onupgradeneeded=()=>r.result.createObjectStore('d');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);r.onblocked=()=>rej(new Error('Penyimpanan sedang dipakai'))})}
function ukClean(s){s=s&&s.v?s:{v:1};const o={v:1,items:{},vers:s.vers||{},cats:{}};Object.keys(s.cats||{}).forEach(c=>{if(ukIsCat(c)&&s.cats[c]&&s.cats[c].name)o.cats[c]=s.cats[c]});
  Object.keys(s.items||{}).forEach(k=>{const m=/^(s|l|rs|rl|j|jl|u:[a-z0-9]+)\|([A-Z0-9][A-Z0-9 .+\-]*)$/.exec(k);if(m)o.items[k]=s.items[k]});return o}
async function ukRead(){const db=await ukDB();try{return ukClean(await new Promise((res,rej)=>{const q=db.transaction('d').objectStore('d').get('s');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)}))}finally{db.close()}}
/* ubah keadaan dalam satu transaksi (aman walau beberapa tab terbuka). fn(s, put, hapus) */
async function ukEdit(fn){const db=await ukDB();let S;try{await new Promise((res,rej)=>{const t=db.transaction('d','readwrite'),o=t.objectStore('d'),q=o.get('s');
    q.onsuccess=()=>{try{S=ukClean(q.result);fn(S,(k,v)=>o.put(v,'b:'+k),k=>o.delete('b:'+k));o.put(S,'s')}catch(e){try{t.abort()}catch(_){}rej(e)}};
    t.oncomplete=res;t.onabort=()=>rej(t.error||new Error('Gagal menyimpan'));t.onerror=()=>rej(t.error)})}finally{db.close()}
  UK.s=S;ukApply();if(UK.bc)UK.bc.postMessage(1)}
async function ukBlob(ver){const db=await ukDB();try{return await new Promise((res,rej)=>{const q=db.transaction('d').objectStore('d').get('b:'+ver);q.onsuccess=()=>res(q.result||null);q.onerror=()=>rej(q.error)})}finally{db.close()}}
/* gabungkan perubahan pengguna ke SIZES (skinsuit), JSZ (jersey), KNAME (kategori) dan pengenal ukuran di nama file */
function ukApply(){if(SZRAW){const L=SZRAW.map(x=>({...x}));
    Object.keys(UK.s.items).forEach(key=>{const[k,id]=key.split('|'),it=UK.s.items[key];if(!SKK.includes(k))return;let S=L.find(x=>x.id===id);
      if(it.ver){if(!S){S={id,label:id,user:1};L.push(S)}S[k]='usr:'+it.ver}else if(it.del&&S){delete S[k];if(S.bic)S['no_'+k]=1}});
    SIZES=L.filter(S=>S.bic||SKK.some(k=>S[k]))}
  Object.keys(JSZ).forEach(x=>delete JSZ[x]);Object.keys(JSZ0).forEach(x=>JSZ[x]={...JSZ0[x]});
  Object.keys(UK.s.items).forEach(key=>{const[k,id]=key.split('|'),it=UK.s.items[key];if(k!=='j'&&k!=='jl')return;const f=k==='jl'?'l':'s';if(it.ver)(JSZ[id]=JSZ[id]||{})[f]='usr:'+it.ver;else if(it.del&&JSZ[id])delete JSZ[id][f]});
  Object.keys(JSZ).forEach(x=>{if(!JSZ[x].s&&!JSZ[x].l)delete JSZ[x]});JSZ_ORDER.splice(0,99,...Object.keys(JSZ).sort(szCmp));
  Object.keys(UK.s.cats).forEach(c=>{KNAME[c]=UK.s.cats[c].name});
  /* ukuran yang pernah ada tetap dikenali di nama file, juga yang sudah dihapus */
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\\-]/g,'\\$&').replace(/ +/g,'\\s+'),uniq=a=>[...new Set(a)].sort((a,b)=>b.length-a.length).map(esc).join('|');
  const nm=[...new Set(Object.keys(UK.s.items).concat(Object.values(UK.s.vers).map(v=>v.key||'')).map(x=>x.split('|')[1]).filter(Boolean))],ex=nm.length?uniq(nm)+'|':'';
  const cn=Object.values(UK.s.cats).flatMap(c=>[c.name,...(c.old||[])]),cat=cn.length?'(\\s+(?:'+uniq(cn)+'))?':'()';
  SZTAG_RE=new RegExp('(^|\\s+)('+ex+'1[0-2]S|[1-9]S|XS|S|M|L|XL|XXL|[2-5]XL)(\\s+Raglan)?(\\s+LS)?'+cat+'$','i');
  JSZTAG_RE=new RegExp('(^|\\s+)('+ex+'(?:ANAK\\s+)?(?:S|M|L|XL|2XL)|XS|[3-5]XL)()(\\s+LS)?'+cat+'$','i');
  Object.keys(SZC).forEach(k=>delete SZC[k]);
  /* tab kosong dengan ukuran yang sudah tidak ada → ukuran yang ada */
  if(!ZP&&!JK&&!UCAT&&CURSIZE&&ukGone(CURSIZE)&&SIZES&&SIZES.length&&!window.__TABRESTORE)CURSIZE=SIZES.some(x=>x.id==='7S')?'7S':SIZES[0].id;
  try{szUI()}catch(e){console.warn('ukuran',e)}UK.cbs.forEach(f=>{try{f()}catch(e){console.warn('ukuran',e)}})}
/* ukuran (di model yang sedang dipakai) sudah dihapus pengguna? */
function ukGone(id){if(!id)return false;if(UCAT)return !ukHas(UCAT,id);const ks=JK?['j','jl']:SKK;if(JK?JSZ[id]:(!SIZES||SIZES.some(x=>x.id===id)))return false;return ks.some(k=>ukItem(k,id))||Object.values(UK.s.vers).some(v=>ks.some(k=>v.key===ukKey(k,id)))}
const ukGoneMsg=()=>toast('Ukuran '+CURSIZE+' sudah dihapus dari daftar. Pilih ukuran lain, atau kembalikan di Ukuran → Terhapus.');
/* "Pola XL Raglan LS", "Pola Jersey XL", "Pola XL Baju sepeda" */
function ukName(k,id){return'Pola '+(k==='j'||k==='jl'?'Jersey ':'')+id+(k==='rs'||k==='rl'?' Raglan':'')+(k==='l'||k==='rl'||k==='jl'?' LS':'')+(ukIsCat(k)?' '+(KNAME[k]||''):'')}
async function ukTpl(k,id){const it=ukItem(k,id),key='uk|'+it.ver+'|'+k;if(SZC[key])return SZC[key];let b=null;try{b=await ukBlob(it.ver)}catch(e){console.warn('ukuran',e)}
  if(!b&&UK.fetch)b=await UK.fetch(it.ver,k,id);
  if(!b){toast('File '+ukName(k,id)+' tidak ada di perangkat ini. Tambahkan lagi di Ukuran.');return null}
  const f=new File([b],ukName(k,id)+'.zprj');f.__uk=1;if(ukIsCat(k))f.__ukc=k;return SZC[key]={file:f,name:f.name}}
UK.ready=(async()=>{try{UK.s=await Promise.race([ukRead(),new Promise((_,j)=>setTimeout(()=>j(new Error('penyimpanan tidak menjawab')),8000))])}catch(e){UK.err=e;console.warn('ukuran',e)}})();
try{UK.bc=new BroadcastChannel('sknUkuran');UK.bc.onmessage=async()=>{try{UK.s=await ukRead();ukApply()}catch(e){console.warn('ukuran',e)}}}catch(e){}
