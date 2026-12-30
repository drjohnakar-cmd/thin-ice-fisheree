// Sharing a catch card belongs to the card on screen, also when its picture arrives late. The built app page with a stand-in for the share sheet, and the
// web page with a stand-in for the browser's own sharing. No server, made-up cards.
const {chromium}=require(process.env.PLAYWRIGHT||'playwright'),{execSync}=require('child_process'),http=require('http'),fs=require('fs'),path=require('path');
const R=path.join(__dirname,'..'),A=R+'/app',W=ms=>new Promise(r=>setTimeout(r,ms));let fail=0;const ok=(n,c,x='')=>{if(!c)fail++;console.log(c?'PASS':'FAIL',n,c?'':JSON.stringify(x).slice(0,500))};
execSync('node tools/build-www.mjs',{cwd:A,env:{...process.env,THIN_ICE_SERVER:'',THIN_ICE_STORE:'',THIN_ICE_CONTACT:''}});
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'),mime={'.html':'text/html','.css':'text/css','.ttf':'font/ttf'};
const serve=(dir,port)=>http.createServer(async(q,r)=>{const u=q.url.split('?')[0];if(/^\/c\/\d+\.png$/.test(u)){await W(u==='/c/3.png'?0:700);if(r.destroyed)return;if(u==='/c/4.png'){r.statusCode=503;return r.end()}r.setHeader('content-type','image/png');r.setHeader('cache-control','no-store');return r.end(PNG)}const f=dir+(u==='/'?'/index.html':u);if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',mime[path.extname(f)]||'text/plain');r.end(fs.readFileSync(f))}).listen(port);
serve(A+'/www',5300);serve(R+'/wwwroot',5301);
(async()=>{const b=await chromium.launch(),E=[];
for(const app of[true,false]){const T=app?'app: ':'web: ',c=await b.newContext({viewport:{width:402,height:874}}),p=await c.newPage();p.on('pageerror',e=>E.push(e.message));await p.route(/fonts\.(googleapis|gstatic)|api\/lakes/,r=>r.abort());
 await p.addInitScript(app=>{window.__s=[];window.__how='done';const ask=o=>{__s.push(o);return new Promise((y,n)=>{const end=()=>__how==='cancel'?app?y({done:false}):n(Object.assign(new Error('x'),{name:'AbortError'})):__how==='fail'?n(new Error('no')):y({done:true});window.__end=end;if(!window.__hold)setTimeout(end,20)})};
  if(app)window.Capacitor={nativePromise:async(k,m,o)=>m==='share'?ask({url:o.url,text:o.text,pic:!!o.image}):m==='read'?{state:'empty'}:{}};else{navigator.share=o=>ask({url:o.url||o.text.split(' ').pop(),text:o.text,pic:!!o.files});navigator.canShare=()=>true}},app);
 await p.goto(`http://localhost:${app?5300:5301}/`);await W(700);await p.evaluate(()=>{game.NET.cards=true;window.__open=i=>openCard(i,{s:'perch',v:'',w:i})});
 const shared=()=>p.evaluate(()=>__s.splice(0).map(q=>q.url.split('/').pop()+(q.pic?'p':''))+''),look=()=>p.evaluate(()=>({open:!cardv.hidden,busy:cshare.disabled,msg:cmsg.textContent})),open=i=>p.evaluate(i=>__open(i),i),press=()=>p.evaluate(()=>cshare.click()),shut=()=>p.evaluate(()=>cclose.click());let s,l;
 await open(1);await press();await press();l=await look();ok(T+'pressed twice: busy',l.busy,l);await W(1000);s=await shared();l=await look();ok(T+'one share with the picture, then free again',s==='1p'&&!l.busy&&(!app||l.msg==='Shared.'),[s,l]);
 await press();await W(100);await shut();await W(1000);s=await shared();ok(T+'closed while the picture is on its way: nothing is shared',s===''&&!(await look()).busy,s);
 await open(1);await press();await W(100);await p.keyboard.press('Escape');await W(1000);s=await shared();ok(T+'closed with Escape: nothing is shared',s===''&&!(await look()).open,s);
 await open(1);await press();await W(100);await shut();await open(2);l=await look();await W(1000);s=await shared();ok(T+'A pressed, then B open: A is not shared, B free at once, no word about A on it',s===''&&!l.busy&&(await look()).msg==='',[s,l,await look()]);
 await press();await W(1000);s=await shared();ok(T+'B shared on purpose: B',s==='2p',s);
 await open(1);await press();await W(100);await open(2);await press();await W(1000);s=await shared();l=await look();ok(T+'B opened over A and shared at once: only B',s==='2p'&&!l.busy,[s,l]);
 await open(1);await press();await W(100);await shut();await open(1);await W(1000);s=await shared();ok(T+'A closed and opened again: the old press does nothing',s==='',s);await press();await W(1000);s=await shared();ok(T+'pressed again: shared once',s==='1p',s);
 await p.evaluate(()=>{__how='cancel'});await open(3);await press();await W(300);s=await shared();l=await look();ok(T+'cancelled in the share sheet: quiet, free again',s==='3p'&&!l.busy&&l.msg==='',[s,l]);
 await p.evaluate(()=>{__how='fail'});await press();await W(300);await shared();l=await look();ok(T+'the sheet cannot open: says so, free again',/did not open/.test(l.msg)&&!l.busy,l);
 await p.evaluate(()=>{__how='done'});await open(4);await press();await W(1000);s=await shared();ok(T+'no picture: words and link are shared',s==='4',s);
 // the sheet is already open: a card opened meanwhile waits for its answer and hears nothing of it
 await p.evaluate(()=>{__hold=true});await open(3);await press();await W(200);await open(2);l=await look();await press();await W(900);ok(T+'sheet open: no second one',l.busy&&(await shared())==='3p',l);await p.evaluate(()=>{__hold=false;__end()});await W(100);l=await look();ok(T+'its answer is not shown on the other card, which can be shared now',!l.busy&&l.msg==='',l);
 await c.close()}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS','| page errors',E);process.exit(fail||E.length?1:0)})().catch(e=>{console.log('CRASH',e.stack.slice(0,700));process.exit(1)});
