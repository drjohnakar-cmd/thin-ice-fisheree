// Makes a restored copy of the career store safe to open again: careers deleted since that copy was made are deleted from it once more, and catch
// numbers go on where they really stopped.
//   bun railway/recover.ts <old.sqlite> <deletions.json> <log.txt> <clean.sqlite>
// deletions.json: from POST /review/deletions. log.txt: the host's log up to the moment the server was stopped; its newest "store" line has to be
// the closing one and is the witness that nothing is missing. The old file is only read. The clean one is written at the end, and only if every check passed.
import { Database } from "bun:sqlite";
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync } from "node:fs";

const [old, proof, log, clean] = Bun.argv.slice(2), sha = (t: string) => new Bun.CryptoHasher("sha256").update(t).digest("hex");
// a name of its own for the unfinished copy; only what this run made is ever removed
const tmp = clean + "." + crypto.randomUUID() + ".part"; let made = false;
const stop = (why: string): never => { if (made) for (const x of ["", "-wal", "-shm", "-journal"]) rmSync(tmp + x, { force: true }); console.error("Nothing was written. " + why); process.exit(1); };
if (!old || !proof || !log || !clean) stop("Use: bun railway/recover.ts <old.sqlite> <deletions.json> <log.txt> <clean.sqlite>");
if (!existsSync(old)) stop("The restored file is not there.");
if (existsSync(clean)) stop("The target file already exists.");
let e: any = null; try { e = JSON.parse(readFileSync(proof, "utf8")); } catch { }
if (!e || e.v !== 1 || !Array.isArray(e.gone) || e.gone.length !== e.n || !Number.isInteger(e.mark) || e.mark < 0 || !Number.isFinite(Date.parse(e.at)) || !e.gone.every((h: any) => /^[0-9a-f]{64}$/.test(h)) || e.sum !== sha(e.mark + ":" + e.gone.join())) stop("The deletion export is missing, damaged or cut off. Without it, deleted careers would come back.");
let text = ""; try { text = readFileSync(log, "utf8"); } catch { }
const lines = [...text.matchAll(/store (\d{4}-\d\d-\d\dT[\d:.]+Z) (\d+) (\d+) ([0-9a-f]{16})(?: \+([0-9a-f]{64}))?( closed)?(?![0-9a-f])/g)].map(m => ({ at: Date.parse(m[1]), n: Number(m[2]), mark: Number(m[3]), sum: m[4], h: m[5], closed: !!m[6] }));
const last = lines.at(-1)!; if (!last) stop("The log has no store line, so nobody can tell whether the export is current.");
// every mention of the store has to be a whole line: a damaged one could be a start after the last closing line
if ((text.match(/\bstore(?=\s+\d|\s*["']?\s*$)/gm) || []).length !== lines.length) stop("A store line in the log is damaged or cut off, so nobody can tell what came last. Save the log again, whole.");
if (lines.some((l, i) => i && l.at < lines[i - 1].at)) stop("The store lines in the log are not in order of time, oldest first, so nobody can tell what came last. Save the log again, oldest first and without repeated parts.");
if (Date.parse(e.at) > last.at + (last.closed ? 0 : 61000)) stop("The export is newer than the log. Save the log up to the moment the server stopped.");
const known = new Set<string>([...e.gone, ...lines.filter(l => l.h).map(l => l.h!)]), list = [...known].sort();
if (known.size !== last.n || sha(list.join()).slice(0, 16) !== last.sum) stop(`The export and the log know ${known.size} deletions, the newest log line says ${last.n}. Something is missing or does not belong together, so deleted careers could come back.`);
try {
  copyFileSync(old, tmp); made = true; if (existsSync(old + "-wal")) copyFileSync(old + "-wal", tmp + "-wal");
  const db = new Database(tmp), all = (q: string, ...a: any[]) => db.query(q).all(...a) as any[], one = (q: string, ...a: any[]) => Object.values(db.query(q).get(...a) as any)[0] as any;
  if (one("PRAGMA integrity_check") !== "ok") stop("The restored file is damaged.");
  db.exec("PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS gone(h TEXT PRIMARY KEY) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS marks(k TEXT PRIMARY KEY, n INTEGER NOT NULL);");
  const had = Math.max(one("SELECT IFNULL(MAX(id),0) FROM catches"), one("SELECT IFNULL(MAX(n),0) FROM marks WHERE k='catch'"));
  if (all("SELECT h FROM gone").some(g => !known.has(g.h)) || had > last.mark || e.mark > last.mark) stop("The backup or the export knows of more than the newest log line. The log is too old.");
  if (!last.closed || lines.some(l => !l.closed && l.at === last.at)) stop("The newest log line is not a closing one, or another line has the same time. Catches may have been handed out after it, so nobody knows which numbers are free. If the store the server used last still exists, start the server on it once more, stop it properly and save the log again.");
  const tables = all("SELECT name FROM sqlite_master WHERE type='table'").map(t => t.name), there = (t: string) => tables.includes(t);
  const players = all("SELECT id,kh FROM players"), back = players.filter(p => known.has(sha("gone:" + p.kh))).map(p => p.id), top = last.mark;
  db.transaction(() => {
    for (const id of back) {
      for (const t of ["catches", "species", "junk", "awards", "holds", "reports"]) if (there(t)) db.query(`DELETE FROM ${t} WHERE pid=?`).run(id);
      if (there("blocks")) db.query("DELETE FROM blocks WHERE by=?1 OR pid=?1").run(id);
      if (there("reports")) db.query("UPDATE reports SET by='' WHERE by=?").run(id);
      db.query("DELETE FROM players WHERE id=?").run(id);
    }
    for (const h of known) db.query("INSERT OR IGNORE INTO gone VALUES(?)").run(h);
    db.query("INSERT INTO marks VALUES('catch',?1) ON CONFLICT(k) DO UPDATE SET n=?1").run(top);
  })();
  db.exec("VACUUM");
  // the checks: none of them left in any column of any table, everyone else still there, numbers carried on
  if (all("SELECT kh FROM players").some(p => known.has(sha("gone:" + p.kh)))) stop("A deleted career was still there.");
  for (const t of tables) for (const c of all(`PRAGMA table_info(${t})`)) for (const id of back) if (one(`SELECT COUNT(*) FROM ${t} WHERE CAST(${c.name} AS TEXT)=?`, id)) stop(`Something of a deleted career was left in ${t}.`);
  if (one("SELECT COUNT(*) FROM players") !== players.length - back.length || one("SELECT COUNT(*) FROM gone") !== known.size || one("SELECT n FROM marks WHERE k='catch'") !== top) stop("The numbers do not add up.");
  if (one("PRAGMA integrity_check") !== "ok") stop("The cleaned file is damaged.");
  db.close(); if (existsSync(clean)) stop("The target file already exists."); renameSync(tmp, clean); rmSync(tmp + "-wal", { force: true });
  console.log(`Removed ${back.length} deleted careers, ${players.length - back.length} careers kept, ${known.size} deletions remembered, next catch number ${top + 1}.\nNewest log line: ${new Date(last.at).toISOString()}, server closed. Go on only if that is when the server stopped.\nTHIN_ICE_DELETIONS=${known.size}:${top}`);
} catch (x: any) { stop("It did not work: " + x.message); }
