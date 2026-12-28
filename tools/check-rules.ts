// Installed apps carry their own copy of the shared rules. This stops a rule change from slipping out without a decision.
//   bun run check            fails if the shared block changed since rules.json was written
//   bun run check --accept   records the current block. Raise PROTO first (and MINPROTO, if old apps can no longer play fairly).
import { createHash } from "node:crypto";
const page = await Bun.file(new URL("../wwwroot/index.html", import.meta.url)).text(), at = new URL("../rules.json", import.meta.url);
const block = page.slice(page.indexOf("/* shared:start"), page.indexOf("/* shared:end"));
/* The page is one classic script, where a second function or variable of the same name replaces the first one without a word.
   Strict mode inside a block refuses that, so parse it that way here. */
for (const [, code] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) try { new Function('"use strict";{' + code + "\n}"); } catch (e) { console.error("The page script does not parse cleanly, perhaps a name is used twice: " + (e as Error).message); process.exit(1); }
const m = /const PROTO=(\d+),MINPROTO=(\d+);/.exec(block); if (!m) throw new Error("PROTO not found in the shared block");
const now = { proto: +m[1], min: +m[2], hash: createHash("sha256").update(block.replace(m[0], "").replace(/\s+/g, " ")).digest("hex").slice(0, 16) };
const old = await Bun.file(at).json().catch(() => null), bad = (t: string) => { console.error(t); process.exit(1); };
if (now.min > now.proto) bad("MINPROTO is higher than PROTO: nobody could play.");
if (process.argv.includes("--accept")) { if (old && old.hash !== now.hash && old.proto === now.proto) console.warn("Note: the rules changed but PROTO did not. Only right if old apps still agree with the server."); await Bun.write(at, JSON.stringify(now) + "\n"); console.log("Recorded", now); }
else if (!old || old.hash !== now.hash || old.proto !== now.proto || old.min !== now.min) bad("The shared rules changed. Decide whether installed apps still agree with the server, raise PROTO / MINPROTO if not, then run: bun run check --accept");
else console.log("Shared rules unchanged, version", now.proto);
