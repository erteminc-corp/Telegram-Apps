// Deals many trays and checks that each can be finished.
//   node --experimental-strip-types games/quiet-garden/tools/check.ts
import { deal, par, kind, plan } from "../puzzle.ts";
for (const mix of [6, 10, 16, 24, 40]) {
  const n = 60, got: number[] = [];
  let slow = 0;
  for (let i = 0; i < n; i++) {
    const w = deal(mix), count = [0, 0, 0, 0, 0];
    w.flat().forEach((p) => count[kind(p)]++);
    if (count.some((c) => c !== 4)) throw new Error("bad deal");
    const t = performance.now(); plan(w); slow = Math.max(slow, performance.now() - t);
    const p = par(w);
    if (p < 0) throw new Error("stuck: " + JSON.stringify(w));
    got.push(p);
  }
  got.sort((a, b) => a - b);
  console.log(`mix ${mix}: moves ${got[0]}..${got[n >> 1]}..${got[n - 1]}, slowest hint ${slow.toFixed(1)} ms`);
}
