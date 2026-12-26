const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=process.argv[2]||'/home/claude/web';
const MT={'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.css':'text/css','.webp':'image/webp','.pdf':'application/pdf'};
http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0].split('#')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(ROOT,p);
 fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);r.end('nf');return}r.writeHead(200,{'content-type':MT[path.extname(f)]||'application/octet-stream'});r.end(d)})}).listen(8765,()=>console.log('up'));
