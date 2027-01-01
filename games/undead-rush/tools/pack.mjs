// Two builds of this one game, apart from the rest of the site:
//   node games/undead-rush/tools/pack.mjs <folder>
//   <folder>/portal  index.html and its files, ready to zip for a game portal
//   <folder>/single  everything in one index.html; only the songs stay beside it, in radio/
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  out = resolve(process.argv[2] ?? "pack");
// files of first-night that this game never asks for
const spare = /first-night\/assets\/((car|saloon|apc)\.bin|audio\/(music|panic|chase|heli|saw)\.mp3)\?url$/;
const make = (name, song, inline) =>
  build({
    root,
    base: "./",
    configFile: false,
    logLevel: "warn",
    plugins: [{ name: "spare", enforce: "pre", load: (id) => (spare.test(id) ? 'export default ""' : null) }],
    build: {
      outDir: join(out, name),
      emptyOutDir: true,
      modulePreload: false,
      chunkSizeWarningLimit: 2e4,
      assetsInlineLimit: inline ? (file) => !file.includes("/radio/") : 0,
      rollupOptions: {
        output: {
          codeSplitting: false,
          entryFileNames: "game-[hash].js",
          assetFileNames: (a) => (/\/radio\//.test(a.originalFileNames?.[0] ?? "") ? song : "files/[name]-[hash][extname]"),
        },
      },
    },
  });

await make("portal", "radio/[name][extname]", false);
await make("single", "radio/[name][extname]", true);

// put the script and the style into the page
const dir = join(out, "single"),
  page = join(dir, "index.html"),
  used = [];
let html = readFileSync(page, "utf8");
const take = (path) => {
  used.push(join(dir, path));
  return readFileSync(join(dir, path), "utf8");
};
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/g, (_, f) => `<style>${take(f).replaceAll("</style", "<\\/style")}</style>`);
let code = "";
html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/g, (_, f) => {
  code += take(f);
  return "";
});
html = html.replace("</body>", () => `<script type="module">${code.replaceAll("</script", "<\\/script").replaceAll("<!--", "<\\!--")}</script>\n</body>`);
writeFileSync(page, html);
for (const f of used) rmSync(f);
rmSync(join(dir, "files"), { recursive: true, force: true });

for (const name of ["portal", "single"]) {
  const all = readdirSync(join(out, name), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()),
    size = (l) => (l.reduce((n, e) => n + statSync(join(e.parentPath, e.name)).size, 0) / 1e6).toFixed(1);
  console.log(`${name}: ${all.length} files, ${size(all)} MB, without songs ${size(all.filter((e) => !e.parentPath.endsWith("radio")))} MB`);
}
