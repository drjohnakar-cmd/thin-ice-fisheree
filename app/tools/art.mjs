// Draws the app icon and the launch picture. Original pixel art: a tip-up with its flag up beside a lit shelter at night.
//   node tools/art.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const { createCanvas } = createRequire(import.meta.url)("../../node_modules/@napi-rs/canvas");
const sets = fileURLToPath(new URL("../ios/App/App/Assets.xcassets/", import.meta.url));
function scene(g, S, ox, oy) {
  const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(ox + x * S, oy + y * S, w * S, h * S); };
  // shelter: warm window, stepped roof
  const roof = [[9, 13, 4], [8, 14, 7], [7, 15, 10], [6, 16, 12]];
  for (const [x, y, w] of roof) { r(x - 4, y, w, 1, "#c8431a"); r(x - 4, y, 2, 1, "#ff6a1f"); }
  r(2, 17, 12, 7, "#a83a05"); r(2, 17, 3, 7, "#ff6a1f"); r(7, 18, 4, 6, "#ffcf6e"); r(8, 19, 2, 5, "#fff2c4"); r(2, 24, 12, 1, "#5a2408");
  // hole and the tip-up across it
  r(16, 25, 13, 1, "#7fb8c8"); r(15, 26, 15, 2, "#0b1a2e"); r(16, 28, 13, 1, "#7fb8c8"); r(18, 26, 5, 1, "#17405a");
  r(14, 24, 17, 1, "#8a6242"); r(14, 25, 1, 1, "#5a3b26"); r(30, 25, 1, 1, "#5a3b26");
  r(22, 7, 1, 17, "#f4f8fa"); r(23, 8, 1, 16, "#8fa6bb");
  // flag
  r(23, 6, 7, 6, "#ff6a1f"); r(30, 7, 1, 4, "#ff6a1f"); r(23, 6, 7, 1, "#ffb27d"); r(23, 11, 7, 1, "#a83a05"); r(26, 8, 2, 2, "#fff2c4"); r(21, 5, 3, 1, "#f4f8fa");
}
function ice(g, W, H, S, y0) {
  g.fillStyle = "#10223a"; g.fillRect(0, 0, W, H);
  const cell = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * S, y, w * S, h * S); };
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, n = Math.ceil(W / S), up = Math.floor(y0 / S);
  for (let i = 0; i < n * up / 34; i++) cell(Math.floor(rnd() * n), y0 - S - Math.floor(rnd() * up) * S, 1, 1, rnd() < .3 ? "#f4f8fa" : "#54708f");
  for (let x = 0; x < n; x++) { const h = 1 + Math.floor(rnd() * 2.6); cell(x, y0 - h * S, 1, h, "#0b1a2e"); }
  g.fillStyle = "#a9dbe6"; g.fillRect(0, y0, W, H - y0); g.fillStyle = "#f4f8fa"; g.fillRect(0, y0, W, S);
  for (let i = 0; i < n * (H - y0) / S / 26; i++) cell(Math.floor(rnd() * n), y0 + S * 2 + Math.floor(rnd() * ((H - y0) / S - 3)) * S, 2 + Math.floor(rnd() * 3), 1, rnd() < .5 ? "#d9f0f5" : "#8cc6d6");
}
{ const c = createCanvas(1024, 1024), g = c.getContext("2d"); ice(g, 1024, 1024, 32, 22 * 32); scene(g, 32, 0, 0);
  // the store rejects icons with transparency: write opaque RGB
  writeFileSync(sets + "AppIcon.appiconset/AppIcon-512@2x.png", c.toBuffer("image/png")); }
{ const N = 1536, S = 12, c = createCanvas(N, N), g = c.getContext("2d"); ice(g, N, N, S, N / 2 + 6 * S); scene(g, S, N / 2 - 16 * S, N / 2 - 16 * S);
  writeFileSync(sets + "Splash.imageset/splash.png", c.toBuffer("image/png")); }
