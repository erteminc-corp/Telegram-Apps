// Bots: look for loot, hunt, strafe while shooting, back off when hurt.
import { NADE, WEAPONS } from "./conf";
import type { Fighter, Game, Input } from "./game";
import { path, randomFree, sees } from "./world";

export interface Brain {
  skill: number; way: [number, number][]; goal: { x: number; z: number; loot: number } | null; look: number; target: number; seen: number; react: number;
  side: number; sideT: number; repath: number; burst: number; last: [number, number] | null;
}
const out: Input = { mx: 0, mz: 0, aim: null, fire: false };

export function think(g: Game, f: Fighter, b: Brain, dt: number): Input {
  out.mx = out.mz = 0; out.aim = null; out.fire = false;
  b.look -= dt; b.sideT -= dt; b.repath -= dt; b.burst -= dt;
  if (b.look <= 0) {
    b.look = 0.12 + Math.random() * 0.1; let best = -1, bd = 1e9;
    for (const q of g.all) {
      if (q === f || !q.alive || q.prot > 0) continue; const d = Math.hypot(q.x - f.x, q.z - f.z), a = Math.atan2(q.x - f.x, q.z - f.z) - f.a, front = Math.cos(a) > -0.1;
      if (d > 17 || (!front && d > 5 && q.id !== b.target) || !sees(f.x, f.z, q.x, q.z)) continue; const s = d - (q.id === b.target ? 3 : 0); if (s < bd) { bd = s; best = q.id; }
    }
    if (best >= 0) { if (best !== b.target || g.time - b.seen > 1.5) b.react = 0.55 - 0.22 * b.skill + Math.random() * 0.2; b.target = best; b.seen = g.time; const q = g.get(best)!; b.last = [q.x, q.z]; }
  }
  const t = b.target >= 0 ? g.get(b.target) : undefined, fight = !!t && t.alive && g.time - b.seen < 0.35;
  if (t && !t.alive) { b.target = -1; b.last = null; }
  const w = WEAPONS[f.gun];
  if (f.main && f.gun === "pistol" && f.reload <= 0) g.toggle(f);
  if (fight) {
    b.react -= dt; const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz) || 1, lead = d / w.speed * (0.35 + 0.3 * b.skill);
    const err = (0.17 - 0.055 * b.skill) * Math.sin(g.time * 2.3 + f.id * 1.7) + 0.05 * Math.sin(g.time * 7.1 + f.id);
    out.aim = Math.atan2(dx + t.vx * lead, dz + t.vz * lead) + err;
    if (b.react <= 0 && d < w.range * 0.95) { if (b.burst < -0.35 - (2 - b.skill) * 0.25) b.burst = 0.35 + Math.random() * 0.5; out.fire = b.burst > 0 || f.gun === "sniper" || f.gun === "shotgun"; }
    if (b.sideT <= 0) { b.sideT = 0.5 + Math.random() * 0.9; b.side = Math.random() < 0.5 ? -1 : 1; if (f.hurt > g.time - 0.6 && Math.random() < 0.25 * b.skill) g.dashTo(f, dz * b.side, -dx * b.side); }
    const best = f.gun === "shotgun" ? 4 : f.gun === "sniper" || f.gun === "launcher" ? 10 : 7, push = f.hp < 35 ? -0.9 : Math.max(-1, Math.min(1, (d - best) / 3));
    out.mx = dx / d * push + dz / d * b.side * 0.8; out.mz = dz / d * push - dx / d * b.side * 0.8;
    if (f.nades > 0 && d > 5 && d < 10 && Math.random() < dt * 0.13 * b.skill) g.lob(f, out.aim, (d / NADE.speed - 0.35) / 0.65 * 0.95);
    b.goal = null; return out;
  }
  if (f.reload <= 0 && f.mag < w.mag * 0.4) g.refill(f);
  if (!b.goal || b.repath <= 0) {
    b.repath = 2 + Math.random() * 1.5; let best: Brain["goal"] = null, bs = -1e9;
    for (const l of g.loot.values()) {
      const d = Math.hypot(l.x - f.x, l.z - f.z); let v = l.kind === "medkit" ? (100 - f.hp) * 0.5 : l.kind === "armour" ? (50 - f.ar) * 0.3 : l.kind === "grenades" ? (NADE.max - f.nades) * 3 : !f.main ? 26 : f.main === l.kind && g.rest(f) < 20 ? 14 : -99;
      v -= d; if (v > bs && v > -14) { bs = v; best = { x: l.x, z: l.z, loot: l.id }; }
    }
    if (b.last && f.hp > 30 && g.time - b.seen < 9 && bs < 12) best = { x: b.last[0], z: b.last[1], loot: -1 };
    if (!best) {
      const foes = g.all.filter((q) => q !== f && q.alive); const q = foes[Math.floor(Math.random() * foes.length)];
      if (q && Math.random() < 0.75) best = { x: q.x + (Math.random() - 0.5) * 9, z: q.z + (Math.random() - 0.5) * 9, loot: -1 }; else { const [x, z] = randomFree(Math.random); best = { x, z, loot: -1 }; }
    }
    b.goal = best; b.way = path(f.x, f.z, best.x, best.z); if (!b.way.length) b.goal = null;
  }
  if (b.goal && b.goal.loot >= 0 && !g.loot.has(b.goal.loot)) { b.goal = null; return out; }
  while (b.way.length && Math.hypot(b.way[0][0] - f.x, b.way[0][1] - f.z) < (b.way.length > 1 ? 0.35 : 0.25)) b.way.shift();
  if (!b.way.length) { b.goal = null; b.last = null; return out; }
  const dx = b.way[0][0] - f.x, dz = b.way[0][1] - f.z, d = Math.hypot(dx, dz); out.mx = dx / d; out.mz = dz / d;
  return out;
}
