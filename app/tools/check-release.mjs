// Looks into a built app page before it is archived or uploaded. It only reads; it signs, uploads and opens nothing.
//   THIN_ICE_SERVER=https://… THIN_ICE_STORE=https://apps.apple.com/…/id… THIN_ICE_CONTACT=… node tools/check-release.mjs [path to index.html]
// Without a path it checks app/www. For an archive, give App.app/public/index.html inside it. The three values are the approved ones, typed again by hand
// or taken from the release notes, not from the build. Local simulator builds without a server or store link are meant to fail here.
import { execFileSync } from "node:child_process";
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
row("Privacy text is final", !page.includes('class="draft"') && !page.includes("to be checked"), "it still says draft or to be checked");
console.log(`\n${bad ? bad + " open. Do not upload." : "Ready as far as this can tell."} Page ${app.rev}, server ${app.base || "none"}, store ${app.store ? "set" : "none"}, support address ${hide(app.contact)}.`);
process.exit(bad ? 1 : 0);
