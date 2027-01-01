// Sparks, smoke, glass, fire and tyre marks. One buffer, one draw call.
import * as THREE from "three";
import { ground, top } from "./map";
import { U, decal, puff } from "./mats";

const N = 900;
interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  g: number;
  s: number;
  grow: number;
  t: number;
  life: number;
  kind: number;
  r: number;
  c: number;
  b: number;
  a: number;
  rot: number;
  spin: number;
  seed: number;
  drag: number;
}
export class Fx {
  private bits: Bit[] = [];
  private geo = new THREE.InstancedBufferGeometry();
  private A = new Float32Array(N * 4);
  private B = new Float32Array(N * 4);
  private C = new Float32Array(N * 4);
  private flash = 0;
  fires: { x: number; y: number; z: number; s: number }[] = [];
  extra: { x: number; y: number; z: number; s: number }[] = [];
  private marks: THREE.BufferGeometry;
  private mi = 0;
  private last: ({ x: number; z: number } | null)[] = [null, null, null, null];
  limit = N;
  constructor(scene: THREE.Scene) {
    this.geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    for (const [k, v] of [
      ["iA", this.A],
      ["iB", this.B],
      ["iC", this.C],
    ] as const) {
      const a = new THREE.InstancedBufferAttribute(v, 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(k, a);
    }
    const m = new THREE.Mesh(this.geo, puff);
    m.frustumCulled = false;
    m.renderOrder = 9;
    scene.add(m);
    const g = (this.marks = new THREE.BufferGeometry()),
      Q = 360;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(Q * 12), 3));
    const n = new Int8Array(Q * 16),
      k = new Uint8Array(Q * 16),
      c = new Uint8Array(Q * 16),
      u = new Float32Array(Q * 8),
      ix: number[] = [];
    for (let i = 0; i < Q * 4; i++) {
      n[i * 4 + 1] = 127;
      k[i * 4 + 1] = 2;
      c.set([5, 5, 5, 0], i * 4);
      u.set([i % 2, 0.5], i * 2);
    }
    for (let i = 0; i < Q; i++) ix.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3);
    g.setAttribute("normal", new THREE.BufferAttribute(n, 4, true));
    g.setAttribute("aKind", new THREE.BufferAttribute(k, 4));
    g.setAttribute("color", new THREE.BufferAttribute(c, 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(u, 2));
    g.setIndex(ix);
    const o = new THREE.Mesh(g, decal);
    o.frustumCulled = false;
    o.renderOrder = 5;
    scene.add(o);
  }
  add(o: Partial<Bit>) {
    if (this.bits.length >= this.limit - this.fires.length * 3) this.bits.shift();
    this.bits.push({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      g: 0,
      s: 0.3,
      grow: 0,
      t: 0,
      life: 1,
      kind: 0,
      r: 1,
      c: 1,
      b: 1,
      a: 1,
      rot: Math.random() * 6,
      spin: 0,
      seed: Math.random(),
      drag: 0,
      ...o,
    });
  }
  /** A clean street: no smoke, no tyre marks. */
  clear() {
    this.bits = [];
    this.extra = [];
    this.last = [null, null, null, null];
    const c = this.marks.attributes.color!,
      a = c.array as Uint8Array;
    for (let i = 3; i < a.length; i += 4) a[i] = 0;
    c.needsUpdate = true;
  }
  light(x: number, y: number, z: number, k: number, r = 1, g = 0.68, b = 0.3) {
    U.uFlash.value.set(x, y, z, k);
    U.uFlashC.value.setRGB(r, g, b);
    this.flash = k;
  }
  sparks(x: number, y: number, z: number, n: number, v: number) {
    const r = Math.random;
    for (let i = 0; i < n; i++)
      this.add({
        x,
        y,
        z,
        vx: (r() - 0.5) * v,
        vy: r() * v * 0.7,
        vz: (r() - 0.5) * v,
        g: 12,
        s: 0.05 + r() * 0.05,
        life: 0.3 + r() * 0.4,
        kind: 1,
        r: 3,
        c: 1.7,
        b: 0.6,
      });
  }
  shards(x: number, y: number, z: number, n: number, vx: number, vz: number) {
    const r = Math.random;
    for (let i = 0; i < n; i++)
      this.add({
        x: x + (r() - 0.5) * 2.4,
        y: y + r() * 2,
        z: z + (r() - 0.5) * 2.4,
        vx: vx * r() + (r() - 0.5) * 5,
        vy: r() * 4,
        vz: vz * r() + (r() - 0.5) * 5,
        g: 12,
        s: 0.02 + r() * 0.05,
        life: 0.9 + r() * 0.7,
        kind: 3,
        r: 0.62,
        c: 0.72,
        b: 0.74,
        a: 0.8,
        spin: (r() - 0.5) * 20,
      });
  }
  /** A few drops of green slime: the game is for players from 12, so there is no blood. */
  goo(x: number, y: number, z: number, n: number, vx: number, vz: number) {
    const r = Math.random;
    for (let i = 0; i < Math.ceil(n * 0.5); i++)
      this.add({
        x,
        y: y + (r() - 0.5) * 0.7,
        z,
        vx: vx * (0.3 + r() * 0.6) + (r() - 0.5) * 4,
        vy: r() * 4,
        vz: vz * (0.3 + r() * 0.6) + (r() - 0.5) * 4,
        g: 11,
        s: 0.04 + r() * 0.07,
        grow: 0.25,
        life: 0.45 + r() * 0.35,
        kind: 0,
        r: 0.07,
        c: 0.19,
        b: 0.03,
        a: 0.85,
      });
  }
  dust(x: number, y: number, z: number, s: number, a = 0.3, v = 0.8, dark = 0.4) {
    const r = Math.random;
    this.add({
      x,
      y,
      z,
      vx: (r() - 0.5) * v,
      vy: 0.3 + r() * 0.6,
      vz: (r() - 0.5) * v,
      s,
      grow: s * 1.4,
      life: 1 + r() * 0.7,
      kind: 0,
      r: dark,
      c: dark,
      b: dark * 1.02,
      a,
      spin: (r() - 0.5) * 0.8,
      drag: 0.8,
    });
  }
  boom(x: number, y: number, z: number) {
    const r = Math.random;
    this.light(x, y + 1.5, z, 16, 1, 0.6, 0.25);
    this.add({ x, y: y + 1, z, s: 7, life: 0.25, kind: 1, r: 2.2, c: 1.3, b: 0.5 });
    for (let i = 0; i < 9; i++)
      this.add({
        x,
        y: y + 0.6,
        z,
        vx: (r() - 0.5) * 9,
        vy: 2 + r() * 5,
        vz: (r() - 0.5) * 9,
        s: 1,
        grow: 3,
        life: 0.5 + r() * 0.3,
        kind: 1,
        r: 1.5,
        c: 0.62,
        b: 0.14,
        drag: 3,
      });
    for (let i = 0; i < 9; i++) this.dust(x + (r() - 0.5) * 2, y + 1 + r(), z + (r() - 0.5) * 2, 1.2 + r(), 0.75, 4, 0.11);
    this.sparks(x, y + 0.6, z, 16, 16);
  }
  /** Dark stripe behind wheel i. */
  skid(i: number, x: number, z: number, k: number) {
    const l = this.last[i];
    if (k < 0.12) {
      this.last[i] = null;
      return;
    }
    if (!l) {
      this.last[i] = { x, z };
      return;
    }
    const dx = x - l.x,
      dz = z - l.z,
      d = Math.hypot(dx, dz);
    if (d < 0.45) return;
    if (d < 4) {
      const q = this.mi++ % 360,
        p = this.marks.attributes.position!.array as Float32Array,
        c = this.marks.attributes.color!.array as Uint8Array,
        nx = (-dz / d) * 0.1,
        nz = (dx / d) * 0.1;
      [
        [l.x + nx, l.z + nz],
        [l.x - nx, l.z - nz],
        [x + nx, z + nz],
        [x - nx, z - nz],
      ].forEach(([X, Z], j) => {
        p[q * 12 + j * 3] = X!;
        p[q * 12 + j * 3 + 1] = ground(X!, Z!) + 0.015;
        p[q * 12 + j * 3 + 2] = Z!;
        c[q * 16 + j * 4 + 3] = Math.min(200, 200 * k);
      });
      this.marks.attributes.position!.needsUpdate = true;
      this.marks.attributes.color!.needsUpdate = true;
    }
    this.last[i] = { x, z };
  }
  update(dt: number, eye: THREE.Vector3) {
    this.flash *= Math.exp(-13 * dt);
    U.uFlash.value.w = this.flash < 0.02 ? 0 : this.flash;
    let n = 0;
    const put = (x: number, y: number, z: number, seed: number, sx: number, sy: number, rot: number, kind: number, r: number, g: number, b: number, a: number) => {
      if (n >= N) return;
      this.A.set([x, y, z, seed], n * 4);
      this.B.set([sx, sy, rot, kind], n * 4);
      this.C.set([r, g, b, a], n * 4);
      n++;
    };
    for (const f of [...this.fires, ...this.extra]) {
      const d = Math.hypot(f.x - eye.x, f.z - eye.z);
      if (d > U.uFar.value) continue;
      if (Math.random() < dt * 3)
        this.add({ x: f.x, y: f.y + f.s, z: f.z, vx: 0.5, vy: 1.6, vz: -0.3, s: 0.7, grow: 1.1, life: 3, r: 0.07, c: 0.065, b: 0.065, a: 0.42, spin: 0.3 });
    }
    this.bits = this.bits.filter((p) => {
      p.t += dt;
      if (p.t > p.life) return false;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vz *= k;
      p.vy = p.vy * k - p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      p.s += p.grow * dt;
      if (p.g && p.vy < 0) {
        const g = top(p.x, p.z) + 0.03;
        if (p.y < g) {
          p.y = g;
          p.vy *= -0.3;
          p.vx *= 0.5;
          p.vz *= 0.5;
        }
      }
      return true;
    });
    for (const p of this.bits) {
      const f = 1 - p.t / p.life,
        q = p.kind === 0 ? Math.min(1, p.t * 9) : 1;
      put(
        p.x,
        p.y,
        p.z,
        p.seed,
        p.s,
        p.s,
        p.rot,
        p.kind,
        p.r * (p.kind === 1 ? f : 1),
        p.c * (p.kind === 1 ? f : 1),
        p.b * (p.kind === 1 ? f : 1),
        p.a * Math.min(1, f * 1.6) * q,
      );
    }
    for (const f of [...this.fires, ...this.extra]) {
      if (Math.hypot(f.x - eye.x, f.z - eye.z) > U.uFar.value) continue;
      put(f.x, f.y + f.s * 0.8, f.z, f.x % 1, f.s * 0.95, f.s * 1.35, 0, 2, 1, 1, 1, 1);
      if (f.s > 0.65) put(f.x + 0.7, f.y + f.s * 0.4, f.z + 0.5, f.z % 1, f.s * 0.6, f.s * 0.85, 0, 2, 1, 1, 1, 1);
      put(f.x, f.y + 0.7, f.z, 0, f.s * 3.4, f.s * 3.4, 0, 1, 0.5, 0.17, 0.035, 1);
    }
    this.geo.instanceCount = n;
    for (const k of ["iA", "iB", "iC"]) {
      const a = this.geo.attributes[k] as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = true;
    }
  }
}
