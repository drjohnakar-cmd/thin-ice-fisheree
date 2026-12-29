// Looks into a built app page before it is archived or uploaded. It only reads; it signs, uploads and opens nothing.
//   THIN_ICE_SERVER=https://… THIN_ICE_STORE=https://apps.apple.com/…/id… THIN_ICE_CONTACT=… THIN_ICE_PRIVACY=… node tools/check-release.mjs [path to index.html]
// Without a path it checks app/www. For an archive, give App.app/public/index.html inside it. The four values are the approved ones, typed again by hand
// or taken from the release notes, not from the build. THIN_ICE_PRIVACY is the fingerprint of the privacy text, which this tool prints: write it down
// when the wording is approved. Local simulator builds without a server or store link are meant to fail here.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../..", import.meta.url)), file = process.argv[2] || fileURLToPath(new URL("../www/index.html", import.meta.url)), env = k => (process.env[k] || "").trim();
let bad = 0; const row = (n, ok, why) => { if (!ok) bad++; console.log(ok ? "PASS" : "FAIL", n + (ok ? "" : ": " + why)); };
let page = "", app = null; try { page = readFileSync(file, "utf8"); app = JSON.parse(/window\.THIN_ICE_APP=(\{.*?\})[;<]/s.exec(page)[1]); } catch { console.log("FAIL no built app page at", file); process.exit(1); }
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim(), hide = c => c ? c.replace(/^(.).*(@.*)$/, "$1…$2") : "none";
const server = env("THIN_ICE_SERVER").replace(/\/+$/, ""), store = env("THIN_ICE_STORE"), contact = env("THIN_ICE_CONTACT");
row("Game server set, https, not a local one", /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(app.base || "") && !/localhost|\.local$|\.test$|example\./i.test(app.base), app.base || "missing");
row("It is the approved server", !!server && app.base === server, server ? `built for ${app.base || "none"}` : "THIN_ICE_SERVER was not given to compare with");
row("App Store link set and complete", /^https:\/\/apps\.apple\.com\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id\d{6,12}$/.test(app.store || ""), (app.store || "missing") + ". Without it an outdated app says Update but has no button");
row("It is the approved listing", !!store && app.store === store, store ? "different from the given one" : "THIN_ICE_STORE was not given to compare with");
row("Support address set and as approved", !!contact && app.contact === contact, contact ? `built with ${hide(app.contact)}` : "THIN_ICE_CONTACT was not given to compare with");
row("Built from a clean commit", /^[0-9a-f]{12}$/.test(app.rev || ""), app.rev || "missing");
row("It is the commit checked out here", !!app.rev && git("rev-parse", "HEAD").startsWith(app.rev) && !git("status", "--porcelain", "--", "wwwroot", "app", "railway"), `page ${app.rev}, here ${git("rev-parse", "HEAD").slice(0, 12)}`);
/* the privacy text itself, not only that no draft notice is left: all of it, with a real date, and word for word the one that was approved */
const part = page.split("<!-- privacy:start -->").length === 2 && page.split("<!-- privacy:end -->").length === 2 ? /<!-- privacy:start -->([\s\S]*?)<!-- privacy:end -->/.exec(page)?.[1] || "" : "";
const words = part.replace(/<!--[\s\S]*?-->/g, " ").replace(/\s+/g, " ").trim(), seen = words.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(), sum = createHash("sha256").update(words).digest("hex").slice(0, 16);
const need = ["Who the game is for", "Playing solo", "Playing online", "Chat, blocking and reports", "Connection information", "Who else is involved", "Deleting your career", "Questions"];
const under = Object.fromEntries(words.split("<h3>").slice(1).map(q => { const [h, t = ""] = q.split("</h3>"); return [h, t.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()]; })), gone = need.filter(h => (under[h] || "").length < 40);
row("Privacy text is there, every section", seen.length > 3000 && !gone.length, !part ? "missing or empty" : gone.length ? "nothing under " + gone.join(", ") : "too short");
row("Privacy text is final", !!seen && !/class="draft"|to be checked|set when published|\bdraft\./i.test(page), seen ? "it still says draft, to be checked or set when published" : "there is none");
const date = /Date: ((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, 20\d\d)\./.exec(seen)?.[1], day = date ? new Date(date + " 00:00 UTC") : null;
row("Privacy text has its date", !!day && day.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) === date, date ? `${date} does not exist` : 'expected "Date: January 5, 2027."');
const approved = env("THIN_ICE_PRIVACY"); row("It is the approved privacy text", !!approved && approved === sum, approved ? `the page has ${sum}, approved was ${approved}` : `THIN_ICE_PRIVACY was not given to compare with. This page has ${sum}`);
console.log(`\n${bad ? bad + " open. Do not upload." : "Ready as far as this can tell."} Page ${app.rev}, server ${app.base || "none"}, store ${app.store ? "set" : "none"}, support address ${hide(app.contact)}.`);
process.exit(bad ? 1 : 0);
