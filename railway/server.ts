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
const S = new Function(block + ";return{clamp,SP,LV,SPK,SHAPE,LN,HOME,HX,DAY,GAP,roundSeed,eventSeed,spotsFor,eventFor,eventLive,rollFish,rollMystery,rarity,levelOf,cleanName,inches}")();
const { SP, LV, SPK, DAY, GAP } = S, LAKES = LV.length;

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
db.query("DELETE FROM players WHERE fish=0 AND seen<?").run(Date.now() - 30 * 864e5);
const Q = {
  byKey: db.query("SELECT * FROM players WHERE kh=?"), byId: db.query("SELECT * FROM players WHERE id=?"),
  add: db.query("INSERT OR IGNORE INTO players(id,kh,name,color,created,seen) VALUES(?,?,?,?,?,?)"),
  seen: db.query("UPDATE players SET name=?,color=?,seen=? WHERE id=?"),
  gain: db.query("UPDATE players SET xp=xp+?,fish=fish+?,lb=lb+? WHERE id=?"),
  xp: db.query("SELECT xp FROM players WHERE id=?"),
  sp: db.query("SELECT s,v,n,best,lake,at FROM species WHERE pid=?"), best: db.query("SELECT MAX(best) b FROM species WHERE pid=? AND s=?"),
  spUp: db.query("INSERT INTO species(pid,s,v,n,best,lake,at) VALUES(?1,?2,?3,1,?4,?5,?6) ON CONFLICT(pid,s,v) DO UPDATE SET n=n+1, lake=CASE WHEN ?4>best THEN ?5 ELSE lake END, at=CASE WHEN ?4>best THEN ?6 ELSE at END, best=MAX(best,?4)"),
  has: db.query("SELECT 1 FROM species WHERE pid=? AND s=? AND v=?"),
  jk: db.query("SELECT j,n FROM junk WHERE pid=?"), hasJ: db.query("SELECT 1 FROM junk WHERE pid=? AND j=?"),
  jkUp: db.query("INSERT INTO junk VALUES(?,?,1) ON CONFLICT(pid,j) DO UPDATE SET n=n+1"),
  catchIn: db.query("INSERT INTO catches(pid,s,v,w,lake,rd,at) VALUES(?,?,?,?,?,?,?)"),
  recLake: db.query("SELECT MAX(w) w, COUNT(*) n FROM catches WHERE lake=? AND s=?"), recAll: db.query("SELECT MAX(w) w FROM catches WHERE s=?"),
  earn: db.query("UPDATE players SET earned=earned+? WHERE id=?"), resc: db.query("UPDATE players SET rescues=rescues+1,xp=xp+30 WHERE id=?"),
  award: db.query("INSERT INTO awards(rd,lake,kind,pid,detail,at) VALUES(?,?,?,?,?,?)"),
};
const win: any = { champ: ["wins", 150], big: ["bigwins", 120], rare: ["rarewins", 80] };
const winQ: any = Object.fromEntries(Object.entries(win).map(([k, [c]]: any) => [k, db.query(`UPDATE players SET ${c}=${c}+1,xp=xp+? WHERE id=?`)]));
const sha = (t: string) => new Bun.CryptoHasher("sha256").update(t).digest("hex");
const KEY = /^[0-9A-HJKMNP-TV-Z]{20}$/;
const profile = (p: any) => {
  const species = Q.sp.all(p.id) as any[];
  return { id: p.id, name: p.name, color: p.color, xp: p.xp, fish: p.fish, lb: p.lb, wins: p.wins, bigwins: p.bigwins, rarewins: p.rarewins, earned: p.earned,
    rescues: p.rescues, since: p.created, species, junk: Q.jk.all(p.id), big: species.reduce((a, q) => !a || q.best > a.best ? q : a, null), temp };
};
/* simple per-address limits */
const hits = new Map<string, [number, number]>();
const allow = (k: string, max: number, ms: number) => { const n = Date.now(), h = hits.get(k); if (!h || n > h[1]) { hits.set(k, [1, n + ms]); return true; } return ++h[0] <= max; };
setInterval(() => { const n = Date.now(); for (const [k, h] of hits) if (n > h[1]) hits.delete(k); }, 60000);
const ipOf = (q: Request) => q.headers.get("x-real-ip") || (q.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";

/* ---------- rounds and issued fish ---------- */
const SHIFT = TEST ? Number(Bun.env.THIN_ICE_SHIFT || 0) : 0;
const clock = () => { const s = (Date.now() + SHIFT) / 1000, rd = Math.floor(s / (DAY + GAP)); return { rd, T: s - rd * (DAY + GAP) }; };
type Issue = { rd: number, lake: number, sid: string, f: Map<string, any>, n: number, ev: Set<number>, last: number, start: number, v: number, saved: number };
const issues = new Map<string, Issue>();
const spotCache = new Map<string, any>();
const spots = (lake: number, rd: number) => { const k = lake + ":" + rd; if (!spotCache.has(k)) { if (spotCache.size > 40) spotCache.clear(); spotCache.set(k, S.spotsFor(lake, S.roundSeed(lake, rd))); } return spotCache.get(k); };
const wire = (id: string, f: any) => f.my ? [id, -1, f.pull, f.hx, f.l] : [id, SPK.indexOf(f.s), f.w, f.hx, f.l, f.v];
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
  const rar = S.rarity(f.s, f.v, f.w), xp = 10 + [0, 6, 30, 90][rar] + Math.round(20 * Math.min(1.5, f.w / SP[f.s].w[1])) + (neu ? 60 : pb ? 20 : 0) + (rec ? 80 : 0);
  Q.catchIn.run(pid, f.s, f.v, f.w, d.room.lake, rd, at); Q.spUp.run(pid, f.s, f.v, f.w, d.room.lake, at); Q.gain.run(xp, 1, f.w, pid);
  is.v += 10 + f.w * SP[f.s].p + (f.v ? 60 : 0); if (f.v) is.v += 60;
  return { s: f.s, v: f.v, w: f.w, rar, xp, neu, pb: pb && old > 0, rec };
});
function command(ws: any, j: any) {
  const d = ws.data, r = d.room, { rd, T } = clock(), now = Date.now();
  if (j.q === "hello") {
    if (d.pid || typeof j.key !== "string" || !KEY.test(j.key)) return;
    const kh = sha("key:" + j.key), id = sha("id:" + j.key).slice(0, 12), name = S.cleanName(j.n), c = S.clamp(Math.round(Number(j.c) || 0), 0, 5);
    if (!Q.byKey.get(kh)) { if (!allow("new:" + d.ip, 200, 36e5)) return; Q.add.run(id, kh, name, c, now, now); } else Q.seen.run(name, c, now, id);
    d.pid = id; d.name = name; d.s.pid = id; (d.c ??= {}).pid = id; return sendMe(ws);
  }
  if (!d.pid) return;
  if (j.q === "start") { const { is, list } = issue(d.pid, r.lake, rd); resOf(r, rd); return put(ws, JSON.stringify({ t: "fish", rd, sid: is.sid, f: list, big: r.big })); }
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
    const why = !f ? "unknown" : is.rd !== rd || T > DAY + 4 ? "late" : !f.hook || now - f.hook < need ? "fast" : now - is.last < 1500 ? "rate" : now < (d.sus || 0) ? "moved" : d.s.l !== f.l || Math.abs(x - f.hx) > 1500 ? "far" : "";
    if (why && !(TEST && (why === "moved" || why === "far"))) { console.warn("land refused", why, d.pid); return put(ws, JSON.stringify({ t: "got", id: j.id, ok: false, why })); }
    is.last = now; const g = land(d, is, f, rd), add: any[] = [];
    if (!f.my && !f.ev) add.push(give(is, S.rollFish(Math.random, r.lake, f.l, spots(r.lake, rd), f.s, f.a, f.b)));
    f.done = { t: "got", id: j.id, ok: true, my: f.my ? 1 : 0, ...g }; put(ws, JSON.stringify({ ...f.done, add })); sendMe(ws);
    if (g.j != null) return;
    const res = resOf(r, rd), me = res.get(d.pid) || { n: d.name, pid: d.pid, pt: 0, cnt: 0 }; me.n = d.name; me.cnt++; res.set(d.pid, me);
    const c = { n: d.name, pid: d.pid, s: g.s, v: g.v, w: g.w, rar: g.rar, at: now };
    if (!r.big || g.w > r.big.w) { r.big = c; tell(r, { t: "big", ...c }); }
    const ratio = (q: any) => q.rar * 10 + q.w / SP[q.s].w[1]; if (!r.rare || ratio(c) > ratio(r.rare)) r.rare = c;
    if (g.rec) tell(r, { t: "news", k: g.rec, n: d.name, s: g.s, v: g.v, w: g.w }, ws); else if (g.rar >= 3) tell(r, { t: "news", n: d.name, s: g.s, v: g.v, w: g.w }, ws);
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
/* sunset: three separate titles. They go on careers only when at least two people caught fish. */
function sunset(r: any, rd: number) {
  r.done = true; const res = [...r.res.values()]; if (!res.length) return; const at = Date.now();
  const champ = res.filter(q => q.pt > 0).sort((a, b) => b.pt - a.pt || a.ptAt - b.ptAt)[0] || null, out: any = { t: "end", rd, champ, big: r.big, rare: r.rare };
  tell(r, out); if (res.length < 2) return;
  db.transaction(() => { for (const k of ["champ", "big", "rare"]) { const q = out[k]; if (!q) continue; winQ[k].run(win[k][1], q.pid); Q.award.run(rd, r.lake, k, q.pid, JSON.stringify(k === "champ" ? { pt: q.pt } : { s: q.s, v: q.v, w: q.w }), at); } })();
  for (const p of new Set([champ, r.big, r.rare].filter(Boolean).map((q: any) => q.pid))) for (const w of wsOf(p as string)) sendMe(w);
}

/* ---------- web ---------- */
const html = (o: string) => PAGE.replace("</title>", `</title>
<meta name="description" content="${ABOUT}"><meta property="og:type" content="website"><meta property="og:url" content="${o}/"><meta property="og:title" content="Thin Ice Fisheree"><meta property="og:description" content="${ABOUT}"><meta property="og:image" content="${o}/card.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Thin Ice Fisheree"><meta name="twitter:description" content="${ABOUT}"><meta name="twitter:image" content="${o}/card.jpg">`);
const cache = new Map<string, Uint8Array>();
const KEYS = new Set("n c rd x l y f m w r hd lb cp sn tp oh bk ch v a pt lc rc".split(" "));
const json = (o: any, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });

Bun.serve({
  port: Number(Bun.env.PORT || 3000), maxRequestBodySize: 4096,
  async fetch(q, srv) {
    const u = new URL(q.url), host = q.headers.get("host") || "", p = u.pathname;
    if (p === "/ws") {
      let o = ""; try { o = new URL(q.headers.get("origin") || "").host; } catch { }
      if (o !== host) return new Response("", { status: 403 });
      const lake = Number(u.searchParams.get("lake") ?? -1);
      if (!Number.isInteger(lake) || lake < 0 || lake >= LAKES) return new Response("", { status: 400 });
      if (total >= MAXP) return new Response("", { status: 503 });
      return srv.upgrade(q, { data: { lake, ip: ipOf(q) } } as any) ? undefined : new Response("", { status: 400 });
    }
    if (p === "/health") return new Response("ok");
    if (p === "/api/lakes") { const c = Array(LAKES).fill(0); for (const r of rooms) c[r.lake] += r.ps.size; return json({ now: Date.now() + SHIFT, lakes: c, saved: !temp }); }
    if (p === "/api/me" && q.method === "POST") {
      if (!allow("me:" + ipOf(q), 40, 60000)) return json({ error: "slow down" }, 429);
      let k = ""; try { k = String(((await q.json()) as any).key); } catch { } if (!KEY.test(k)) return json({}, 400);
      const r = Q.byKey.get(sha("key:" + k)); return r ? json(profile(r)) : json({}, 404);
    }
    const m = /^\/api\/player\/([0-9a-f]{12})$/.exec(p);
    if (m) { if (!allow("pl:" + ipOf(q), 120, 60000)) return json({ error: "slow down" }, 429); const r = Q.byId.get(m[1]); return r ? json(profile(r)) : json({}, 404); }
    if (p === "/card.jpg") return new Response(card, { headers: { "content-type": "image/jpeg", "cache-control": "public,max-age=86400" } });
    if (p === "/" || p === "/index.html") {
      const o = /^[\w.:-]+$/.test(host) ? (q.headers.get("x-forwarded-proto") === "https" ? "https://" : "http://") + host : "";
      if (!cache.has(o)) { if (cache.size > 20) cache.clear(); cache.set(o, Bun.gzipSync(Buffer.from(html(o)))); }
      const gz = (q.headers.get("accept-encoding") || "").includes("gzip"), b = cache.get(o)!;
      return new Response(gz ? b : Bun.gunzipSync(b), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", vary: "accept-encoding", ...(gz ? { "content-encoding": "gzip" } : {}) } });
    }
    return new Response("Not found", { status: 404 });
  },
  websocket: {
    maxPayloadLength: 4096, idleTimeout: 120,
    open(ws: any) {
      total++; const { lake, ip } = ws.data;
      let r = rooms.filter(r => r.lake === lake && r.ps.size < PER).sort((a, b) => b.ps.size - a.ps.size)[0]; if (!r) rooms.push(r = { lake, ps: new Map(), res: new Map(), rd: -1 });
      const d = { id: crypto.randomUUID().slice(0, 8), s: {}, c: null, room: r, al: 40, last: Date.now(), ip }; ws.data = d;
      const peers: any = {}; for (const w of r.ps.values()) if ("x" in w.data.s) peers[w.data.id] = w.data.s;
      r.ps.set(d.id, ws); put(ws, JSON.stringify({ t: "hi", id: d.id, now: Date.now() + SHIFT, peers }));
    },
    message(ws: any, m: any) {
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
      total--; const d = ws.data, r = d.room; if (!r) return; r.ps.delete(d.id);
      if (!r.ps.size) rooms = rooms.filter(x => x !== r); else tell(r, { t: "bye", id: d.id });
    }
  }
});
setInterval(() => {
  const { rd, T } = clock();
  for (const r of rooms) {
    if (r.rd === rd && !r.done && T >= DAY + 1.2) try { sunset(r, rd); } catch (e) { console.error("sunset", e); }
    const mv = [...r.ps.values()].filter((w: any) => w.data.c).map((w: any) => [w.data.id, `"${w.data.id}":${JSON.stringify(w.data.c)}`]); if (!mv.length) continue;
    for (const w of r.ps.values()) { w.data.c = null; const t = mv.filter(m => m[0] !== w.data.id).map(m => m[1]).join(); if (t) put(w, `{"t":"up","d":{${t}}}`); }
  }
}, 125);
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { try { db.close(); } catch { } process.exit(0); });
console.log("Thin Ice server up. Careers " + (temp ? "in memory only" : "saved in " + dir));
export { };
