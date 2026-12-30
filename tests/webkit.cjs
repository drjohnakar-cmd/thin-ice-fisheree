// The app's page in WebKit, the engine family of the iPhone, for what Chromium does not show: the lake map's row and the first title. Needs WebKitGTK:
// apt-get install gir1.2-webkit2-4.1 python3-gi xvfb. No safe areas and no phone here. No server, solo only.
const {execSync,execFile}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path');
const A=path.join(__dirname,'../app'),PY=process.env.PYTHON||'/usr/bin/python3';let fail=0;const ok=(n,c,x='')=>{if(!c)fail++;console.log(c?'PASS':'FAIL',n,c?'':JSON.stringify(x).slice(0,600))};
execSync('node tools/build-www.mjs',{cwd:A,env:{...process.env,THIN_ICE_SERVER:'',THIN_ICE_STORE:'',THIN_ICE_CONTACT:''}});
// the page arrives in two pieces, as on a phone, so that it can be drawn before its script has run
http.createServer(async(q,r)=>{const f=A+'/www'+(q.url==='/'?'/index.html':q.url);if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',f.endsWith('.css')?'text/css':f.endsWith('html')?'text/html':'font/ttf');const t=fs.readFileSync(f);if(!f.endsWith('html'))return r.end(t);const k=t.lastIndexOf('<script>');r.write(t.subarray(0,k));await new Promise(s=>setTimeout(s,250));r.end(t.subarray(k))}).listen(5303);
const JS='/tmp/thin-ice-webkit.js';fs.writeFileSync(JS,`const W=ms=>new Promise(r=>setTimeout(r,ms)),seen=__v.slice();bnew.click();await W(300);bgo.click();await W(600);toggleMap();await W(500);const q=k=>{const r=document.getElementById(k).getBoundingClientRect();return{l:r.left,t:r.top,r:r.right,b:r.bottom}};return JSON.stringify({w:innerWidth,h:innerHeight,map:q('mapc'),says:q('says'),shut:q('bmc'),title:seen})`);
const run=(w,h)=>new Promise((y,n)=>execFile('xvfb-run',['-a','-s','-screen 0 1400x1100x24',PY,__dirname+'/webkit/page.py','http://localhost:5303/',w,h,JS],{timeout:60000,env:{...process.env,WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS:'1',NO_PROXY:'localhost',no_proxy:'localhost'}},(e,o,x)=>{const l=o.split('\n').find(l=>l.startsWith('{'));l?y(JSON.parse(l)):n(Error('no answer from WebKit: '+(x||e)))}));
(async()=>{for(const[w,h]of[[402,874],[874,402],[375,667],[667,375]]){const o=await run(w,h),T=`${w}x${h}: `;
 ok(T+'the size asked for',o.w===w&&o.h===h,o);
 ok(T+'the map lies between Close map and the line of help, on neither',o.map.t>=o.shut.b&&o.map.b<=o.says.t&&o.map.b-o.map.t>100&&o.says.b<=h,o);
 const v=o.title.filter(l=>l.startsWith('visible')),i=o.title.findIndex(l=>l.startsWith('visible')),before=o.title[i-1];
 ok(T+'one visible title only, with the mark, and it was in place before it was shown',v.length===1&&/ 80 25$/.test(v[0])&&!!before&&before.replace('hidden','visible')===v[0],o.title)}
console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0)})().catch(e=>{console.log('CRASH',e.message.slice(0,500));process.exit(1)});
