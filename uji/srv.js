// server tiruan: rel/version.json + rel/DivaSkate.apk (rilis), dan /isi/index.html = rel/isi.html dengan ETag, If-None-Match, Range seperti GitHub Pages
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),R=process.argv[2];const sl=m=>new Promise(r=>setTimeout(r,m));
const log=t=>{try{fs.appendFileSync(R+'/log.txt',t+'\n')}catch(e){}};
http.createServer(async(q,r)=>{const u=q.url.split('?')[0];
 if(u.startsWith('/isi/')){let d;try{d=fs.readFileSync(R+'/isi.html')}catch(e){log('isi 404');r.writeHead(404);r.end('nf');return}
  const e='"'+crypto.createHash('sha1').update(d).digest('hex').slice(0,16)+'"',inm=(q.headers['if-none-match']||'').split(',').map(x=>x.trim().replace(/^W\//,'')),m=/bytes=-(\d+)/.exec(q.headers.range||'');
  if(inm.includes(e)){log('isi 304');r.writeHead(304,{etag:e});r.end();return}
  if(m){const n=Math.min(d.length,+m[1]);log('isi 206 '+n);r.writeHead(206,{etag:e,'content-length':n,'content-range':`bytes ${d.length-n}-${d.length-1}/${d.length}`});r.end(d.subarray(d.length-n));return}
  log('isi 200');r.writeHead(200,{etag:e,'content-length':d.length,'content-type':'text/html; charset=utf-8'});r.end(d);return}
 const f=path.join(R,path.basename(u));
 if(/version/.test(f))for(let i=0;i<600&&fs.existsSync(R+'/tahan');i++)await sl(250);
 let d;try{d=fs.readFileSync(f)}catch(e){log(path.basename(f)+' 404');r.writeHead(404);r.end('nf');return}
 log(path.basename(f)+' 200');r.writeHead(200,{'content-length':d.length});for(let i=0;i<d.length;i+=65536){r.write(d.subarray(i,i+65536));if(/apk$/.test(f))await sl(60)}r.end()}).listen(8765);
