// Rules only: no DOM, no sound. A well holds up to four pebbles, the last one is
// on top. Any top pebble may go to any well with room, so every move can be
// taken back and there is no way to lose.
export const KINDS = 5, WELLS = 7, ROOM = 4;
export type Wells = number[][]; // pebble id: kind + 5 * look
export const kind = (id: number) => id % KINDS;

/** `mix` is how many swaps disturb a sorted tray: more swaps, longer puzzle. */
export function deal(mix: number, rnd = Math.random): Wells {
  const all = Array.from({ length: KINDS * ROOM }, (_, i) => Math.floor(i / ROOM) + KINDS * (i % 2));
  const pick = (n: number) => Math.floor(rnd() * n);
  let w: Wells;
  do {
    for (let i = 0; i < mix; i++) { const a = pick(all.length), b = pick(all.length); [all[a], all[b]] = [all[b], all[a]]; }
    const slots = Array.from({ length: KINDS }, (_, i) => all.slice(i * ROOM, i * ROOM + ROOM));
    for (let i = KINDS - 1; i > 0; i--) { const j = pick(i + 1); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    w = [...slots, [], []];
  } while (w.some(full));
  return w;
}

/** Four of a kind in one well. */
export const full = (w: number[]) => w.length === ROOM && w.every((p) => kind(p) === kind(w[0]));
export const canMove = (w: Wells, a: number, b: number) => a !== b && w[a].length > 0 && w[b].length < ROOM;
export function move(w: Wells, a: number, b: number) { w[b].push(w[a].pop()!); }

export type Step = [from: number, to: number];
type Node = { w: string[]; v: number; path: Step[] };

const COST = 0.6;
function value(w: string[]) {
  let v = 0;
  for (const s of w) {
    let run = 0;
    while (run < s.length && s[run] === s[0]) run++;
    v += run * run - (s.length - run) * 1.5;
    if (!s) v += 3;
  }
  return v;
}

/** Shortest way found to finish the next group, or null when none is left. */
export function plan(wells: Wells, width = 50): Step[] | null {
  if (wells.every((w) => !w.length)) return null;
  let front: Node[] = [{ w: wells.map((s) => s.map((p) => kind(p)).join("")), v: 0, path: [] }];
  const seen = new Set<string>();
  for (let depth = 0; depth < 40; depth++) {
    const next: Node[] = [];
    for (const n of front) {
      for (let a = 0; a < n.w.length; a++) {
        if (!n.w[a]) continue;
        let emptyTried = false;
        for (let b = 0; b < n.w.length; b++) {
          if (a === b || n.w[b].length >= ROOM) continue;
          if (!n.w[b]) { if (emptyTried || n.w[a].length === 1) continue; emptyTried = true; }
          const w = n.w.slice();
          w[b] += w[a].slice(-1); w[a] = w[a].slice(0, -1);
          const path: Step[] = [...n.path, [a, b]];
          if (w[b].length === ROOM && w[b] === w[b][0].repeat(ROOM)) return path;
          const key = w.slice().sort().join("|");
          if (seen.has(key)) continue;
          seen.add(key);
          next.push({ w, v: value(w) - path.length * COST, path });
        }
      }
    }
    if (!next.length) return null;
    front = next.sort((x, y) => y.v - x.v).slice(0, width);
  }
  return null;
}

/** Plays a copy to the end; returns the number of moves, or -1 if it got stuck. */
export function par(wells: Wells): number {
  const w = wells.map((s) => s.slice());
  let n = 0;
  while (w.some((s) => s.length)) {
    const p = plan(w);
    if (!p) return -1;
    for (const [a, b] of p) { move(w, a, b); n++; if (full(w[b])) w[b] = []; }
  }
  return n;
}
