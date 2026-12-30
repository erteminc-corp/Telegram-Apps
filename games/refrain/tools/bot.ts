// Balance check: node --experimental-strip-types games/refrain/tools/bot.ts
// The bot sees phantoms a moment ahead, reacts late and sometimes errs, like a person.
import { Sim, ghostAt, W, SPEED, BAR_IN, BAR_OUT, RING_GAP, gapOff, RULES, type Rule } from "../sim.ts";
import { TRACKS, loopTicks } from "../tracks.ts";

type Skill = { every: number; ahead: number; slip: number };
const SKILLS: Record<string, Skill> = {
  novice: { every: 26, ahead: 22, slip: 0.22 },
  average: { every: 16, ahead: 40, slip: 0.1 },
  strong: { every: 9, ahead: 56, slip: 0.03 },
};
const p = { x: 0, y: 0 };

function danger(s: Sim, x: number, y: number, t: number): number {
  let bad = 0;
  const rev = s.reversed;
  if (t < s.L && t >= s.grace) for (const g of s.ghosts) if (ghostAt(g, t, s.L, rev, p)) {
    for (let m = 0; m < (s.has("mirror") ? 2 : 1); m++) {
      const d = Math.hypot((m ? W - p.x : p.x) - x, p.y - y);
      if (d < 34) bad += s.flash > 0 ? -2 : d < 20 ? 10 : 1;
    }
  }
  const dx = x - W / 2, dy = y - s.H / 2, d = Math.hypot(dx, dy);
  if (s.has("well") && d < 45) bad += 10;
  if (s.has("bar")) { const a = s.barAngle(t), al = Math.abs(dx * Math.cos(a) + dy * Math.sin(a)), off = Math.abs(dy * Math.cos(a) - dx * Math.sin(a)); if (off < 18 && al > BAR_IN - 8 && al < BAR_OUT + 8) bad += 10; }
  if (s.has("rings") && t < s.L) { const k = s.ring(t); if (Math.abs(d - k.r) < 16 && gapOff(Math.atan2(dy, dx), k.gap) > RING_GAP - 0.15) bad += 10; }
  return bad;
}

export function play(s: Sim, k: Skill, rnd: () => number, maxLoops = 60): Sim {
  let n = 0;
  while (s.loop < maxLoops) {
    if (s.state === "cards") s.take(s.offer[Math.floor(rnd() * 3)]);
    if (s.state !== "play") break;
    if (n++ % k.every === 0) {
      if (s.charge >= 1 && s.ghosts.length > 2 && rnd() < 0.15) s.useFlash();
      let best = 1e9, dir = s.dir;
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        let c = 0;
        for (let q = 5; q <= k.ahead; q += 5) {
          const x = s.x + Math.cos(a) * SPEED * q / 60, y = s.y + Math.sin(a) * SPEED * q / 60;
          c += danger(s, Math.max(8, Math.min(W - 8, x)), Math.max(8, Math.min(s.H - 8, y)), s.t + q) * 40;
        }
        const x = s.x + Math.cos(a) * 40, y = s.y + Math.sin(a) * 40;
        c += Math.min(...s.lights.map((l) => Math.hypot(l.x - x, l.y - y)));
        if (x < 0 || x > W || y < 0 || y > s.H) c += 60;
        if (c < best) { best = c; dir = a; }
      }
      s.want = rnd() < k.slip ? s.want ?? dir : dir;
    }
    s.step();
    s.events.length = 0;
  }
  return s;
}

const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
const N = Number(process.argv[2] ?? 60);
for (const [name, k] of Object.entries(SKILLS)) {
  const r = Array.from({ length: N * 2 }, (_, i) => play(new Sim({ height: 620, loopTicks: 576, rules: [], target: 0, seed: i }), k, Math.random));
  const l = r.map((s) => s.loop + s.t / s.L);
  console.log(`endless ${name}: median ${(med(l) * 9.6).toFixed(0)}s, p10 ${(l[Math.floor(l.length * .1)] * 9.6).toFixed(0)}s, p90 ${(l[Math.floor(l.length * .9)] * 9.6).toFixed(0)}s, notes ${med(r.map((s) => s.notes))}, score ${med(r.map((s) => s.score))}, erased ${med(r.map((s) => s.erased))}`);
  if (name === "average") for (const rule of RULES as Rule[]) {
    const h = Array.from({ length: N }, (_, i) => { const s = new Sim({ height: 620, loopTicks: 576, rules: [rule], target: 999, seed: i }); s.hearts = 999; play(s, k, Math.random, 6); return s.hits; });
    console.log(`   ${rule}: ${(h.reduce((a, b) => a + b, 0) / N / 6).toFixed(2)} hits per loop`);
  }
}
for (const [i, t] of TRACKS.entries()) {
  const out = Object.entries(SKILLS).map(([n, k]) => {
    const r = Array.from({ length: N }, (_, j) => play(new Sim({ height: 620, loopTicks: loopTicks(t.bpm), rules: t.rules, target: t.target, seed: j }), k, Math.random));
    const w = r.filter((s) => s.state === "win");
    return `${n} ${Math.round((w.length / N) * 100)}% in ${w.length ? med(w.map((s) => s.loop + 1)) : "-"}`;
  });
  console.log(`${i + 1}. ${t.name.en} (par ${t.par}): ${out.join(" | ")}`);
}
