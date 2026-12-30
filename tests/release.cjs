// The check of a built app page before an upload: what it says about the privacy text. The page is built here, then changed in memory. The final wording
// below is made up for the test; it approves nothing.
const {spawnSync,execSync}=require('child_process'),fs=require('fs'),path=require('path');
const A=path.join(__dirname,'../app'),F='/tmp/thin-ice-release.html',V={THIN_ICE_SERVER:'https://play.thinice-test.com',THIN_ICE_STORE:'https://apps.apple.com/us/app/id1234567890',THIN_ICE_CONTACT:'help@example.com'};let fail=0;const ok=(n,c,x='')=>{if(!c)fail++;console.log(c?'PASS':'FAIL',n,c?'':String(x).slice(0,600))};
execSync('node tools/build-www.mjs',{cwd:A,env:{...process.env,...V}});const real=fs.readFileSync(A+'/www/index.html','utf8');
const run=(page,sum='')=>{fs.writeFileSync(F,page);const r=spawnSync('node',['tools/check-release.mjs',F],{cwd:A,env:{...process.env,...V,THIN_ICE_PRIVACY:sum}}),t=r.stdout.toString();return{code:r.status,t,bad:t.split('\n').filter(l=>/^FAIL.*privacy/i.test(l)),sum:/This page has ([0-9a-f]{16})|the page has ([0-9a-f]{16})/.exec(t)?.slice(1).find(Boolean)}};
const cut=(p,to)=>p.replace(/(<!-- privacy:start -->)[\s\S]*?(<!-- privacy:end -->)/,(m,a,b)=>a+to+b),final=real.replace(/Date: \w+ \d+, 20\d\d\./,'Date: January 5, 2027.'),bare=final.replace('Date: January 5, 2027.','Date: set when published.'),draft=bare.replace('<!-- privacy:start -->','<!-- privacy:start --><p class="draft"><b>Draft.</b> Not approved.</p>');
let r=run(draft);ok('the draft is refused',r.code===1&&r.bad.length===3,r.t);
r=run(bare,run(bare).sum);ok('no draft notice left, but no date: refused',r.code===1&&r.bad.some(l=>/set when published/.test(l))&&r.bad.some(l=>/its date/.test(l)),r.t);
for(const[n,to]of[['nothing',''],['spaces and a comment',' \n<!-- Playing solo -->\n'],['headings only',[...final.matchAll(/<h3>.*?<\/h3>/g)].map(m=>m[0]).join('')+'<p>Date: January 5, 2027.</p>'],['one sentence','<p>We respect your privacy. Date: January 5, 2027.</p>']]){const p=cut(final,to);r=run(p,run(p).sum);ok(`only ${n} between the marks: refused, even with a matching fingerprint`,r.code===1&&r.bad.some(l=>/every section/.test(l)),r.t)}
for(const h of['Deleting your career','Who else is involved']){const p=final.replace(new RegExp(`(<h3>${h}</h3>)[\\s\\S]*?(?=<h3>)`),'$1');r=run(p,run(p).sum);ok(`nothing under "${h}": refused`,r.bad.length===1&&r.bad[0].includes(h),r.t)}
r=run(final.replace('<!-- privacy:end -->',''));ok('a mark missing: refused',r.code===1&&r.bad.length>=2,r.t);
for(const d of['February 30, 2027','5.1.2027','soon']){const p=final.replace('January 5, 2027',d);r=run(p,run(p).sum);ok(`date "${d}": refused`,r.bad.length===1&&/its date/.test(r.bad[0]),r.t)}
const good=run(final);ok('final text without an approved fingerprint: refused, the fingerprint is printed',good.bad.length===1&&/not given/.test(good.bad[0])&&!!good.sum,good.t);
r=run(final,good.sum);ok('control: the approved text passes',!r.bad.length&&(r.t.match(/^PASS.*privacy/gmi)||[]).length===4,r.t);
r=run(final.replace('We do not sell','We may sell').replace('we do not sell your information','we may sell your information'),good.sum);ok('one word changed after the approval: refused',r.bad.length===1&&/approved was/.test(r.bad[0]),r.t);
r=run(final.replace('Thin Ice Fisheree is a game by','Thin Ice Fisheree is\n   a game by'),good.sum);ok('another line break changes nothing',!r.bad.length,r.bad.join());
r=run(real,run(real).sum);ok('the text in the page is complete, final and dated',!r.bad.length,r.bad.join());
fs.rmSync(F);console.log(fail?fail+' FAILED':'ALL PASS');process.exit(fail?1:0);
