// Penyimpanan pesanan D.VA SKATE (Firebase Firestore, project winnerpadel).
// Data pelanggan dienkripsi di browser pelanggan dengan kunci publik admin,
// sehingga hanya halaman admin yang tahu password yang bisa membacanya.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, addDoc, getDocs, doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, serverTimestamp, writeBatch, Timestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const FIREBASE={apiKey:'AIzaSyDiVYwwj73-pnQUii6EUc7WeZnJ-3D7CD8',authDomain:'winnerpadel.firebaseapp.com',projectId:'winnerpadel',storageBucket:'winnerpadel.firebasestorage.app',messagingSenderId:'539208934533',appId:'1:539208934533:web:919f119da78f9825a5b5ec'};
const COLLECTION='dvaOrders';
const IMAGES='dvaOrderImages';
const PUBLIC_KEY='MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEApy6YGmNlp0gkX4Ly+dpmyUiHS3UIcJRR5XCub3k2ngThFGKqnBr3i0PGsDmtu0U91195EZNdE1+xQb+FDAKaBfJDLV+Kup2YmZqiIZvDX7viq12JB9omMZWs1kUNpTbqftCAF9SRQS7P2oatf7o0eXyavwDveF0Y9wFGL1/TxIvQvwGMvsSThxNJ4oXa3+XLtFd0Roig14ECnNkSgC3UWqJryVA0vRMVvMusW5elB6n7rgDeWb52xMtAXQSez0nd5QRLstz/58SteMDQOajegnLSiYK2eibOdn4cbZb6+3g8jNX/8UZsD1dwDjuWWxPpT53628DEv/eqWxKKqvWPwwIDAQAB';
// Kunci privat admin, terkunci dengan password admin (PBKDF2 + AES-GCM).
const LOCKED_KEY={salt:'zW6CidfBv2dw/1bpY0J7Vw==',iv:'oLNGl1h3/RVrkayr',it:310000,ct:'JoPcSvFB+caV/JaDKbwjiPfnR8eBK++VMAJGgEvT/a1k8MJW3fM6n//qjiA+XlVXCG87stRdXYOQzqOmyKWQq/EyQWrJvDhaey+9ftTTz+eyIbvtR79wJti9Yb0VtxSNhpAON5kCr3gT3MpjaYDnVlibpw87xRUrJV8GcLDzNXLKAq3K0ns+vL+cpRH56Bz7DXsrEc5symCoGTT71gtu95Ydbk4OliogwhztRuVgT/AOIjcenOqi2Im6twKDUWsBajv7Pgw+0FZvEUl/MeIbFHoUtjWRQmC69VQJsSIzt/TdQP0hLCC4Dy1sO5nwvE3/JAq0eh2zKP1ZsQReE/tpAq6PTNZDIFwbpJdMSYxpW2u2eLvxdeID0PyCYHB6COX0FEkDGM080Cxnbtcp307UpJc0sVVC9VmSXN4nFhVAoEDPozf6ZUdUvxvceotWDBZu2jCjZSrS0M1EZ4hDKAPXLvT9R+txwQ8/HJ5y2XpWtp+guZIitV6UMAHJTRANRIg8ODbAGns7XbRcBVd0/hOUlygZw6or+2G05BKtw/1idGQwJPx/xbl9wAMseIm2SpOvi3/P2+Wvi1ap7GjI5eZ+hLBKxxH1SV1zF0cONoycb6ZH8bIq/PaCRdTj7WB+dCa/pdxyR5dCTHoQAXGQLNs5SBGvtte/Xt3eslK77RzHgYqSmd0ldVCCquHmaVLkrcgWlPf1WpRT4uLIGCIF8S/K9vEl/XOWhMwY17JG3A+yEz3O0q8A7FMl8Rh/ThQj/jYhIEJ4LjN/fds5Evn1ZpRWAKdEqt5k59aoPMB/0H34MlqWwwVy+V6/i0zD3eAhF3GntJhRGjSTWtEdc8w57lsPCNn7n8bh3KSa0mE6cMHtZbDQ6wCABkKGLj4ROeY1A/88jghxF3cJ+6bePKcnu0tXs93ZULQErIXktL1j9ZpubKZaboViRd+/ciRnpHAqxlV7lkJKT6cBrBSNhU0kMdMy3ZK/I2oac6Yoq3sQj7ueu779EUNDXAFxx7rfPzQ8+wwHppksgeuUtZseKJzLK1Fr8rX3suXwSwcuwkFwKET2V3yQhk+krivGGkOo4ApW1pE0Xg68tsiQMFG0/YAx89MhmYvkpI8J0jmBkn9W+aXX6RmsjEnLRwJ25r8zwYgoYyvimDb97Z69kFlolADF7DNmUbD3hEWmXBEVv1jNsuWAe68ySGlAJ/jOCrPSuPFeFsmxJLtCqwEBX90Uv49bxJsnOLs5qfFhhL0aNLZnfzPhvjzHQAuxQbDAluWLRQai0UmH0awUpXSJSRNBR+CUWWczQKIvJkEA88rng0Jii2mT5k399n3OAxNGO8Y7FMlMnyZcDOUsf6u6MkAl6OeD3cwDbsHEmkma/RYgQaecf7UrPOQJWuKKnk/ls596lxBrb0IM4AmuMBDs7DLdjbuLzPp1qvPZ8hIqLh+rTQ57bZOT5h38T+VIQ3s7nhPZibyudD1PQ9fxAHR1ruVplkvXYS8cLlm7uRlBXf4RRokBrwO295ytHh8OYhTnWn2YcmZcBrZwFTVDb6dMTwMt/Ecr9lu3VGNie7Vo2LXzrcKqgR39jD01g1Sw7uZmxm+kjEJOvg/O9Q3Q17znVhME93yvDnz+tSPPANT0jksubcfnIkZBm51h'};

const app=initializeApp(FIREBASE,'dva-orders');
const db=getFirestore(app);
let authP=null;
const ready=()=>authP||(authP=signInAnonymously(getAuth(app)).catch(e=>{authP=null;throw e}));
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
let pubKeyP=null;
const pubKey=()=>pubKeyP||(pubKeyP=crypto.subtle.importKey('spki',unb64(PUBLIC_KEY),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']));

async function seal(data){
  const aes=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},aes,enc.encode(JSON.stringify(data)));
  const ek=await crypto.subtle.encrypt({name:'RSA-OAEP'},await pubKey(),await crypto.subtle.exportKey('raw',aes));
  return {ek:b64(ek),iv:b64(iv),ct:b64(ct)};
}
async function open(sealed,priv){
  const raw=await crypto.subtle.decrypt({name:'RSA-OAEP'},priv,unb64(sealed.ek));
  const aes=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(sealed.iv)},aes,unb64(sealed.ct))));
}

// Gambar desain: daftar {k, thumb} di dokumen pesanan; gambar penuh di dvaOrderImages/<id>_<k>.
// (Data lama: satu field `thumb` + dvaOrderImages/<id>, dibaca sebagai gambar dengan k = '').
// ---------- Notifikasi HP admin (ntfy.sh) ----------
// Aplikasi admin Android mendengarkan topik ini dan berbunyi saat ada order baru.
// Topik terlihat publik di kode, jadi isi notifikasi sengaja singkat: tanpa nama/HP/alamat pelanggan.
const NOTIFY_TOPIC={dva:'dva-order-84570c2f5259edf5',ds:'divalicious-order-87d5f8f856dc8f59'};
const rupiah=n=>Number(n)>0?' · Rp'+Math.round(Number(n)).toLocaleString('id-ID'):'';
async function notifyAdmin(app,title,message){
  try{
    // Body JSON tanpa header khusus = permintaan "simple" (tanpa preflight CORS); keepalive agar tetap
    // terkirim walau halaman langsung pindah ke WhatsApp.
    await Promise.race([
      fetch('https://ntfy.sh/',{method:'POST',keepalive:true,body:JSON.stringify({topic:NOTIFY_TOPIC[app],title,message,priority:5,tags:['shopping_cart']})}),
      new Promise(ok=>setTimeout(ok,4000))
    ]);
  }catch(e){console.warn('Notifikasi admin gagal',e)}
}

const imgDocId=(id,k)=>k?id+'_'+k:id;
const newKey=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);

// images (opsional): array {thumb, full} dari prepareImage().
// opts.docId: ID tetap dari form (lihat order-guard.js). Kirim ulang dengan ID yang sama tidak
// membuat pesanan kedua: dokumen yang sudah ada tidak ditulis ulang dan admin tidak dinotifikasi lagi.
// Mengembalikan {id, already}.
const deniedErr=e=>/permission|insufficient/i.test(String(e&&(e.code||e.message)||e));
export async function submitOrder(data,images=[],opts={}){
  await ready();
  const fixed=opts&&opts.docId?String(opts.docId).replace(/[^A-Za-z0-9_-]/g,'').slice(0,80):'';
  const ref=fixed?doc(db,COLLECTION,fixed):doc(collection(db,COLLECTION));
  if(fixed){try{if((await getDoc(ref)).exists())return {id:ref.id,already:true}}catch(e){/* tidak boleh baca: lanjut, setDoc di bawah yang menjaga */}}
  // opts.replaces: ID pesanan lama yang diganti pelanggan (tombol Ubah pesanan / pilihan Ganti).
  const replaces=opts&&opts.replaces?String(opts.replaces).replace(/[^A-Za-z0-9_-]/g,'').slice(0,80):'';
  const sealed=await seal(replaces?{...data,replaces}:data);
  // Gambar ditulis dulu; dokumen pesanan terakhir, jadi pesanan yang ada selalu lengkap.
  const list=[];
  for(const [i,im] of (images||[]).entries()){
    const k=fixed?'i'+i:newKey();
    try{await setDoc(doc(db,IMAGES,imgDocId(ref.id,k)),{full:im.full});list.push({k,thumb:im.thumb})}
    catch(e){if(fixed&&deniedErr(e))list.push({k,thumb:im.thumb});else console.warn('Gambar desain gagal disimpan',e)}
  }
  // Pesanan pengganti tanpa gambar baru: pakai gambar desain pesanan lama (tautan, tidak disalin).
  if(replaces&&!list.length){try{const o=await getDoc(doc(db,COLLECTION,replaces));const ims=o.exists()&&Array.isArray(o.data().images)?o.data().images:[];
    ims.forEach((im,i)=>list.push({k:'l'+i,thumb:im.thumb,src:im.src?{id:im.src.id,k:im.src.k||''}:{id:replaces,k:im.k||''}}))}catch(e){}}
  const body={v:1,status:'Pending',createdAt:serverTimestamp(),...(list.length?{images:list}:{}),...sealed};
  try{await setDoc(ref,replaces?{...body,replaces}:body)}
  catch(e){
    if(fixed&&deniedErr(e)){
      // Bisa karena sudah tersimpan, atau aturan database menolak kolom tambahan `replaces`:
      // cek lalu coba sekali lagi tanpa kolom itu (ID lama tetap ada di data terenkripsi).
      let exists=true;try{exists=(await getDoc(ref)).exists()}catch(e2){}
      if(exists||!replaces)return {id:ref.id,already:true};
      await setDoc(ref,body);
    }else throw e;
  }
  await notifyAdmin('dva',replaces?'Pesanan D.VA SKATE diubah':'Order baru D.VA SKATE',replaces?'Pelanggan mengubah pesanannya; pesanan lama ditandai diganti. Buka admin untuk detail.':'Pesanan skinsuit baru masuk'+rupiah(data&&data.total_amount)+'. Buka admin untuk detail.');
  return {id:ref.id,already:false};
}


// ---------- Divalicious Studio: pesanan + file 3MF ----------
// Disimpan di koleksi yang sama dengan D.VA (aturan Firestore sudah terbukti jalan), dibedakan lewat
// field terenkripsi app:'ds'. File 3MF dipecah jadi potongan base64 di dvaOrderImages/<id>_f<n>.
const CHUNK=600000;
const bytesToB64=u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s)};
export async function submitDsOrder(data,fileBytes,fileName,opts={}){
  await ready();
  // docId tetap per item keranjang: kirim ulang tidak membuat pesanan dobel
  const fixed=opts&&opts.docId?String(opts.docId).replace(/[^A-Za-z0-9_-]/g,'').slice(0,80):'';
  const ref=fixed?doc(db,COLLECTION,fixed):doc(collection(db,COLLECTION));
  const denied=e=>/permission|insufficient/i.test(String(e&&(e.code||e.message)||e));
  const d={...data,app:'ds'};
  if(fileBytes&&fileBytes.length){
    const n=Math.ceil(fileBytes.length/CHUNK);
    try{
      for(let i=0;i<n;i++){try{await setDoc(doc(db,IMAGES,ref.id+'_f'+i),{full:bytesToB64(fileBytes.subarray(i*CHUNK,(i+1)*CHUNK))})}catch(e){if(!(fixed&&denied(e)))throw e}}
      d.file={name:fileName||'pesanan.3mf',size:fileBytes.length,chunks:n};
    }catch(e){if(opts&&opts.strictFile)throw new Error('file 3MF gagal diunggah: '+(e&&e.message||e));d.file={name:fileName||'pesanan.3mf',size:fileBytes.length,error:String(e&&e.message||e)}}
  }
  try{await setDoc(ref,{v:1,status:'Pending',createdAt:serverTimestamp(),...await seal(d)})}
  catch(e){if(fixed&&denied(e))return ref.id; /* sudah tersimpan pada percobaan sebelumnya */ throw e}
  await notifyAdmin('ds','Order baru Divalicious','Pesanan '+String(data&&data.product||'baru').replace(/_/g,' ')+' masuk'+rupiah(data&&data.total)+'. Buka admin untuk detail.');
  return ref.id;
}

// Perkecil gambar: full maks ~900 KB (Firestore), thumbnail 180 px.
export async function prepareImage(blob){
  const url=URL.createObjectURL(blob);
  try{
    const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('File bukan gambar yang bisa dibaca'));i.src=url});
    const shrink=(max,q)=>{const k=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',q)};
    let full,q=.85,max=1600;do{full=shrink(max,q);q-=.1;if(q<.5){max=Math.round(max*.75);q=.8}}while(full.length>900000);
    return {thumb:shrink(180,.75),full};
  }finally{URL.revokeObjectURL(url)}
}

// Membuka kunci admin. Melempar error bila password salah.
// Pengguna tambahan disimpan di dvaMeta/users: kunci privat yang sama, dikunci dengan password masing-masing.
const USERS_REF=()=>doc(db,'dvaMeta','users');
const pwKey=async(password,salt,it,usage)=>{const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:it,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,[usage])};
const INVOICE_LS='dvaInvoiceBank';
const INVOICE_REF=()=>doc(db,'dvaMeta','invoice');
const metaKey=async(pkcs8,usage)=>{const tag=enc.encode('dva-invoice-v1:'),k=new Uint8Array(pkcs8),all=new Uint8Array(tag.length+k.length);all.set(tag);all.set(k,tag.length);
  return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',all),'AES-GCM',false,[usage])};
const cleanUser=u=>String(u||'').trim().toLowerCase();
export async function unlock(password,username='admin'){
  let uname=cleanUser(username)||'admin',role='admin',pkcs8=null;
  const tryKey=async locked=>{try{const k=await pwKey(password,unb64(locked.salt),locked.it,'decrypt');return await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(locked.iv)},k,unb64(locked.ct))}catch{return null}};
  let list={};try{await ready();const snap=await getDoc(USERS_REF());list=snap.exists()?(snap.data().list||{}):{}}catch{}
  if(uname!=='admin'&&list[uname]){pkcs8=await tryKey(list[uname]);if(pkcs8)role=list[uname].role||'staf'}
  // Password admin utama selalu bisa masuk sebagai admin, apa pun isi kolom nama pengguna.
  // Bila admin sudah mengganti password (list.admin), password lama di kode tidak berlaku lagi.
  if(!pkcs8){pkcs8=await tryKey(list.admin||LOCKED_KEY);if(pkcs8){uname='admin';role='admin'}}
  if(!pkcs8)throw new Error(cleanUser(username)&&cleanUser(username)!=='admin'?'Nama pengguna atau password salah':'Password salah');
  const priv=await crypto.subtle.importKey('pkcs8',pkcs8,{name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);
  async function loadAll(){
    await ready();
    const snap=await getDocs(collection(db,COLLECTION));
    const out=[];
    for(const d of snap.docs){
      const r=d.data();let data={};
      try{data=await open(r,priv)}catch{data={customer_name:'(data tidak bisa dibuka)'}}
      out.push({...data,id:d.id,replaces:r.replaces||data.replaces||'',status:r.status||'Pending',images:Array.isArray(r.images)?r.images:(r.thumb?[{k:'',thumb:r.thumb}]:[]),created_at:r.createdAt?.toDate?.()||new Date()});
    }
    out.sort((a,b)=>b.created_at-a.created_at);
    return out;
  }
  const numbered=l=>{l.forEach((o,i)=>o.order_number=l.length-i);return l};
  return {
    user:{name:uname,role},
    // Kelola pengguna (hanya admin utama).
    async users(){await ready();const s=await getDoc(USERS_REF());const l=s.exists()?s.data().list||{}:{};return Object.entries(l).filter(([name])=>name!=='admin').map(([name,u])=>({name,role:u.role||'staf',created:u.created||''}))},
    async addUser(name,pw,userRole='staf'){
      if(role!=='admin')throw new Error('Hanya admin yang bisa menambah pengguna');
      const n=cleanUser(name);if(!/^[a-z0-9._-]{3,30}$/.test(n)||n==='admin')throw new Error('Nama pengguna 3–30 huruf/angka, bukan "admin"');
      if(String(pw||'').length<4)throw new Error('Password minimal 4 karakter');
      const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),it=310000;
      const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},await pwKey(pw,salt,it,'encrypt'),pkcs8);
      await ready();const s=await getDoc(USERS_REF());const list=s.exists()?{...(s.data().list||{})}:{};
      list[n]={salt:b64(salt),iv:b64(iv),it,ct:b64(ct),role:userRole,created:new Date().toISOString()};
      await setDoc(USERS_REF(),{list});return n},
    // Ganti password pengguna yang sedang masuk (termasuk admin utama).
    async changePassword(pw){
      if(String(pw||'').length<4)throw new Error('Password minimal 4 karakter');
      const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),it=310000;
      const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},await pwKey(pw,salt,it,'encrypt'),pkcs8);
      await ready();const s=await getDoc(USERS_REF());const list=s.exists()?{...(s.data().list||{})}:{};
      list[uname]={...(list[uname]||{}),salt:b64(salt),iv:b64(iv),it,ct:b64(ct),role,changed:new Date().toISOString()};
      await setDoc(USERS_REF(),{list})},
    async removeUser(name){
      if(role!=='admin')throw new Error('Hanya admin yang bisa menghapus pengguna');
      await ready();const s=await getDoc(USERS_REF());const list=s.exists()?{...(s.data().list||{})}:{};const n=cleanUser(name);if(n==='admin')throw new Error('Admin utama tidak bisa dihapus');delete list[n];await setDoc(USERS_REF(),{list})},
    // Rekening pembayaran untuk invoice (dvaMeta/invoice). Dikunci dengan kunci turunan kunci privat admin,
    // bukan kunci publik di atas: selain admin tidak ada yang bisa membaca maupun membuat isi penggantinya.
    // Mengembalikan null bila belum diisi atau isinya bukan buatan admin.
    // Bila aturan database menolak dokumen ini, salinan terkunci disimpan di perangkat ini saja (lokal:true).
    async invoiceBank(){await ready();let r=null;
      try{const s=await getDoc(INVOICE_REF());if(s.exists())r=s.data()}catch(e){if(!deniedErr(e))throw e}
      if(!r){try{r=JSON.parse(localStorage.getItem(INVOICE_LS))}catch{}}
      if(!r)return null;
      try{return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(r.iv)},await metaKey(pkcs8,'decrypt'),unb64(r.ct))))}catch{return null}},
    async saveInvoiceBank(data){await ready();const iv=crypto.getRandomValues(new Uint8Array(12));
      const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},await metaKey(pkcs8,'encrypt'),enc.encode(JSON.stringify(data)));
      const rec={v:1,iv:b64(iv),ct:b64(ct)};
      try{await setDoc(INVOICE_REF(),rec);return {lokal:false}}
      catch(e){if(!deniedErr(e))throw e;localStorage.setItem(INVOICE_LS,JSON.stringify(rec));return {lokal:true}}},
    async list(){return numbered((await loadAll()).filter(o=>o.app!=='ds'))},
    async dsList(){return numbered((await loadAll()).filter(o=>o.app==='ds'))},
    // Menyusun ulang file 3MF dari potongan-potongannya.
    async dsFile(id,file){
      await ready();const parts=[];
      for(let i=0;i<file.chunks;i++){const s=await getDoc(doc(db,IMAGES,(file.key||id)+'_f'+i));if(!s.exists())throw new Error('Potongan file '+(i+1)+' hilang');parts.push(unb64(s.data().full))}
      return new Blob(parts,{type:'application/vnd.ms-package.3dmanufacturing-3dmodel+zip'});
    },
    // Riwayat Unduh Pending: daftar di dvaMeta/dlHistory, file 3MF dipotong di dvaOrderImages (dlh_<id>_f<i>).
    async dlHistList(){await ready();const s=await getDoc(doc(db,'dvaMeta','dlHistory'));return s.exists()?(s.data().list||[]):[]},
    async dlHistAdd(entry,bytes,max=60){
      await ready();const id=Date.now().toString(36)+Math.random().toString(36).slice(2,6),key='dlh_'+id,chunks=Math.ceil(bytes.length/CHUNK);
      for(let i=0;i<chunks;i++)await setDoc(doc(db,IMAGES,key+'_f'+i),{full:bytesToB64(bytes.subarray(i*CHUNK,(i+1)*CHUNK))});
      const ref=doc(db,'dvaMeta','dlHistory'),s=await getDoc(ref);let list=s.exists()?(s.data().list||[]):[];
      const e={...entry,id,file:{name:entry.name||'pending.3mf',size:bytes.length,chunks,key}};
      list=[e,...list];const old=list.slice(max);list=list.slice(0,max);await setDoc(ref,{list});
      for(const d of old)for(let i=0;i<(d.file?.chunks||0);i++){try{await deleteDoc(doc(db,IMAGES,d.file.key+'_f'+i))}catch{}}
      return e;
    },
    async dlHistFile(e){return this.dsFile(e.id,e.file)},
    // Ganti file sebuah riwayat (mis. diperbarui ke model terbaru); potongan lama dihapus.
    async dlHistReplace(id,bytes,extra={}){
      await ready();const ref=doc(db,'dvaMeta','dlHistory'),s=await getDoc(ref);const list=s.exists()?(s.data().list||[]):[];const e=list.find(x=>x.id===id);if(!e)throw new Error('Riwayat tidak ditemukan');
      const key='dlh_'+id+'_'+Date.now().toString(36),chunks=Math.ceil(bytes.length/CHUNK);
      for(let i=0;i<chunks;i++)await setDoc(doc(db,IMAGES,key+'_f'+i),{full:bytesToB64(bytes.subarray(i*CHUNK,(i+1)*CHUNK))});
      const old=e.file;Object.assign(e,extra,{file:{...old,size:bytes.length,chunks,key}});await setDoc(ref,{list});
      for(let i=0;i<(old?.chunks||0);i++){try{await deleteDoc(doc(db,IMAGES,old.key+'_f'+i))}catch{}}
      return list;
    },
    async dlHistRemove(id){
      await ready();const ref=doc(db,'dvaMeta','dlHistory'),s=await getDoc(ref);const list=s.exists()?(s.data().list||[]):[];const e=list.find(x=>x.id===id);
      await setDoc(ref,{list:list.filter(x=>x.id!==id)});
      for(let i=0;i<(e?.file?.chunks||0);i++){try{await deleteDoc(doc(db,IMAGES,e.file.key+'_f'+i))}catch{}}
      return list.filter(x=>x.id!==id);
    },
    async dsReplaceFile(id,data,oldFile,fileBytes,fileName){
      await ready();
      if(!fileBytes?.length)throw new Error('File kosong');
      const chunks=Math.ceil(fileBytes.length/CHUNK);
      const storageKey=id+'_'+newKey();
      const written=[];
      try{
        for(let i=0;i<chunks;i++){
          const path=storageKey+'_f'+i;
          await setDoc(doc(db,IMAGES,path),{full:bytesToB64(fileBytes.subarray(i*CHUNK,(i+1)*CHUNK))});
          written.push(path);
        }
        const next={...data,file:{name:fileName||'pesanan.3mf',size:fileBytes.length,chunks,key:storageKey}};
        await updateDoc(doc(db,COLLECTION,id),{...await seal(next)});
        for(let i=0;i<(oldFile?.chunks||0);i++){try{await deleteDoc(doc(db,IMAGES,(oldFile.key||id)+'_f'+i))}catch{}}
        return next.file;
      }catch(e){
        for(const path of written){try{await deleteDoc(doc(db,IMAGES,path))}catch{}}
        throw e;
      }
    },
    async dsDeleteFile(id,data,file){
      await ready();
      const next={...data};delete next.file;
      await updateDoc(doc(db,COLLECTION,id),{...await seal(next)});
      for(let i=0;i<(file?.chunks||0);i++){try{await deleteDoc(doc(db,IMAGES,(file.key||id)+'_f'+i))}catch{}}
      return next;
    },
    async dsRemove(id,file){await ready();await deleteDoc(doc(db,COLLECTION,id));for(let i=0;i<(file?.chunks||0);i++){try{await deleteDoc(doc(db,IMAGES,(file.key||id)+'_f'+i))}catch{}}},
    async updateOrder(id,status,createdAt,data){
      await ready();
      const patch={status,...await seal(data)};
      if(createdAt instanceof Date && !Number.isNaN(createdAt.getTime()))patch.createdAt=Timestamp.fromDate(createdAt);
      await updateDoc(doc(db,COLLECTION,id),patch);
    },
    async setStatus(id,status){await ready();await updateDoc(doc(db,COLLECTION,id),{status})},
    async save(id,status,data){await ready();await updateDoc(doc(db,COLLECTION,id),{status,...await seal(data)})},
    // Impor banyak pesanan sekaligus. id tetap (mis. sheet-12) supaya impor ulang tidak membuat duplikat.
    async importMany(list,onProgress){
      await ready();
      let done=0;
      for(let i=0;i<list.length;i+=200){
        const batch=writeBatch(db);
        for(const it of list.slice(i,i+200)){
          batch.set(doc(db,COLLECTION,it.id),{v:1,status:it.status,source:it.source||'import',createdAt:Timestamp.fromDate(it.created_at),...await seal(it.data)});
        }
        await batch.commit();done=Math.min(list.length,i+200);onProgress&&onProgress(done,list.length);
      }
    },
    // Gambar desain: thumbnail kecil di dokumen pesanan, gambar penuh di koleksi terpisah.
    // Kotak masuk: pesanan terenkripsi di admin/inbox.json dimasukkan sekali saja (dicatat di dvaMeta/inbox).
    async syncInbox(items){await ready();if(!items?.length)return 0;const metaRef=doc(db,'dvaMeta','inbox');const ms=await getDoc(metaRef);const done=new Set(ms.exists()?ms.data().done||[]:[]);const todo=items.filter(it=>it.id&&!done.has(it.id));
      for(const it of todo){await setDoc(doc(db,COLLECTION,it.id),{v:1,status:it.status||'Pending',source:'inbox',createdAt:Timestamp.fromDate(new Date(it.createdAt)),ek:it.ek,iv:it.iv,ct:it.ct});done.add(it.id)}
      if(todo.length)await setDoc(metaRef,{done:[...done]});return todo.length},
    // Tambah pesanan manual dari admin (tanggal bisa diatur).
    async create(status,createdAt,data){await ready();const ref=await addDoc(collection(db,COLLECTION),{v:1,status,source:'admin',createdAt:Timestamp.fromDate(createdAt),...await seal(data)});return ref.id},
    // current = daftar gambar pesanan saat ini (dari list()); mengembalikan daftar baru.
    async addImage(id,current,thumb,full){await ready();const k=newKey();await setDoc(doc(db,IMAGES,imgDocId(id,k)),{full});const next=[...current,{k,thumb}];await updateDoc(doc(db,COLLECTION,id),{images:next,thumb:deleteField()});return next},
    async getImage(id,k){await ready();const s=await getDoc(doc(db,IMAGES,imgDocId(id,k)));return s.exists()?s.data().full:null},
    // Memakai gambar yang sudah tersimpan di pesanan lain tanpa menyimpan ulang file-nya.
    // src = {id, k} menunjuk dokumen gambar asli.
    async linkImage(id,current,thumb,src){await ready();const k=newKey();const next=[...current,{k,thumb,src:{id:src.id,k:src.k||''}}];await updateDoc(doc(db,COLLECTION,id),{images:next,thumb:deleteField()});return next},
    // keep=true: file gambar masih dipakai pesanan lain, jadi hanya tautannya yang dilepas.
    async removeImage(id,current,k,keep=false){await ready();const im=current.find(x=>x.k===k);const next=current.filter(x=>x.k!==k);await updateDoc(doc(db,COLLECTION,id),{images:next,thumb:deleteField()});if(!keep&&!im?.src){try{await deleteDoc(doc(db,IMAGES,imgDocId(id,k)))}catch{}}return next},
    // keepKeys: kunci gambar (k) milik pesanan ini yang masih dipakai pesanan lain.
    async remove(id,current=[],keepKeys=[]){await ready();await deleteDoc(doc(db,COLLECTION,id));for(const im of current){if(im.src||keepKeys.includes(im.k))continue;try{await deleteDoc(doc(db,IMAGES,imgDocId(id,im.k)))}catch{}}}
  };
}
