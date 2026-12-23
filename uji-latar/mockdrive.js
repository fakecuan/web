/* Drive tiruan (resumable upload). Kontrol: /ctl?rate=KBps&drop=byte&e503=n&lose=1&fail=401|quota ; hasil: /log */
const http=require('http'),crypto=require('crypto');const S={},log=[];let C={rate:0,drop:0,e503:0,lose:0,fail:''},seq=0;const PORT=+process.argv[2]||8801;
http.createServer((q,r)=>{const u=new URL(q.url,'http://x');r.setHeader('Access-Control-Allow-Origin','*');r.setHeader('Access-Control-Allow-Headers','*');r.setHeader('Access-Control-Allow-Methods','*');r.setHeader('Access-Control-Expose-Headers','*');
 if(q.method==='OPTIONS'){r.end();return}
 if(u.pathname==='/ctl'){C={rate:0,drop:0,e503:0,lose:0,fail:'',...Object.fromEntries([...u.searchParams].map(([k,v])=>[k,k==='fail'?v:+v]))};r.end('ok');return}
 if(u.pathname==='/log'){r.setHeader('content-type','application/json');r.end(JSON.stringify(log));if(u.searchParams.get('clear'))log.length=0;return}
 if(u.pathname.startsWith('/drive/v3/files')){r.setHeader('content-type','application/json');r.end('{"files":[]}');return}
 if(u.pathname.startsWith('/upload/drive/v3/files')){const b=[];q.on('data',d=>b.push(d)).on('end',()=>{const m=q.headers['x-http-method-override']||q.method;
   log.push({ev:'session',m,path:u.pathname,auth:q.headers.authorization,len:+q.headers['x-upload-content-length'],meta:Buffer.concat(b).toString().slice(0,200),t:Date.now()});
   if(C.fail==='401'){C.fail='';r.writeHead(401,{'content-type':'application/json'});r.end('{"error":{"code":401,"message":"Invalid Credentials","errors":[{"reason":"authError"}]}}');return}
   if(C.fail==='quota'){r.writeHead(403,{'content-type':'application/json'});r.end('{"error":{"code":403,"message":"quota","errors":[{"reason":"storageQuotaExceeded"}]}}');return}
   const id='s'+(++seq);S[id]={len:+q.headers['x-upload-content-length'],buf:Buffer.alloc(0),name:(()=>{try{return JSON.parse(Buffer.concat(b)).name}catch(e){}})(),fid:u.pathname.split('/')[5]||'new'+seq};r.writeHead(200,{Location:'http://'+q.headers.host+'/up/'+id});r.end()});return}
 const m=/^\/up\/(\w+)/.exec(u.pathname);if(m){const s=S[m[1]];if(!s||C.lose){C.lose=0;if(s)delete S[m[1]];log.push({ev:'404'});q.resume();r.writeHead(404);r.end();return}
   const cr=q.headers['content-range']||'';if(/\*\//.test(cr)){q.resume();log.push({ev:'query',have:s.buf.length,t:Date.now()});if(s.done){r.writeHead(200);r.end(s.done);return}r.writeHead(308,s.buf.length?{Range:'bytes=0-'+(s.buf.length-1)}:{});r.end();return}
   const off=cr?+/bytes (\d+)-/.exec(cr)[1]:0;log.push({ev:'put',off,t:Date.now()});if(off!==s.buf.length){r.writeHead(400);r.end();return}
   if(C.e503>0){C.e503--;q.resume();r.writeHead(503);r.end();return}
   const parts=[s.buf];let got=0;const save=()=>{let x=Buffer.concat(parts);return x};
   q.on('data',d=>{parts.push(d);got+=d.length;if(C.drop&&got>=C.drop){C.drop=0;const x=save();s.buf=x.subarray(0,Math.floor(x.length/262144)*262144);log.push({ev:'drop',have:s.buf.length});q.socket.destroy();return}
     if(C.rate){q.pause();setTimeout(()=>q.resume(),d.length/1024/C.rate*1000)}});
   q.on('close',()=>{if(!q.complete&&s.buf.length===off){const x=save();s.buf=x.subarray(0,Math.floor(x.length/262144)*262144);log.push({ev:'cut',have:s.buf.length})}});
   q.on('end',()=>{const x=save();s.buf=x;const sha=crypto.createHash('sha256').update(x).digest('hex');s.done=JSON.stringify({id:s.fid,name:s.name||'lama',parents:['root']});log.push({ev:'done',id:s.fid,size:x.length,want:s.len,sha,t:Date.now()});r.writeHead(200,{'content-type':'application/json'});r.end(s.done)});return}
 r.writeHead(404);r.end()}).listen(PORT,()=>console.log('mock drive',PORT));
