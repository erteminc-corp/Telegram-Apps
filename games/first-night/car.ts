// The player's car: arcade handling on springs, dents, the cabin with a working wheel. Three models share the code.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CarMeta, CarParts } from "./assets";
import { collide, groundY, shadowOnly } from "./city";
import { DENTS, carGlass, carMaterial, rainGlass, uDent } from "./materials";
import { LIGHTS, PAINTS, RIMS, look, stats, type CarId } from "./own";
import { angDiff, clamp, damp, lerp } from "./util";

const WM = new THREE.Matrix4(), ONE = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeRotationY(Math.PI), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Quaternion();
export interface Input { steer: number; gas: number; brake: number }
export class Car {
  group = new THREE.Group(); body = new THREE.Group(); private wheels: THREE.Group[] = []; private tyres?: THREE.InstancedMesh; private mat!: ReturnType<typeof carMaterial>; private rims!: ReturnType<typeof carMaterial>; meta!: CarMeta; id: CarId = "jeep"; private file = "";
  x = 0; z = 0; yaw = 0; vx = 0; vz = 0; speed = 0; slip = 0; steer = 0; rpm = 0.2; gear = 1; hl = 2.3; hw = 0.98; gas = 0; braking = false; top = 21; pull = 7.2; grip = 8.4; push = 1; health = 1; assist = true; lampTint = new THREE.Color(1, 1, 1);
  private base = 2.72; private y = 0; private vy = 0; private pitch = 0; private vp = 0; private roll = 0; private vr = 0; private spin = 0; private pvf = 0; private wy: number[] = []; private soft = 1; private pc = 0;
  // cabin
  inside = false; private furnished = true; private cabin: THREE.Object3D[] = []; private pane!: THREE.Mesh; private glass = carGlass(); private rain = rainGlass(); private rim!: THREE.Group; private wheelMesh!: THREE.Mesh; private hands!: THREE.Group; private sleeves: THREE.Mesh[] = []; private needles: THREE.Mesh[] = []; private wipers: THREE.Mesh[] = []; private arc = 0; private sway = { x: 0, z: 0 }; private wipe = 0; private dirty = 1;
  onCrash: (impact: number, x: number, z: number) => void = () => {};
  onWipe: () => void = () => {};
  constructor(m: CarParts, id: CarId) { this.group.add(this.body); this.group.rotation.order = "YXZ"; this.use(m, id); }
  /** Puts on another body. Things with userData.keep, such as the weapons, stay. */
  use(m: CarParts, id: CarId) {
    this.id = id; const k = m.meta, S = stats(id); this.hw = k.half[0]; this.hl = k.half[1]; this.top = S.top; this.pull = S.pull; this.grip = S.grip; this.push = S.push; this.soft = id === "apc" ? 0.7 : 1;
    if (this.file !== id) {
      this.file = id; this.meta = k; this.base = k.axles[k.axles.length - 1]! - k.axles[0]!; for (const o of [...this.body.children]) if (!o.userData.keep) this.body.remove(o); if (this.tyres) { this.group.remove(this.tyres); this.tyres.dispose(); } this.mat?.body.dispose(); this.rims?.body.dispose(); this.wheels = []; this.wy = [];
      this.mat = carMaterial(k.materials); this.rims = carMaterial(k.materials, true); this.cabin = []; this.needles = []; this.wipers = []; this.sleeves = [];
      const mesh = (g: THREE.BufferGeometry, q: THREE.Material, to: THREE.Object3D = this.body) => { const o = new THREE.Mesh(g, q); o.receiveShadow = true; o.frustumCulled = false; to.add(o); return o; };
      const hull = mesh(m.body, this.mat.body); hull.name = "hull"; this.pane = mesh(m.glass, this.glass); this.pane.renderOrder = 3; this.cabin.push(mesh(m.cabin, this.mat.body)); if (m.pane) { const o = mesh(m.pane, this.rain.m); o.renderOrder = 3; this.cabin.push(o); }
      this.rim = new THREE.Group(); this.rim.position.set(...k.steer); this.rim.rotation.x = -k.tilt; this.body.add(this.rim); this.cabin.push(this.rim); this.wheelMesh = mesh(m.steer, this.mat.body, this.rim); this.hands = new THREE.Group(); this.rim.add(this.hands);
      const sleeve = new THREE.CylinderGeometry(0.062, 0.043, 1, 12, 3, true).translate(0, 0.5, 0); { const n = sleeve.attributes.position!.count, c = new Uint8Array(n * 4), fab = k.materials.indexOf("fabric"), p = sleeve.attributes.position!; for (let i = 0; i < n; i++) { c.set([215, 215, 215, fab], i * 4); if (Math.abs(p.getY(i) - 0.34) < 0.02) p.setXYZ(i, p.getX(i) * 1.14, p.getY(i), p.getZ(i) * 1.14); } sleeve.setAttribute("color", new THREE.BufferAttribute(c, 4, true)); }
      for (const s of [1, -1]) { const h = mesh(m.hand, this.mat.body, this.hands); h.rotation.y = s > 0 ? -0.2 : Math.PI + 0.2; h.scale.set(1, 1, s); h.position.set(k.rim, 0, 0).applyAxisAngle(Y, h.rotation.y); const o = mesh(sleeve, this.mat.body); o.userData.side = s; this.sleeves.push(o); }
      for (const d of k.dials) { const o = mesh(m.needle, this.mat.body); o.position.set(...d.at); this.needles.push(o); } k.wipers.forEach((w, i) => { const o = mesh(m.wiper, this.mat.body); o.position.set(w[0], w[1], w[2]); o.rotation.order = "XZY"; this.wipers.push(o); this.rain.u.uArm.value[i]!.set(w[0], w[1], w[2], w[3]); }); for (let i = k.wipers.length; i < 2; i++) this.rain.u.uArm.value[i]!.set(0, -9, 0, 0.1);
      k.axles.forEach((a) => { for (const s of [1, -1]) { const w = new THREE.Group(), i = new THREE.Group(); w.add(i); w.position.set(k.track * s, k.wheelRadius, -a); this.wheels.push(w); this.wy.push(0); } }); // axles are kept in modelling space, where the front is negative
      this.tyres = new THREE.InstancedMesh(m.wheel, this.rims.body, this.wheels.length); this.tyres.frustumCulled = false; this.tyres.receiveShadow = true; this.group.add(this.tyres); this.proxy(m.body);
      this.body.traverse((o) => { const q = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (q?.isMeshStandardMaterial && this.env) q.envMap = this.env; }); if (this.env) this.rims.body.envMap = this.env; this.heal(1); this.view(this.inside);
    }
    this.dress();
  }
  env: THREE.Texture | null = null;
  /** Paint, pattern, rims and the colour of the headlights. */
  dress() { const l = (k: "paint" | "pattern" | "rims" | "lamps") => look(this.id, k), rim = RIMS[l("rims") % RIMS.length]!; this.mat.set("paint", PAINTS[l("paint") % PAINTS.length]!); this.mat.uPattern.value = l("pattern"); this.rims.set("chrome", rim); this.rims.set("paint", this.id === "apc" && l("rims") > 0 ? rim : PAINTS[l("paint") % PAINTS.length]!); this.mat.tint("lamp", LIGHTS[l("lamps") % LIGHTS.length]!); this.lampTint.set(LIGHTS[l("lamps") % LIGHTS.length]!); }
  /** The real model is heavy, so its shadow comes from a stack of slabs with the same outline. */
  private proxy(body: THREE.BufferGeometry) {
    const p = body.attributes.position!, N = 16, T = (this.hl + 0.1) * 2, k = this.meta, y: number[][] = Array.from({ length: N }, () => []), w = new Float32Array(N); for (let i = 0; i < p.count; i++) { const q = clamp(Math.floor(((p.getZ(i) + T / 2) / T) * N), 0, N - 1); y[q]!.push(p.getY(i)); w[q] = Math.max(w[q]!, Math.min(this.hw - 0.05, Math.abs(p.getX(i)))); }
    const g: THREE.BufferGeometry[] = []; y.forEach((a, q) => { if (!a.length) return; a.sort((m, n) => m - n); const low = k.wheelRadius + 0.02, top = Math.max(low + 0.1, a[Math.floor(a.length * 0.97)]!), z = ((q + 0.5) / N) * T - T / 2, belt = Math.min(top, this.id === "saloon" ? 0.92 : 1.15); g.push(new THREE.BoxGeometry(w[q]! * 2, belt - low, T / N).translate(0, (belt + low) / 2, z)); if (top > belt + 0.05) g.push(new THREE.BoxGeometry(Math.min(this.hw * 1.55, w[q]! * 2), top - belt, T / N).translate(0, (top + belt) / 2, z)); });
    for (const s of [-1, 1]) for (const a of k.axles) g.push(new THREE.CylinderGeometry(k.wheelRadius, k.wheelRadius, 0.26, 12).rotateZ(Math.PI / 2).translate(k.track * s, k.wheelRadius, -a));
    const o = new THREE.Mesh(mergeGeometries(g)!, new THREE.MeshBasicMaterial()); o.castShadow = true; o.frustumCulled = false; shadowOnly(o, true); this.body.add(o);
  }
  /** Weak phones see the furniture only from the driver's seat. */
  furnish(on: boolean) { this.furnished = on; this.view(this.inside); }
  view(inside: boolean) {
    this.inside = inside; const alone = !!this.meta.alone, show = inside || (this.furnished && !alone); for (const o of this.cabin) o.visible = show; for (const o of [...this.needles, ...this.sleeves]) o.visible = inside; this.hands.visible = inside; for (const o of this.wipers) o.visible = inside || !alone;
    this.pane.visible = !(inside && alone); this.pane.material = inside ? this.rain.m : this.glass; const hull = this.body.getObjectByName("hull"); if (hull) hull.visible = !(inside && alone);
  }
  reset(x: number, z: number, yaw: number) { Object.assign(this, { x, z, yaw, vx: 0, vz: 0, speed: 0, steer: 0, y: 0, vy: 0, pitch: 0, roll: 0, vp: 0, vr: 0, health: 1 }); this.heal(1); }
  update(dt: number, inp: Input) {
    const L = this.base, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), top = this.top * (0.72 + 0.28 * clamp(this.health * 2.5, 0, 1)); let vf = this.vx * fx + this.vz * fz, vs = this.vx * fz - this.vz * fx; const av = Math.abs(vf);
    const maxA = lerp(0.62, 0.13, clamp(av / 21, 0, 1)); this.steer = damp(this.steer, inp.steer * maxA, 9, dt); this.gas = inp.gas;
    let acc = 0; this.braking = false;
    if (inp.gas > 0) acc += inp.gas * (vf < -0.5 ? 11 : this.pull * (1 - clamp(vf / top, 0, 1) ** 2));
    if (inp.brake > 0) { if (vf > 0.6) { acc -= 13 * (this.grip / 8.4) * inp.brake; this.braking = true; } else acc -= 4.6 * inp.brake * (1 - clamp(-vf / 7, 0, 1)); }
    acc -= vf * 0.12 + Math.sign(vf) * (inp.gas || inp.brake ? 0.15 : 1.1) * Math.min(1, av); vf += acc * dt;
    // left steer is positive yaw in this frame
    let yr = (vf * Math.tan(this.steer)) / Math.min(L, 2.9); const lim = this.grip / Math.max(4, Math.abs(vf)); yr = clamp(yr, -lim, lim);
    if (this.assist && Math.abs(inp.steer) < 0.06 && vf > 3) { const near = Math.round(this.yaw / (Math.PI / 2)) * (Math.PI / 2), d = angDiff(near, this.yaw); if (Math.abs(d) < 0.33) yr += clamp(d * 1.5, -0.35, 0.35); } // lane help in narrow streets
    this.yaw += yr * dt; const nfx = Math.sin(this.yaw), nfz = Math.cos(this.yaw); const wx = fx * vf + fz * vs, wz = fz * vf - fx * vs; vf = wx * nfx + wz * nfz; vs = wx * nfz - wz * nfx; vs *= Math.exp(-(this.braking ? 3.2 : 6.5) * dt); this.slip = Math.abs(vs);
    this.vx = nfx * vf + nfz * vs; this.vz = nfz * vf - nfx * vs; this.x += this.vx * dt; this.z += this.vz * dt;
    const n = { x: 0, z: 0 }, cr = this.hw * 0.95;
    for (const s of [1, 0, -1]) {
      const o = s * (this.hl - cr), p = { x: this.x + nfx * o, z: this.z + nfz * o }, q = { ...p }; if (!collide(q, cr, n)) continue;
      this.x += q.x - p.x; this.z += q.z - p.z; const into = this.vx * n.x + this.vz * n.z; if (into < 0) {
        const t = o * (nfx * n.z - nfz * n.x); this.vx -= into * 1.22 * n.x; this.vz -= into * 1.22 * n.z; const fr = Math.exp(-1.1 * dt - Math.min(0.12, -into * 0.012)); this.vx *= fr; this.vz *= fr; this.yaw += clamp(-t * into * 0.012, -0.05, 0.05) * -1; if (-into > 1.6) this.onCrash(-into, q.x - n.x * cr, q.z - n.z * cr);
      }
    }
    this.speed = this.vx * nfx + this.vz * nfz; const la = yr * this.speed, lo = (this.speed - this.pvf) / Math.max(dt, 1e-3); this.pvf = this.speed;
    // suspension
    const hs = this.wheels.map((w, i) => { const p = w.position, gx = this.x + nfz * p.x + nfx * p.z, gz = this.z - nfx * p.x + nfz * p.z; return (this.wy[i] = damp(this.wy[i]!, groundY(gx, gz), 22, dt)); }), N = hs.length, h2 = N / 2;
    let ty = 0, f = 0, l = 0; hs.forEach((h, i) => { ty += h / N; f += (i < h2 ? -h : h) / h2; l += (i % 2 ? -h : h) / h2; }); const tp = Math.atan2(f, L) + clamp(-lo * 0.0062, -0.07, 0.07) * this.soft, tr = Math.atan2(l, this.meta.track * 2) + clamp(la * 0.0105, -0.095, 0.095) * this.soft;
    const sp = (x: number, v: number, t: number, k: number, d: number): [number, number] => { v += ((t - x) * k - v * d) * dt; return [x + v * dt, v]; };
    [this.y, this.vy] = sp(this.y, this.vy, ty, 170, 11); [this.pitch, this.vp] = sp(this.pitch, this.vp, tp, 105, 7); [this.roll, this.vr] = sp(this.roll, this.vr, tr, 95, 6.6);
    this.group.position.set(this.x, 0, this.z); this.group.rotation.set(0, this.yaw, 0); this.body.position.y = this.y; this.body.rotation.set(this.pitch, 0, this.roll + Math.sin(performance.now() * 0.075) * 0.0007 * (1 + this.gas));
    this.spin += (this.speed / this.meta.wheelRadius) * dt; this.wheels.forEach((w, i) => { w.position.y = this.meta.wheelRadius + this.wy[i]!; w.rotation.y = i >> 1 < this.meta.steers ? this.steer * (i >> 1 ? 0.6 : 1) : 0; const s = w.children[0]!; s.rotation.x = this.spin; w.updateMatrix(); s.updateMatrix(); this.tyres!.setMatrixAt(i, WM.multiplyMatrices(w.matrix, s.matrix).multiply(i % 2 ? FLIP : ONE)); }); this.tyres!.instanceMatrix.needsUpdate = true;
    const t = this.top / 21, g = [0, 5.5 * t, 10 * t, 15.5 * t, 30 * t]; let gear = 1; while (gear < 4 && av > g[gear]!) gear++; const want = 0.16 + clamp((av - g[gear - 1]! * 0.72) / (g[gear]! - g[gear - 1]! * 0.72), 0, 1) * 0.72 + inp.gas * 0.12; this.gear = gear; this.rpm = damp(this.rpm, want, inp.gas ? 6 : 3.5, dt);
    this.mat.glow("tail", this.braking ? 9 : 1.6); this.sway.x = damp(this.sway.x, la, 6, dt); this.sway.z = damp(this.sway.z, clamp(lo, -14, 14), 6, dt); if (this.inside || this.furnished) this.handle(dt);
  }
  /** Turns the steering wheel, the hands, the needles. */
  private handle(dt: number) {
    const a = Math.sign(this.steer) * 1.95 * clamp(Math.abs(this.steer) / 0.62, 0, 1) ** 0.62; this.arc = damp(this.arc, a, 14, dt); this.wheelMesh.rotation.y = this.arc; if (!this.inside) return; this.hands.rotation.y = clamp(this.arc, -0.8, 0.8); this.rim.updateMatrix(); this.hands.updateMatrix();
    this.sleeves.forEach((o, i) => { const h = this.hands.children[i]!, s = o.userData.side as number; h.updateMatrix(); A.set(0.064, 0.078, 0.008).applyMatrix4(h.matrix).applyMatrix4(this.hands.matrix).applyMatrix4(this.rim.matrix); const e = this.meta.eye; B.set(e[0] + s * 0.29, e[1] - 0.56, e[2] + 0.14).sub(A); o.position.copy(A); o.scale.set(1, B.length(), 1); o.quaternion.setFromUnitVectors(Y, B.normalize()); });
    this.meta.dials.forEach((d, i) => { const v = d.kind === "speed" ? (Math.abs(this.speed) * 3.6) / d.top : d.kind === "rpm" ? 0.13 + this.rpm * 0.72 : d.kind === "fuel" ? 0.62 - this.sway.x * 0.004 : 0.35 + (1 - this.health) * 0.6, o = this.needles[i]!; o.quaternion.setFromAxisAngle(X, d.tilt).multiply(Q.setFromAxisAngle(A.set(0, 0, 1), lerp(d.a0, d.a1, clamp(v, 0, 1.03)))); o.scale.setScalar(d.r); });
  }
  /** The wipers run while it rains. */
  wipers_(dt: number, rain: number) {
    this.dirty = Math.min(1, this.dirty + dt * (0.12 + rain * 0.8)); if (this.wipe > 0 || rain > 0.08) { const was = this.wipe; this.wipe += dt * (rain < 0.6 ? 0.72 : 0.95); if (was <= 0 && this.wipe > 0) this.onWipe(); if (this.wipe >= 0.5 && was < 0.5) this.dirty = 0; if (this.wipe >= 1) this.wipe = rain > 0.08 && rain < 0.5 ? -1.6 * (1 - rain / 0.5) : 0; }
    const a = lerp(-1.42, 0.34, 0.5 - 0.5 * Math.cos(Math.max(0, this.wipe) * Math.PI * 2)); for (const o of this.wipers) o.rotation.set(-this.meta.lean, 0, a); this.rain.u.uDirty.value = this.dirty;
  }
  /** Where the driver's eyes are, in the world. */
  eye(out: THREE.Vector3): THREE.Vector3 { const e = this.meta.eye; this.group.updateMatrixWorld(); return out.set(e[0] - clamp(this.sway.x * 0.006, -0.07, 0.07), e[1] - clamp(this.vy, -4, 4) * 0.01, e[2] - clamp(this.sway.z * 0.004, -0.06, 0.06)).applyMatrix4(this.body.matrixWorld); }
  shove(k: number) { k **= 1 / this.push; this.vx *= k; this.vz *= k; }
  glow(n: string, k: number) { this.mat.glow(n, k); }
  /** Pushes the bodywork in where it was hit. */
  dent(px: number, pz: number, h: number, depth: number) {
    const l = this.local(px, pz), m = Math.sqrt(this.push); let x = clamp(l.x, -this.hw, this.hw), z = clamp(l.z, -this.hl, this.hl); if (Math.abs(x) < this.hw * 0.75 && Math.abs(z) < this.hl * 0.75) z = this.hl * Math.sign(z || 1); depth = Math.min(depth, 0.24) / m;
    let best = -1; for (let i = 0; i < DENTS; i++) { const d = uDent.value[i]!; if (d.w > 0 && Math.hypot(d.x - x, d.z - z) < 0.45) best = i; } if (best >= 0) { uDent.value[best]!.w = Math.min(0.26 / m, uDent.value[best]!.w + depth * 0.6); return; } if (depth < 0.008) return; uDent.value[this.pc++ % DENTS]!.set(x, h, z, depth);
  }
  /** Straightens a share of the damage: 1 is as good as new. */
  heal(share: number) { for (const d of uDent.value) { d.w *= 1 - share; if (d.w < 0.004) d.w = 0; } }
  wear(k: number) { this.mat.uWear.value = k; }
  /** World position of a point given in car space. */
  at(x: number, y: number, z: number): THREE.Vector3 { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return new THREE.Vector3(this.x + c * x + s * z, y + this.y, this.z - s * x + c * z); }
  /** The other way round: x to the side, z forward. */
  local(px: number, pz: number) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = px - this.x, dz = pz - this.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; }
}
