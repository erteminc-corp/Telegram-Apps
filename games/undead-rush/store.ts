// Where the player's progress lives: the browser's own storage, or the portal's when the game runs on one.
export interface Shelf {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}
let shelf: Shelf | null = null;
try {
  shelf = localStorage;
} catch {
  /* storage is switched off: the run still works, nothing is remembered */
}
const KEYS = ["lang", "q", "auto", "grain", "vhs", "fm", "music", "sound", "car", "parts", "arms", "arm", "up", "look", "skins", "best", "tip", "seen", "fps"].map((k) => `ur_${k}`);
export const load = (k: string): string | null => {
  try {
    return shelf?.getItem(k) ?? null;
  } catch {
    return null;
  }
};
export const keep = (k: string, v: string) => {
  try {
    shelf?.setItem(k, v);
  } catch {
    /* full or forbidden */
  }
};
/** Moves to another shelf and takes along what the player already had. */
export const moveTo = (to: Shelf) => {
  for (const k of KEYS) {
    try {
      const old = load(k);
      if (old !== null && to.getItem(k) === null) to.setItem(k, old);
    } catch {
      /* leave it behind */
    }
  }
  shelf = to;
};
