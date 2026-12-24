// Server uji: halaman asli + orders-db.js asli dengan kunci uji, Firebase tiruan. Tidak pernah menyentuh Firestore sungguhan.
const http=require('http'),fs=require('fs'),path=require('path'),{webcrypto:wc}=require('crypto');
const ROOT=process.argv[2],PW='uji';const db={};let deny=false;
const b64=b=>Buffer.from(b).toString('base64'),enc=new TextEncoder();
const MT={'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json'};
const APP='export const initializeApp=()=>({});',AUTH='export const getAuth=()=>({});export const signInAnonymously=async()=>({});';
const FS=`const api=async(m,b)=>{const r=await fetch('/__db',{method:'POST',body:JSON.stringify({m,...b})});const j=await r.json();if(j.err){const e=new Error(j.err);e.code=j.err;throw e}return j.r};
export class Timestamp{constructor(t){this.t=t}static fromDate(d){return new Timestamp(d.getTime())}toDate(){return new Date(this.t)}toJSON(){return{__ts:this.t}}}
const rv=o=>{const x={};for(const k in o)x[k]=o[k]&&o[k].__ts?new Timestamp(o[k].__ts):o[k];return x};
export const getFirestore=()=>({});export const collection=(d,c)=>({c});let n=0;
export const doc=(a,c,i)=>c===undefined?{c:a.c,id:'baru'+Date.now()+(n++)}:{c,id:i};
export const deleteField=()=>({__del:1});export const serverTimestamp=()=>new Timestamp(Date.now());
const snap=(id,d)=>({id,exists:()=>!!d,data:()=>rv(d)});
export const getDoc=async r=>snap(r.id,await api('get',r));export const getDocs=async q=>({docs:(await api('all',q)).map(([i,d])=>snap(i,d))});
export const setDoc=(r,d)=>api('set',{...r,d});export const updateDoc=(r,d)=>api('upd',{...r,d});export const deleteDoc=r=>api('del',r);
export const addDoc=async(q,d)=>{const r=doc(q);await setDoc(r,d);return r};
export const writeBatch=()=>{const l=[];return{set:(r,d)=>l.push([r,d]),commit:async()=>{for(const[r,d]of l)await setDoc(r,d)}}};`;
(async()=>{
 const kp=await wc.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
 const spki=await wc.subtle.exportKey('spki',kp.publicKey),pk8=await wc.subtle.exportKey('pkcs8',kp.privateKey);
 const salt=wc.getRandomValues(new Uint8Array(16)),iv=wc.getRandomValues(new Uint8Array(12));
 const base=await wc.subtle.importKey('raw',enc.encode(PW),'PBKDF2',false,['deriveKey']);
 const k=await wc.subtle.deriveKey({name:'PBKDF2',salt,iterations:1000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt']);
 const locked={salt:b64(salt),iv:b64(iv),it:1000,ct:b64(await wc.subtle.encrypt({name:'AES-GCM',iv},k,pk8))};
 const src=fs.readFileSync(path.join(ROOT,'form/orders-db.js'),'utf8').replace(/const PUBLIC_KEY='[^']+'/,"const PUBLIC_KEY='"+b64(spki)+"'").replace(/const LOCKED_KEY=\{[^}]+\}/,'const LOCKED_KEY='+JSON.stringify(locked)).replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-(\w+)\.js/g,'/__fb/$1.js');
 const seal=async d=>{const a=await wc.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']),v=wc.getRandomValues(new Uint8Array(12));return{ct:b64(await wc.subtle.encrypt({name:'AES-GCM',iv:v},a,enc.encode(JSON.stringify(d)))),iv:b64(v),ek:b64(await wc.subtle.encrypt({name:'RSA-OAEP'},kp.publicKey,await wc.subtle.exportKey('raw',a)))}};
 const unseal=async r=>{const a=await wc.subtle.importKey('raw',await wc.subtle.decrypt({name:'RSA-OAEP'},kp.privateKey,Buffer.from(r.ek,'base64')),'AES-GCM',false,['decrypt']);return JSON.parse(new TextDecoder().decode(await wc.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(r.iv,'base64')},a,Buffer.from(r.ct,'base64'))))};
 const O=[
  ['p1','Pending',{customer_name:'Contoh Satu',customer_phone:'0812 0000 0001',size_details:'1. 8S lengan pendek',shipping_address:'Jl. Contoh No. 1, Kota Contoh'}],
  ['p2','Pending',{customer_name:'Contoh Dua',customer_phone:'+62 812-0000-0002',size_details:'1. Budi – 2S (lengan pendek)\n2. Siti – XS (lengan panjang) 2 pcs\n3. Rani – M rok\n4. Tono – 2S (lengan pendek)',shipping_address:'Jl. Contoh 2'}],
  ['p3','Selesai',{customer_name:'Contoh Tiga',customer_phone:'081200000003',size_details:'S lengan pendek 2 pcs',total_amount:560000,admin_note:'catatan lama'}],
  ['p4','Selesai',{customer_name:'Contoh Empat',customer_phone:'081200000004',size_details:'S lengan pendek\nM lengan panjang',total_amount:600000}],
  ['p5','Pending',{customer_name:'Contoh Lima',customer_phone:'081200000005',size_details:'S lengan pendek',dp:100000}],
  ['p6','Pending',{customer_name:'Contoh Lima',customer_phone:'081200000005',size_details:'M lengan pendek',replaces:'p5'}],
  ['p7','Pending',{customer_name:'Contoh Tujuh',customer_phone:'DM Instagram',size_details:''}],
  ['p8','Selesai',{customer_name:'Contoh Delapan',customer_phone:'081200000008',size_details:'L lengan panjang'}],
  ['p9','Pending',{customer_name:'Contoh LS',customer_phone:'081200000009',size_details:'1. 8S LS'}],
  ['p10','Pending',{customer_name:'Contoh LS Khusus',customer_phone:'081200000010',size_details:'7S LS',prices:{pendek:310000}}]];
 const seed=async()=>{for(const c in db)delete db[c];db.dvaOrders={};let t=Date.now()-9e8;for(const[id,status,d]of O)db.dvaOrders[id]={v:1,status,createdAt:{__ts:t+=6e7},...(d.replaces?{replaces:d.replaces}:{}),...await seal(d)}};await seed();
 http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);const js=(t,b)=>{r.writeHead(200,{'content-type':t});r.end(b)};
  if(p.startsWith('/__')){let b='';q.on('data',x=>b+=x);q.on('end',async()=>{
   if(p==='/__fb/app.js')return js(MT['.js'],APP);if(p==='/__fb/auth.js')return js(MT['.js'],AUTH);if(p==='/__fb/firestore.js')return js(MT['.js'],FS);
   if(p==='/__seed'){deny=false;await seed();return js(MT['.json'],'1')}if(p==='/__deny'){deny=true;return js(MT['.json'],'1')}
   if(p==='/__raw')return js(MT['.json'],JSON.stringify(db));
   if(p==='/__open'){const o={};for(const i in db.dvaOrders)o[i]={...await unseal(db.dvaOrders[i]),_status:db.dvaOrders[i].status};return js(MT['.json'],JSON.stringify(o))}
   const{m,c,id,d}=JSON.parse(b);const C=db[c]=db[c]||{};if(deny&&c==='dvaMeta'&&id==='invoice')return js(MT['.json'],'{"err":"permission-denied"}');let R=null;
   if(m==='get')R=C[id]||null;if(m==='all')R=Object.entries(C);if(m==='set')C[id]=d;if(m==='upd'){C[id]={...C[id],...d};for(const k in C[id])if(C[id][k]&&C[id][k].__del)delete C[id][k]}if(m==='del')delete C[id];
   js(MT['.json'],JSON.stringify({r:R}))});return}
  if(p==='/form/orders-db.js')return js(MT['.js'],src);if(p==='/admin/inbox.json')return js(MT['.json'],'[]');
  if(p.endsWith('/'))p+='index.html';const f=path.join(ROOT,path.normalize(p));fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end('nf')}js(MT[path.extname(f)]||'application/octet-stream',d)})}).listen(8765,()=>console.log('up'));
})();
