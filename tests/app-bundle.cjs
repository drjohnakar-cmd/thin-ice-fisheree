// The page as bundled for the iPhone app, in Chromium with notch-sized safe areas: starts and plays solo with the network blocked, then online
// against a local test server from another origin. Pictures go to app/check. Setup as in version-gate.cjs, plus: cd app && npm ci
const {chromium}=require(process.env.PLAYWRIGHT||'playwright'),{spawn,execSync}=require('child_process'),fs=require('fs'),http=require('http'),path=require('path');
const R=path.join(__dirname,'..'),A=R+'/app',O=A+'/check/',W=ms=>new Promise(r=>setTimeout(r,ms));let fail=0;const ok=(n,c,x='')=>{if(!c)fail++;console.log(c?'PASS':'FAIL',n,x)};
const make=s=>execSync('node tools/build-www.mjs',{cwd:A,env:{...process.env,THIN_ICE_SERVER:s}});
const mime={'.html':'text/html','.css':'text/css','.ttf':'font/ttf','.woff2':'font/woff2'};
http.createServer((q,r)=>{const f=A+'/www'+(q.url==='/'?'/index.html':q.url);if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',mime[path.extname(f)]||'text/plain');r.end(fs.readFileSync(f))}).listen(5300);
(async()=>{fs.mkdirSync(O,{recursive:true});const b=await chromium.launch(),E=[];let blocked=[];
const mk=async(w,h,ins,allow)=>{const c=await b.newContext({viewport:{width:w,height:h},hasTouch:true,isMobile:true,deviceScaleFactor:2}),p=await c.newPage();p.on('pageerror',e=>E.push(e.message));
 await c.route(u=>!u.href.startsWith('http://localhost:5300')&&!/^(data|blob):/.test(u.href)&&!(allow&&u.href.startsWith(allow)),r=>{blocked.push(r.request().url());r.abort()});
 await c.addInitScript(()=>{window.Capacitor={nativePromise:async(p,m,o)=>{if(m==='read'){const k=localStorage.getItem('test-vault');return k?{state:'found',key:k}:{state:'empty'}}localStorage.setItem('test-vault',o.key);return{state:'stored'}}};});const s=await c.newCDPSession(p);await s.send('Emulation.setSafeAreaInsetsOverride',{insets:ins});await p.goto('http://localhost:5300/');await W(900);return p};
const P={top:62,bottom:34,left:0,right:0},L={top:0,bottom:21,left:62,right:62},small={top:20,bottom:0,left:0,right:0};
// every visible control lies inside the safe area and the screen
const inside=(p,i)=>p.evaluate(i=>[...document.querySelectorAll('button,input,h1,h2,p')].filter(e=>e.offsetParent!==null||getComputedStyle(e).position==='fixed').filter(e=>{const r=e.getBoundingClientRect(),s=e.closest('.scr,#prof,#recs,#cardv');if(!r.width||!r.height||r.bottom<0||r.top>innerHeight)return false;const y=!s&&(r.top<i.top-1||r.bottom>innerHeight-i.bottom+1);return r.left<i.left-1||r.right>innerWidth-i.right+1||y}).map(e=>e.id||e.textContent.slice(0,20)),i);
let n=make('');
for(const [name,w,h,ins] of[['portrait',402,874,P],['landscape',874,402,L],['small',375,667,small]]){const p=await mk(w,h,ins);let s=await p.evaluate(async()=>{await document.fonts.ready;return{st:game.s.st,bon:bon.disabled,net:net.textContent,f:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family).join()}});
 ok(name+': title, solo offered, online off',s.st==='title'&&s.bon&&/solo season works/i.test(s.net),s.net);ok(name+': bundled fonts',/Alfa/.test(s.f)&&/Barlow/.test(s.f));
 let o=await inside(p,ins);ok(name+': title inside the safe area',!o.length,o.join());await p.screenshot({path:O+`web-${name}-1-title.png`});
 await p.tap('#bnew');await W(300);o=await inside(p,ins);ok(name+': briefing inside the safe area',!o.length,o.join());
 const g=await p.evaluate(i=>{const r=bgo.getBoundingClientRect();return r.top>=i.top&&r.bottom<=innerHeight-i.bottom},ins);ok(name+': Head out visible without scrolling',g);await p.screenshot({path:O+`web-${name}-2-brief.png`});
 await p.tap('#bgo');await W(1200);o=await inside(p,ins);ok(name+': solo plays, controls inside the safe area',(await p.evaluate(()=>game.s.st))==='play'&&!o.length,o.join());await p.screenshot({path:O+`web-${name}-3-travel.png`});await p.context().close()}
ok('no request left the app',!blocked.length,blocked.join());
make('http://localhost:5199');const D='/tmp/thin-ice-app-data';execSync(`rm -rf ${D};mkdir -p ${D}`);const sv=spawn('bun',['railway/server.ts'],{cwd:R,env:{...process.env,THIN_ICE_TEST:'1',THIN_ICE_DATA:D,THIN_ICE_BASE:'file://'+R+'/',PORT:'5199',THIN_ICE_APP_ORIGINS:'http://localhost:5300',THIN_ICE_SHIFT:String((2000-Date.now()%330000+330000)%330000)}});await W(2500);blocked=[];
for(const [name,w,h,ins] of[['portrait',402,874,P],['landscape',874,402,L]]){const p=await mk(w,h,ins,'http://localhost:5199');await p.tap('#bon');await W(500);let o=await inside(p,ins);ok(name+': lake picker inside the safe area',await p.isVisible('#lobby')&&!o.length,o.join());await p.screenshot({path:O+`web-${name}-4-picker.png`});
 await p.locator('#lakes button').first().tap();await p.tap('#bgo');const j=await p.waitForFunction(()=>game.s.st==='play'&&game.NET.up,null,{timeout:15000}).then(()=>true,()=>false);await W(1200);o=await inside(p,ins);ok(name+': joins from another origin and plays',j&&!o.length,o.join());await p.screenshot({path:O+`web-${name}-5-online.png`});await p.context().close()}
ok('only the test server was contacted',!blocked.length,blocked.join());sv.kill();await b.close();make('');
let bad=0;for(const v of['http://example.com','ftp://x','https://a.b/path'])try{execSync('node tools/build-www.mjs',{cwd:A,env:{...process.env,THIN_ICE_SERVER:v},stdio:'pipe'})}catch(e){bad++}ok('a wrong server address stops the build',bad===3);
console.log(fail?fail+' FAILED':'ALL PASS','| page errors',E);process.exit(fail||E.length?1:0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});
