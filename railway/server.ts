// Same relay as Program.cs, for Railway Functions (Bun).
const LAKES=5,PER=24,MAXP=3000,KEYS=new Set("n c rd x l y f m w r hd lb cp sn tp oh bk ch v a pt lc rc".split(" "));
type P={id:string,s:any,c:any,room:any,al:number,last:number};
let rooms:any[]=[],total=0;
/* The page and the preview picture come from this repository, at the commit the launcher names. */
const base=Bun.env.THIN_ICE_BASE!;
const load=async(f:string)=>{for(let i=0;;i++){try{const r=await fetch(base+f);if(!r.ok)throw new Error(f+" "+r.status);return r}catch(e){if(i>4)throw e;await Bun.sleep(1000*(i+1))}}};
const PAGE=await(await load("wwwroot/index.html")).text(),card=new Uint8Array(await(await load("wwwroot/card.jpg")).arrayBuffer());
const ABOUT="Multiplayer ice fishing on Wisconsin lakes. Find open ice, pitch camp, and get home before it breaks.";
const html=(o:string)=>PAGE.replace("</title>",`</title>
<meta name="description" content="${ABOUT}"><meta property="og:type" content="website"><meta property="og:url" content="${o}/"><meta property="og:title" content="Thin Ice Fisheree"><meta property="og:description" content="${ABOUT}"><meta property="og:image" content="${o}/card.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Thin Ice Fisheree"><meta name="twitter:description" content="${ABOUT}"><meta name="twitter:image" content="${o}/card.jpg">`);
const cache=new Map<string,Uint8Array>();
const put=(ws:any,t:string)=>{if(ws.getBufferedAmount()>400000)ws.terminate();else ws.send(t)};
Bun.serve({port:Number(Bun.env.PORT||3000),
 async fetch(q,srv){
  const u=new URL(q.url),host=q.headers.get("host")||"",p=u.pathname;
  if(p==="/ws"){
   let o="";try{o=new URL(q.headers.get("origin")||"").host}catch{}
   if(o!==host)return new Response("",{status:403});
   const lake=Number(u.searchParams.get("lake")??-1);
   if(!Number.isInteger(lake)||lake<0||lake>=LAKES)return new Response("",{status:400});
   if(total>=MAXP)return new Response("",{status:503});
   return srv.upgrade(q,{data:{lake}} as any)?undefined:new Response("",{status:400})}
  if(p==="/health")return new Response("ok");
  if(p==="/api/lakes"){const c=Array(LAKES).fill(0);for(const r of rooms)c[r.lake]+=r.ps.size;return Response.json({now:Date.now(),lakes:c},{headers:{"cache-control":"no-store"}})}
  if(p==="/card.jpg"){return new Response(card,{headers:{"content-type":"image/jpeg","cache-control":"public,max-age=86400"}})}
  if(p==="/"||p==="/index.html"){
   const o=/^[\w.:-]+$/.test(host)?(q.headers.get("x-forwarded-proto")==="https"?"https://":"http://")+host:"";
   if(!cache.has(o)){if(cache.size>20)cache.clear();cache.set(o,Bun.gzipSync(Buffer.from(html(o))))}
   const gz=(q.headers.get("accept-encoding")||"").includes("gzip"),b=cache.get(o)!;
   return new Response(gz?b:Bun.gunzipSync(b),{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-cache",vary:"accept-encoding",...(gz?{"content-encoding":"gzip"}:{})}})}
  return new Response("Not found",{status:404})},
 websocket:{maxPayloadLength:4096,idleTimeout:120,
  open(ws:any){total++;const lake=ws.data.lake;let r=rooms.filter(r=>r.lake===lake&&r.ps.size<PER).sort((a,b)=>b.ps.size-a.ps.size)[0];if(!r)rooms.push(r={lake,ps:new Map()});
   const d:P={id:crypto.randomUUID().slice(0,8),s:{},c:null,room:r,al:30,last:Date.now()};ws.data=d;const peers:any={};for(const w of r.ps.values())if("x" in w.data.s)peers[w.data.id]=w.data.s;
   r.ps.set(d.id,ws);put(ws,JSON.stringify({t:"hi",id:d.id,now:Date.now(),peers}))},
  message(ws:any,m:any){const d:P=ws.data,n=Date.now();d.al=Math.min(30,d.al+(n-d.last)*.015);d.last=n;if(--d.al<0){if(d.al<-100)ws.terminate();return}
   let j:any;try{j=JSON.parse(String(m))}catch{ws.terminate();return}
   if(!j||typeof j!=="object"||Array.isArray(j))return;
   for(const k of Object.keys(j)){if(!KEYS.has(k))continue;if(JSON.stringify({...d.s,[k]:j[k]}).length>6144)continue;d.s[k]=j[k];(d.c??={})[k]=j[k]}},
  close(ws:any){total--;const d:P=ws.data,r=d.room;if(!r)return;r.ps.delete(d.id);if(!r.ps.size)rooms=rooms.filter(x=>x!==r);else for(const w of r.ps.values())put(w,JSON.stringify({t:"bye",id:d.id}))}}
});
setInterval(()=>{for(const r of rooms){const mv=[...r.ps.values()].filter(w=>w.data.c).map(w=>[w.data.id,`"${w.data.id}":${JSON.stringify(w.data.c)}`]);if(!mv.length)continue;
 for(const w of r.ps.values()){w.data.c=null;const t=mv.filter(m=>m[0]!==w.data.id).map(m=>m[1]).join();if(t)put(w,`{"t":"up","d":{${t}}}`)}}},125);
export {};
