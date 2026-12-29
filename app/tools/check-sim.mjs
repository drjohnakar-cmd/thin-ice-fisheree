// First native check, on a Mac with Xcode: builds the app, cold starts it in a clean simulator, and writes check/report.md with pictures.
//   node tools/check-sim.mjs            solo build, no server address inside
//   node tools/check-sim.mjs staging    then also online, against a throwaway server on this Mac (port 5199, its data is deleted afterwards)
// Every run makes a new simulator, works only on that one, and deletes it at the end; no other simulator is touched. Pictures are taken only when no
// career key can be on screen. It never contacts the live server, signs in, commits or uploads.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), ".."), root = join(app, ".."), out = join(app, "check"), ID = "com.thinicefisheree.app", NAME = "Thin Ice Check " + new Date().toISOString().slice(0, 19), PORT = 5199;
const staging = process.argv.includes("staging"), BUN = ["-y", "bun@1.4.5"], wait = ms => new Promise(r => setTimeout(r, ms));
const get = (cmd, args, o = {}) => execFileSync(cmd, args, { cwd: app, encoding: "utf8", maxBuffer: 1e8, stdio: ["ignore", "pipe", "pipe"], ...o }).trim();
const sim = (...a) => get("xcrun", ["simctl", ...a]);
const rows = [], shots = [], secrets = []; const clean = t => secrets.reduce((s, k) => s.split(k).join("[key]"), String(t)).replace(/\b(?:[0-9A-HJKMNP-TV-Z]{5}-?){3}[0-9A-HJKMNP-TV-Z]{5}\b/g, "[key]"); let online = {}, server = null, data = null, device, facts = {};
const row = (what, pass, seen = "") => { seen = clean(seen); rows.push([what, pass, seen]); console.log(pass ? "PASS" : "FAIL", what, seen); };
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });

function report(problem = "") {
  const f = Object.entries(facts).map(([k, v]) => `| ${k} | ${v} |`).join("\n"), good = rows.filter(r => r[1]).length;
  writeFileSync(join(out, "report.md"), `# Native simulator check\n\n${problem ? `**STOPPED:** ${problem}\n\n` : ""}${good} of ${rows.length} checks passed${staging ? ", solo and local test server" : ", solo build only"}.\n\n| Build | |\n| -- | -- |\n${f}\n\n| Check | Result | Seen |\n| -- | -- | -- |\n${rows.map(r => `| ${r[0]} | ${r[1] ? "PASS" : "FAIL"} | ${String(r[2]).replace(/\|/g, "/")} |`).join("\n")}\n\nPictures: ${shots.join(", ") || "none"}\n\nNot covered: a physical iPhone, a locked phone after a restart, signing for a device, sound, haptics, and the live server.\n`);
  console.log("\nReport: app/check/report.md");
}
function build(address, number = "1") {
  console.log(`\nBuilding, online play: ${address || "off"}`);
  get("node", ["tools/build-www.mjs"], { env: { ...process.env, THIN_ICE_SERVER: address, THIN_ICE_STORE: "" } });
  get("npx", ["cap", "sync", "ios"]);
  const log = join(out, (address ? "build-staging" : "build-solo") + (number === "1" ? "" : "-" + number) + ".log"), fd = openSync(log, "w");
  try {
    execFileSync("xcodebuild", ["-project", "ios/App/App.xcodeproj", "-scheme", "App", "-configuration", "Debug", "-destination", `platform=iOS Simulator,id=${device}`, "-derivedDataPath", "build", `CURRENT_PROJECT_VERSION=${number}`, "build"], { cwd: app, stdio: ["ignore", fd, fd] });
  } catch {
    throw Error(`xcodebuild failed. See check/${log.split("/").pop()}:\n` + readFileSync(log, "utf8").split("\n").filter(l => /error:/.test(l)).slice(0, 12).join("\n"));
  }
  const made = join(app, "build/Build/Products/Debug-iphonesimulator/App.app");
  const info = k => get("plutil", ["-extract", k, "raw", join(made, "Info.plist")]);
  facts.Target = `App, ${info("CFBundleIdentifier")}, Debug`; facts["Version and build"] = `${info("CFBundleShortVersionString")} (${info("CFBundleVersion")})`;
  sim("install", device, made);
  return true;
}
// one cold start: runs a script in the page once it is ready, takes a picture, returns the answer
async function start(name, script, fail = "", during = null) {
  try { sim("terminate", device, ID); } catch {}
  const file = join(sim("get_app_container", device, ID, "data"), "Documents/check.json");
  rmSync(file, { force: true });
  const probe = `const nap=ms=>new Promise(r=>setTimeout(r,ms)),till=async(f,ms)=>{for(let i=0;i<ms/100;i++){if(f())return true;await nap(100)}return false};
    const MARK=k=>{let h=2166136261;for(const c of k)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;return k?h.toString(16):'none'}; // tells keys apart without showing one
    let extra;try{extra=await(async()=>{${script}})()||{}}finally{kin.value='';kval.textContent=''}extra.masked=!kin.value&&!kval.textContent;await document.fonts.ready;const m=document.body.appendChild(document.createElement('div'));m.style.cssText='position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';await till(()=>parseFloat(getComputedStyle(m).paddingTop)>0,3000);const s=getComputedStyle(m);
    return {...extra,screen:game.s.st,page:location.href,nick:document.getElementById('nick').value,note:document.getElementById('net').textContent,rev:window.THIN_ICE_APP.rev,
      fonts:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family.replace(/["']/g,'')+' '+f.weight).sort().join(', '),
      outside:performance.getEntriesByType('resource').map(r=>r.name).filter(u=>!u.startsWith(location.origin)&&!u.startsWith('data:')&&!u.startsWith('blob:')).join(' '),
      safe:[s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft].join(' '),size:innerWidth+'x'+innerHeight}`;
  sim("launch", device, ID); // a plain launch first, to know that it opens without the test hook
  await wait(1500); sim("terminate", device, ID); rmSync(file, { force: true });
  get("xcrun", ["simctl", "launch", device, ID], { env: { ...process.env, SIMCTL_CHILD_THIN_ICE_CHECK: probe, SIMCTL_CHILD_THIN_ICE_VAULT_FAIL: fail } });
  if (during) await during();
  let answer = { error: "the app gave no answer within 130 seconds" };
  for (let i = 0; i < 260; i++) { await wait(500); if (existsSync(file)) { answer = JSON.parse(readFileSync(file, "utf8")); break; } }
  await wait(700);
  if (!/kin\.value=/.test(script) || answer.masked === true) { sim("io", device, "screenshot", join(out, name + ".png")); shots.push(name + ".png"); } else console.log("  no picture of", name, "because the key field was not confirmed empty");
  if (answer.error) console.log("  page error:", clean(answer.error));
  return answer;
}

try {
  if (process.platform !== "darwin") throw Error("this needs a Mac with Xcode");
  facts.Commit = get("git", ["rev-parse", "HEAD"], { cwd: root }) + (get("git", ["status", "--porcelain", "--", "wwwroot", "app", "railway"], { cwd: root }) ? " with local changes" : "");
  facts.Branch = get("git", ["branch", "--show-current"], { cwd: root });
  facts.Xcode = get("xcodebuild", ["-version"]).replace("\n", ", "); facts["Simulator SDK"] = get("xcrun", ["--sdk", "iphonesimulator", "--show-sdk-version"]);
  const rt = JSON.parse(sim("list", "runtimes", "-j")).runtimes.filter(r => r.isAvailable && /iOS/.test(r.name)).sort((a, b) => b.version.localeCompare(a.version, "en", { numeric: true }))[0];
  if (!rt) throw Error("no iOS simulator runtime. In Xcode: Settings, Components, iOS");
  const types = rt.supportedDeviceTypes.filter(t => /^iPhone/.test(t.name)), type = types.find(t => t.name === "iPhone 18 Pro") || types.find(t => / Pro$/.test(t.name)) || types[0];
  device = sim("create", NAME, type.identifier, rt.identifier);
  sim("boot", device); sim("bootstatus", device, "-b");
  facts.Simulator = `new ${type.name}, ${rt.name} (${rt.buildversion}), deleted after the run`;

  row("Native build and install", build(""));
  let a = await start("1-title", "const n=document.getElementById('nick');n.value='Checker';n.dispatchEvent(new Event('change'))");
  row("Cold start opens the bundled title screen", a.screen === "title" && /^capacitor:\/\/localhost/.test(a.page || ""), a.error || a.page);
  row("The build inside is this commit", !!a.rev && facts.Commit.startsWith(a.rev.replace("+local", "")), a.rev);
  row("Both game fonts come from the app", /Alfa Slab One/.test(a.fonts) && /Barlow/.test(a.fonts), a.fonts);
  row("Nothing loaded from the network", a.outside === "", a.outside || "no outside requests");
  row("Online play is off, solo offered", /solo season works/i.test(a.note || ""), a.note);
  facts["Screen and safe area"] = `${a.size}, insets ${a.safe}`;
  a = await start("2-solo-briefing", "document.getElementById('bnew').click()");
  row("Relaunch keeps what was saved", a.nick === "Checker", `name after relaunch: ${a.nick}`);
  row("Solo briefing opens", a.screen === "brief", a.screen);
  a = await start("3-solo-travel", "bnew.click();bgo.click();const t=game.s.T;await nap(2500);return {ran:game.s.T-t}");
  row("Offline solo plays", a.screen === "play" && Math.abs(a.ran) > 1, `${a.screen}, clock moved ${Number(a.ran).toFixed(1)} s`);
  if (staging) {
    data = mkdtempSync(join(tmpdir(), "thin-ice-check-"));
    get("npx", [...BUN, "install", "--frozen-lockfile"], { cwd: root });
    const fd = openSync(join(out, "server.log"), "w");
    try { await fetch(`http://localhost:${PORT}/health`); throw Error(`port ${PORT} is already in use on this Mac`); } catch (e) { if (/already in use/.test(e.message)) throw e; }
    const boot = shift => spawn("npx", [...BUN, "railway/server.ts"], { cwd: root, detached: true, stdio: ["ignore", fd, fd], env: { ...process.env, RAILWAY_VOLUME_MOUNT_PATH: "", THIN_ICE_TEST: "1", THIN_ICE_SHIFT: shift, THIN_ICE_DATA: data, THIN_ICE_BASE: "file://" + encodeURI(root.replace(/\/$/, "")) + "/", PORT: String(PORT) } });
    const up = async () => { for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) return; } catch {} await wait(200); } throw Error("the test server did not start, see check/server.log"); };
    build(`http://localhost:${PORT}`); // built first, so the round is still young when the app opens
    // the first look finds no server; it comes up while the title is open
    a = await start("4a-start-without-server", "await till(()=>!/Looking/.test(net.textContent),8000);const off=bon.disabled,said=net.textContent;const on=await till(()=>!bon.disabled,60000);return {off,said,on}", "", async () => { await wait(6000); server = boot(SHIFT_NOW()); await up(); });
    row("Started without a server, online opens once it is there", a.off === true && a.on === true && /cannot be reached right now/.test(a.said || ""), a.error || a.said);
    a = await start("4-lake-picker", "await till(()=>!bon.disabled,15000);bon.click()");
    row("HTTP from the app reaches the test server", !/No game server/.test(a.note || "") && a.screen === "lobby", `${a.screen}: ${a.note}`);
    row("Only the test server was contacted", (a.outside || "").split(" ").every(u => u.startsWith(`http://localhost:${PORT}/`)), a.outside);
    a = await start("5-online-travel", "await till(()=>!bon.disabled,15000);bon.click();document.querySelectorAll('#lakes button')[0].click();bgo.click();const ok=await till(()=>game.s.st==='play'&&game.NET.up,20000);await nap(1500);return {ok,career:!!game.NET.me,mark:MARK(game.careerKey()),loose:!!localStorage.getItem('thin-ice-career')}"); online = a;
    row("WebSocket from the app joins a lake and plays", a.ok === true && a.screen === "play", `${a.screen}, career received: ${a.career}`);
    // a real trip to the background: another app in front for 12 seconds, then back into the same process
    a = await start("5b-background-and-back", "let log=[];for(const t of['pause','resume','visibilitychange'])document.addEventListener(t,()=>log.push(t+(t==='visibilitychange'?(document.hidden?' hidden':' visible'):'')));await till(()=>!bon.disabled,15000);bon.click();document.querySelectorAll('#lakes button')[0].click();bgo.click();const ok=await till(()=>game.s.st==='play'&&game.NET.up,100000);const mark=MARK(game.careerKey()),rd=game.W.round,ws=game.NET.ws,t0=Date.now();await till(()=>log.some(x=>/resume|visible/.test(x)),70000);await nap(500);const back=await till(()=>game.NET.up&&game.NET.ws!==ws,15000);await nap(500);return {ok,back,log:log.join(', '),same:mark===MARK(game.careerKey()),clock:Math.abs((Date.now()+game.NET.off)/1000%330-game.s.T)<1.5||game.W.round!==rd,away:Math.round((Date.now()-t0)/1000)}", "", async () => { await wait(20000); sim("launch", device, "com.apple.Preferences"); await wait(12000); sim("launch", device, ID); });
    row("Background and back during a round: reconnected, same career, right clock", a.ok && a.back && a.same && a.clock, a.error || `events: ${a.log}`);
    a = await start("5c-clipboard", "await window.Capacitor.nativePromise('PhoneKit','copy',{text:'thin-ice-check'});await window.Capacitor.nativePromise('PhoneKit','buzz',{kind:'bite'});return {}");
    row("Native copy and touch feedback calls answer", !a.error && sim("pbpaste", device) === "thin-ice-check", a.error || "clipboard read back");
    await careers();
  }
  report();
} catch (e) { row("Finished", false, e.message.split("\n")[0]); console.error("\n" + clean(e.message + (e.stderr ? "\n" + e.stderr : ""))); report(clean(e.message)); }
finally {
  if (device) { try { sim("shutdown", device); } catch {} try { sim("delete", device); } catch { console.log("Could not delete the simulator", NAME); } }
  if (server) try { process.kill(-server.pid); } catch {}
  if (data) rmSync(data, { recursive: true, force: true });
}
// the career key in the real Keychain. Both careers live only on the throwaway server; keys are compared by a short mark and never written down
async function careers() {
  const own = "await till(()=>!bon.disabled,15000);bcar.click();await till(()=>!/^Opening/.test(pmsg.textContent),8000);await nap(300);", said = "return {mark:MARK(game.careerKey()),name:pname.textContent,stats:!pbody.hidden,seen:(r=>r.top>=0&&r.bottom<=innerHeight)(pmsg.getBoundingClientRect()),msg:pmsg.textContent,k:kmsg.textContent,offer:!knew.hidden&&!pkey.hidden}";
  const type = k => `kin.value=${JSON.stringify(k)};kin.dispatchEvent(new Event('input'));kuse.click();await nap(1500);`;
  row("The key is in the Keychain, not in page storage", online.mark !== "none" && online.loose === false, online.loose ? "found in page storage" : "page storage has no key");
  const first = online.mark; let a = await start("6-career", own + said);
  row("Cold relaunch opens the same career", a.mark === first, a.error || a.msg);
  build(`http://localhost:${PORT}`, "2"); a = await start("7-after-update", own + said);
  row("Installing build 2 over it keeps the career", a.mark === first, `${facts["Version and build"]}`);
  a = await start("8-keychain-closed", "await till(()=>!bon.disabled,15000);bon.click();document.querySelectorAll('#lakes button')[0].click();bgo.click();await nap(1500);" + said, "read");
  row("Keychain cannot be read: online waits, no new career offered or made", a.mark === "none" && /could not open your saved career/.test(a.msg || "") && !a.offer && a.screen === "title", a.msg || a.error);
  a = await start("9-wrong-key", own + type("0".repeat(20)) + said);
  row("Unknown key refused, career unchanged", a.mark === first && /No career found/.test(a.k || ""), a.k || a.error);
  // two more played careers, made straight on the throwaway server
  const career = async (name, lake) => {
    const key = Array.from({ length: 20 }, () => "0123456789ABCDEFGHJKMNPQRSTVWXYZ"[Math.floor(Math.random() * 32)]).join(""); secrets.push(key);
    await new Promise((ok, no) => { const w = new WebSocket(`ws://localhost:${PORT}/ws?lake=${lake}&p=1`, { headers: { origin: "capacitor://localhost" } }); w.onerror = () => no(Error("could not make a test career")); w.onmessage = m => { const j = JSON.parse(m.data); if (j.t === "hi") w.send(JSON.stringify({ q: "hello", key, n: name, c: 2 })); else if (j.t === "me") { w.close(); ok(); } }; setTimeout(() => no(Error("no answer for a test career")), 8000); });
    return key;
  };
  const other = await career("Second", 1), other2 = await career("Third", 2);
  a = await start("10-import-not-saved", own + type(other) + "kuse.click();await nap(1500);" + said, "store");
  row("Import that cannot be saved leaves the career open", a.mark === first && /could not save the key/.test(a.k || ""), a.k || a.error);
  a = await start("11-import-asks", own + type(other) + "return {mark:MARK(game.careerKey()),k:kmsg.textContent.replace(/career key.*/,''),use:kuse.textContent}");
  row("A good key asks before it replaces a career", a.mark === first && a.use === "Replace career", a.k || a.error);
  a = await start("11b-fast-taps", own + `kin.value=${JSON.stringify(other)};kin.dispatchEvent(new Event('input'));kuse.click();kuse.click();kuse.click();await nap(2000);` + "return {mark:MARK(game.careerKey()),k:kmsg.textContent.replace(/career key.*/,''),use:kuse.textContent}");
  row("Three quick taps still only ask", a.mark === first && a.use === "Replace career", a.k || a.error);
  a = await start("12-import", own + type(other) + "kuse.click();await nap(1500);" + said); const second = a.mark;
  row("Second press opens the other career", second !== first && second !== "none" && /Welcome back/.test(a.k || ""), a.k || a.error);
  a = await start("13-import-relaunch", own + said); row("Cold relaunch keeps the imported career", a.mark === second, a.error || a.msg);
  a = await start("13b-import-not-confirmed", own + type(other2) + "kuse.click();await nap(1500);" + said, "verify");
  row("Saved but not confirmed: no career stays open", a.mark === "none" && /could not confirm which career/.test(a.msg || ""), a.msg || a.error);
  row("The warning is in view and the old career's page is put away", a.seen === true && a.stats === false && a.name === "My career", `${a.name}, stats shown: ${a.stats}`);
  // straight to the lake, without opening the career page: the saved name, colour and XP must come through unchanged
  const stored = async () => { const j = await (await fetch(`http://localhost:${PORT}/api/me`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: other2 }) })).json(); return `${j.name}, colour ${j.color}, ${j.xp} XP`; };
  const join = "await till(()=>!bon.disabled,15000);bon.click();document.querySelectorAll('#lakes button')[0].click();bgo.click();const ok=await till(()=>game.s.st==='play'&&game.NET.me,100000);await nap(800);return {ok,mark:MARK(game.careerKey())}";
  const before = await stored(); a = await start("13c-relaunch-join", join); const third = a.mark; let now = await stored();
  row("Cold relaunch, straight to the lake: the career that was really saved", a.ok === true && third !== "none" && third !== first && third !== second, a.error || a.screen);
  row("Its name, colour and XP are unchanged after joining", now === before, `${before} -> ${now}`);
  a = await start("13d-career", own + said); row("Its page has its own name", a.mark === third && a.name === "Third" && a.nick === "Third", a.name);
  const bundle = [app, "build/Build/Products/Debug-iphonesimulator/App.app"].join("/"), again = () => { sim("uninstall", device, ID); sim("install", device, bundle); };
  again(); a = await start("14-reinstalled", own + said);
  row("App deleted and installed again: same career, same name", a.mark === third && a.name === "Third", a.error || a.name);
  again(); a = await start("15-reinstalled-join", join); now = await stored();
  row("Installed again, straight to the lake: name, colour and XP unchanged", a.ok === true && a.mark === third && now === before, `${before} -> ${now}`);
  // the career is deleted for good: first the Keychain refuses to let the key go, then a normal start tidies up, then a new career by choice
  const slot = "let v={};try{v=await Capacitor.nativePromise('CareerVault','read',{})}catch(e){v={state:'closed'}};";
  a = await start("16-delete", own + "pdel.open=true;await nap(700);const who=dwho.textContent;dyes.click();await till(()=>/was deleted/.test(pmsg.textContent),15000);await nap(500);" + slot + "return {who,msg:pmsg.textContent,state:v.state,offer:!knew.hidden,mark:MARK(game.careerKey())}", "remove");
  row("Delete my career names it and says so when it is done, also if the Keychain keeps the key", /^Third, level/.test(a.who || "") && /was deleted.*still saved on this iPhone/.test(a.msg || "") && a.state === "found" && a.offer === true && a.mark === "none", a.error || a.msg);
  a = await start("17-delete-relaunch", "await till(()=>!bon.disabled,15000);await nap(1500);" + slot + "bon.click();document.querySelectorAll('#lakes button')[0].click();bgo.click();await nap(1500);return {state:v.state,msg:pmsg.textContent,offer:!knew.hidden}");
  row("The next start removes the key; going online makes no new career", a.state === "empty" && a.screen === "title" && /was deleted/.test(a.msg || "") && a.offer === true, a.error || `${a.state}: ${a.msg}`);
  a = await start("18-new-career", own + "knew.click();await till(()=>!pbody.hidden,10000);await nap(300);" + slot + said.replace("return {", "return {state:v.state,"));
  row("A new career starts only when asked for, with another key", a.state === "found" && a.mark !== "none" && a.mark !== third, a.error || a.msg);
}
function SHIFT_NOW() { return String(((2000 - Date.now() % 330000) + 330000) % 330000); }
process.exit(rows.every(r => r[1]) ? 0 : 1);
