// Makes a restored copy of the career store safe to open again: careers deleted since that copy was made are deleted from it once more.
//   bun railway/recover.ts <old.sqlite> <deletions.json> <clean.sqlite>
// deletions.json comes from POST /review/deletions. The old file is only read. The clean one is written at the end, and only if every check passed.
import { Database } from "bun:sqlite";
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync } from "node:fs";

const [old, proof, clean] = Bun.argv.slice(2), sha = (t: string) => new Bun.CryptoHasher("sha256").update(t).digest("hex"), tmp = clean + ".part";
const stop = (why: string): never => { for (const x of ["", "-wal", "-shm", "-journal"]) rmSync(tmp + x, { force: true }); console.error("Nothing was written. " + why); process.exit(1); };
if (!old || !proof || !clean) { console.error("bun railway/recover.ts <old.sqlite> <deletions.json> <clean.sqlite>"); process.exit(1); }
if (!existsSync(old)) stop("The restored file is not there.");
if (existsSync(clean)) stop("The target file already exists.");
let e: any = null; try { e = JSON.parse(readFileSync(proof, "utf8")); } catch { }
if (!e || e.v !== 1 || !Array.isArray(e.gone) || e.gone.length !== e.n || !Number.isInteger(e.mark) || e.mark < 0 || !e.gone.every((h: any) => /^[0-9a-f]{64}$/.test(h)) || e.sum !== sha(e.mark + ":" + e.gone.join())) stop("The deletion evidence is missing, damaged or cut off. Without it, deleted careers would come back.");
try {
  copyFileSync(old, tmp); if (existsSync(old + "-wal")) copyFileSync(old + "-wal", tmp + "-wal");
  const db = new Database(tmp), all = (q: string, ...a: any[]) => db.query(q).all(...a) as any[], one = (q: string, ...a: any[]) => Object.values(db.query(q).get(...a) as any)[0] as any;
  if (one("PRAGMA integrity_check") !== "ok") stop("The restored file is damaged.");
  db.exec("PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS gone(h TEXT PRIMARY KEY) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS marks(k TEXT PRIMARY KEY, n INTEGER NOT NULL);");
  const tables = all("SELECT name FROM sqlite_master WHERE type='table'").map(t => t.name), there = (t: string) => tables.includes(t);
  const known = new Set([...e.gone, ...all("SELECT h FROM gone").map(g => g.h)]), players = all("SELECT id,kh FROM players"), back = players.filter(p => known.has(sha("gone:" + p.kh))).map(p => p.id);
  const top = Math.max(e.mark, one("SELECT IFNULL(MAX(id),0) FROM catches"), one("SELECT IFNULL(MAX(n),0) FROM marks WHERE k='catch'"));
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
  if (one("SELECT COUNT(*) FROM players") !== players.length - back.length || one("SELECT COUNT(*) FROM gone") !== known.size || one("SELECT n FROM marks WHERE k='catch'") < one("SELECT IFNULL(MAX(id),0) FROM catches")) stop("The numbers do not add up.");
  if (one("PRAGMA integrity_check") !== "ok") stop("The cleaned file is damaged.");
  db.close(); renameSync(tmp, clean); rmSync(tmp + "-wal", { force: true });
  console.log(`Removed ${back.length} deleted careers, ${players.length - back.length} careers kept, ${known.size} deletions remembered, next catch number ${top + 1}.`);
} catch (x: any) { stop("It did not work: " + x.message); }
