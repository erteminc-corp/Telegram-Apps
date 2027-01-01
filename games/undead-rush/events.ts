// What keeps a run lively: the dead step off roofs, supplies come down on parachutes, and now and then the whole town wakes up.
import * as THREE from "three";
import type { City } from "./city";
import type { Car } from "./drive";
import type { Fx } from "./fx";
import type { Horde } from "./horde";
import { around, inPond, road, top, water } from "./map";
import { world } from "./mats";
import { L, Shape } from "./shape";

export type Power = "nitro" | "rapid" | "shield";
export class Events {
  drop: { x: number; z: number; y: number; t: number; down: boolean } | null = null; wave = 0; power: Power | null = null; left = 0; private roofT = 8; private bigT = 28; private turn = 0; private box: THREE.Mesh; private chute: THREE.Mesh;
  onDrop: () => void = () => {}; onWave: () => void = () => {}; onPower: (p: Power) => void = () => {}; onRoof: (x: number, z: number) => void = () => {};
  constructor(scene: THREE.Scene, private city: City, private horde: Horde, private fx: Fx) {
    const b = new Shape(); b.box(0, 0.6, 0, 0.75, 0.6, 0.6, { l: L.wood, s: 1.1, c: [1.25, 1.1, 0.8] }, "fblrt"); for (const e of [-0.45, 0.45]) b.box(e, 0.61, 0, 0.07, 0.625, 0.625, { l: L.metal, s: 2, c: [0.35, 0.75, 0.4] }, "fblrt");
    const c = new Shape(); for (const [y, r0, r1] of [[4.2, 2.3, 2.05], [4.75, 2.05, 1.35], [5.2, 1.35, 0.1]] as const) c.tube([0, y, 0], [0, y + (y === 4.2 ? 0.55 : 0.45), 0], r0, r1, { l: L.plaster, s: 2, c: [1.5, 0.62, 0.2] }, 14); for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283; c.tube([Math.sin(a) * 0.5, 1.2, Math.cos(a) * 0.5], [Math.sin(a) * 2.25, 4.25, Math.cos(a) * 2.25], 0.015, 0.015, { l: L.metal, c: [0.6, 0.6, 0.6] }, 3); }
    this.box = new THREE.Mesh(b.geometry(), world); this.chute = new THREE.Mesh(c.geometry(), world); for (const m of [this.box, this.chute]) { m.visible = false; m.frustumCulled = false; scene.add(m); }
  }
  reset() { this.drop = this.power = null; this.wave = this.left = 0; this.roofT = 8; this.bigT = 28; this.turn = Math.floor(Math.random() * 2); this.box.visible = this.chute.visible = false; }
  private roof(car: Car) {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), lead = Math.max(0, car.speed) * 1.6; let best: City["houses"][number] | null = null, score = 1e9; for (const h of this.city.houses) { if (!h.roof || h.roof - top(car.pos.x, car.pos.z) > 17) continue; const ex = h.b.x + h.b.s * h.b.hd, ez = h.b.z + h.b.c * h.b.hd, dx = ex - car.pos.x, dz = ez - car.pos.z, f = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx); if (f < 12 || f > 48 + lead || s > 17 || s < 3) continue; const v = Math.abs(f - 20 - lead) + Math.random() * 14; if (v < score) { score = v; best = h; } } if (!best) return false;
    const b = best.b, n = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) { const u = (Math.random() - 0.5) * b.hw * 1.3, v = b.hd - 0.12; this.horde.perch(b.x + u * b.c + v * b.s, best.roof! + 0.9, b.z - u * b.s + v * b.c, Math.atan2(b.s, b.c), 1.1 + i * 0.5 + Math.random() * 0.5); } this.onRoof(b.x, b.z); return true;
  }
  private supply(car: Car) { const r = Math.random; for (let i = 0; i < 60; i++) { const a = car.yaw + (r() - 0.5) * 2.4, d = 45 + r() * 45, x = car.pos.x + Math.sin(a) * d, z = car.pos.z + Math.cos(a) * d; if (Math.abs(x) > 200 || Math.abs(z) > 200 || road(x, z) > -2.4 || water(x, z) < 6 || inPond(x, z) || around(x, z, 3).length) continue; this.drop = { x, z, y: top(x, z) + 34, t: 75, down: false }; this.onDrop(); return true; } return false; }
  update(dt: number, car: Car, time: number) {
    if (this.left > 0 && (this.left -= dt) <= 0) this.power = null; if (this.wave > 0) this.wave -= dt;
    if ((this.roofT -= dt) < 0) this.roofT = this.roof(car) ? 11 + Math.random() * 10 : 1.5;
    if ((this.bigT -= dt) < 0) { this.turn++; if (this.turn % 2 && !this.drop) this.bigT = this.supply(car) ? 30 + Math.random() * 12 : 2; else { this.wave = 20; this.bigT = 42; this.onWave(); } }
    const d = this.drop; this.box.visible = !!d; this.chute.visible = !!d && !d.down; if (!d) return; const g = top(d.x, d.z); d.t -= dt; if (!d.down) { d.y -= dt * 4.5; if (d.y <= g) { d.y = g; d.down = true; for (let i = 0; i < 6; i++) this.fx.dust(d.x, g + 0.2, d.z, 0.7, 0.3, 3); } }
    this.box.position.set(d.x, d.y, d.z); this.chute.position.set(d.x, d.y, d.z); this.box.rotation.y = this.chute.rotation.y = d.down ? 0.4 : time * 0.5; this.chute.rotation.z = Math.sin(time * 1.4) * 0.06;
    if (Math.random() < dt * 8 && Math.hypot(d.x - car.pos.x, d.z - car.pos.z) < 130) this.fx.add({ x: d.x + 0.4, y: d.y + 1, z: d.z, vx: 0.6, vy: 2 + Math.random(), vz: -0.3, s: 0.5, grow: 0.9, life: 3.6, r: 0.08, c: 0.5, b: 0.16, a: 0.42, spin: 0.4 });
    if (d.y < g + 2.5 && Math.hypot(d.x - car.pos.x, d.z - car.pos.z) < 3.6) { this.drop = null; const all: Power[] = ["nitro", "rapid", "shield"]; this.power = all[Math.floor(Math.random() * 3)]!; this.left = this.power === "nitro" ? 9 : 14; this.onPower(this.power); } else if (d.t < 0) this.drop = null;
  }
}
