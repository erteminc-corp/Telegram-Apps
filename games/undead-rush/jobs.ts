// Jobs on the map: drive there, do the thing before the clock runs out, get paid in parts.
import * as THREE from "three";
import { angDiff, clamp } from "../first-night/util";
import type { Car, Loose } from "./drive";
import type { Horde, Z } from "./horde";
import { MARKS, RAMPS, ROADS, around, inPond, road, top, walk, water } from "./map";
import { beam } from "./rescue";

export type Job = "clear" | "hold" | "race" | "courier" | "smash" | "hunt" | "chase" | "bomb" | "stunt" | "drift" | "loot" | "tow";
export const PAY: Record<Job, number> = { clear: 90, hold: 110, race: 100, courier: 90, smash: 70, hunt: 150, chase: 140, bomb: 120, stunt: 100, drift: 80, loot: 90, tow: 130 };
interface Pt { x: number; z: number }
export interface Running { id: Job; t: number; max: number; n: number; need: number; x: number; z: number; path: Pt[]; pay: number; prey: Z | null; mate: Loose | null }
const all: Job[] = ["clear", "chase", "loot", "hold", "bomb", "tow", "race", "drift", "hunt", "stunt", "courier", "smash"];
const LINES = ROADS.filter((q) => !q.alley);
export class Jobs {
  spots: (Pt & { id: Job })[] = []; now: Running | null = null; done = 0; pump: Pt; pumpWait = 0; pumpHold = 0; private places: Pt[] = []; private marks: THREE.Mesh[]; private goal: THREE.Mesh; private blue: THREE.Mesh; private next = 0; private clock = 0;
  onStart: (j: Running) => void = () => {}; onStep: () => void = () => {}; onEnd: (j: Running, won: boolean) => void = () => {}; onPump: () => void = () => {}; onBlow: (c: Loose | null) => void = () => {}; onSlow: () => void = () => {};
  private road = { l: [] as [number, number][], i: 0, d: 1, loop: false, stuck: 0, daze: 0, cd: 0 }; private slow = 0; private air = 0; private boxes: THREE.Mesh[] = [];
  constructor(scene: THREE.Scene, private horde: Horde) {
    for (const rd of ROADS) if (!rd.alley) walk(rd, 9, (x, z) => { if (road(x, z) < -3 && water(x, z) > 4 && !inPond(x, z) && !RAMPS.some((q) => Math.hypot(q.x - x, q.z - z) < 9) && !around(x, z, 5).length && Math.abs(x) < 196 && Math.abs(z) < 196) this.places.push({ x, z }); });
    this.marks = [0, 1, 2].map(() => beam(scene, 0xc98a12)); this.goal = beam(scene, 0x1c8fb8); this.blue = beam(scene, 0x2458c9); const f = MARKS.find((m) => m.id === "fuel")!; this.pump = { x: f.x, z: f.z }; const g = new THREE.BoxGeometry(1, 0.8, 1), m = new THREE.ShaderMaterial({ vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying vec2 v; void main(){ vec2 a=abs(v-.5); float e=step(.40,max(a.x,a.y)), b=step(a.x,.07); gl_FragColor=vec4(mix(mix(vec3(.50,.30,.10),vec3(.95,.62,.12),e),vec3(1.,.85,.35),b),1.); }" }); this.boxes = Array.from({ length: 8 }, () => { const o = new THREE.Mesh(g, m); o.visible = false; scene.add(o); return o; });
  }
  clear() { this.spots = []; this.drop(); for (const m of [...this.marks, this.goal, this.blue]) m.visible = false; }
  reset(x: number, z: number) { this.clear(); this.done = this.pumpWait = this.pumpHold = 0; this.next = Math.floor(Math.random() * all.length); for (let i = 0; i < 3; i++) this.add(x, z, i); }
  private pick(x: number, z: number, lo: number, hi: number, o: Pt[] = []): Pt { let b = this.places[0]!, s = -1e9; for (let i = 0; i < 50; i++) { const p = this.places[Math.floor(Math.random() * this.places.length)]!, d = Math.hypot(p.x - x, p.z - z), v = (d < lo ? (d - lo) * 3 : d > hi ? hi - d : 0) + Math.min(60, ...o.map((q) => Math.hypot(q.x - p.x, q.z - p.z))) + Math.random() * 12; if (v > s) { s = v; b = p; } } return b; }
  private add(x: number, z: number, i = 0) { this.spots.push({ ...this.pick(x, z, 55 + i * 25, 120 + i * 40, [...this.spots, this.pump]), id: all[this.next++ % all.length]! }); const s = this.spots[this.spots.length - 1]!; if (s.id === "stunt") { const q = RAMPS[Math.floor(Math.random() * RAMPS.length)]!, p = this.pick(q.x, q.z, 24, 45, this.spots.filter((o) => o !== s)); s.x = p.x; s.z = p.z; } }
  private drop() { if (this.now?.mate) this.now.mate.led = false; this.now = null; }
  /** Somebody drove into a car. */
  bumped(c: Loose) { const j = this.now; if (j?.id !== "chase" || c !== j.mate || this.road.cd > 0) return; this.road.cd = 0.6; this.road.daze = 0.7; if (j.n + 1 >= j.need) this.onBlow(c); this.step(j); }
  /** The looter keeps to the streets and turns where they meet. */
  private flee(c: Loose, dt: number, car: Pt) {
    const R = this.road; R.cd -= dt; if ((R.daze -= dt) > 0) return; let p = R.l[R.i]!; for (let k = 0; k < 4 && Math.hypot(p[0] - c.x, p[1] - c.z) < 8; k++) { R.i += R.d; if (R.loop) R.i = (R.i + R.l.length) % R.l.length; else if (R.i < 0 || R.i >= R.l.length) { this.onto(c); } p = R.l[R.i]!; }
    let x = p[0], z = p[1]; const m = Math.hypot(x, z); if (m < 12) { x = (x / (m || 1)) * 12 + (m ? 0 : 12); z = (z / (m || 1)) * 12; } for (const q of RAMPS) if (Math.hypot(q.x - x, q.z - z) < q.l / 2 + 7) { const co = Math.cos(q.yaw), si = Math.sin(q.yaw), u = (c.x - q.x) * co - (c.z - q.z) * si, w = (x - q.x) * si + (z - q.z) * co, e = u < 0 ? -4.6 : 4.6; x = q.x + co * e + si * w; z = q.z - si * e + co * w; } const want = Math.atan2(x - c.x, z - c.z), a = angDiff(want, c.yaw), v0 = Math.hypot(c.vx, c.vz), far = Math.hypot(c.x - car.x, c.z - car.z), top2 = (far < 45 ? 16.5 : 10) * clamp(1.15 - Math.abs(a) * 0.7, 0.3, 1), v = v0 + clamp(top2 - v0, -14 * dt, 8 * dt); c.w = clamp(a * 3.2, -2.1, 2.1); c.vx = Math.sin(c.yaw) * v; c.vz = Math.cos(c.yaw) * v; c.awake = true; R.stuck = v0 < 2 ? R.stuck + dt : Math.max(0, R.stuck - dt * 0.5); if (R.stuck > 0.9) { R.stuck = 0; R.i = R.loop ? (R.i + R.d * 2 + R.l.length) % R.l.length : clamp(R.i + R.d * 2, 0, R.l.length - 1); c.x += clamp(x - c.x, -2.5, 2.5); c.z += clamp(z - c.z, -2.5, 2.5); c.yaw += clamp(a, -1, 1); }
  }
  /** Puts the looter on a street that passes by, other than the one he is on. */
  private onto(c: Pt & { yaw: number }) { const R = this.road; let b = 1e9; for (const q of LINES) { const l = q.line!; if (l === R.l) continue; l.forEach((p, i) => { const d = Math.hypot(p[0] - c.x, p[1] - c.z) + Math.random() * 6; if (d < b) { b = d; R.i = i; this.pickL = l; R.loop = !!q.loop; } }); } R.l = this.pickL; const n = R.l.length, s = R.loop ? R.i : clamp(R.i, 1, n - 2), p = R.l[s]!, o = R.l[(s + 1) % n]!, f = (o[0] - p[0]) * Math.sin(c.yaw) + (o[1] - p[1]) * Math.cos(c.yaw); R.d = R.loop ? (f >= 0 ? 1 : -1) : R.i < 4 ? 1 : R.i > n - 5 ? -1 : f >= 0 ? 1 : -1; }
  private pickL: [number, number][] = [];
  /** Something was killed or broken while a job runs. */
  killed(a: Z) { const j = this.now; if (!j) return; if (j.id === "clear" && Math.hypot(a.x - j.x, a.z - j.z) < 48) this.step(j); else if (j.id === "hunt" && a === j.prey) this.step(j); }
  broke() { if (this.now?.id === "smash") this.step(this.now); }
  private step(j: Running) { j.n++; this.onStep(); if (j.n >= j.need) this.end(true); }
  private end(won: boolean) { const j = this.now!; this.drop(); if (won) this.done++; this.onEnd(j, won); }
  private start(id: Job, x: number, z: number, loose: Loose[]) {
    const k = this.done, j: Running = { id, t: 45, max: 45, n: 0, need: 1, x, z, path: [], mate: null, pay: Math.round((PAY[id] * (1 + Math.min(k, 15) * 0.08)) / 5) * 5, prey: null };
    const mate = (lo: number, hi: number, ok: (c: Loose) => boolean) => { let b: Loose | null = null, s = 1e9; for (const c of loose) { const d = Math.hypot(c.x - x, c.z - z), v = (d < lo ? lo - d : d > hi ? d - hi : 0) + Math.random() * 6; if (ok(c) && v < s) { s = v; b = c; } } return b!; };
    if (id === "chase") { const c = mate(16, 45, (q) => !q.burn && q.m < 2200 && ["old", "hatch", "pickup", "taxi", "rat", "police"].includes(q.id)); j.mate = c; c.led = true; j.need = 4; j.t = 70; this.road.l = []; this.onto(c); this.road.daze = this.road.stuck = this.road.cd = 0; }
    else if (id === "tow") { const c = mate(14, 60, (q) => q.m < 2600 && q.id !== "bus" && q.id !== "truck"); j.mate = c; const p = this.pick(c.x, c.z, 75, 115); j.path = [p]; j.t = Math.hypot(c.x - x, c.z - z) / 7 + Math.hypot(p.x - c.x, p.z - c.z) / 5.5 + 22; }
    else if (id === "bomb") { j.need = 25; j.t = 60; this.slow = -6; } else if (id === "drift") { j.need = 5; j.t = 45; } else if (id === "stunt") { j.need = 2; j.t = 75; this.air = 0; }
    else if (id === "loot") { j.need = 7; j.t = 50; for (let i = 0; i < 8; i++) { const p = this.pick(x, z, 14, 62, j.path); if (!j.path.some((o) => o.x === p.x && o.z === p.z)) j.path.push({ x: p.x, z: p.z }); } j.need = Math.min(7, j.path.length); }
    else if (id === "clear") { j.need = Math.min(30, 12 + k); this.crowd(x, z, j.need + 6, 9, 30); } else if (id === "smash") { j.need = Math.min(20, 9 + k); j.t = 40; } else if (id === "hold") { j.need = 20; j.t = 45; this.crowd(x, z, 10, 20, 34); }
    else if (id === "hunt") { j.t = 70; const p = this.pick(x, z, 24, 42); j.prey = this.horde.make(p.x, p.z, 3); j.prey.hp = 700 + Math.min(k, 12) * 60; j.prey.st = "hunt"; } else if (id === "courier") { const p = this.pick(x, z, 130, 190); j.path = [p]; j.t = Math.hypot(p.x - x, p.z - z) / 8.5 + 9; } else { let a: Pt = { x, z }, sum = 0; for (let i = 0; i < 5; i++) { const p = this.pick(a.x, a.z, 42, 68, [{ x, z }, ...j.path]); sum += Math.hypot(p.x - a.x, p.z - a.z); j.path.push(p); a = p; } j.need = 5; j.t = sum / 8 + 9; }
    j.t *= Math.max(0.8, 1 - k * 0.012); j.max = j.t; this.now = j; this.onStart(j);
  }
  private crowd(x: number, z: number, n: number, lo: number, hi: number) { for (let i = 0, k = 0; k < n && i < n * 8; i++) { const a = Math.random() * 6.28, d = lo + Math.random() * (hi - lo), X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; if (road(X, Z) > 2.5 || water(X, Z) < 1 || around(X, Z, 0.6).length) continue; this.horde.make(X, Z); k++; } }
  /** Where the arrow should point, if the job has a place to go. */
  target(car?: Pt): Pt | null { const j = this.now; if (j?.id === "chase") return j.mate; if (j?.id === "tow" && !this.held) return j.mate; if (j?.id === "stunt" && car) return RAMPS.reduce((a, b) => (Math.hypot(b.x - car.x, b.z - car.z) < Math.hypot(a.x - car.x, a.z - car.z) ? b : a)); if (j?.id === "loot" && car) return j.path.reduce((a, b) => (Math.hypot(b.x - car.x, b.z - car.z) < Math.hypot(a.x - car.x, a.z - car.z) ? b : a), j.path[0]!) ?? null; if (j?.id === "clear" && car) { let b: Pt | null = null, m = 1e9; for (const a of this.horde.list) { if (a.st === "fly" || a.st === "down" || Math.hypot(a.x - j.x, a.z - j.z) > 48) continue; const d = Math.hypot(a.x - car.x, a.z - car.z); if (d < m) { m = d; b = a; } } return b ?? { x: j.x, z: j.z }; } return !j ? null : j.path[0] ?? (j.id === "hunt" ? j.prey : j.id === "hold" || j.id === "clear" ? { x: j.x, z: j.z } : null); }
  private held = false;
  update(dt: number, ride: Car, loose: Loose[], tied: Loose | null) {
    const car: Pt = ride.pos, speed = Math.hypot(ride.v.x, ride.v.z); this.held = !!tied && tied === this.now?.mate;
    this.clock += dt; const near = (p: Pt) => Math.hypot(p.x - car.x, p.z - car.z), show = (m: THREE.Mesh, p: Pt | null | undefined, r: number) => { m.visible = !!p; if (!p) return; const k = r * (1 + Math.sin(this.clock * 3) * 0.03); m.position.set(p.x, top(p.x, p.z) + 0.03, p.z); m.scale.set(k, 30, k); (m.material as THREE.ShaderMaterial).uniforms.a!.value = clamp(near(p) / 14, 0.35, 1); };
    const j = this.now; if (j) { j.t -= dt; if (j.id === "chase") this.flee(j.mate!, dt, car); else if (j.id === "tow") { const c = j.mate!, p = j.path[0]!; if (Math.hypot(c.x - p.x, c.z - p.z) < 8) this.step(j); } else if (j.id === "loot") { const i = j.path.findIndex((p) => near(p) < 3.6); if (i >= 0) { j.path.splice(i, 1); this.step(j); } }
      else if (j.id === "drift") { if (ride.slip > 0.28 && speed > 7 && !ride.air) { const w = Math.floor(j.n); j.n += dt; if (Math.floor(j.n) !== w) this.onStep(); if (j.n >= j.need) this.end(true); } } else if (j.id === "stunt") { if (ride.air > 0) this.air = ride.air; else { if (this.air > 0.45) this.step(j); this.air = 0; } }
      else if (j.id === "bomb") { if (speed > 12.5) { j.n += dt; this.slow = Math.min(this.slow, 0); if (j.n >= j.need) this.end(true); } else { this.slow += dt; if (this.slow > 0) this.onSlow(); if (this.slow > 3) { this.onBlow(null); if (this.now) this.end(false); } } }
      else if (j.path[0] && near(j.path[0]) < 7.5) { j.path.shift(); this.step(j); } else if (j.id === "hold" && near(j) < 12) { const was = Math.floor(j.n); j.n += dt; if (Math.floor(j.n) !== was && was % 4 === 0) this.crowd(j.x, j.z, 3, 24, 38); if (j.n >= j.need) this.end(true); } if (this.now && j.t <= 0) this.end(false); }
    else for (const s of this.spots) if (near(s) < 6) { this.spots.splice(this.spots.indexOf(s), 1); this.add(car.x, car.z, 1); this.start(s.id, s.x, s.z, loose); break; }
    this.marks.forEach((m, i) => show(m, this.now ? null : this.spots[i], 5)); const g = this.now; show(this.goal, !g || g.id === "loot" ? null : g.id === "chase" || (g.id === "tow" && !this.held) ? g.mate : (g.path[0] ?? (g.id === "hold" ? g : null)), g?.id === "hold" ? 12 : g?.mate && g.id === "chase" ? 3.4 : 7); this.boxes.forEach((m, i) => { const p = g?.id === "loot" ? g.path[i] : undefined; m.visible = !!p; if (!p) return; m.position.set(p.x, top(p.x, p.z) + 0.9 + Math.sin(this.clock * 3 + i) * 0.12, p.z); m.rotation.y = this.clock * 1.4 + i; }); this.pumpWait = Math.max(0, this.pumpWait - dt); show(this.blue, this.pumpWait > 0 ? null : this.pump, 4.2);
    this.pumpHold = this.pumpWait <= 0 && near(this.pump) < 5 && speed < 2.6 ? this.pumpHold + dt / 1.1 : 0; if (this.pumpHold >= 1) { this.pumpHold = 0; this.pumpWait = 70; this.onPump(); } return this.pumpHold;
  }
}
