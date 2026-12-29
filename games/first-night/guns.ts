// Machine gun and rocket tube on the roof, saws on the bumper. They pick their own targets and only ever shoot the infected.
import * as THREE from "three";
import type { Car } from "./car";
import { groundY, rayWall } from "./city";
import { conf } from "./conf";
import type { Agent, Crowd } from "./crowd";
import type { Effects } from "./fx";
import { T, Tracers, box, cyl, merge, paint, solid, type C } from "./kit";
import { MAG, POWER, RATE, RELOAD, R_BLAST, R_RELOAD, gun, own } from "./own";
import type { Sound } from "./sound";
import { angDiff, clamp, damp, lerp } from "./util";

const RANGE = 30, H = Math.PI / 2, IRON: C = [0.09, 0.095, 0.1], LIGHT: C = [0.22, 0.22, 0.22], OLIVE: C = [0.14, 0.16, 0.1];
interface Rocket { from: THREE.Vector3; to: THREE.Vector3; t: number; len: number; node: THREE.Mesh }
const va = new THREE.Vector3(), vb = new THREE.Vector3();
export class Guns extends THREE.Group {
  ammo = 100; mag = 100; reload = 0; reloadTime = 6.5; rocket = 0; rocketTime = 16; hasRocket = false; hasBlades = false;
  onBoom: (p: THREE.Vector3, r: number) => void = () => {}; onClip: (empty: boolean) => void = () => {};
  /** Moments since the last shot, for the light of the muzzle. */
  flash = 0; muzzle = new THREE.Vector3(); spinning = false;
  private turret = new THREE.Group(); private tilt = new THREE.Group(); private tube = new THREE.Group(); private barrel = new THREE.Group(); private bar = new THREE.Group(); private discs: THREE.Object3D[] = []; private shell: THREE.BufferGeometry; private trace: Tracers; private rockets: Rocket[] = [];
  private aim: Agent | null = null; private yaw = 0; private elev = 0; private cool = 0; private think = 0; private kick = 0; private spin = 0; private seek = 0;
  constructor(private scene: THREE.Scene, private car: Car, private crowd: Crowd, private fx: Effects, private sound: Sound) {
    super(); this.userData.keep = true; const g = IRON, l = LIGHT, o = OLIVE; this.add(this.turret, this.bar); this.turret.add(this.tilt); this.tilt.position.y = 0.3;
    solid([cyl(0.13, 0.17, 0.05, l, T(0, 0.025, 0), 14), cyl(0.05, 0.06, 0.26, g, T(0, 0.16, 0), 10), box(0.13, 0.05, 0.13, g, T(0, 0.275, 0))], this.turret);
    solid([box(0.095, 0.13, 0.52, g, T(0, 0.02, 0.02)), box(0.075, 0.035, 0.4, l, T(0, 0.1, 0)), box(0.03, 0.05, 0.16, o, T(0, -0.02, -0.33)), box(0.05, 0.11, 0.04, o, T(0, -0.06, -0.4, 0.3)), box(0.16, 0.2, 0.26, o, T(-0.15, -0.02, 0.02)), box(0.17, 0.025, 0.27, g, T(-0.15, 0.085, 0.02)), box(0.05, 0.03, 0.12, [0.55, 0.4, 0.12], T(-0.07, 0.085, 0.05, 0, 0, -0.5)), box(0.32, 0.3, 0.02, o, T(0, 0.05, 0.3))], this.tilt);
    const b = [cyl(0.017, 0.019, 0.78, g, T(0, 0.04, 0.66, H), 8), cyl(0.034, 0.034, 0.4, l, T(0, 0.04, 0.5, H), 10), cyl(0.03, 0.024, 0.1, g, T(0, 0.04, 1.06, H), 8)]; for (let i = 0; i < 6; i++) b.push(cyl(0.036, 0.036, 0.015, g, T(0, 0.04, 0.34 + i * 0.062, H), 10)); solid(b, this.barrel); this.tilt.add(this.barrel, this.tube);
    this.tube.position.set(0.24, 0.06, -0.05); solid([cyl(0.075, 0.075, 1.02, o, T(0, 0, 0.02, H), 14, true), cyl(0.062, 0.062, 1, [0.02, 0.02, 0.02], T(0, 0, 0.02, H), 12), cyl(0.11, 0.078, 0.14, o, T(0, 0, -0.55, -H), 14, true), cyl(0.085, 0.085, 0.05, g, T(0, 0, 0.5, H), 14, true), box(0.12, 0.04, 0.1, g, T(-0.1, -0.02, 0)), box(0.03, 0.09, 0.05, g, T(0.03, 0.11, 0.15))], this.tube, true);
    this.shell = merge([cyl(0.045, 0.045, 0.42, o, T(0, 0, 0, H), 10), cyl(0.005, 0.06, 0.2, [0.35, 0.08, 0.04], T(0, 0, 0.3, H), 10), box(0.22, 0.012, 0.12, l, T(0, 0, -0.18)), box(0.012, 0.22, 0.12, l, T(0, 0, -0.18))]); this.trace = new Tracers(scene, 190, 5);
  }
  /** Mounts what the player owns on the car. */
  fit() {
    const car = this.car; if (this.parent !== car.body) car.body.add(this); const r = car.meta.roof; this.turret.position.set(r[0], r[1], r[2]); this.turret.scale.setScalar(car.id === "apc" ? 1.25 : car.id === "jeep" ? 1 : 0.85); this.hasRocket = own.guns.includes("rocket"); this.hasBlades = own.guns.includes("blades"); this.tube.visible = this.hasRocket;
    this.mag = MAG[gun("gun", "mag")]!; this.reloadTime = RELOAD[gun("gun", "reload")]!; this.rocketTime = R_RELOAD[gun("rocket", "reload")]!; this.ammo = Math.min(this.ammo, this.mag);
    this.bar.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); }); this.bar.clear(); this.discs = []; const sharp = gun("blades", "sharp"), wide = gun("blades", "wide"); this.bar.visible = this.hasBlades; this.crowd.blades = this.hasBlades ? 1 + sharp * 0.35 : 0; this.crowd.bladeW = 0.06 + wide * 0.11; if (!this.hasBlades) return;
    const p = car.meta.bumper, w = car.hw + 0.06 + wide * 0.11, n = 4 + (wide >= 3 ? 2 : 0), rad = (w / n) * 1.12, s: C = [0.24, 0.245, 0.25]; this.bar.position.set(0, p[0], p[1] + 0.1);
    const k = [box(w * 2, 0.07, 0.09, IRON, T(0, -0.05, 0)), box(w * 2, 0.02, 0.05, [0.5, 0.38, 0.05], T(0, -0.005, 0.03)), box(0.07, 0.07, 0.34, IRON, T(-0.45, -0.05, -0.16)), box(0.07, 0.07, 0.34, IRON, T(0.45, -0.05, -0.16))]; for (let i = 0; i <= n * 2; i++) k.push(cyl(0.002, 0.02, 0.2, s, T(lerp(-w, w, i / (n * 2)), -0.05, 0.13, H), 5)); solid(k, this.bar);
    const q = [cyl(rad, rad, 0.012, [0.2, 0.205, 0.21], T(0, 0, 0), 24), cyl(rad * 0.4, rad * 0.4, 0.018, [0.16, 0.05, 0.025], T(0, 0, 0), 14), cyl(0.045, 0.045, 0.09, IRON, T(0, -0.02, 0), 8)]; for (let t = 0; t < 14; t++) { const a = (t * 6.2832) / 14; q.push(box(0.03, 0.01, 0.05, s, T(Math.sin(a) * (rad + 0.008), 0, Math.cos(a) * (rad + 0.008), 0, a + 0.5))); } const disc = merge(q);
    for (let i = 0; i < n; i++) { const d = new THREE.Mesh(disc, paint()); d.frustumCulled = false; d.position.set(lerp(-w + rad * 0.8, w - rad * 0.8, i / (n - 1)), 0.05 + 0.012 * (i % 2), 0.18); this.bar.add(d); this.discs.push(d); }
  }
  /** From the driver's seat only what is really in view: the gun on the roof is not. */
  inside(on: boolean) { this.turret.visible = !on; }
  reset() { this.ammo = this.mag; this.reload = 0; this.rocket = Math.min(this.rocketTime, 6); this.aim = null; this.yaw = 0; for (const r of this.rockets) this.scene.remove(r.node); this.rockets = []; this.trace.clear(); this.flash = 0; }
  private good(a: Agent | null): a is Agent { return this.crowd.alive(a) && a.zombie; }
  private clear_(x: number, z: number, d: number) { const c = this.car; return rayWall(c.x, c.z, (x - c.x) / d, (z - c.z) / d, d) >= d - 0.4; }
  /** Nobody healthy may stand in the line of fire. */
  private spares(x: number, z: number, d: number) { const c = this.car, ux = (x - c.x) / d, uz = (z - c.z) / d; for (const h of this.crowd.agents) { if (h.zombie || h.dead) continue; const dx = h.x - c.x, dz = h.z - c.z, f = dx * ux + dz * uz; if (f > 0 && f < d && Math.abs(dx * uz - dz * ux) < 0.45) return false; } return true; }
  private pick() {
    const c = this.car, list: [number, Agent, number][] = []; for (const a of this.crowd.agents) { if (!this.good(a)) continue; const d = Math.hypot(a.x - c.x, a.z - c.z); if (d < RANGE && d > 0.5) list.push([d - (a.state === "attack" || a.brute ? 9 : a.runner ? 3 : 0) - (a === this.aim ? 2 : 0), a, d]); }
    list.sort((p, q) => p[0] - q[0]); this.aim = null; for (const [, a, d] of list.slice(0, 7)) if (this.clear_(a.x, a.z, d) && this.spares(a.x, a.z, d)) { this.aim = a; return; }
  }
  private group(r: number): THREE.Vector3 | null {
    let best = 2, at: THREE.Vector3 | null = null; const c = this.car; for (const a of this.crowd.agents) {
      if (!this.good(a)) continue; const d = Math.hypot(a.x - c.x, a.z - c.z); if (d < r + 2.5 || d > 34 || c.local(a.x, a.z).z < d * 0.3) continue; let n = 0, ok = true; // only forwards
      for (const b of this.crowd.agents) { if (b.dead) continue; const e = Math.hypot(b.x - a.x, b.z - a.z); if (!b.zombie && e < r + 1) { ok = false; break; } if (b.zombie && e < r) n += b.brute ? 4 : 1; } if (ok && n > best && this.clear_(a.x, a.z, d)) { best = n; at = new THREE.Vector3(a.x, a.y + 0.6, a.z); }
    } return at;
  }
  update(dt: number, live: boolean) {
    this.kick = Math.max(0, this.kick - dt * 9); this.flash = Math.max(0, this.flash - dt); this.barrel.position.z = -this.kick * 0.05; this.cool -= dt; this.think -= dt; this.seek -= dt; if (this.reload > 0 && (this.reload -= dt) <= 0) { this.ammo = this.mag; this.onClip(false); }
    if (live && this.think <= 0) { this.think = 0.16; this.pick(); } if (!live || !this.good(this.aim)) this.aim = null; const a = this.aim, c = this.car, t = this.turret.position; let want = Math.sin(performance.now() * 0.0004) * 0.5, up = 0.02, d = 0;
    if (a) { const m = c.at(t.x, t.y + 0.35, t.z); d = Math.hypot(a.x - m.x, a.z - m.z); want = angDiff(Math.atan2(a.x - m.x, a.z - m.z), c.yaw); up = Math.atan2(a.y + (a.crawl ? 0.3 : 1.15) * a.scale - m.y, Math.max(1, d)); }
    const da = angDiff(want, this.yaw); this.yaw = angDiff(this.yaw + clamp(da, -7.5 * dt, 7.5 * dt), 0); this.elev = damp(this.elev, up, 10, dt); this.turret.rotation.y = this.yaw; this.tilt.rotation.x = -this.elev; if (a && Math.abs(da) < 0.1 && this.reload <= 0 && this.cool <= 0 && this.ammo > 0) this.fire(a, d);
    if (this.hasRocket && live) { this.rocket = Math.max(0, this.rocket - dt); if (this.rocket <= 0 && this.seek <= 0) { this.seek = 0.4; const to = this.group(R_BLAST[gun("rocket", "blast")]!); if (to) this.launch(to); } }
    this.fly(dt); this.spinning = this.hasBlades && live; if (this.spinning) this.spin += dt * 26; this.discs.forEach((o, i) => { o.rotation.y = this.spin * (i % 2 ? 1 : -1); }); this.trace.update(dt);
  }
  private fire(a: Agent, d: number) {
    this.ammo--; this.cool = 1 / RATE[gun("gun", "rate")]!; this.kick = 1; this.flash = 0.05; this.tilt.updateWorldMatrix(true, false); const m = this.muzzle.set(0, 0.04, 1.15).applyMatrix4(this.tilt.matrixWorld), R = () => Math.random() - 0.5, hit = Math.random() < 0.95 - d * 0.012, s = hit ? 0.012 * d : 1.6, y = a.y + (a.crawl ? 0.3 : 1.1) * a.scale, p = va.set(a.x + R() * s, y + R() * s, a.z + R() * s), dir = vb.copy(p).sub(m).normalize();
    this.trace.add(m, dir, hit ? m.distanceTo(p) : 34); this.sound.play("mgun", { gain: this.car.inside ? 0.55 : 0.85, gap: 0, wet: 0.35, rate: 0.96 + Math.random() * 0.08 }); this.fx.add({ x: m.x + dir.x * 0.1, y: m.y + dir.y * 0.1, z: m.z + dir.z * 0.1, vx: this.car.vx, vz: this.car.vz, kind: 2, life: 0.05, s0: 0.5, s1: 0.65, a: 1.5 }); if (Math.random() < 0.35) this.fx.add({ x: m.x, y: m.y, z: m.z, vx: dir.x * 1.5, vy: 0.5, vz: dir.z * 1.5, life: 0.5, s0: 0.08, s1: 0.4, a: 0.18 });
    if (hit) { if (conf.blood) for (let i = 0; i < 3; i++) this.fx.add({ x: p.x, y: p.y, z: p.z, vx: dir.x * 2 + R(), vy: 1 + Math.random(), vz: dir.z * 2 + R(), life: 0.5, s0: 0.05, s1: 0.1, a: 0.8, kind: 3, g: 11 }); this.crowd.shoot(a, POWER[gun("gun", "power")]!, dir.x, dir.z); } else this.fx.sparks(p.x, groundY(p.x, p.z) + 0.05, p.z, 2);
    if (this.ammo <= 0) { this.reload = this.reloadTime; this.onClip(true); }
  }
  private launch(to: THREE.Vector3) {
    this.rocket = this.rocketTime; this.tube.updateWorldMatrix(true, false); const from = new THREE.Vector3(0, 0, 0.6).applyMatrix4(this.tube.matrixWorld), back = new THREE.Vector3(0, 0, -0.7).applyMatrix4(this.tube.matrixWorld), node = new THREE.Mesh(this.shell, paint()), dir = to.clone().sub(from).normalize(); node.frustumCulled = false; this.scene.add(node); this.rockets.push({ from, to, t: 0, len: from.distanceTo(to), node }); this.sound.play("rocket", { gain: 0.8, gap: 0 }); this.fx.light(from, 14);
    for (let i = 0; i < 8; i++) { const k = 2 + Math.random() * 3; this.fx.add({ x: back.x, y: back.y, z: back.z, vx: -dir.x * k + Math.random() - 0.5, vy: Math.random() - 0.3, vz: -dir.z * k + Math.random() - 0.5, life: 1.1, s0: 0.2, s1: 1.4, a: 0.4 }); }
  }
  private fly(dt: number) {
    for (const r of [...this.rockets]) {
      r.t += dt * lerp(18, 46, Math.min(1, r.t / 14)); const k = Math.min(1, r.t / r.len), p = r.node.position.lerpVectors(r.from, r.to, k), dir = vb.copy(r.to).sub(r.from).normalize(); r.node.quaternion.setFromUnitVectors(va.set(0, 0, 1), dir); this.fx.fire(p.x - dir.x * 0.4, p.y - dir.y * 0.4, p.z - dir.z * 0.4, 0, 0, 0.22, 0.05); this.fx.add({ x: p.x - dir.x * 0.5, y: p.y, z: p.z - dir.z * 0.5, vx: Math.random() - 0.5, vy: 0.3, vz: Math.random() - 0.5, life: 1.3, s0: 0.12, s1: 0.8, a: 0.3 });
      if (k >= 1) { this.scene.remove(r.node); this.rockets.splice(this.rockets.indexOf(r), 1); this.onBoom(new THREE.Vector3(p.x, r.to.y - 0.6, p.z), R_BLAST[gun("rocket", "blast")]!); }
    }
  }
}
