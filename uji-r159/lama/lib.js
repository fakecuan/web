const pp=require('puppeteer-core');const CH=process.env.CHROME||'/usr/bin/google-chrome';
const ARGS=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
exports.start=dir=>pp.launch({executablePath:CH,args:ARGS,headless:true,protocolTimeout:240000,...(dir?{userDataDir:dir}:{})});exports.launch=()=>exports.start();
exports.page=async function(b,{w=1366,h=768,mobile=false,drive=null}={}){const pg=await b.newPage();await pg.setViewport({width:w,height:h,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
 if(mobile)await pg.setUserAgent('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36');
 await pg.setRequestInterception(true);pg.on('request',rq=>{const u=rq.url();if(/^(http:\/\/127\.0\.0\.1:8765|blob:|data:)/.test(u)||/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/.test(u))return rq.continue();if(drive&&/googleapis\.com/.test(u))return drive.handle(rq);rq.abort()});
 pg.__errs=[];pg.on('pageerror',e=>pg.__errs.push('pageerror '+e.message));pg.on('console',m=>{if(m.type()=='error')pg.__errs.push('console '+m.text())});return pg};
