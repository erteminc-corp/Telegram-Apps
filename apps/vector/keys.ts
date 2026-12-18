// Shows platform-neutral shortcuts ("Mod+Shift+G") as Mac or Windows keycaps.
export type Platform = "mac" | "win";

const MAC: Record<string, string> = { Mod: "⌘", Alt: "⌥", Shift: "⇧", Space: "Space", drag: "тягни" };
const WIN: Record<string, string> = { Mod: "Ctrl", Alt: "Alt", Shift: "Shift", Space: "Space", drag: "тягни" };

export function parseKeys(s: string): string[] {
  if (s === "+") return ["+"];
  if (s.endsWith("++")) return [...s.slice(0, -2).split("+"), "+"];
  return s.split("+");
}

export function keyParts(s: string, p: Platform): string[] {
  const map = p === "mac" ? MAC : WIN;
  return parseKeys(s).map((k) => map[k] ?? k);
}

/** HTML keycaps, e.g. <kbd>⌘</kbd><kbd>G</kbd>. */
export function kbd(s: string, p: Platform): string {
  return `<span class="keys">${keyParts(s, p).map((k) => `<kbd>${esc(k)}</kbd>`).join("")}</span>`;
}

export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
