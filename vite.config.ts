import { defineConfig } from "vite";
import { readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// Every folder under apps/ or games/ that has an index.html becomes a page.
// No registration needed: add a folder (or run `npm run new`) and it's built.
const SECTIONS = ["apps", "games"] as const;

function findPages(): Record<string, string> {
  const pages: Record<string, string> = { index: resolve(import.meta.dirname, "index.html") };
  for (const section of SECTIONS) {
    const dir = resolve(import.meta.dirname, section);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const html = resolve(dir, entry.name, "index.html");
      if (entry.isDirectory() && existsSync(html)) {
        pages[`${section}/${entry.name}`] = html;
      }
    }
  }
  return pages;
}

const pages = findPages();

export default defineConfig({
  // Relative asset paths, so the build works under any sub-path
  // (e.g. https://<user>.github.io/Telegram-Apps/).
  base: "./",
  define: {
    // Used by the root index.html to list the pages.
    __PAGES__: JSON.stringify(Object.keys(pages).filter((p) => p !== "index")),
  },
  build: {
    outDir: "dist",
    rollupOptions: { input: pages },
  },
  server: { host: true },
});
