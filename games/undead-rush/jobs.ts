// Jobs on the map: drive there, do the thing before the clock runs out, get paid in parts.
import * as THREE from "three";
import { clamp } from "../first-night/util";
import type { Horde, Z } from "./horde";
import { MARKS, ROADS, around, inPond, road, top, walk, water } from "./map";
import { beam } from "./rescue";

export type Job = "clear" | "hold" | "race" | "courier" | "smash" | "hunt";
export const PAY: Record<Job, number> = { clear: 90, hold: 110, race: 100, courier: 90, smash: 70, hunt: 150 };
interface Pt { x: number; z: number }
export interface Running { id: Job; t: number; max: number; n: number; need: number; x: number; z: number; path: Pt[]; pay: number; prey: Z | null }
const all: Job[] = ["clear", "race", "smash", "hold", "courier", "hunt"];
export class Jobs {
  spots: (Pt & { id: Job })[] = []; now: Running | null = null; done = 0; pump: Pt; pumpWait = 0; pumpHold = 0; private places: Pt[] = []; private marks: THREE.Mesh[]; private goal: THREE.Mesh; private blue: THREE.Mesh; private next = 0; private clock = 0;
  onStart: (j: Running) => void = () => {}; onStep: () => void = () => {}; onEnd: (j: Running, won: boolean) => void = () => {}; onPump: () => void = () => {};
  constructor(scene: THREE.Scene, private horde: Horde) {
    for (const rd of ROADS) if (!rd.alley) walk(rd, 9, (x, z) => { if (road(x, z) < -3 && water(x, z) > 4 && !inPond(x, z) && !around(x, z, 5).length && Math.abs(x) < 196 && Math.abs(z) < 196) this.places.push({ x, z }); });
    this.marks = [0, 1, 2].map(() => beam(scene, 0xc98a12)); this.goal = beam(scene, 0x1c8fb8); this.blue = beam(scene, 0x2458c9); const f = MARKS.find((m) => m.id === "fuel")!; this.pump = { x: f.x, z: f.z };
  }
  clear() { this.spots = []; this.now = null; for (const m of [...this.marks, this.goal, this.blue]) m.visible = false; }
  reset(x: number, z: number) { this.clear(); this.done = this.pumpWait = this.pumpHold = 0; this.next = Math.floor(Math.random() * all.length); for (let i = 0; i < 3; i++) this.add(x, z, i); }
  private pick(x: number, z: number, lo: number, hi: number, o: Pt[] = []): Pt { let b = this.places[0]!, s = -1e9; for (let i = 0; i < 50; i++) { const p = this.places[Math.floor(Math.random() * this.places.length)]!, d = Math.hypot(p.x - x, p.z - z), v = (d < lo ? (d - lo) * 3 : d > hi ? hi - d : 0) + Math.min(60, ...o.map((q) => Math.hypot(q.x - p.x, q.z - p.z))) + Math.random() * 12; if (v > s) { s = v; b = p; } } return b; }
  private add(x: number, z: number, i = 0) { this.spots.push({ ...this.pick(x, z, 55 + i * 25, 120 + i * 40, [...this.spots, this.pump]), id: all[this.next++ % all.length]! }); }
  /** Something was killed or broken while a job runs. */
  killed(a: Z) { const j = this.now; if (!j) return; if (j.id === "clear" && Math.hypot(a.x - j.x, a.z - j.z) < 48) this.step(j); else if (j.id === "hunt" && a === j.prey) this.step(j); }
  broke() { if (this.now?.id === "smash") this.step(this.now); }
  private step(j: Running) { j.n++; this.onStep(); if (j.n >= j.need) this.end(true); }
  private end(won: boolean) { const j = this.now!; this.now = null; if (won) this.done++; this.onEnd(j, won); }
  private start(id: Job, x: number, z: number, car: Pt) {
    const k = this.done, j: Running = { id, t: 45, max: 45, n: 0, need: 1, x, z, path: [], pay: Math.round((PAY[id] * (1 + Math.min(k, 15) * 0.08)) / 5) * 5, prey: null };
    if (id === "clear") { j.need = Math.min(30, 12 + k); this.crowd(x, z, j.need + 6, 9, 30); } else if (id === "smash") { j.need = Math.min(20, 9 + k); j.t = 40; } else if (id === "hold") { j.need = 20; j.t = 45; this.crowd(x, z, 10, 20, 34); }
    else if (id === "hunt") { j.t = 70; const p = this.pick(x, z, 24, 42); j.prey = this.horde.make(p.x, p.z, 3); j.prey.hp = 700 + Math.min(k, 12) * 60; j.prey.st = "hunt"; } else if (id === "courier") { const p = this.pick(x, z, 130, 190); j.path = [p]; j.t = Math.hypot(p.x - x, p.z - z) / 8.5 + 9; } else { let a: Pt = { x, z }, sum = 0; for (let i = 0; i < 5; i++) { const p = this.pick(a.x, a.z, 42, 68, [{ x, z }, ...j.path]); sum += Math.hypot(p.x - a.x, p.z - a.z); j.path.push(p); a = p; } j.need = 5; j.t = sum / 8 + 9; }
    j.t *= Math.max(0.8, 1 - k * 0.012); j.max = j.t; this.now = j; void car; this.onStart(j);
  }
  private crowd(x: number, z: number, n: number, lo: number, hi: number) { for (let i = 0, k = 0; k < n && i < n * 8; i++) { const a = Math.random() * 6.28, d = lo + Math.random() * (hi - lo), X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; if (road(X, Z) > 2.5 || water(X, Z) < 1 || around(X, Z, 0.6).length) continue; this.horde.make(X, Z); k++; } }
  /** Where the arrow should point, if the job has a place to go. */
  target(car?: Pt): Pt | null { const j = this.now; if (j?.id === "clear" && car) { let b: Pt | null = null, m = 1e9; for (const a of this.horde.list) { if (a.st === "fly" || a.st === "down" || Math.hypot(a.x - j.x, a.z - j.z) > 48) continue; const d = Math.hypot(a.x - car.x, a.z - car.z); if (d < m) { m = d; b = a; } } return b ?? { x: j.x, z: j.z }; } return !j ? null : j.path[0] ?? (j.id === "hunt" ? j.prey : j.id === "hold" || j.id === "clear" ? { x: j.x, z: j.z } : null); }
  update(dt: number, car: Pt, speed: number) {
    this.clock += dt; const near = (p: Pt) => Math.hypot(p.x - car.x, p.z - car.z), show = (m: THREE.Mesh, p: Pt | null | undefined, r: number) => { m.visible = !!p; if (!p) return; const k = r * (1 + Math.sin(this.clock * 3) * 0.03); m.position.set(p.x, top(p.x, p.z) + 0.03, p.z); m.scale.set(k, 30, k); (m.material as THREE.ShaderMaterial).uniforms.a!.value = clamp(near(p) / 14, 0.35, 1); };
    const j = this.now; if (j) { j.t -= dt; if (j.path[0] && near(j.path[0]) < 7.5) { j.path.shift(); this.step(j); } else if (j.id === "hold" && near(j) < 12) { const was = Math.floor(j.n); j.n += dt; if (Math.floor(j.n) !== was && was % 4 === 0) this.crowd(j.x, j.z, 3, 24, 38); if (j.n >= j.need) this.end(true); } if (this.now && j.t <= 0) this.end(false); }
    else for (const s of this.spots) if (near(s) < 6) { this.spots.splice(this.spots.indexOf(s), 1); this.add(car.x, car.z, 1); this.start(s.id, s.x, s.z, car); break; }
    this.marks.forEach((m, i) => show(m, this.now ? null : this.spots[i], 5)); const g = this.now; show(this.goal, g ? (g.path[0] ?? (g.id === "hold" ? g : null)) : null, g?.id === "hold" ? 12 : 7); this.pumpWait = Math.max(0, this.pumpWait - dt); show(this.blue, this.pumpWait > 0 ? null : this.pump, 4.2);
    this.pumpHold = this.pumpWait <= 0 && near(this.pump) < 5 && speed < 2.6 ? this.pumpHold + dt / 1.1 : 0; if (this.pumpHold >= 1) { this.pumpHold = 0; this.pumpWait = 70; this.onPump(); } return this.pumpHold;
  }
}
