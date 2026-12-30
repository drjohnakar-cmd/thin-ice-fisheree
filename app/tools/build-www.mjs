// Makes app/www from the web page: same game, fonts and card art on the phone, nothing fetched to start or to play solo.
//   THIN_ICE_SERVER=https://...  the server for online play. Left out, the build is solo only and says so. There is no default on purpose,
//                                so a test build can never reach the live server by accident.
//   THIN_ICE_CONTACT=help@...  the support address, readable under How to play also without a connection. Left out, only the server can give one.
//   THIN_ICE_STORE=https://apps.apple.com/...  where "Update the app" leads
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), ".."), root = join(app, ".."), out = join(app, "www");
const server = (process.env.THIN_ICE_SERVER || "").trim().replace(/\/+$/, ""), store = (process.env.THIN_ICE_STORE || "").trim(), contact = (process.env.THIN_ICE_CONTACT || "").trim();
if (server && !/^https:\/\/[\w.-]+(:\d+)?$/.test(server) && !/^http:\/\/localhost:\d+$/.test(server)) throw Error("THIN_ICE_SERVER must be https, or http://localhost:<port> for a test server: " + server);
if (store && !/^https:\/\/apps\.apple\.com\//.test(store)) throw Error("THIN_ICE_STORE must be an App Store address: " + store);
if (contact && !/^[^\s@<>"'&]+@[^\s@<>"'&]+\.[a-z]{2,}$/i.test(contact)) throw Error("THIN_ICE_CONTACT must be an e-mail address: " + contact);
let rev = "unknown";
try { rev = execSync("git rev-parse --short=12 HEAD", { cwd: root }).toString().trim() + (execSync("git status --porcelain -- wwwroot app", { cwd: root }).toString().trim() ? "+local" : ""); } catch {}

let page = readFileSync(join(root, "wwwroot/index.html"), "utf8");
const swap = (what, from, to) => { if (page.split(from).length !== 2) throw Error("the page changed: expected exactly one " + what); page = page.replace(from, () => to); };
swap("viewport tag", '<meta name="viewport" content="width=device-width,initial-scale=1">', '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">');
swap("font link", /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>/, '<link rel="stylesheet" href="fonts/fonts.css">');
// the title is seen once it is finished, see the studio's mark in the page. Written into the tag itself, because a phone may draw before the rest has arrived
swap("title", /<section class="scr" id="title">/, '<section class="scr" id="title" style="visibility:hidden">');
swap("app-config comment", "<!--app-config-->", `<link rel="stylesheet" href="app.css"><script>window.THIN_ICE_APP=${JSON.stringify({ base: server, store, rev, contact }).replace(/</g, "\\u003c")}</script>`);
swap("host share tag", "  <claude-share></claude-share>\n", "");
const loads = page.match(/<(?:link|script|img|iframe)\b[^>]*(?:src|href)="(?:https?:)?\/\/[^>]*>/g);
if (loads) throw Error("the page still loads from the network: " + loads.join(" "));

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "fonts"), { recursive: true });
writeFileSync(join(out, "index.html"), page);
cpSync(join(app, "app.css"), join(out, "app.css"));
cpSync(join(root, "fonts/AlfaSlabOne.ttf"), join(out, "fonts/AlfaSlabOne.ttf"));
const barlow = join(app, "node_modules/@fontsource/barlow");
let css = '@font-face{font-family:"Alfa Slab One";font-weight:400;font-display:block;src:url(AlfaSlabOne.ttf)}\n';
for (const set of ["latin-ext", "latin"]) for (const w of [500, 600, 700]) {
  const f = `barlow-${set}-${w}-normal.woff2`;
  cpSync(join(barlow, "files", f), join(out, "fonts", f));
  css += readFileSync(join(barlow, `${set}-${w}.css`), "utf8").replace("./files/", "").replace("swap", "block") + "\n";
}
writeFileSync(join(out, "fonts/fonts.css"), css);
cpSync(join(barlow, "LICENSE"), join(out, "fonts/Barlow-OFL.txt"));
console.log(`www ready, page ${rev}, online play: ${server || "off"}, support address: ${contact || "none"}`);
