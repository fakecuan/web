/* Drive tiruan (resumable upload). Kontrol: /ctl?rate=KBps&drop=byte&e503=n&lose=1&fail=401|quota ; hasil: /log */
const http=require('http'),crypto=require('crypto');const S={},log=[];let C={rate:0,drop:0,e503:0,lose:0,fail:''},seq=0;const PORT=+process.argv[2]||8801;const FILES={};if(process.argv[3])FILES.X=require('fs').readFileSync(process.argv[3]);if(process.argv[4])FILES.BESAR=crypto.randomBytes(+process.argv[4]);
http.createServer((q,r)=>{const u=new URL(q.url,'http://x');r.setHeader('Access-Control-Allow-Origin','*');r.setHeader('Access-Control-Allow-Headers','*');r.setHeader('Access-Control-Allow-Methods','*');r.setHeader('Access-Control-Expose-Headers','*');
 if(q.method==='OPTIONS'){r.end();return}
 if(u.pathname==='/ctl'){C={rate:0,drop:0,e503:0,lose:0,fail:'',...Object.fromEntries([...u.searchParams].map(([k,v])=>[k,k==='fail'?v:+v]))};r.end('ok');return}
 if(u.pathname==='/sha'){r.end(crypto.createHash('sha256').update(FILES[u.searchParams.get('id')]||FILES.X).digest('hex'));return}
 if(u.pathname==='/log'){r.setHeader('content-type','application/json');r.end(JSON.stringify(log));if(u.searchParams.get('clear'))log.length=0;return}
 if(/^\/drive\/v3\/files\/[\w-]+$/.test(u.pathname)&&u.searchParams.get('alt')==='media'){const id=u.pathname.split('/')[4],b=FILES[id]||FILES.X,rg=/bytes=(\d+)-/.exec(q.headers.range||'');
   const part=/bytes=(\d+)-(\d+)/.exec(q.headers.range||'');if(part&&b){const x=b.subarray(+part[1],+part[2]+1);r.writeHead(206,{'content-length':x.length});r.end(x);return}
   log.push({ev:'get',id,range:q.headers.range||'',auth:q.headers.authorization,t:Date.now()});
   const js=(c,o)=>{r.writeHead(c,{'content-type':'application/json'});r.end(JSON.stringify(o))};
   if(C.fail==='401'){C.fail='';return js(401,{error:{code:401,message:'Invalid Credentials',errors:[{reason:'authError'}]}})}
   if(C.fail==='404')return js(404,{error:{code:404,message:'File not found',errors:[{reason:'notFound'}]}});
   if(C.e503>0){C.e503--;return js(503,{})}
   if(!b)return js(404,{});let at=rg?+rg[1]:0,from=at;if(at>=b.length){r.writeHead(416);r.end();return}
   r.writeHead(rg?206:200,{'content-type':'application/octet-stream','content-length':b.length-at,...(rg?{'content-range':'bytes '+at+'-'+(b.length-1)+'/'+b.length}:{})});
   const rate=C.rate;(function step(){if(r.destroyed)return;const n=rate?Math.max(1024,rate*1024*0.05|0):262144,x=b.subarray(at,at+n);at+=x.length;
     if(C.drop&&at-from>=C.drop){C.drop=0;if(C.lalu404)C.fail='404';log.push({ev:'dlputus',at});r.write(x,()=>r.destroy());return}
     if(at>=b.length){r.end(x);log.push({ev:'dlselesai',id,from,t:Date.now()});return}r.write(x);setTimeout(step,rate?50:0)})();return}
 if(u.pathname.startsWith('/drive/v3/files')){r.setHeader('content-type','application/json');r.end(JSON.stringify({files:/name( |%20|\+)?=|name%3D/.test(q.url)?[]:[{id:'UJIBUDI',name:'UJI BUDI.zprj',mimeType:'application/octet-stream',size:String((FILES.X||'').length),modifiedTime:'2026-12-20T00:00:00Z',parents:['root']}]}));return}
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
