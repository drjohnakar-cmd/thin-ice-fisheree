// The career key inside the iPhone app: the bundled page in Chromium with a stand-in for the Keychain that can fail on request, and a real local server.
// Keys are made up for the test and never printed. Setup as in app-bundle.cjs.
const {chromium}=require(process.env.PLAYWRIGHT||'playwright'),{spawn,execSync}=require('child_process'),fs=require('fs'),http=require('http'),path=require('path');
const R=path.join(__dirname,'..'),A=R+'/app',D='/tmp/thin-ice-vault-data',W=ms=>new Promise(r=>setTimeout(r,ms));let fail=0;const ok=(n,c,x='')=>{if(!c)fail++;console.log(c?'PASS':'FAIL',n,c?'':x)};
const mime={'.html':'text/html','.css':'text/css','.ttf':'font/ttf','.woff2':'font/woff2'};let edit=s=>s;
http.createServer((q,r)=>{const f=A+'/www'+(q.url==='/'?'/index.html':q.url);if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',mime[path.extname(f)]||'text/plain');const b=fs.readFileSync(f);r.end(q.url==='/'?edit(b.toString()):b)}).listen(5300);
const db=()=>JSON.parse(execSync(`bun -e 'import {Database} from "bun:sqlite";console.log(JSON.stringify(new Database("${D}/careers.sqlite",{readonly:true}).query("select id,name,xp from players order by id").all()))'`).toString());
const M={closed:/could not open your saved career/,missing:/key is no longer here/,damaged:/cannot be read/};
(async()=>{execSync('node tools/build-www.mjs',{cwd:A,env:{...process.env,THIN_ICE_SERVER:'http://localhost:5199'}});execSync(`rm -rf ${D};mkdir -p ${D}`);
const sv=spawn('bun',['railway/server.ts'],{cwd:R,env:{...process.env,THIN_ICE_TEST:'1',THIN_ICE_DATA:D,THIN_ICE_BASE:'file://'+R+'/',PORT:'5199',THIN_ICE_APP_ORIGINS:'http://localhost:5300',THIN_ICE_SHIFT:String((2000-Date.now()%330000+330000)%330000)}});await W(2000);
const b=await chromium.launch(),E=[],logs=[];
// a phone: its Keychain outlives the app's own storage
const phone=()=>({key:null,read:0,store:0,stores:0,none:false});
const install=async ph=>{const c=await b.newContext({viewport:{width:402,height:874},hasTouch:true,isMobile:true});await c.exposeFunction('__vault',(m,o)=>{if(m==='read')return ph.read?null:ph.key==null?{state:'empty'}:{state:'found',key:ph.key};if(ph.store)return null;ph.key=o.key;ph.stores++;return{state:'stored'}});
 if(!ph.none)await c.addInitScript(()=>{window.Capacitor={nativePromise:async(p,m,o)=>{await new Promise(r=>setTimeout(r,30));const q=await window.__vault(m,o);if(!q||p!=='CareerVault')throw Error('Keychain unavailable');return q}}});return c};
const open=async(c,n)=>{const p=await c.newPage();p.sent=[];p.on('pageerror',e=>E.push(e.message));p.on('console',m=>logs.push(m.text()));p.on('websocket',w=>w.on('framesent',f=>p.sent.push(String(f.payload))));await p.goto('http://localhost:5300/');await p.waitForFunction(()=>!bon.disabled,null,{timeout:8000});if(n)await p.fill('#nick',n);return p};
const go=p=>p.evaluate(()=>{bon.click();document.querySelectorAll('#lakes button')[0].click();bgo.click()}),play=p=>p.waitForFunction(()=>game.s.st==='play'&&game.NET.me,null,{timeout:9000}).then(()=>true,()=>false),me=p=>p.evaluate(()=>game.NET.me&&game.NET.me.id);
const prof=async p=>{await p.evaluate(()=>{prof.hidden=false;pclose.click();bcar.click()});await W(500);return p.evaluate(()=>({msg:pmsg.textContent,k:kmsg.textContent,neu:!knew.hidden&&!pkey.hidden,own:!kown.hidden,use:kuse.textContent}))};
const enter=async(p,k)=>{await p.evaluate(()=>{pkey.open=true});await p.fill('#kin',k);await p.click('#kuse');await W(500);return p.evaluate(()=>({k:kmsg.textContent,use:kuse.textContent}))};
const joined=async(c,n)=>{const p=await open(c,n);await go(p);const y=await play(p),id=await me(p);await p.close();return y&&id};
// 1 first start, relaunch, update, reinstall
let ph=phone(),c=await install(ph),p=await open(c,'One');await Promise.all([p.evaluate(()=>bcar.click()),go(p)]);ok('1 first online game starts one career',await play(p)&&ph.stores===1&&db().length===1,JSON.stringify([ph.stores,db().length]));const one=await me(p),k1=ph.key;
ok('1 the key is in the vault, not in page storage',/^[0-9A-Z]{20}$/.test(k1)&&await p.evaluate(k=>!JSON.stringify(localStorage).includes(k),k1));await p.close();
ok('1 cold relaunch: same career',await joined(c)===one&&ph.stores===1);edit=s=>s+'<!-- next version -->';ok('1 app update: same career',await joined(c)===one&&ph.stores===1);edit=s=>s;await c.close();
c=await install(ph);ok('1 app deleted and installed again: same career',await joined(c)===one&&db().length===1);
// 2 a key left in page storage by an earlier test build moves over
{const q=phone(),x=await install(q),y=await x.newPage();await y.goto('http://localhost:5300/');await y.evaluate(k=>localStorage.setItem('thin-ice-career',k),k1);await y.close();ok('2 key from an earlier build is kept and moved',await joined(x)===one&&q.key===k1);const z=await open(x);ok('2 and its old copy is gone only then',await z.evaluate(()=>localStorage.getItem('thin-ice-career'))===null);
 const q2=phone();q2.store=1;const x2=await install(q2),y2=await x2.newPage();await y2.goto('http://localhost:5300/');await y2.evaluate(k=>localStorage.setItem('thin-ice-career',k),k1);await y2.close();const z2=await open(x2);await go(z2);await W(700);ok('2 if the move fails the old copy stays',await z2.evaluate(()=>localStorage.getItem('thin-ice-career'))===k1&&!z2.sent.length);await x.close();await x2.close()}
// 3 a second career elsewhere, then import
const ph2=phone(),c2=await install(ph2);const two=await joined(c2,'Two'),k2=ph2.key;ok('3 another phone has another career',two&&two!==one&&db().length===2);
p=await open(c);await prof(p);let r=await enter(p,'ABC');ok('3 short key refused',/not a full career key/.test(r.k)&&ph.key===k1);r=await enter(p,'00000000000000000000');ok('3 unknown key refused, nothing replaced',/No career found/.test(r.k)&&ph.key===k1&&db().length===2,r.k);
r=await enter(p,k2);ok('3 valid key asks before it replaces',r.use==='Replace career'&&/Two, level 1/.test(r.k)&&ph.key===k1,JSON.stringify(r.use));await p.fill('#kin',k2.slice(0,19));ok('3 editing the key takes the question back',await p.evaluate(()=>kuse.textContent)==='Open career');
ph.store=1;await enter(p,k2);r=await enter2(p);ok('3 save fails: old career stays open',/could not save the key/.test(r.k)&&ph.key===k1&&await p.evaluate(k=>game.careerKey()===k,k1),r.k);ph.store=0;
ph.read=1;r=await enter(p,k2);ok('3 vault closed during import: nothing replaced',M.closed.test(r.k)&&ph.key===k1,r.k);ph.read=0;
await enter(p,k2);r=await enter2(p);ok('3 second press replaces it',/Welcome back/.test(r.k)&&ph.key===k2,r.k);r=await enter(p,k2);ok('3 same key again: already here',/already on this iPhone/.test(r.k),r.k);await p.close();
ok('3 relaunch: the imported career',await joined(c)===two);ok('3 the replaced career is still on the server',(await fetch('http://localhost:5199/api/player/'+one)).ok&&db().length===2);
async function enter2(p){await p.click('#kuse');await W(500);return p.evaluate(()=>({k:kmsg.textContent}))}
// 4 the vault cannot be read
ph.read=1;p=await open(c);await go(p);await W(700);let s=await p.evaluate(()=>({st:game.s.st,m:pmsg.textContent,neu:!knew.hidden&&!pkey.hidden}));ok('4 vault closed: says so, offers no new career',M.closed.test(s.m)&&!s.neu&&s.st==='title',JSON.stringify(s));ok('4 nothing sent, no career made',!p.sent.length&&db().length===2&&ph.key===k2);
await p.click('#pclose');await p.click('#bnew');await p.click('#bgo');ok('4 solo still opens',await p.evaluate(()=>game.s.st)==='play');await p.evaluate(()=>bquit.click());ph.read=0;await go(p);ok('4 opens again without a relaunch: same career',await play(p)&&await me(p)===two);await p.close();
// 5 the key is gone or damaged on a phone that had a career
for(const [n,v] of[['missing',null],['damaged','not a key']]){ph.key=v;p=await open(c);await go(p);await W(700);s=await prof(p);ok(`5 ${n}: no silent new career`,M[n].test(s.msg)&&s.neu&&!s.own&&ph.key===v&&!p.sent.length&&db().length===2,JSON.stringify(s));
 await enter(p,k2);ok(`5 ${n}: the key brings the career back`,ph.key===k2&&/Welcome back/.test(await p.evaluate(()=>kmsg.textContent)));await p.close();ok(`5 ${n}: and it plays`,await joined(c)===two)}
ph.key=null;p=await open(c);await prof(p);await p.click('#knew');await W(600);ok('5 start new only when asked',ph.key&&ph.key!==k2&&ph.key!==k1);await p.close();const three=await joined(c,'Three');ok('5 the new career plays, the others remain',three&&three!==two&&db().length===3);
// 6 first start on a phone that refuses to save, and no bridge at all
{const q=phone();q.store=1;const x=await install(q),y=await open(x);await go(y);await W(700);ok('6 cannot save a first key: no career is made',!y.sent.length&&db().length===3&&q.key===null&&M.closed.test(await y.evaluate(()=>pmsg.textContent)));await x.close();const n=phone();n.none=true;const x2=await install(n),y2=await open(x2);await go(y2);await W(700);ok('6 no native side: online waits, no career in page storage',!y2.sent.length&&await y2.evaluate(()=>localStorage.getItem('thin-ice-career'))===null);await x2.close()}
ok('7 no key in the console',!logs.some(l=>[k1,k2].some(k=>l.includes(k))));
sv.kill();await b.close();execSync('node tools/build-www.mjs',{cwd:A,env:{...process.env,THIN_ICE_SERVER:''}});console.log(fail?fail+' FAILED':'ALL PASS','| page errors',E);process.exit(fail||E.length?1:0)})().catch(e=>{console.log('CRASH',e.stack.slice(0,600));process.exit(1)});
