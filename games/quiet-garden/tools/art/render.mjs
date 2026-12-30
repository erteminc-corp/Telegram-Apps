// Redraws the pictures in ../../assets from the .glsl files (offline, about 5 minutes).
//   node games/quiet-garden/tools/art/render.mjs [all|garden|tray] [scale] [name,name]
// Needs Playwright with Chromium and Python with Pillow; neither is a dependency of the game.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const here = import.meta.dirname, out = here + "/../../assets", tmp = "/tmp/quiet-garden-art";
mkdirSync(tmp, { recursive: true });
const what = process.argv[2] ?? "all", only = process.argv[4]?.split(","), scale = +(process.argv[3] ?? 1);
const read = (f) => readFileSync(`${here}/${f}.glsl`, "utf8");
const jobs = [];
const px = (n) => Math.round(n * scale);
if (what !== "tray") {
  const on = { sleep: "00000", water: "10000", grass: "01000", tree: "00100", lamp: "00010", shroom: "00001", awake: "11111" };
  for (const [name, bits] of Object.entries(on)) jobs.push({ name, file: "garden", w: px(960), h: px(960), aa: 2, def: ["SW", "SG", "ST", "SL", "SM"].map((k, i) => `#define ${k} ${bits[i]}.`) });
  jobs.push({ name: "mask", file: "garden", w: px(480), h: px(480), aa: 2, def: ["SW", "SG", "ST", "SL", "SM"].map((k) => `#define ${k} 0.`).concat("#define MASK") });
}
if (what !== "garden") {
  jobs.push({ name: "tray", file: "tray", w: px(1200), h: px(672), aa: 2, def: ["#define PEB -1", "#define FOC 2.1"] });
  for (let i = 0; i < 10; i++) jobs.push({ name: `p${i % 5}${i < 5 ? "a" : "b"}`, file: "tray", w: px(176), h: px(176), aa: 3, def: [`#define PEB ${i}`, "#define FOC .55"] });
}
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.setDefaultTimeout(0);
for (const j of jobs) {
  if (only && !only.includes(j.name)) continue;
  const t0 = Date.now();
  const src = [`#define AA ${j.aa}`, ...j.def, read("common"), read(j.file), read("tail")].join("\n");
  const err = await page.evaluate(([src, W, H]) => {
    const T = 96, c = new OffscreenCanvas(T, T), gl = c.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: true, antialias: false });
    const o = (window.O = document.createElement("canvas")); o.width = W; o.height = H; const x = o.getContext("2d");
    const sh = (t, s) => { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(q); return q; };
    try {
      const g = gl.createProgram(); gl.attachShader(g, sh(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}")); gl.attachShader(g, sh(gl.FRAGMENT_SHADER, src)); gl.linkProgram(g);
      if (!gl.getProgramParameter(g, gl.LINK_STATUS)) throw gl.getProgramInfoLog(g);
      gl.useProgram(g); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(gl.getUniformLocation(g, "R"), W, H); const of = gl.getUniformLocation(g, "OFF"); gl.viewport(0, 0, T, T);
      window.row = (Y) => { for (let X = 0; X < W; X += T) { gl.uniform2f(of, X, Y); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish(); x.drawImage(c, X, H - Y - T); } };
    } catch (e) { return String(e); }
    return "";
  }, [src, j.w, j.h]);
  if (err) { console.error(j.name, err); process.exitCode = 1; continue; }
  for (let Y = 0; Y < j.h; Y += 96) await page.evaluate((Y) => window.row(Y), Y);
  const url = await page.evaluate(() => window.O.toDataURL("image/png"));
  writeFileSync(`${tmp}/${j.name}.png`, Buffer.from(url.split(",")[1], "base64"));
  execFileSync("python3", ["-c", "import sys;from PIL import Image;im=Image.open(sys.argv[1]);im=im if sys.argv[3]=='1' else im.convert('RGB');im.save(sys.argv[2],quality=86,method=6)", `${tmp}/${j.name}.png`, `${out}/${j.name}.webp`, j.file === "tray" ? "1" : "0"]);
  console.log(j.name, ((Date.now() - t0) / 1000).toFixed(1) + "s");
}
await browser.close();
