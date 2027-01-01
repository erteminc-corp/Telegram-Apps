// The car as a real body on four springs. Each wheel reads the height of the street under it with plain arithmetic, so a
// step costs a few microseconds and there is no physics engine to download.
import * as THREE from "three";
import { angDiff, clamp, damp, lerp } from "../first-night/util";
import { SPECS, TRACK, type CarId, type Ride, type Spec } from "./cars";
import { around, base, inside, rampRects, mtv, overlap, ramp, top, type Box, type Rect } from "./map";

export interface Keys { steer: number; gas: number; brake: number; hand: boolean }
export interface Loose extends Rect { yaw: number; y: number; vx: number; vz: number; w: number; id: Ride; tint: THREE.Color; rust: number; awake: boolean; pitch: number; roll: number; burn: boolean; m: number; /** seconds left to roll freely: on the rope, or just let go */ roam?: number; /** somebody is at the wheel */ led?: boolean; /** last sane place */ ok?: [number, number, number] }
const G = 9.81, V = THREE.Vector3, t1 = new V(), t2 = new V(), t3 = new V(), F = new V(), N = new V(), Qd = new THREE.Quaternion();
const slope = (x: number, z: number, o: THREE.Vector3) => { const r = ramp(x, z) > base(x, z) + 0.16, e = 0.5, f = r ? top : base; return o.set(clamp(f(x - e, z) - f(x + e, z), -0.6, 0.6), 1, clamp(f(x, z - e) - f(x, z + e), -0.6, 0.6)).normalize(); };
export class Car {
  id: CarId = "rat"; S: Spec = SPECS.rat; pos = new V(); q = new THREE.Quaternion(); v = new V(); w = new V(); up = new V(0, 1, 0); fwd = new V(0, 0, 1); left = new V(1, 0, 0);
  yaw = 0; speed = 0; side = 0; steer = 0; air = 0; gas = 0; braking = false; slip = 0; hp = 100; over = 0; rect: Rect = { x: 0, z: 0, hw: 1, hd: 2, c: 1, s: 0 };
  /** Spring travel, spin and turn of each wheel, for the picture. */
  wh = Array.from({ length: 4 }, () => ({ c: 0.07, last: 0.07, on: false, spin: 0, slide: 0, x: 0, z: 0, y: 0 })); private ine = new V(); private rest = 0.07; private wn = 12; boost = 1; power = 1; stick = 1;
  onHit: (hit: number, x: number, z: number, b?: Box) => void = () => {}; onLand: (v: number) => void = () => {}; breakable: (b: Box, v: number) => boolean = () => false;
  use(id: CarId) { this.id = id; const S = (this.S = SPECS[id]); this.hp = S.hp; this.wn = S.soft * Math.PI * 2; this.rest = G / this.wn ** 2; const h = S.roof - S.sill, m = S.mass; this.ine.set((m * (4 * S.len ** 2 + h * h)) / 12, (m * (4 * S.len ** 2 + 4 * S.w ** 2)) / 11, (m * (4 * S.w ** 2 + h * h)) / 10); this.rect.hw = S.w; this.rect.hd = S.len + 0.08; }
  place(x: number, z: number, yaw: number) { this.pos.set(x, top(x, z) + this.cy + 0.25, z); this.q.setFromAxisAngle(t1.set(0, 1, 0), yaw); this.v.set(0, 0, 0); this.w.set(0, 0, 0); this.steer = this.over = 0; for (const q of this.wh) q.last = 0; this.frame(); }
  /** Height of the centre of mass above the tyres. */
  get cy() { return this.S.mud ? 0.72 : this.S.roof > 2 ? 0.74 : 0.5; }
  private frame() { this.up.set(0, 1, 0).applyQuaternion(this.q); this.fwd.set(0, 0, 1).applyQuaternion(this.q); this.left.set(1, 0, 0).applyQuaternion(this.q); this.yaw = Math.atan2(this.fwd.x, this.fwd.z); this.speed = this.v.dot(this.fwd); this.side = this.v.dot(this.left); Object.assign(this.rect, { x: this.pos.x, z: this.pos.z, c: Math.cos(this.yaw), s: Math.sin(this.yaw) }); }
  private force(f: THREE.Vector3, arm: THREE.Vector3, dt: number) { this.v.addScaledVector(f, dt / this.S.mass); t3.crossVectors(arm, f).applyQuaternion(Qd.copy(this.q).invert()); t3.set(t3.x / this.ine.x, t3.y / this.ine.y, t3.z / this.ine.z).applyQuaternion(this.q); this.w.addScaledVector(t3, dt); }
  /** dt is cut into steps of 1/120 s. */
  update(dt: number, k: Keys) { const n = clamp(Math.ceil(dt * 120 - 0.01), 1, 8); for (let i = 0; i < n; i++) this.step(dt / n, k); this.walls(); }
  private step(dt: number, k: Keys) {
    const S = this.S, m = S.mass, av = Math.abs(this.speed), lim = lerp(0.60, 0.10, clamp(av / 32, 0, 1) ** 0.62); this.steer = damp(this.steer, k.steer * lim, k.steer ? 7 : 11, dt); this.gas = k.gas; this.braking = false; this.v.y -= G * 1.12 * dt; let on = 0, slide = 0;
    const rev = k.brake > 0 && this.speed < 0.8, drive = k.gas > 0 ? k.gas * S.pull * this.boost * this.power * (this.speed < -1 ? 1.6 : Math.max(0, 1 - (this.speed / (S.top * this.boost * (1 + (this.power - 1) * 0.5))) ** 2)) : rev ? -k.brake * 5 * clamp(1 + this.speed / 9, 0, 1) : 0, stop = k.brake > 0 && !rev ? k.brake * 11.5 : 0; this.braking = stop > 0 || k.hand;
    for (let i = 0; i < 4; i++) {
      const W = this.wh[i]!, front = i < 2, sx = i % 2 ? -1 : 1; t1.set(sx * TRACK(S), -this.cy, S.axles[front ? 0 : 1]!).applyQuaternion(this.q).add(this.pos); const fx = this.fwd.x * S.r * 0.62, fz = this.fwd.z * S.r * 0.62, gh = Math.max(top(t1.x, t1.z), top(t1.x + fx, t1.z + fz) - S.r * 0.22, top(t1.x - fx, t1.z - fz) - S.r * 0.22), uy = Math.max(0.35, this.up.y);
      let c = this.rest + (gh - t1.y) / uy; W.x = t1.x; W.z = t1.z; W.y = gh; const was = W.on; W.on = c > 0 && this.up.y > 0.2; W.c = clamp(c, -S.travel * 0.55, S.travel * 1.1); W.slide = 0; if (!W.on) { W.last = Math.max(c, -0.3); W.spin += (this.speed + (drive ? 6 * Math.sign(drive) : 0)) * dt / S.r; continue; } on++;
      if (!was && this.air > 0.25) this.onLand(-this.v.y); const cd = clamp((c - W.last) / dt, -3.2, 3.2); W.last = c; c = Math.min(c, S.travel * 1.5); let f = (m / 4) * (this.wn ** 2 * c + 2 * (cd > 0 ? 0.34 : 0.46) * this.wn * cd); const o = c - S.travel * 0.8; if (o > 0) f += (m / 4) * 900 * o; f = clamp(f, 0, m * G * 2.6);
      slope(t1.x, t1.z, N); t2.copy(t1).addScaledVector(this.up, 0.0).sub(this.pos); F.copy(N).multiplyScalar(f); // spring
      const vx = this.v.x + this.w.y * t2.z - this.w.z * t2.y, vy = this.v.y + this.w.z * t2.x - this.w.x * t2.z, vz = this.v.z + this.w.x * t2.y - this.w.y * t2.x, a = this.yaw + (front ? this.steer : 0); let hx = Math.sin(a), hz = Math.cos(a), hy = -(hx * N.x + hz * N.z) / N.y; const hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl; const lx = N.y * hz - N.z * hy, ly = N.z * hx - N.x * hz, lz = N.x * hy - N.y * hx, vl = vx * hx + vy * hy + vz * hz, vs = vx * lx + vy * ly + vz * lz;
      const lock = k.hand && !front, mu = S.grip * this.stick * (lock ? 0.62 : 1) * (front ? 1.04 : 1), cap = mu * Math.min(f, m * G * 0.55); let fs = -cap * Math.sin(1.45 * Math.atan(8.5 * Math.atan2(vs, Math.abs(vl) + 1.6))); const hold = (Math.abs(vs) * m) / 4 / dt * 0.55; fs = clamp(fs, -hold, hold);
      let fl = (m * drive * (front ? 0.3 : 0.7)) / 2 - Math.sign(vl) * Math.min((Math.abs(vl) * m) / 4 / dt * 0.5, (m / 4) * ((lock ? 7.5 : stop * (front ? 1.2 : 0.8)) + (drive ? 0.08 : 0.75) + Math.abs(vl) * 0.018)); const all = Math.hypot(fl, fs); if (all > cap * 1.05) { const z = (cap * 1.05) / all; fl *= z; fs *= z; } W.slide = clamp((Math.abs(vs) - 1.6) / 4, 0, 1) + (lock && av > 4 ? 0.5 : 0) + (drive > 0 && !front && av < 5 && k.gas > 0.9 ? 0.25 : 0); slide = Math.max(slide, W.slide); W.spin += (lock ? 0 : vl * dt) / S.r;
      F.x += hx * fl + lx * fs; F.y += hy * fl + ly * fs; F.z += hz * fl + lz * fs; t2.addScaledVector(this.up, (this.cy - 0.1) * 0.42); this.force(F, t2, dt); // tyre forces act a little above the road, so the body leans but does not tip
    }
    this.slip = slide; this.air = on ? 0 : this.air + dt;
    if (on > 1) { const yr = this.w.dot(this.up), want = (this.speed * Math.tan(this.steer)) / (S.axles[0] - S.axles[1]); this.w.addScaledVector(this.up, clamp(want - yr, -3, 3) * (k.hand ? 0.4 : 2.6) * dt); } else if (!on) { this.w.addScaledVector(this.left, (k.gas - k.brake) * -0.5 * dt); this.w.addScaledVector(t1.set(0, 1, 0), k.steer * 0.9 * dt); t2.crossVectors(this.up, t1.set(0, 1, 0)); this.w.addScaledVector(t2, 2.2 * dt); }
    this.w.multiplyScalar(Math.exp(-(on ? 0.9 : 1.1) * dt)); const wl = this.w.length(); if (wl > 7) this.w.multiplyScalar(7 / wl); this.v.multiplyScalar(Math.exp(-0.012 * dt));
    // the shell itself may touch the ground: eight corners push back
    const low = S.sill - this.cy - 0.02, hi = S.roof - this.cy - 0.1; for (let i = 0; i < 8; i++) { t1.set(i & 1 ? S.w * 0.9 : -S.w * 0.9, i & 4 ? hi : low, (i & 2 ? 1 : -1) * S.len * (i & 4 ? 0.5 : 0.96)).applyQuaternion(this.q); const d = top(t1.x + this.pos.x, t1.z + this.pos.z) - (t1.y + this.pos.y); if (d <= 0) continue; const vy = this.v.y + this.w.z * t1.x - this.w.x * t1.z; F.set(-this.v.x * m * 0.35, Math.min(m * 90, Math.max(0, m * (150 * Math.min(d, 0.4) - 7 * vy))), -this.v.z * m * 0.35); this.force(F, t1, dt); }
    this.pos.addScaledVector(this.v, dt); const h = dt / 2; Qd.set(this.w.x * h, this.w.y * h, this.w.z * h, 0).multiply(this.q); this.q.set(this.q.x + Qd.x, this.q.y + Qd.y, this.q.z + Qd.z, this.q.w + Qd.w).normalize(); const g = top(this.pos.x, this.pos.z); if (this.pos.y < g + 0.12) { this.pos.y = g + 0.12; this.v.y = Math.max(0, this.v.y); } this.frame();
    this.over = this.up.y < 0.35 && this.v.lengthSq() < 9 ? this.over + dt : 0; if (this.over > 1.4) this.place(this.pos.x, this.pos.z, this.yaw);
  }
  /** Flat impulse at a point, used for walls and other cars. Returns the closing speed. */
  bump(nx: number, nz: number, px: number, pz: number, vx = 0, vz = 0, other = 0): number {
    const rx = px - this.pos.x, rz = pz - this.pos.z, ax = this.v.x + this.w.y * rz - vx, az = this.v.z - this.w.y * rx - vz, vn = ax * nx + az * nz; if (vn >= 0) return 0; const rn = rz * nx - rx * nz, im = 1 / this.S.mass + (rn * rn) / this.ine.y / 1.6 + other, j = (-1.18 * vn) / im, tx = -nz, tz = nx, vt = ax * tx + az * tz, jt = clamp(-vt / im, -0.16 * j, 0.16 * j), ix = nx * j + tx * jt, iz = nz * j + tz * jt; this.v.x += ix / this.S.mass; this.v.z += iz / this.S.mass; this.w.y += (rz * ix - rx * iz) / this.ine.y / 1.6; F.set(ix, 0, iz); return -vn;
  }
  get kick() { return F; }
  private safe = { x: 0, z: 0 };
  /** Impulse from the rope. */
  pull(ix: number, iz: number, px: number, pz: number) { this.v.x += ix / this.S.mass; this.v.z += iz / this.S.mass; this.w.y += (((pz - this.pos.z) * ix - (px - this.pos.x) * iz) / this.ine.y) * 0.35; }
  /** The corner that went in deepest. */
  corner(r: Rect, nx: number, nz: number): [number, number] { let x = 0, z = 0, w = 0, best = 1e9; const P: [number, number, number][] = []; for (const a of [-1, 1]) for (const b of [-1, 1]) { const X = r.x + a * r.hw * r.c + b * r.hd * r.s, Z = r.z - a * r.hw * r.s + b * r.hd * r.c, d = X * nx + Z * nz; best = Math.min(best, d); P.push([X, Z, d]); } for (const [X, Z, d] of P) { const k = Math.max(0, 0.25 - (d - best)); x += X * k; z += Z * k; w += k; } return [x / w, z / w]; }
  private walls() {
    for (let n = 0; n < 2; n++) for (const b of [...around(this.pos.x, this.pos.z, 2.8)]) {
      if ((b.tag !== 9 && this.pos.y - this.cy > base(b.x, b.z) + b.h - 0.15) || !overlap(this.rect, b)) continue; const nx = mtv.x, nz = mtv.z, d = mtv.d, [px, pz] = this.corner(this.rect, nx, nz), vn = -(this.v.x * nx + this.v.z * nz); if (this.breakable(b, vn)) continue;
      this.pos.x += nx * d; this.pos.z += nz * d; const hit = this.bump(nx, nz, px, pz); this.frame(); if (hit > 1.2) this.onHit(hit, px, pz, b);
    }
    if (inside(this.pos.x, this.pos.z)) { this.safe.x = this.pos.x; this.safe.z = this.pos.z; } else { this.pos.x = this.safe.x; this.pos.z = this.safe.z; this.v.x *= -0.3; this.v.z *= -0.3; this.frame(); }
  }
}
const shoveAt = (c: Loose, ix: number, iz: number, px: number, pz: number) => { const I = (c.m * (c.hw ** 2 + c.hd ** 2)) / 3, rx = px - c.x, rz = pz - c.z; c.vx += ix / c.m; c.vz += iz / c.m; c.w = clamp(c.w + (rz * ix - rx * iz) / I, -5, 5); c.awake = true; };
/** A rope from the tail of the car to one end of another. Gives both ends; says false when it snaps. */
export function rope(c: Loose, end: number, car: Car, len: number, o: { ax: number; az: number; bx: number; bz: number }): boolean {
  const k = car.S.len + 0.1; o.ax = car.pos.x - Math.sin(car.yaw) * k; o.az = car.pos.z - Math.cos(car.yaw) * k; o.bx = c.x + c.s * c.hd * end; o.bz = c.z + c.c * c.hd * end; const dx = o.ax - o.bx, dz = o.az - o.bz, d = Math.hypot(dx, dz); c.roam = 1.6; c.awake = true; if (d > len + 9) return false; if (d <= len) return true;
  const nx = dx / d, nz = dz / d, arx = o.ax - car.pos.x, arz = o.az - car.pos.z, brx = o.bx - c.x, brz = o.bz - c.z, v = (car.v.x + car.w.y * arz - c.vx - c.w * brz) * nx + (car.v.z - car.w.y * arx - c.vz + c.w * brx) * nz, rn = brz * nx - brx * nz, I = (c.m * (c.hw ** 2 + c.hd ** 2)) / 3, j = Math.max(0, v + (d - len) * 7) / (1 / c.m + (rn * rn) / I + 0.5 / car.S.mass); if (j > 0) { shoveAt(c, nx * j, nz * j, o.bx, o.bz); car.pull(-nx * j * 0.5, -nz * j * 0.5, o.ax, o.az); } return true;
}
const JUMPS = rampRects();
/** Cars left in the street: they slide and turn when somebody hits them, and sleep the rest of the time. */
export function shove(list: Loose[], car: Car, dt: number, onHit: (v: number, x: number, z: number, c: Loose) => void) {
  const push = shoveAt;
  for (const c of list) {
    const dx = c.x - car.pos.x, dz = c.z - car.pos.z; if (dx * dx + dz * dz < (c.hd + 3.6) ** 2 && car.pos.y - car.cy < c.y + SPECS[c.id].roof * 0.75 && overlap(car.rect, c)) { const nx = mtv.x, nz = mtv.z, d = mtv.d, [px, pz] = car.corner(car.rect, nx, nz), k = c.m / (c.m + car.S.mass); car.pos.x += nx * d * k; car.pos.z += nz * d * k; c.x -= nx * d * (1 - k); c.z -= nz * d * (1 - k); const rx = px - c.x, rz = pz - c.z, h = car.bump(nx, nz, px, pz, c.vx + c.w * rz, c.vz - c.w * rx, 1 / c.m); if (h > 0) { push(c, -car.kick.x, -car.kick.z, px, pz); if (h > 1.2) onHit(h, px, pz, c); } }
    if (!c.awake) continue; if (Number.isFinite(c.x + c.z + c.yaw + c.vx + c.vz + c.w)) c.ok = [c.x, c.z, c.yaw]; else { if (c.ok) [c.x, c.z, c.yaw] = c.ok; c.vx = c.vz = c.w = 0; } c.x += c.vx * dt; c.z += c.vz * dt; c.yaw += c.w * dt; c.c = Math.cos(c.yaw); c.s = Math.sin(c.yaw); let vf = c.vx * c.s + c.vz * c.c, vs = c.vx * c.c - c.vz * c.s; const fr = (v: number, a: number) => (Math.abs(v) < a * dt ? 0 : v - Math.sign(v) * a * dt); const on = (c.roam = Math.max(0, (c.roam ?? 0) - dt)) > 0; vf = fr(vf, on ? 0.9 : 4.2); vs = fr(vs, on ? 3.4 : 8); c.w = fr(c.w, on ? 1 : 3.4) * Math.exp(-1.2 * dt); c.vx = c.s * vf + c.c * vs; c.vz = c.c * vf - c.s * vs;
    for (const b of [...around(c.x, c.z, c.hd + 0.5), ...JUMPS]) { if ("h" in b && (b as Box).h < 0.9 || !overlap(c, b)) continue; c.x += mtv.x * mtv.d; c.z += mtv.z * mtv.d; const vn = c.vx * mtv.x + c.vz * mtv.z; if (vn < 0) { c.vx -= vn * 1.2 * mtv.x; c.vz -= vn * 1.2 * mtv.z; c.w *= 0.6; } }
    for (const o of list) if (o !== c && Math.abs(o.x - c.x) < c.hd + o.hd && Math.abs(o.z - c.z) < c.hd + o.hd && overlap(c, o)) { const nx = mtv.x, nz = mtv.z, k = c.led ? 0.05 : o.led ? 0.95 : 0.5, d = mtv.d; c.x += nx * d * k; c.z += nz * d * k; o.x -= nx * d * (1 - k); o.z -= nz * d * (1 - k); const vn = (c.vx - o.vx) * nx + (c.vz - o.vz) * nz; if (vn < 0) { const j = (-vn * 1.1) / (c.led ? 1 / o.m : o.led ? 1 / c.m : 1 / c.m + 1 / o.m), px = (c.x + o.x) / 2, pz = (c.z + o.z) / 2; if (!c.led) push(c, nx * j, nz * j, px, pz); if (!o.led) push(o, -nx * j, -nz * j, px, pz); } }
    settle(c); if (Math.abs(c.vx) + Math.abs(c.vz) + Math.abs(c.w) < 0.02) c.awake = false;
  }
}
export function settle(c: Loose) { const f = (u: number, v: number) => top(c.x + u * c.c + v * c.s, c.z - u * c.s + v * c.c), a = f(0.7, 1.3), b = f(-0.7, 1.3), d = f(0.7, -1.3), e = f(-0.7, -1.3); c.y = (a + b + d + e) / 4; c.pitch = Math.atan2(d + e - a - b, 5.2); c.roll = Math.atan2(a + d - b - e, 2.8); }
void angDiff;
