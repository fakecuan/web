/* Google Drive tiruan di Node (tidak pernah menyentuh Drive asli) */
module.exports=()=>{const F={},log=[];let n=0;const D={F,log,net:true,deny:{},failUp:false,
 add:(id,name,parent,size,mod,x)=>{F[id]={id,name,mimeType:'application/octet-stream',size:String(size||1e7),modifiedTime:mod||'2026-12-20T03:10:00Z',createdTime:'2026-12-01T00:00:00Z',parents:[parent],trashed:false,...x}},
 clear:()=>{const l=log.slice();log.length=0;return l},
 handle:rq=>{const u=new URL(rq.url()),m=rq.method(),H={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','access-control-expose-headers':'*'};
  const js=(c,o,h)=>rq.respond({status:c,headers:{...H,...h},contentType:'application/json',body:JSON.stringify(o)});
  if(m==='OPTIONS')return rq.respond({status:204,headers:H,body:''});if(!D.net){log.push(['putus',m,u.pathname]);return rq.abort('internetdisconnected')}
  if(u.pathname.startsWith('/upload/')&&u.searchParams.get('uploadType')){const id=u.pathname.split('/')[5];let meta={};try{meta=JSON.parse(rq.postData()||'{}')}catch(e){}log.push(['up',m,id||'',meta.name||'',(meta.parents||[])[0]||'']);if(D.failUp)return js(403,{error:{message:'penuh'}});
    const k='u'+(++n);D[k]={id:id||'BARU'+n,meta};return js(200,{},{Location:'https://www.googleapis.com/put/'+k})}
  if(u.pathname.startsWith('/put/')){const x=D[u.pathname.slice(5)],sz=+(rq.headers()['content-length']||0)||12345678;if(F[x.id]){F[x.id].modifiedTime=new Date().toISOString();F[x.id].size=String(sz)}else D.add(x.id,x.meta.name,(x.meta.parents||['root'])[0],sz,new Date().toISOString());return js(200,{id:x.id,name:F[x.id].name,parents:F[x.id].parents})}
  const q=u.searchParams.get('q');if(u.pathname==='/drive/v3/files'){log.push(['cari',q]);let a=Object.values(F).filter(f=>!f.trashed);let r;if(r=/'([^']+)' in parents/.exec(q))a=a.filter(f=>f.parents[0]===r[1]);if(r=/name='((?:[^'\\]|\\.)*)'/.exec(q))a=a.filter(f=>f.name===r[1].replace(/\\(.)/g,'$1'));if(r=/name contains '((?:[^'\\]|\\.)*)'/.exec(q))a=a.filter(f=>f.name.toLowerCase().includes(r[1].replace(/\\(.)/g,'$1').toLowerCase()));return js(200,{files:a})}
  const id=u.pathname.split('/')[4],f=F[id];if(!f)return js(404,{error:{message:'File not found'}});
  if(m==='PATCH'){const b=JSON.parse(rq.postData());log.push(['patch',id,b]);if(D.deny[id])return js(403,{error:{message:'The user does not have sufficient permissions'}});Object.assign(f,b);return js(200,{id,trashed:f.trashed})}
  if(m==='DELETE'){log.push(['HAPUSPERMANEN',id]);return js(500,{})}log.push(['meta',id]);return js(200,f)}};
 D.add('FOL','Pesanan Desember','root',0,0,{mimeType:'application/vnd.google-apps.folder'});D.add('FOL2','Arsip','root',0,0,{mimeType:'application/vnd.google-apps.folder'});return D};
