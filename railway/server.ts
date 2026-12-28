// Thin Ice Fisheree server (Bun): serves the page, relays players, and owns the careers.
// Rules shared with the page (species, spots, events, rarity, levels) are read out of index.html,
// so there is one copy of them.
import { Database } from "bun:sqlite";

const PER = 24, MAXP = 3000, TEST = !!Bun.env.THIN_ICE_TEST;
const ABOUT = "Multiplayer ice fishing on Wisconsin lakes. Find open ice, pitch camp, and get home before it breaks.";
const base = Bun.env.THIN_ICE_BASE!;
const load = async (f: string) => {
  for (let i = 0; ; i++) try { const r = await fetch(base + f); if (!r.ok) throw new Error(f + " " + r.status); return r; }
  catch (e) { if (i > 4) throw e; await Bun.sleep(1000 * (i + 1)); }
};
const PAGE = await (await load("wwwroot/index.html")).text();
const card = new Uint8Array(await (await load("wwwroot/card.jpg")).arrayBuffer());
const block = PAGE.slice(PAGE.indexOf("/* shared:start"), PAGE.indexOf("/* shared:end"));
const S = new Function(block + ";return{clamp,SP,LV,SPK,SHAPE,LN,HOME,HX,DAY,GAP,roundSeed,eventSeed,spotsFor,eventFor,eventLive,rollFish,rollMystery,rarity,levelOf,cleanName,inches,LEG,RAR,spoken,titleOf,cleanChat,near2,PROTO,MINPROTO,fits}")();
const { SP, LV, SPK, LEG, DAY, GAP } = S, LAKES = LV.length;

/* ---------- catch cards, drawn with the page's own art code ---------- */
let cards: any = null;
try {
  const C = (globalThis as any).__canvas ?? await import("@napi-rs/canvas");
  for (const [f, n] of [["AlfaSlabOne", "Slab"], ["Pixel", "Pixel"], ["PixelExt", "PixelExt"]]) C.GlobalFonts.register(Buffer.from(await (await load(`fonts/${f}.ttf`)).arrayBuffer()), n);
  const art = PAGE.slice(PAGE.indexOf("/* art:start"), PAGE.indexOf("/* art:end"));
  const paint = new Function(block + ";let g;" + art + ";return cardArt")();
  cards = (q: any) => { const c = C.createCanvas(1200, 630); paint(c.getContext("2d"), (w: number, h: number) => C.createCanvas(w, h), q); return c.encodeSync("png"); };
} catch (e) { console.error("Catch cards are off", e); }

/* ---------- storage ---------- */
const dir = Bun.env.RAILWAY_VOLUME_MOUNT_PATH || Bun.env.THIN_ICE_DATA || "";
let temp = !dir, db: Database;
try { db = new Database(dir ? dir + "/careers.sqlite" : ":memory:", { create: true }); db.exec("PRAGMA journal_mode=WAL"); }
catch (e) { console.error("Career store could not open, using memory", e); temp = true; db = new Database(":memory:"); }
db.exec(`PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, kh TEXT UNIQUE NOT NULL, name TEXT NOT NULL, color INTEGER NOT NULL DEFAULT 0, xp INTEGER NOT NULL DEFAULT 0,
  fish INTEGER NOT NULL DEFAULT 0, lb REAL NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, bigwins INTEGER NOT NULL DEFAULT 0, rarewins INTEGER NOT NULL DEFAULT 0,
  earned REAL NOT NULL DEFAULT 0, rescues INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS species(pid TEXT NOT NULL, s TEXT NOT NULL, v TEXT NOT NULL, n INTEGER NOT NULL, best REAL NOT NULL, lake INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(pid,s,v));
CREATE TABLE IF NOT EXISTS junk(pid TEXT NOT NULL, j INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(pid,j));
CREATE TABLE IF NOT EXISTS catches(id INTEGER PRIMARY KEY, pid TEXT NOT NULL, s TEXT NOT NULL, v TEXT NOT NULL, w REAL NOT NULL, lake INTEGER NOT NULL, rd INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS catch_rec ON catches(s,w); CREATE INDEX IF NOT EXISTS catch_lake ON catches(lake,s,w); CREATE INDEX IF NOT EXISTS catch_at ON catches(at);
CREATE TABLE IF NOT EXISTS awards(id INTEGER PRIMARY KEY, rd INTEGER NOT NULL, lake INTEGER NOT NULL, kind TEXT NOT NULL, pid TEXT NOT NULL, detail TEXT NOT NULL, at INTEGER NOT NULL);`);
for (const t of ["ALTER TABLE species ADD COLUMN cid INTEGER", "ALTER TABLE catches ADD COLUMN rec TEXT", "ALTER TABLE catches ADD COLUMN pb INTEGER", "ALTER TABLE players ADD COLUMN silver INTEGER NOT NULL DEFAULT 0", "ALTER TABLE players ADD COLUMN bronze INTEGER NOT NULL DEFAULT 0", "CREATE INDEX award_at ON awards(at)"]) try { db.exec(t); } catch { /* already there */ }
db.exec("UPDATE species SET cid=(SELECT id FROM catches c WHERE c.pid=species.pid AND c.s=species.s AND c.v=species.v AND c.w=species.best ORDER BY id LIMIT 1) WHERE cid IS NULL");
db.query("DELETE FROM players WHERE fish=0 AND seen<?").run(Date.now() - 30 * 864e5);
const Q = {
  byKey: db.query("SELECT * FROM players WHERE kh=?"), byId: db.query("SELECT * FROM players WHERE id=?"),
  add: db.query("INSERT OR IGNORE INTO players(id,kh,name,color,created,seen) VALUES(?,?,?,?,?,?)"),
  seen: db.query("UPDATE players SET name=?,color=?,seen=? WHERE id=?"),
  gain: db.query("UPDATE players SET xp=xp+?,fish=fish+?,lb=lb+? WHERE id=?"),
  xp: db.query("SELECT xp FROM players WHERE id=?"),
  sp: db.query("SELECT s,v,n,best,lake,at,cid FROM species WHERE pid=?"), best: db.query("SELECT MAX(best) b FROM species WHERE pid=? AND s=?"),
  spUp: db.query("INSERT INTO species(pid,s,v,n,best,lake,at,cid) VALUES(?1,?2,?3,1,?4,?5,?6,?7) ON CONFLICT(pid,s,v) DO UPDATE SET n=n+1, lake=CASE WHEN ?4>best THEN ?5 ELSE lake END, at=CASE WHEN ?4>best THEN ?6 ELSE at END, cid=CASE WHEN ?4>best THEN ?7 ELSE cid END, best=MAX(best,?4)"),
  has: db.query("SELECT 1 FROM species WHERE pid=? AND s=? AND v=?"),
  jk: db.query("SELECT j,n FROM junk WHERE pid=?"), hasJ: db.query("SELECT 1 FROM junk WHERE pid=? AND j=?"),
  jkUp: db.query("INSERT INTO junk VALUES(?,?,1) ON CONFLICT(pid,j) DO UPDATE SET n=n+1"),
  catchIn: db.query("INSERT INTO catches(pid,s,v,w,lake,rd,at,rec,pb) VALUES(?,?,?,?,?,?,?,?,?)"),
  one: db.query("SELECT c.*,p.name,p.color FROM catches c JOIN players p ON p.id=c.pid WHERE c.id=?"),
  recLake: db.query("SELECT MAX(w) w, COUNT(*) n FROM catches WHERE lake=? AND s=?"), recAll: db.query("SELECT MAX(w) w FROM catches WHERE s=?"),
  topLake: db.query("SELECT c.id,c.s,c.v,c.w,c.at,c.pid,p.name FROM catches c JOIN players p ON p.id=c.pid WHERE c.lake=? AND c.s=? AND p.name<>'Server test' ORDER BY c.w DESC, c.id LIMIT 1"),
  topWeek: db.query("SELECT c.id,c.s,c.v,c.w,c.at,c.pid,p.name FROM catches c JOIN players p ON p.id=c.pid WHERE c.at>? AND c.lake=? AND c.s=? AND p.name<>'Server test' ORDER BY c.w DESC, c.id LIMIT 1"),
  firstLeg: db.query("SELECT p.name, (SELECT COUNT(*) FROM catches WHERE lake=?1 AND s=?2) n FROM catches c JOIN players p ON p.id=c.pid WHERE c.lake=?1 AND c.s=?2 ORDER BY c.id LIMIT 1"),
  champs: db.query("SELECT a.pid,p.name,COUNT(*) n FROM awards a JOIN players p ON p.id=a.pid WHERE a.lake=? AND a.kind='champ' GROUP BY a.pid ORDER BY n DESC, MIN(a.id) LIMIT 3"),
  lastWin: db.query("SELECT a.pid,a.lake,a.detail,a.at,p.name FROM awards a JOIN players p ON p.id=a.pid WHERE a.kind='champ' AND a.lake=? ORDER BY a.id DESC LIMIT 1"),
  recent: db.query("SELECT a.pid,a.lake,a.detail,a.at,p.name FROM awards a JOIN players p ON p.id=a.pid WHERE a.kind='champ' ORDER BY a.id DESC LIMIT 6"),
  cups: db.query("SELECT a.pid,p.name,SUM(a.kind='champ') g,SUM(a.kind='second') s,SUM(a.kind='third') b FROM awards a JOIN players p ON p.id=a.pid WHERE a.at>? AND a.kind IN ('champ','second','third') GROUP BY a.pid ORDER BY g DESC,s DESC,b DESC LIMIT 6"),
  plus: db.query("UPDATE players SET xp=xp+? WHERE id=?"),
  earn: db.query("UPDATE players SET earned=earned+? WHERE id=?"), resc: db.query("UPDATE players SET rescues=rescues+1,xp=xp+30 WHERE id=?"),
  award: db.query("INSERT INTO awards(rd,lake,kind,pid,detail,at) VALUES(?,?,?,?,?,?)"),
};
const win: any = { champ: ["wins", 150], second: ["silver", 100], third: ["bronze", 70], big: ["bigwins", 120], rare: ["rarewins", 80] };
const winQ: any = Object.fromEntries(Object.entries(win).map(([k, [c]]: any) => [k, db.query(`UPDATE players SET ${c}=${c}+1,xp=xp+? WHERE id=?`)]));
const sha = (t: string) => new Bun.CryptoHasher("sha256").update(t).digest("hex");
const KEY = /^[0-9A-HJKMNP-TV-Z]{20}$/;
const profile = (p: any) => {
  const species = Q.sp.all(p.id) as any[];
  return { id: p.id, name: p.name, color: p.color, xp: p.xp, fish: p.fish, lb: p.lb, wins: p.wins, silver: p.silver, bronze: p.bronze, bigwins: p.bigwins, rarewins: p.rarewins, earned: p.earned,
    rescues: p.rescues, since: p.created, species, junk: Q.jk.all(p.id), big: species.reduce((a, q) => !a || q.best > a.best ? q : a, null), temp };
};
/* who has been winning, for the lake picker */
let wins1: any = null, winsT = 0;
function winners() {
  if (wins1 && Date.now() < winsT) return wins1; winsT = Date.now() + 5000; const f = (q: any) => q && { pid: q.pid, name: q.name, lake: q.lake, at: q.at, pt: JSON.parse(q.detail).pt || 0 };
  return wins1 = { last: LV.map((_: any, i: number) => f(Q.lastWin.get(i)) || null), win: { recent: Q.recent.all().map(f), week: Q.cups.all(Date.now() - 7 * 864e5) } };
}
/* the public record board of one lake; rebuilt at most every few seconds */
const boards = new Map<number, [number, any]>();
function board(lake: number) {
  const c = boards.get(lake), n = Date.now(); if (c && n < c[0]) return c[1];
  const top: any[] = [], week: any[] = [];
  for (const s of [...SPK, "leg" + lake]) { const t: any = Q.topLake.get(lake, s); if (!t) continue; if (s.startsWith("leg")) { const f: any = Q.firstLeg.get(lake, s); t.first = f.name; t.n = f.n; } top.push(t); const w = Q.topWeek.get(n - 7 * 864e5, lake, s); if (w) week.push(w); }
  const b = { top, week, champs: Q.champs.all(lake) }; boards.set(lake, [n + 4000, b]); return b;
}
/* simple per-address limits */
const hits = new Map<string, [number, number]>();
const allow = (k: string, max: number, ms: number) => { const n = Date.now(), h = hits.get(k); if (!h || n > h[1]) { hits.set(k, [1, n + ms]); return true; } return ++h[0] <= max; };
setInterval(() => { const n = Date.now(); for (const [k, h] of hits) if (n > h[1]) hits.delete(k); }, 60000);
const ipOf = (q: Request) => q.headers.get("x-real-ip") || (q.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";

/* ---------- rounds and issued fish ---------- */
const BUILD = sha(PAGE).slice(0, 10);
const SHIFT = TEST ? Number(Bun.env.THIN_ICE_SHIFT || 0) : 0;
const clock = () => { const s = (Date.now() + SHIFT) / 1000, rd = Math.floor(s / (DAY + GAP)); return { rd, T: s - rd * (DAY + GAP) }; };
type Issue = { rd: number, lake: number, sid: string, f: Map<string, any>, n: number, ev: Set<number>, leg?: boolean, last: number, start: number, v: number, saved: number };
const issues = new Map<string, Issue>();
const spotCache = new Map<string, any>();
const spots = (lake: number, rd: number) => { const k = lake + ":" + rd; if (!spotCache.has(k)) { if (spotCache.size > 40) spotCache.clear(); spotCache.set(k, S.spotsFor(lake, S.roundSeed(lake, rd))); } return spotCache.get(k); };
const wire = (id: string, f: any) => f.my ? [id, f.leg ? -2 : -1, f.pull, f.hx, f.l] : [id, SPK.indexOf(f.s), f.w, f.hx, f.l, f.v];
const give = (is: Issue, f: any) => { const id = (is.n++).toString(36) + "." + is.sid; is.f.set(id, f); return wire(id, f); };
function issue(pid: string, lake: number, rd: number) {
  let is = issues.get(pid);
  if (is && is.rd === rd && is.lake === lake) return { is, list: [...is.f].filter(([, f]) => !f.done).map(([id, f]) => wire(id, f)) };
  is = { rd, lake, sid: crypto.randomUUID().slice(0, 6), f: new Map(), n: 1, ev: new Set(), last: 0, start: Date.now(), v: 0, saved: 0 };
  issues.set(pid, is); const HS = spots(lake, rd), list: any[] = [];
  for (let l = 0; l < S.LN; l++) for (const [s, n, a, b] of LV[lake].f) for (let i = 0; i < Math.round(n * 1.7); i++) list.push(give(is, S.rollFish(Math.random, lake, l, HS, s, a, b)));
  for (let i = 0; i < 4; i++) list.push(give(is, S.rollMystery(Math.random, lake, HS)));
  return { is, list };
}
setInterval(() => { const { rd } = clock(); for (const [k, v] of issues) if (v.rd < rd) issues.delete(k); }, 60000);

/* ---------- legends: at most one per lake per day, and only the first angler to land it gets it ---------- */
const legs = new Map<string, any>();
function legend(lake: number, rd: number) {
  const k = rd + ":" + lake; if (legs.has(k)) return legs.get(k); if (legs.size > 60) legs.clear();
  const h = spots(lake, rd)[Math.floor(Math.random() * 10)], z = LEG[lake], u = Math.random();
  const g = TEST || Math.random() < .25 ? { from: TEST ? 0 : 30 + Math.random() * 130, l: h.l, hx: Math.round(h.x), w: Math.round((z.w[0] + (z.w[1] - z.w[0]) * u) * 100) / 100, out: false, got: false } : null;
  legs.set(k, g); return g;
}
const legFish = (lake: number, g: any) => ({ my: 1, leg: 1, s: "leg" + lake, v: "", w: g.w, pull: g.w, hx: g.hx, l: g.l, ref: g });
function legendTick(rd: number, T: number) {
  if (T >= DAY - 30) return;
  for (let lake = 0; lake < LAKES; lake++) {
    if (!rooms.some(r => r.lake === lake && r.rd === rd)) continue; const g = legend(lake, rd); if (!g || g.out || T < g.from) continue; g.out = true;
    for (const r of rooms) if (r.lake === lake) for (const w of r.ps.values()) { const is = issues.get(w.data.pid); if (is && is.rd === rd && is.lake === lake && !is.leg) { is.leg = true; put(w, JSON.stringify({ t: "evf", k: -1, f: [give(is, legFish(lake, g))] })); } }
  }
}

let rooms: any[] = [], total = 0;
const put = (ws: any, t: string) => { if (ws.getBufferedAmount() > 600000) ws.terminate(); else ws.send(t); };
const tell = (r: any, o: any, but?: any) => { const t = JSON.stringify(o); for (const w of r.ps.values()) if (w !== but) put(w, t); };
const resOf = (r: any, rd: number) => { if (r.rd !== rd) { r.rd = rd; r.res = new Map(); r.big = null; r.rare = null; r.done = false; } return r.res; };
const sendMe = (ws: any) => { const p: any = Q.byId.get(ws.data.pid); if (p) put(ws, JSON.stringify({ t: "me", id: p.id, xp: p.xp })); if (p) { const lv = S.levelOf(p.xp); if (ws.data.s.lv !== lv) { ws.data.s.lv = lv; (ws.data.c ??= {}).lv = lv; } } };
const wsOf = (pid: string) => { const o: any[] = []; for (const r of rooms) for (const w of r.ps.values()) if (w.data.pid === pid) o.push(w); return o; };

/* The server chose this fish and its weight. It only counts if the player was there and had time to land it. */
const land = db.transaction((d: any, is: Issue, f: any, rd: number) => {
  const at = Date.now(), pid = d.pid;
  if (f.j != null) { const neu = !Q.hasJ.get(pid, f.j); Q.jkUp.run(pid, f.j); const xp = neu ? 40 : 15; Q.gain.run(xp, 0, 0, pid); is.v += 40; return { j: f.j, neu, xp, rar: 1 }; }
  const neu = !Q.has.get(pid, f.s, f.v), old = (Q.best.get(pid, f.s) as any)?.b ?? 0, pb = f.w > old;
  const L: any = Q.recLake.get(d.room.lake, f.s), G: any = Q.recAll.get(f.s), rec = L.n >= 5 && f.w > L.w ? (f.w > G.w ? "world" : "lake") : "";
  const rar = S.rarity(f.s, f.v, f.w), xp = 10 + [0, 6, 30, 90, 400][rar] + Math.round(20 * Math.min(1.5, f.w / SP[f.s].w[1])) + (neu ? 60 : pb ? 20 : 0) + (rec ? 80 : 0);
  const cid = Number(Q.catchIn.run(pid, f.s, f.v, f.w, d.room.lake, rd, at, rec, pb && old > 0 ? 1 : 0).lastInsertRowid); Q.spUp.run(pid, f.s, f.v, f.w, d.room.lake, at, cid); Q.gain.run(xp, 1, f.w, pid);
  is.v += 10 + f.w * SP[f.s].p + (f.v ? 60 : 0); if (f.v) is.v += 60; if (f.leg) is.v += 200;
  return { s: f.s, v: f.v, w: f.w, rar, xp, neu, pb: pb && old > 0, rec, cid };
});
const quiet = new Map<string, number>(), muters = new Map<string, [string, number][]>();
const spotOf = (s: any) => ({ x: Number(s.x) || 0, l: Number(s.l) || 0, v: typeof s.v === "number" ? s.v : null });
setInterval(() => { const n = Date.now(); for (const [k, t] of quiet) if (n > t) quiet.delete(k); for (const [k, m] of muters) if (m.every(q => n - q[1] > 36e5)) muters.delete(k); }, 6e5);
function command(ws: any, j: any) {
  const d = ws.data, r = d.room, { rd, T } = clock(), now = Date.now();
  if (j.q === "hello") {
    if (d.pid || typeof j.key !== "string" || !KEY.test(j.key)) return;
    const kh = sha("key:" + j.key), id = sha("id:" + j.key).slice(0, 12), name = S.cleanName(j.n), c = S.clamp(Math.round(Number(j.c) || 0), 0, 5);
    if (!Q.byKey.get(kh)) { if (!allow("new:" + d.ip, 200, 36e5)) return; Q.add.run(id, kh, name, c, now, now); } else Q.seen.run(name, c, now, id);
    d.pid = id; d.name = name; d.s.pid = id; (d.c ??= {}).pid = id; return sendMe(ws);
  }
  if (!d.pid) return;
  if (j.q === "chat") {
    const no = (why: string) => put(ws, JSON.stringify({ t: "nosay", why })), c = S.cleanChat(j.m); if (c.why) return no(c.why);
    if (now < (quiet.get(d.pid) || 0)) return no("quiet");
    if (!allow("say:" + d.pid, 5, 12000) || !allow("sayip:" + d.ip, 40, 12000) || c.m === d.lastSay && now - d.lastAt < 15000) return no("fast");
    const to = "x" in d.s ? [...r.ps.values()].filter((w: any) => w !== ws && w.data.pid && "x" in w.data.s && S.near2(spotOf(d.s), spotOf(w.data.s))) : [];
    if (!to.length) return no("alone");
    d.lastSay = c.m; d.lastAt = now; const t = JSON.stringify({ t: "chat", id: d.id, pid: d.pid, n: d.name, m: c.m }); for (const w of to) put(w, t); return put(ws, JSON.stringify({ t: "said", m: c.m }));
  }
  if (j.q === "mute") {
    /* three different connections muting the same person within an hour turns that person's chat off for half an hour */
    if (typeof j.pid !== "string" || j.pid === d.pid || ![...r.ps.values()].some((w: any) => w.data.pid === j.pid)) return;
    const m = (muters.get(j.pid) || []).filter(q => now - q[1] < 36e5 && q[0] !== d.ip); m.push([d.ip, now]); muters.set(j.pid, m); if (m.length >= 3) { quiet.set(j.pid, now + 18e5); muters.delete(j.pid); } return;
  }
  if (j.q === "start") { const { is, list } = issue(d.pid, r.lake, rd); resOf(r, rd); const g = legend(r.lake, rd); if (g && g.out && !g.got && !is.leg) { is.leg = true; list.push(give(is, legFish(r.lake, g))); }
    return put(ws, JSON.stringify({ t: "fish", rd, sid: is.sid, f: list.filter(q => { const f = is.f.get(q[0]); return !f.ref || !f.ref.got; }), big: r.big })); }
  const is = issues.get(d.pid); if (!is || is.lake !== r.lake) { if (j.q === "land") put(ws, JSON.stringify({ t: "got", id: j.id, ok: false })); return; }
  if (j.q === "event") {
    const k = Number(j.k); if (!Number.isInteger(k) || is.rd !== rd || is.ev.has(k) || !(S.eventLive(k, T, DAY) || S.eventLive(k, T + 1.5, DAY))) return;
    is.ev.add(k); const HS = spots(r.lake, rd), e = S.eventFor(S.eventSeed(r.lake, rd), k, r.lake, HS), f: any[] = [];
    for (let i = 0; i < (e.ty === "gold" ? 1 : e.ty === "frenzy" ? 7 : 0); i++) f.push(give(is, { ...S.rollFish(Math.random, r.lake, e.spot.l, HS, e.sp, .3, .9), v: e.ty === "gold" ? "golden" : "", hx: Math.round(e.spot.x), ev: k }));
    return put(ws, JSON.stringify({ t: "evf", k, f }));
  }
  if (j.q === "hook") { const f = is.f.get(j.id); if (f && !f.done && (TEST || d.s.l === f.l && Math.abs(d.s.x - f.hx) < 1500)) f.hook = now; return; }
  if (j.q === "land") {
    const f = is.f.get(j.id); if (f?.done) return put(ws, JSON.stringify(f.done));
    const x = d.s.x, need = 700 + (f ? Math.min(2600, (f.my ? f.pull : f.w) * 130) : 0);
    const why = !f ? "unknown" : f.ref?.got ? "gone" : is.rd !== rd || T > DAY + 4 ? "late" : !f.hook || now - f.hook < need ? "fast" : now - is.last < 1500 ? "rate" : now < (d.sus || 0) ? "moved" : d.s.l !== f.l || Math.abs(x - f.hx) > 1500 ? "far" : "";
    if (why && !(TEST && (why === "moved" || why === "far"))) { console.warn("land refused", why, d.pid); return put(ws, JSON.stringify({ t: "got", id: j.id, ok: false, why })); }
    if (f.ref) f.ref.got = true;
    is.last = now; const g = land(d, is, f, rd), add: any[] = [];
    if (!f.my && !f.ev) add.push(give(is, S.rollFish(Math.random, r.lake, f.l, spots(r.lake, rd), f.s, f.a, f.b)));
    f.done = { t: "got", id: j.id, ok: true, my: f.my ? 1 : 0, ...g }; put(ws, JSON.stringify({ ...f.done, add })); sendMe(ws);
    if (g.j != null) return;
    const res = resOf(r, rd), me = res.get(d.pid) || { n: d.name, pid: d.pid, pt: 0, cnt: 0 }; me.n = d.name; me.c = S.clamp(Math.round(Number(d.s.c) || 0), 0, 5); me.cnt++; res.set(d.pid, me);
    const c = { n: d.name, pid: d.pid, s: g.s, v: g.v, w: g.w, rar: g.rar, at: now };
    if (!r.big || g.w > r.big.w) { r.big = c; tell(r, { t: "big", ...c }); }
    const ratio = (q: any) => q.rar * 10 + q.w / SP[q.s].w[1]; if (!r.rare || ratio(c) > ratio(r.rare)) r.rare = c;
    if (f.leg) { for (const q of rooms) if (q.lake === r.lake) tell(q, { t: "legdone", lake: r.lake, pid: d.pid, n: d.name, w: g.w }); }
    else if (g.rec) tell(r, { t: "news", k: g.rec, n: d.name, s: g.s, v: g.v, w: g.w }, ws); else if (g.rar >= 3) tell(r, { t: "news", n: d.name, s: g.s, v: g.v, w: g.w }, ws);
    return;
  }
  if (j.q === "home") {
    if (!Array.isArray(j.ids) || d.s.l !== S.HOME || d.s.x > S.HX + 90 || is.rd !== rd) return;
    const f = [...new Set(j.ids.slice(0, 80))].map((i: any) => is.f.get(i)).filter((f: any) => f?.done && !f.sold && f.s); if (!f.length) return;
    const m = Math.min(2, 1 + (f.length - 1) * .12); let pay = 0; for (const q of f) { q.sold = 1; pay += q.w * SP[q.s].p * m; } Q.earn.run(Math.round(pay), d.pid); return;
  }
  if (j.q === "saved") {
    const o = r.ps.get(j.by); if (!o || !o.data.pid || o.data.pid === d.pid || now - (d.swam || 0) > 20000 || now - is.saved < 20000 || o.data.s.l !== d.s.l || Math.abs(o.data.s.x - d.s.x) > 300) return;
    is.saved = now; d.swam = 0; Q.resc.run(o.data.pid); put(o, JSON.stringify({ t: "resc", n: d.name })); sendMe(o);
  }
}
/* end of a round. A cup means somebody finished behind you: two anglers play for one cup, three for two, four or more for three. */
const CASH = [40, 25, 15], runs = new Map<string, [number, number]>();
function sunset(r: any, rd: number) {
  r.done = true; const res = [...r.res.values()]; const at = Date.now();
  const rank = res.filter(q => q.pt > 0).sort((a, b) => b.pt - a.pt || (a.ptAt || 0) - (b.ptAt || 0)), cups = Math.min(3, Math.max(0, res.length - 1), rank.length);
  tell(r, { t: "end", rd, top: rank.slice(0, 20).map((q, i) => ({ n: q.n, pid: q.pid, c: q.c, pt: q.pt, cup: i < cups })), big: r.big, rare: r.rare }); if (!res.length) return;
  const xp = new Map<string, number>(), plus = (p: string, n: number) => xp.set(p, (xp.get(p) || 0) + n);
  db.transaction(() => {
    for (const q of res) { Q.plus.run(20, q.pid); plus(q.pid, 20); }
    if (res.length < 2) return;
    ["champ", "second", "third"].slice(0, cups).forEach((k, i) => { const q = rank[i]; winQ[k].run(win[k][1], q.pid); plus(q.pid, win[k][1]); Q.award.run(rd, r.lake, k, q.pid, JSON.stringify({ pt: q.pt }), at); });
    for (const k of ["big", "rare"]) { const q = r[k]; if (!q) continue; winQ[k].run(win[k][1], q.pid); plus(q.pid, win[k][1]); Q.award.run(rd, r.lake, k, q.pid, JSON.stringify({ s: q.s, v: q.v, w: q.w }), at); }
  })();
  winsT = 0;
  for (const q of res) {
    const i = rank.indexOf(q), cup = i >= 0 && i < cups ? i + 1 : 0; let run = 0;
    if (cup) { const o = runs.get(q.pid); run = o && o[0] === rd - 1 ? o[1] + 1 : 1; runs.set(q.pid, [rd, run]); }
    for (const w of wsOf(q.pid)) { put(w, JSON.stringify({ t: "prize", rd, place: i + 1, of: res.length, cup, xp: xp.get(q.pid) || 0, cash: 10 + (cup ? CASH[cup - 1] : 0), run })); sendMe(w); }
  }
  if (runs.size > 5000) for (const [k, o] of runs) if (o[0] < rd - 1) runs.delete(k);
}

/* ---------- web ---------- */
const html = (o: string) => PAGE.replace("</title>", `</title>
<meta name="description" content="${ABOUT}"><meta property="og:type" content="website"><meta property="og:url" content="${o}/"><meta property="og:title" content="Thin Ice Fisheree"><meta property="og:description" content="${ABOUT}"><meta property="og:image" content="${o}/card.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Thin Ice Fisheree"><meta name="twitter:description" content="${ABOUT}"><meta name="twitter:image" content="${o}/card.jpg">`);
const cache = new Map<string, Uint8Array>(), drawn = new Map<number, any>();
/* ---------- the address used in shared links ----------
   Set THIN_ICE_PUBLIC_URL (for example https://thinicefisheree.com) once the domain points here. It is only used after this server has
   fetched its own newest catch cards through that address and got the right cards back; until then links keep the address people came in on. */
const PUBLIC = (Bun.env.THIN_ICE_PUBLIC_URL || "").trim().replace(/\/+$/, ""), RUN = crypto.randomUUID().slice(0, 8);
let shareBase = "";
async function checkShare() {
  if (!PUBLIC) return; const ok = /^https:\/\/[\w.-]+$/.test(PUBLIC) || TEST && /^http:\/\/[\w.:-]+$/.test(PUBLIC); let why = ok ? "" : "it must look like https://example.com";
  const get = (u: string) => fetch(u, { redirect: "manual", signal: AbortSignal.timeout(8000) });
  if (ok) try {
    if (((await (await get(PUBLIC + "/api/run")).json()) as any).run !== RUN) throw new Error("it leads to a different server");
    for (const c of db.query("SELECT id FROM catches ORDER BY id DESC LIMIT 3").all() as any[]) {
      const row: any = Q.one.get(c.id); if (!row) continue; const a = await get(`${PUBLIC}/c/${c.id}`), t = await a.text(), want = cardPage(row, PUBLIC);
      if (a.status !== 200 || !t.includes(`/c/${c.id}.png"`) || t.match(/<title>(.*?)<\/title>/)?.[1] !== want.match(/<title>(.*?)<\/title>/)?.[1]) throw new Error("card " + c.id + " did not come back right");
      if (cards) { const p = await get(`${PUBLIC}/c/${c.id}.png`); if (p.status !== 200 || !(p.headers.get("content-type") || "").includes("image/png")) throw new Error("picture " + c.id + " did not load"); }
    }
  } catch (e: any) { why = e.message || String(e); }
  const next = why ? "" : PUBLIC; if (next !== shareBase || why) console.log(why ? `Shared links keep their old address, ${PUBLIC} was not accepted: ${why}` : `Shared links now use ${PUBLIC}`); shareBase = next;
}
setTimeout(checkShare, 4000); setInterval(checkShare, 10 * 60000);
const originOf = (q: Request) => { if (shareBase) return shareBase; const h = q.headers.get("host") || ""; return /^[\w.:-]+$/.test(h) ? (q.headers.get("x-forwarded-proto") === "https" ? "https://" : "http://") + h : ""; };
const esc = (t: string) => t.replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const facts = (c: any) => ({ s: c.s, v: c.v, w: c.w, lake: c.lake, name: S.cleanName(c.name), color: c.color, rar: S.rarity(c.s, c.v, c.w), rec: c.rec || "", pb: !!c.pb, date: new Date(c.at).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" }) });
function cardPage(c: any, o: string) {
  const f = facts(c), leg = SP[c.s].leg != null, t = esc(`${f.name} landed ${leg ? SP[c.s].n : "a " + c.w.toFixed(1) + " lb " + S.spoken(c.s, c.v)}`), d = esc(`${LV[c.lake].n}, ${f.date}. Think you can beat it? Play free in your browser.`), u = `${o}/c/${c.id}`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t}</title><meta name="description" content="${d}"><meta property="og:type" content="website"><meta property="og:url" content="${u}"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:image" content="${u}.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${t}"><meta name="twitter:description" content="${d}"><meta name="twitter:image" content="${u}.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Alfa+Slab+One&family=Barlow:wght@500;700&display=swap"><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#10223a;color:#f4f8fa;font:500 18px/1.5 Barlow,sans-serif;display:grid;align-content:center;justify-items:center;gap:22px;padding:20px 16px;text-align:center}img{width:min(1000px,100%);height:auto;border-radius:8px;display:block}h1{font:400 clamp(26px,5vw,42px)/1.1 "Alfa Slab One",serif;margin:0}p{margin:0}a{background:#ff6a1f;color:#1c0d02;font-weight:700;font-size:21px;padding:15px 30px;border-radius:6px;text-decoration:none;box-shadow:0 5px 0 #a83a05}</style></head>
<body><img src="${u}.png" width="1200" height="630" alt="${t}"><h1>${t}</h1><p>${d}</p><a href="/">Go fishing</a></body></html>`;
}
const KEYS = new Set("n c rd x l y f m w r hd lb cp sn tp oh bk ch v a pt lc rc".split(" "));
const json = (o: any, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });

/* The iPhone app's page has its own origin. Only these may call the API from another address; every other site stays shut out.
   THIN_ICE_MIN_PROTO can raise the oldest accepted rules version without a new release. */
const APPS = new Set(["capacitor://localhost", ...(TEST ? (Bun.env.THIN_ICE_APP_ORIGINS || "").split(",").filter(Boolean) : [])]);
const MAX = S.PROTO, MIN = Math.min(MAX, Math.max(S.MINPROTO, Math.floor(Number(Bun.env.THIN_ICE_MIN_PROTO) || 0)));
const cors = (q: Request, r: any) => { const o = q.headers.get("origin") || ""; if (r && APPS.has(o)) { r.headers.set("access-control-allow-origin", o); r.headers.append("vary", "origin"); } return r; };

Bun.serve({
  port: Number(Bun.env.PORT || 3000), maxRequestBodySize: 4096,
  async fetch(q, srv) {
    const p = new URL(q.url).pathname;
    if (!p.startsWith("/api/") && !/^\/c\/\d{1,12}\.png$/.test(p)) return route(q, srv);
    if (q.method === "OPTIONS") { const r = cors(q, new Response(null, { status: 204 })); if (r.headers.has("access-control-allow-origin")) { r.headers.set("access-control-allow-methods", "GET, POST"); r.headers.set("access-control-allow-headers", "content-type"); r.headers.set("access-control-max-age", "86400"); } return r; }
    return cors(q, await route(q, srv));
  },
  websocket: {
    maxPayloadLength: 4096, idleTimeout: 120,
    open(ws: any) {
      /* refused before anything can be written. Pages from before versions existed only understand "the build changed", which makes them reload. */
      const g = ws.data.gate;
      if (g) { put(ws, JSON.stringify(ws.data.legacy ? { t: "hi", b: crypto.randomUUID().slice(0, 10), id: "", now: Date.now() + SHIFT, peers: {} } : { t: g, min: MIN, max: MAX })); ws.close(g === "old" ? 4001 : 4002, "version"); return; }
      total++; const { lake, ip } = ws.data;
      let r = rooms.filter(r => r.lake === lake && r.ps.size < PER).sort((a, b) => b.ps.size - a.ps.size)[0]; if (!r) rooms.push(r = { lake, ps: new Map(), res: new Map(), rd: -1 });
      const d = { id: crypto.randomUUID().slice(0, 8), s: {}, c: null, room: r, al: 40, last: Date.now(), ip }; ws.data = d;
      const peers: any = {}; for (const w of r.ps.values()) if ("x" in w.data.s) peers[w.data.id] = w.data.s;
      r.ps.set(d.id, ws); put(ws, JSON.stringify({ t: "hi", b: BUILD, min: MIN, max: MAX, id: d.id, now: Date.now() + SHIFT, peers }));
    },
    message(ws: any, m: any) {
      if (ws.data.gate) return;
      const d = ws.data, n = Date.now(); d.al = Math.min(40, d.al + (n - d.last) * .018); d.last = n; if (--d.al < 0) { if (d.al < -100) ws.terminate(); return; }
      let j: any; try { j = JSON.parse(String(m)); } catch { ws.terminate(); return; }
      if (!j || typeof j !== "object" || Array.isArray(j)) return;
      if (j.q) { try { command(ws, j); } catch (e) { console.error("command", j.q, e); } return; }
      const x0 = d.s.x, l0 = d.s.l;
      for (const k of Object.keys(j)) {
        if (!KEYS.has(k)) continue; let v = j[k];
        if (k === "n") { v = S.cleanName(v); d.name = v; }
        if (k === "x" || k === "l") { v = Number(v); if (!Number.isFinite(v)) continue; }
        if (k === "pt") { const is = d.pid && issues.get(d.pid); v = is ? Math.max(0, Math.min(Math.round(Number(v) || 0), Math.round(4.2 * is.v + 500 + (n - is.start) / 400))) : 0;
          if (is) { const { rd } = clock(), q = d.room.rd === rd && !d.room.done && d.room.res.get(d.pid); if (q && v !== q.pt) { q.pt = v; q.ptAt = n; } } }
        if (JSON.stringify({ ...d.s, [k]: v }).length > 6144) continue; d.s[k] = v; (d.c ??= {})[k] = v;
      }
      if (j.m === "swim") d.swam = n;
      /* nobody crosses the lake in a blink; landing is refused for a while after a jump, except going back to the truck */
      if (x0 !== undefined && ("x" in j || "l" in j)) { const gone = Math.hypot(d.s.x - x0, (d.s.l - l0) * 460), dt = (n - (d.moved || n)) / 1000; if (gone > 500 + 620 * Math.min(dt, 10) && !(d.s.l === S.HOME && d.s.x < S.HX + 60)) d.sus = n + 8000; }
      if ("x" in j || "l" in j || !d.moved) d.moved = n;
    },
    close(ws: any) {
      if (ws.data.gate) return; total--; const d = ws.data, r = d.room; if (!r) return; r.ps.delete(d.id);
      if (!r.ps.size) rooms = rooms.filter(x => x !== r); else tell(r, { t: "bye", id: d.id });
    }
  }
});
async function route(q: Request, srv: any): Promise<any> {
    const u = new URL(q.url), host = q.headers.get("host") || "", p = u.pathname;
    if (p === "/ws") {
      let o = ""; try { o = new URL(q.headers.get("origin") || "").host; } catch { }
      if (o !== host && !APPS.has(q.headers.get("origin") || "")) return new Response("", { status: 403 });
      const lake = Number(u.searchParams.get("lake") ?? -1);
      if (!Number.isInteger(lake) || lake < 0 || lake >= LAKES) return new Response("", { status: 400 });
      if (total >= MAXP) return new Response("", { status: 503 });
      return srv.upgrade(q, { data: { lake, ip: ipOf(q), gate: S.fits(u.searchParams.get("p"), MIN, MAX), legacy: !u.searchParams.has("p") } } as any) ? undefined : new Response("", { status: 400 });
    }
    if (p === "/api/run") return json({ run: RUN });
    if (p === "/health") return new Response("ok");
    if (p === "/api/lakes") { const c = Array(LAKES).fill(0); for (const r of rooms) c[r.lake] += r.ps.size; return json({ now: Date.now() + SHIFT, min: MIN, max: MAX, lakes: c, saved: !temp, cards: !!cards, share: shareBase, ...winners() }); }
    const rm = /^\/api\/records\/([0-4])$/.exec(p);
    if (rm) return allow("rec:" + ipOf(q), 90, 60000) ? json(board(Number(rm[1]))) : json({ error: "slow down" }, 429);
    if (p === "/api/me" && q.method === "POST") {
      if (!allow("me:" + ipOf(q), 40, 60000)) return json({ error: "slow down" }, 429);
      let k = ""; try { k = String(((await q.json()) as any).key); } catch { } if (!KEY.test(k)) return json({}, 400);
      const r = Q.byKey.get(sha("key:" + k)); return r ? json(profile(r)) : json({}, 404);
    }
    const m = /^\/api\/player\/([0-9a-f]{12})$/.exec(p);
    if (m) { if (!allow("pl:" + ipOf(q), 120, 60000)) return json({ error: "slow down" }, 429); const r = Q.byId.get(m[1]); return r ? json(profile(r)) : json({}, 404); }
    const cm = /^\/c\/(\d{1,12})(\.png)?$/.exec(p);
    if (cm) {
      const row: any = Q.one.get(Number(cm[1])); if (!row || !cards || !SP[row.s]) return new Response(null, { status: 302, headers: { location: "/" } });
      if (cm[2]) {
        let b = drawn.get(row.id); if (!b) { if (!allow("card:" + ipOf(q), 40, 60000)) return new Response("Slow down", { status: 429 }); try { b = cards(facts(row)); } catch (e) { console.error("card", e); return new Response("", { status: 500 }); } if (drawn.size > 150) drawn.delete(drawn.keys().next().value); drawn.set(row.id, b); }
        return new Response(b, { headers: { "content-type": "image/png", "cache-control": "public,max-age=86400" } });
      }
      return new Response(cardPage(row, originOf(q)), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public,max-age=300" } });
    }
    if (p === "/card.jpg") return new Response(card, { headers: { "content-type": "image/jpeg", "cache-control": "public,max-age=86400" } });
    if (p === "/" || p === "/index.html") {
      const o = originOf(q);
      if (!cache.has(o)) { if (cache.size > 20) cache.clear(); cache.set(o, Bun.gzipSync(Buffer.from(html(o)))); }
      const gz = (q.headers.get("accept-encoding") || "").includes("gzip"), b = cache.get(o)!;
      return new Response(gz ? b : Bun.gunzipSync(b), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", vary: "accept-encoding", ...(gz ? { "content-encoding": "gzip" } : {}) } });
    }
    return new Response("Not found", { status: 404 });
}
setInterval(() => {
  const { rd, T } = clock();
  try { legendTick(rd, T); } catch (e) { console.error("legend", e); }
  for (const r of rooms) {
    if (r.rd === rd && !r.done && T >= DAY + 1.2) try { sunset(r, rd); } catch (e) { console.error("sunset", e); }
    const mv = [...r.ps.values()].filter((w: any) => w.data.c).map((w: any) => [w.data.id, `"${w.data.id}":${JSON.stringify(w.data.c)}`]); if (!mv.length) continue;
    for (const w of r.ps.values()) { w.data.c = null; const t = mv.filter(m => m[0] !== w.data.id).map(m => m[1]).join(); if (t) put(w, `{"t":"up","d":{${t}}}`); }
  }
}, 125);
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { try { db.close(); } catch { } process.exit(0); });
console.log("Thin Ice server up. Careers " + (temp ? "in memory only" : "saved in " + dir) + (cards ? ", catch cards on" : ""));
export { };
