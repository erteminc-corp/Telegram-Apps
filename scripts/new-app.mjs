// Usage: npm run new -- <apps|games> <name>
// Copies apps/hello into a new folder as a starting point.
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [section, name] = process.argv.slice(2);

if (!["apps", "games"].includes(section) || !/^[a-z0-9][a-z0-9-]*$/.test(name ?? "")) {
  console.error("Usage: npm run new -- <apps|games> <name>   (name: lowercase letters, digits, dashes)");
  process.exit(1);
}

const target = resolve(root, section, name);
if (existsSync(target)) {
  console.error(`${section}/${name} already exists`);
  process.exit(1);
}

cpSync(resolve(root, "apps/hello"), target, { recursive: true });
const html = resolve(target, "index.html");
writeFileSync(html, readFileSync(html, "utf8").replace("<title>Hello</title>", `<title>${name}</title>`));
console.log(`Created ${section}/${name}. Run npm run dev and open /${section}/${name}/`);
