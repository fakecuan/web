// server rilis tiruan: rel/version.json dan rel/DivaSkate.apk; berkas rel/tahan menahan version.json, APK dikirim pelan
const http=require('http'),fs=require('fs'),path=require('path'),R=process.argv[2];const sl=m=>new Promise(r=>setTimeout(r,m));
http.createServer(async(q,r)=>{const f=path.join(R,path.basename(q.url.split('?')[0]));
 if(/version/.test(f))for(let i=0;i<600&&fs.existsSync(R+'/tahan');i++)await sl(250);
 let d;try{d=fs.readFileSync(f)}catch(e){r.writeHead(404);r.end('nf');return}
 r.writeHead(200,{'content-length':d.length});for(let i=0;i<d.length;i+=65536){r.write(d.subarray(i,i+65536));if(/apk$/.test(f))await sl(60)}r.end()}).listen(8765);
