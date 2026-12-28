// The lure at the end of its line against the buttons below it: every draw call of the lure is read with its real position on the screen, at rest and with
// the strongest shake one can fish through, on several phones, opened that way or turned, with every bait and hint. Setup as in app-bundle.cjs.
//   node tests/lure.cjs            checks       TABLE=1 node tests/lure.cjs   prints every measurement
const {chromium}=require(process.env.PLAYWRIGHT||'playwright'),{execSync}=require('child_process'),fs=require('fs'),http=require('http'),path=require('path');
const R=path.join(__dirname,'..'),A=R+'/app',W=ms=>new Promise(r=>setTimeout(r,ms));let fail=0;const ok=(n,c,x='')=>{if(!c)fail++;console.log(c?'PASS':'FAIL',n,x)};
const mime={'.html':'text/html','.css':'text/css','.ttf':'font/ttf','.woff2':'font/woff2'};
http.createServer((q,r)=>{const f=A+'/www'+(q.url==='/'?'/index.html':q.url);if(!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',mime[path.extname(f)]||'text/plain');const b=fs.readFileSync(f);
 // the one thing the page does not offer from outside: holding a shake
 r.end(q.url==='/'?b.toString().replace('window.game={',()=>'window.__shake=v=>{shake=v};window.game={'):b)}).listen(5300);
const up=(t,b)=>({top:t,bottom:b,left:0,right:0}),side=(s,b)=>({top:0,bottom:b,left:s,right:s});
const PH={'SE 375x667':[375,667,up(20,0),side(0,0)],'mini 375x812':[375,812,up(50,34),side(50,21)],'390x844':[390,844,up(47,34),side(47,21)],'Pro 402x874':[402,874,up(62,34),side(62,21)],'Max 440x956':[440,956,up(62,34),side(62,21)]};
(async()=>{execSync('node tools/build-www.mjs',{cwd:A,env:{...process.env,THIN_ICE_SERVER:''}});const b=await chromium.launch(),E=[],rows=[];
for(const[name,[w,h,iu,il]]of Object.entries(PH))for(const start of['upright','on its side']){const c=await b.newContext({viewport:start==='upright'?{width:w,height:h}:{width:h,height:w},hasTouch:true,isMobile:true,deviceScaleFactor:2});
 await c.addInitScript(()=>{window.Capacitor={nativePromise:async()=>({state:'empty'})};const e0=CanvasRenderingContext2D.prototype.ellipse;window.__l=[];CanvasRenderingContext2D.prototype.ellipse=function(x,y,rx,ry,...a){const lure=rx===4&&ry===6.5&&this.fillStyle==='#ff6a1f',dec=rx===15&&ry===5&&this.fillStyle==='#e9e4d6';if((lure||dec)&&this.canvas.id!=='mc'){const m=this.getTransform(),k=innerHeight/this.canvas.height,r=lure?6.5:6;__l.push([m.a*k*(x-(lure?4:22))+m.e*k,m.a*k*(x+(lure?4:15))+m.e*k,(m.d*(y+r)+m.f)*k])}return e0.call(this,x,y,rx,ry,...a)}});
 const p=await c.newPage();p.on('pageerror',e=>E.push(e.message));const s=await c.newCDPSession(p),turn=async side=>{await s.send('Emulation.setSafeAreaInsetsOverride',{insets:side?il:iu});await p.setViewportSize(side?{width:h,height:w}:{width:w,height:h});await W(350)};
 await turn(start!=='upright');await p.goto('http://localhost:5300/');await W(500);
 for(const spear of[false,true]){await p.evaluate(sp=>{game.build(sp?window.__sp??3:0);bgo.click()},spear);await W(300);const isSp=await p.evaluate(()=>!!game.s.L.spear);if(isSp!==spear){ok(`${name}: lake for the ${spear?'spear':'line'}`,false);continue}
  await p.evaluate(()=>{const P=game.s.P,i0=(2200>>4);P.ride=0;game.setLane(P.l);P.x=2200;P.m='walk';for(let i=i0-30;i<i0+30;i++)game.s.ice[i]=9;const q={x:2216};game.W.HOLES[P.l].push(q);game.goFish(q);window.__hold=setInterval(()=>{const P=game.s.P;if(P.m!=='fish')return;P.cast=1;P.lure=.95;P.heat=100;for(const f of game.s.fish)if(!f.keep&&Math.abs(f.x-2216)<500)f.x+=2500},16)});
  for(const how of[start,start==='upright'?'on its side':'upright',start]){const turned=how!==start||rows.some(r=>r.name===name&&r.start===start&&r.spear===spear);await turn(how!=='upright');
   for(const bait of spear?[0]:[0,1,2,3])for(const hint of['usual','bite']){if(spear&&hint==='bite')continue;if(!spear)await p.evaluate(i=>game.setBait(i),bait);
    // a biting fish brings the other hint and its red mark
    await p.evaluate(b=>{for(const f of game.s.fish)if(f.keep){f.keep=0;f.m='roam';f.x+=3000}if(b){const f=game.s.fish.find(f=>!f.my);if(f){f.keep=1;f.x=2216;f.y=.95;f.m='bite';f.t=99}}},hint==='bite');
    for(const shake of[0,9]){const m=await p.evaluate(async v=>{const f=()=>new Promise(r=>requestAnimationFrame(r));for(let i=0;i<4;i++)await f();__l.length=0;for(let i=0;i<(v?70:4);i++){__shake(v);await f()}const L=__l.slice(),y=Math.max(...L.map(a=>a[2])),x0=Math.min(...L.map(a=>a[0])),x1=Math.max(...L.map(a=>a[1]));__shake(0);
      const E=[...document.querySelectorAll('#baits button,#hint,#pad button')].filter(e=>e.offsetParent!==null&&getComputedStyle(e).visibility!=='hidden').map(e=>[e.id||e.textContent,e.getBoundingClientRect()]).filter(([,r])=>r.width),near=E.filter(([,r])=>r.right>x0&&r.left<x1),t=near.length?near.reduce((a,b)=>b[1].top<a[1].top?b:a):['-',{top:innerHeight}];
      return{n:L.length,y,dock:dock.getBoundingClientRect().top,over:t[0],top:t[1].top,m:game.s.P.m,hint:document.getElementById('hint').innerText}},shake);
     rows.push({name,start,how,turned,spear,bait,hint,shake,...m,gap:m.top-m.y,dgap:m.dock-m.y})}}}
  await p.evaluate(()=>{clearInterval(__hold);bpause.click();document.getElementById('bquit').click()});await W(150)}
 await c.close()}
const f=x=>x.toFixed(1);if(process.env.TABLE){const g={};for(const r of rows){const k=[r.name,r.how,r.spear?'spear':'line',r.shake?'shake':'rest'].join(' | ');const a=g[k]??={gap:1e9,dgap:1e9};if(r.dgap<a.dgap)Object.assign(a,r);a.gap=Math.min(a.gap,r.gap)}for(const[k,r]of Object.entries(g))console.log(k.padEnd(48),'to dock',f(r.dgap).padStart(6),' to what is below',f(r.gap).padStart(6),r.over,'| ',r.turned?'turned':'opened',r.hint.slice(0,60))}
ok('measured: every case drew the lure while fishing',rows.length>0&&rows.every(r=>r.n>0&&r.m==='fish'),rows.length+' cases');
for(const name of Object.keys(PH))for(const how of['upright','on its side']){const q=rows.filter(r=>r.name===name&&r.how===how),a=q.filter(r=>!r.shake).reduce((a,b)=>b.dgap<a.dgap?b:a),z=q.filter(r=>r.shake).reduce((a,b)=>b.dgap<a.dgap?b:a);ok(`${name} ${how}: the whole lure stays above the buttons, also in the strongest shake`,a.dgap>=4&&z.dgap>=0,`rest ${f(a.dgap)} px, shake ${f(z.dgap)} px`)}
await b.close();console.log(fail?fail+' FAILED':'ALL PASS','| page errors',E);process.exit(fail||E.length?1:0)})().catch(e=>{console.log('CRASH',e.stack.slice(0,600));process.exit(1)});
