// Collects boxes and quads into one buffer, so a whole block of the city is a single draw call.
import * as THREE from "three";

export const L = { asphalt: 0, slabs: 1, grass: 2, brick: 3, dark: 4, stone: 5, plaster: 6, concrete: 7, wBrick: 8, wDark: 9, wStone: 10, wPlaster: 11, wArch: 12, wShed: 13, shop: 14, roof: 21, metal: 22, wood: 23, box: 24, paint: 25, sign: 26, misc: 29, leaf: 30, noise: 31 } as const;
export type V3 = [number, number, number];
export interface Skin { l?: number; k?: number; seed?: number; c?: V3; a?: number; s?: number; uv?: [number, number, number, number] }
export class Shape {
  p: number[] = []; n: number[] = []; u: number[] = []; k: number[] = []; c: number[] = []; i: number[] = []; count = 0; floor = 0;
  /** Frame for local coordinates: x right, y up, z out of the front. */
  ox = 0; oy = 0; oz = 0; co = 1; si = 0;
  at(x: number, y: number, z: number, yaw = 0) { this.ox = x; this.oy = y; this.oz = z; this.co = Math.cos(yaw); this.si = Math.sin(yaw); this.floor = y; return this; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, q: Skin, raw = false) {
    if (!raw) { const X = x * this.co + z * this.si + this.ox, Z = -x * this.si + z * this.co + this.oz, NX = nx * this.co + nz * this.si, NZ = -nx * this.si + nz * this.co; x = X; z = Z; y += this.oy; nx = NX; nz = NZ; }
    this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127, 0); this.u.push(u, v); const c = q.c ?? WHITE; this.k.push(q.l ?? 0, q.k ?? 0, q.seed ?? 0, Math.min(255, Math.max(0, (y - this.floor) * 4))); this.c.push(Math.min(255, c[0] * 255), Math.min(255, c[1] * 255), Math.min(255, c[2] * 255), (q.a ?? 1) * 255); return this.count++;
  }
  /** Corners counter-clockwise from the lower left, in the local frame. */
  quad(a: V3, b: V3, c: V3, d: V3, q: Skin, raw = false) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const s = q.s ?? 3, w = Math.hypot(ux, uy, uz) / s, h = Math.hypot(vx, vy, vz) / s, [u0, v0, u1, v1] = q.uv ?? [0, 0, w, h];
    const i = this.vert(...a, nx, ny, nz, u0, v0, q, raw); this.vert(...b, nx, ny, nz, u1, v0, q, raw); this.vert(...c, nx, ny, nz, u1, v1, q, raw); this.vert(...d, nx, ny, nz, u0, v1, q, raw); this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Box by centre and half sizes. faces: f b l r t d */
  box(x: number, y: number, z: number, w: number, h: number, d: number, q: Skin, faces = "fblrt") {
    const x0 = x - w, x1 = x + w, y0 = y - h, y1 = y + h, z0 = z - d, z1 = z + d;
    for (const f of faces) { if (f === "f") this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], q); else if (f === "b") this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], q); else if (f === "l") this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], q); else if (f === "r") this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], q); else if (f === "t") this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], q); else this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], q); }
  }
  /** Tapered cylinder from a to b. */
  tube(a: V3, b: V3, r0: number, r1: number, q: Skin, n = 6, caps = false) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(); d.normalize(); const e = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = new THREE.Vector3().crossVectors(e, d).normalize(), t = new THREE.Vector3().crossVectors(d, s), k = this.count, v = len / (q.s ?? 3);
    for (let i = 0; i <= n; i++) { const g = (i / n) * Math.PI * 2, c = Math.cos(g), z = Math.sin(g), nx = s.x * c + t.x * z, ny = s.y * c + t.y * z, nz = s.z * c + t.z * z; this.vert(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, i / n, 0, q); this.vert(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, i / n, v, q); }
    for (let i = 0; i < n; i++) { const o = k + i * 2; this.i.push(o, o + 2, o + 3, o, o + 3, o + 1); }
    if (caps) for (const [p, r, g] of [[a, r0, -1], [b, r1, 1]] as const) { const m = this.vert(...p, d.x * g, d.y * g, d.z * g, 0.5, 0.5, q); for (let i = 0; i < n; i++) { const h = (i / n) * Math.PI * 2; this.vert(p[0] + (s.x * Math.cos(h) + t.x * Math.sin(h)) * r, p[1] + (s.y * Math.cos(h) + t.y * Math.sin(h)) * r, p[2] + (s.z * Math.cos(h) + t.z * Math.sin(h)) * r, d.x * g, d.y * g, d.z * g, 0.5 + Math.cos(h) * 0.3, 0.5 + Math.sin(h) * 0.3, q); } for (let i = 0; i < n; i++) { const x = m + 1 + i, y = m + 1 + ((i + 1) % n); if (g > 0) this.i.push(m, x, y); else this.i.push(m, y, x); } }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute("aKind", new THREE.BufferAttribute(new Uint8Array(this.k), 4)); g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(this.c), 4, true)); g.setIndex(this.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g;
  }
}
const WHITE: V3 = [1, 1, 1];
/** Row j of sign sheet: 0..23. */
export const signUv = (n: number): [number, number, number, number] => { const j = n % 8; return [0.004, 1 - (j + 1) / 8 + 0.004, 0.996, 1 - j / 8 - 0.004]; };
export const signSkin = (n: number, k = 2, seed = 0): Skin => ({ l: L.sign + (n >> 3), uv: signUv(n), k, seed });
