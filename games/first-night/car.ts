import * as THREE from "three";
import { carMeta, type Models } from "./assets";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { collide, groundY, shadowOnly } from "./city";
import { carMaterials } from "./materials";
import { angDiff, clamp, damp, lerp } from "./util";

const WM = new THREE.Matrix4(), ONE = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeRotationY(Math.PI);
export interface Input { steer: number; gas: number; brake: number }
export class Car {
  group = new THREE.Group(); private body = new THREE.Group(); private wheels: THREE.Group[] = []; private steerWheel: THREE.Mesh; private tyres!: THREE.InstancedMesh; mats: THREE.Material[];
  x = 0; z = 0; yaw = 0; vx = 0; vz = 0; speed = 0; slip = 0; steer = 0; rpm = 0.2; gear = 1; hl = 2.3; hw = 0.98; gas = 0; braking = false; airborne = 0;
  private y = 0; private vy = 0; private pitch = 0; private vp = 0; private roll = 0; private vr = 0; private spin = 0; private pvf = 0; private wy = [0, 0, 0, 0];
  onCrash: (impact: number, x: number, z: number) => void = () => {};
  constructor(m: Models["car"]) {
    this.mats = carMaterials(carMeta.materials); const mesh = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, this.mats); o.receiveShadow = true; o.frustumCulled = false; return o; };
    this.group.add(this.body); this.body.add(mesh(m.body)); this.steerWheel = mesh(m.steer); const p = new THREE.Group(); p.position.set(carMeta.steer[0]!, carMeta.steer[1]!, carMeta.steer[2]!); p.rotation.x = -0.45; p.add(this.steerWheel); this.body.add(p);
    // meta axles are in modelling space (front is negative), game forward is +z
    [[1, 0], [-1, 0], [1, 1], [-1, 1]].forEach(([s, a]) => { const w = new THREE.Group(), i = new THREE.Group(); w.add(i); w.position.set(carMeta.track * s!, carMeta.wheelRadius, -carMeta.axles[a!]!); this.group.add(w); this.wheels.push(w); });
    this.group.rotation.order = "YXZ"; this.tyres = new THREE.InstancedMesh(m.wheel, this.mats, 4); this.tyres.frustumCulled = false; this.tyres.receiveShadow = true; this.group.add(this.tyres);
    { // the real model is heavy, so its shadow comes from a stack of slabs with the same outline
      const p = m.body.attributes.position!, N = 16, y: number[][] = Array.from({ length: N }, () => []), w = new Float32Array(N); for (let i = 0; i < p.count; i++) { const k = clamp(Math.floor(((p.getZ(i) + 2.4) / 4.8) * N), 0, N - 1); y[k]!.push(p.getY(i)); w[k] = Math.max(w[k]!, Math.min(0.92, Math.abs(p.getX(i)))); }
      const g: THREE.BufferGeometry[] = []; y.forEach((a, k) => { if (!a.length) return; a.sort((q, r) => q - r); const top = a[Math.floor(a.length * 0.97)]!, z = ((k + 0.5) / N) * 4.8 - 2.4, belt = Math.min(top, 1.15); g.push(new THREE.BoxGeometry(w[k]! * 2, belt - 0.42, 4.8 / N).translate(0, (belt + 0.42) / 2, z)); if (top > belt + 0.05) g.push(new THREE.BoxGeometry(Math.min(1.5, w[k]! * 2), top - belt, 4.8 / N).translate(0, (top + belt) / 2, z)); });
      for (const s of [-1, 1]) for (const a of carMeta.axles) g.push(new THREE.CylinderGeometry(carMeta.wheelRadius, carMeta.wheelRadius, 0.26, 12).rotateZ(Math.PI / 2).translate(carMeta.track * s, carMeta.wheelRadius, -a));
      const o = new THREE.Mesh(mergeGeometries(g)!, new THREE.MeshBasicMaterial()); o.castShadow = true; o.frustumCulled = false; shadowOnly(o); this.body.add(o);
    }
  }
  mat(n: string) { return this.mats[carMeta.materials.indexOf(n)] as THREE.MeshStandardMaterial; }
  reset(x: number, z: number, yaw: number) { Object.assign(this, { x, z, yaw, vx: 0, vz: 0, speed: 0, steer: 0, y: 0, vy: 0, pitch: 0, roll: 0, vp: 0, vr: 0 }); }
  update(dt: number, inp: Input) {
    const L = 2.72, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); let vf = this.vx * fx + this.vz * fz, vs = this.vx * fz - this.vz * fx; const av = Math.abs(vf);
    const maxA = lerp(0.62, 0.13, clamp(av / 21, 0, 1)); this.steer = damp(this.steer, inp.steer * maxA, 9, dt); this.gas = inp.gas;
    let acc = 0; this.braking = false;
    if (inp.gas > 0) acc += inp.gas * (vf < -0.5 ? 11 : 7.2 * (1 - clamp(vf / 21, 0, 1) ** 2));
    if (inp.brake > 0) { if (vf > 0.6) { acc -= 13 * inp.brake; this.braking = true; } else acc -= 4.6 * inp.brake * (1 - clamp(-vf / 7, 0, 1)); }
    acc -= vf * 0.12 + Math.sign(vf) * (inp.gas || inp.brake ? 0.15 : 1.1) * Math.min(1, av); vf += acc * dt;
    // left steer is positive yaw in this frame
    let yr = (vf * Math.tan(this.steer)) / L; const lim = 8.4 / Math.max(4, Math.abs(vf)); yr = clamp(yr, -lim, lim);
    if (Math.abs(inp.steer) < 0.06 && vf > 3) { const near = Math.round(this.yaw / (Math.PI / 2)) * (Math.PI / 2), d = angDiff(near, this.yaw); if (Math.abs(d) < 0.33) yr += clamp(d * 1.5, -0.35, 0.35); } // lane help in narrow streets
    this.yaw += yr * dt; const nfx = Math.sin(this.yaw), nfz = Math.cos(this.yaw); let wx = fx * vf + fz * vs, wz = fz * vf - fx * vs; vf = wx * nfx + wz * nfz; vs = wx * nfz - wz * nfx; vs *= Math.exp(-(this.braking ? 3.2 : 6.5) * dt); this.slip = Math.abs(vs);
    this.vx = nfx * vf + nfz * vs; this.vz = nfz * vf - nfx * vs; this.x += this.vx * dt; this.z += this.vz * dt;
    const n = { x: 0, z: 0 };
    for (const o of [1.38, 0, -1.38]) {
      const p = { x: this.x + nfx * o, z: this.z + nfz * o }, q = { ...p }; if (!collide(q, 0.93, n)) continue;
      this.x += q.x - p.x; this.z += q.z - p.z; const into = this.vx * n.x + this.vz * n.z; if (into < 0) {
        const t = o * (nfx * n.z - nfz * n.x); this.vx -= into * 1.22 * n.x; this.vz -= into * 1.22 * n.z; const fr = Math.exp(-1.1 * dt - Math.min(0.12, -into * 0.012)); this.vx *= fr; this.vz *= fr; this.yaw += clamp(-t * into * 0.012, -0.05, 0.05) * -1; if (-into > 1.6) this.onCrash(-into, q.x - n.x * 0.93, q.z - n.z * 0.93);
      }
    }
    this.speed = this.vx * nfx + this.vz * nfz; const la = yr * this.speed, lo = (this.speed - this.pvf) / Math.max(dt, 1e-3); this.pvf = this.speed;
    // suspension
    const hs = this.wheels.map((w, i) => { const p = w.position, gx = this.x + nfz * p.x + nfx * p.z, gz = this.z - nfx * p.x + nfz * p.z, h = groundY(gx, gz); return (this.wy[i] = damp(this.wy[i]!, h, 22, dt)); }) as [number, number, number, number];
    const ty = (hs[0] + hs[1] + hs[2] + hs[3]) / 4, tp = Math.atan2(hs[2] + hs[3] - hs[0] - hs[1], 2 * L) + clamp(-lo * 0.0042, -0.05, 0.05), tr = Math.atan2(hs[0] + hs[2] - hs[1] - hs[3], 3.2) + clamp(la * 0.0075, -0.07, 0.07);
    const sp = (x: number, v: number, t: number, k: number, d: number): [number, number] => { v += ((t - x) * k - v * d) * dt; return [x + v * dt, v]; };
    [this.y, this.vy] = sp(this.y, this.vy, ty, 190, 14); [this.pitch, this.vp] = sp(this.pitch, this.vp, tp, 120, 9); [this.roll, this.vr] = sp(this.roll, this.vr, tr, 110, 8.5);
    this.group.position.set(this.x, 0, this.z); this.group.rotation.set(0, this.yaw, 0); this.body.position.y = this.y; this.body.rotation.set(this.pitch, 0, this.roll + Math.sin(performance.now() * 0.075) * 0.0007 * (1 + this.gas));
    this.spin += (this.speed / carMeta.wheelRadius) * dt; this.wheels.forEach((w, i) => { w.position.y = carMeta.wheelRadius + this.wy[i]!; w.rotation.y = i < 2 ? this.steer : 0; const s = w.children[0]!; s.rotation.x = this.spin; w.updateMatrix(); s.updateMatrix(); this.tyres.setMatrixAt(i, WM.multiplyMatrices(w.matrix, s.matrix).multiply(i % 2 ? FLIP : ONE)); }); this.tyres.instanceMatrix.needsUpdate = true; this.steerWheel.rotation.y = this.steer * 7;
    const g = [0, 5.5, 10, 15.5, 30]; let gear = 1; while (gear < 4 && av > g[gear]!) gear++; const want = 0.16 + clamp((av - g[gear - 1]! * 0.72) / (g[gear]! - g[gear - 1]! * 0.72), 0, 1) * 0.72 + inp.gas * 0.12; this.gear = gear; this.rpm = damp(this.rpm, want, inp.gas ? 6 : 3.5, dt);
    this.mat("tail").emissiveIntensity = this.braking ? 9 : 1.6;
  }
  shove(k: number) { this.vx *= k; this.vz *= k; }
  /** World position of a point given in car space. */
  at(x: number, y: number, z: number): THREE.Vector3 { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return new THREE.Vector3(this.x + c * x + s * z, y + this.y, this.z - s * x + c * z); }
}
