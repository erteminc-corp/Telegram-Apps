// Building blocks of the city's geometry: quads, walls with their own coordinates, boxes, pipes, shop fronts.
import * as THREE from "three";
import type { Rect } from "./city";
import { SIGNS } from "./textures";
import { lerp, pick, type Rng } from "./util";

export type V3 = [number, number, number]; export type Col = [number, number, number];
export class Geo {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; x: number[] = [];
  /** tag goes to the colour's alpha byte; geometries that share a parent end up in one draw call. */
  constructor(private tag = 255, parent?: Geo) { if (parent) { this.p = parent.p; this.n = parent.n; this.u = parent.u; this.c = parent.c; this.x = parent.x; } }
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv: [number, number, number, number], col: Col, col2: Col = col) {
    const o = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) { this.n.push(n[0] * 127, n[1] * 127, n[2] * 127, 0); const q = k < 2 ? col : col2; this.c.push(q[0] * 255, q[1] * 255, q[2] * 255, this.tag); }
    this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); this.x.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  get empty() { return !this.x.length; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(new Uint8ClampedArray(this.c).buffer), 4, true)); g.setIndex(this.x);
    g.computeBoundingSphere(); return g;
  }
}
/** Local frame of a wall: u to the right, y up, n outwards. */
export class Frame {
  constructor(public ox: number, public oz: number, public ux: number, public uz: number, public nx: number, public nz: number) {}
  P(u: number, y: number, n: number): V3 { return [this.ox + this.ux * u + this.nx * n, y, this.oz + this.uz * u + this.nz * n]; }
  N(u: number, y: number, n: number): V3 { return [this.ux * u + this.nx * n, y, this.uz * u + this.nz * n]; }
  /** Flat quad facing outwards, spanning u0..u1, y0..y1 at depth n. */
  face(g: Geo, u0: number, u1: number, y0: number, y1: number, n: number, c: Col, uv?: [number, number, number, number], c2?: Col) {
    if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
    g.quad(this.P(u0, y0, n), this.P(u1, y0, n), this.P(u1, y1, n), this.P(u0, y1, n), this.N(0, 0, 1), uv ?? [u0 / 2.4, y0 / 2.4, u1 / 2.4, y1 / 2.4], c, c2);
  }
  /** Box standing proud of the wall; hidden back face is skipped. */
  box(g: Geo, u0: number, u1: number, y0: number, y1: number, n0: number, n1: number, c: Col, under = true) {
    const P = (a: number, b: number, d: number) => this.P(a, b, d), k = 1 / 2.4, d: Col = [c[0] * 0.72, c[1] * 0.72, c[2] * 0.72];
    g.quad(P(u0, y0, n1), P(u1, y0, n1), P(u1, y1, n1), P(u0, y1, n1), this.N(0, 0, 1), [u0 * k, y0 * k, u1 * k, y1 * k], c);
    g.quad(P(u1, y0, n1), P(u1, y0, n0), P(u1, y1, n0), P(u1, y1, n1), this.N(1, 0, 0), [n1 * k, y0 * k, n0 * k, y1 * k], c);
    g.quad(P(u0, y0, n0), P(u0, y0, n1), P(u0, y1, n1), P(u0, y1, n0), this.N(-1, 0, 0), [n0 * k, y0 * k, n1 * k, y1 * k], c);
    g.quad(P(u0, y1, n1), P(u1, y1, n1), P(u1, y1, n0), P(u0, y1, n0), [0, 1, 0], [u0 * k, n1 * k, u1 * k, n0 * k], c);
    if (under) g.quad(P(u0, y0, n0), P(u1, y0, n0), P(u1, y0, n1), P(u0, y0, n1), [0, -1, 0], [u0 * k, n0 * k, u1 * k, n1 * k], d);
  }
  /** n-sided tube between two local points (axis-aligned enough for pipes and rails). */
  pipe(g: Geo, a: V3, b: V3, r: number, c: Col, sides = 6) {
    const A = new THREE.Vector3(...this.P(...a)), B = new THREE.Vector3(...this.P(...b)), d = B.clone().sub(A).normalize(), s = (Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).cross(d).normalize(), t = d.clone().cross(s), L = A.distanceTo(B);
    for (let i = 0; i < sides; i++) {
      const q = (k: number, o: THREE.Vector3): V3 => { const w = (k / sides) * Math.PI * 2, x = Math.cos(w) * r, y = Math.sin(w) * r; return [o.x + s.x * x + t.x * y, o.y + s.y * x + t.y * y, o.z + s.z * x + t.z * y]; };
      const w = ((i + 0.5) / sides) * Math.PI * 2, n: V3 = [s.x * Math.cos(w) + t.x * Math.sin(w), s.y * Math.cos(w) + t.y * Math.sin(w), s.z * Math.cos(w) + t.z * Math.sin(w)];
      g.quad(q(i, A), q(i + 1, A), q(i + 1, B), q(i, B), n, [0, 0, 0.1, L], c);
    }
  }
  disc(g: Geo, u: number, y: number, n: number, r: number, c: Col, k = 10) {
    for (let i = 0; i < k; i += 2) { const w = (q: number): V3 => this.P(u + Math.cos((q / k) * 6.2832) * r, y + Math.sin((q / k) * 6.2832) * r, n); g.quad(this.P(u, y, n), w(i), w(i + 1), w(i + 2), this.N(0, 0, 1), [0, 0, 1, 1], c); }
  }
}
export const mul = (c: Col, k: number): Col => [c[0] * k, c[1] * k, c[2] * k];
export type G = Record<"brick" | "plaster" | "concrete" | "metal" | "fine" | "detail" | "glass" | "sign" | "glow" | "marks" | "paving" | "paint" | "shadow", Geo>;
export const sides = (b: Rect): [Frame, number][] => [[new Frame(b.x0, b.z1, 1, 0, 0, 1), b.x1 - b.x0], [new Frame(b.x1, b.z0, -1, 0, 0, -1), b.x1 - b.x0], [new Frame(b.x1, b.z1, 0, -1, 1, 0), b.z1 - b.z0], [new Frame(b.x0, b.z0, 0, 1, -1, 0), b.z1 - b.z0]];
/** A frame around a point, turned by a: u to the right, n towards the viewer. */
export const at = (x: number, z: number, a = 0) => new Frame(x, z, Math.cos(a), -Math.sin(a), Math.sin(a), Math.cos(a));
/** A box around the middle of a frame, back side included. */
export function cube(f: Frame, g: Geo, u: number, n: number, l: number, w: number, y0: number, y1: number, c: Col) { f.box(g, u - l / 2, u + l / 2, y0, y1, n - w / 2, n + w / 2, c); const p = f.P(u, 0, n - w / 2); new Frame(p[0], p[2], -f.ux, -f.uz, -f.nx, -f.nz).face(g, -l / 2, l / 2, y0, y1, 0, c); }
/** Marks of the evening: blood, footprints, notices. The atlas has four by four cells. */
export const markAt = (g: Geo, x: number, z: number, y: number, size: number, a: number, cell: number, long = false) => { const U = size * (long ? 1.6 : 0.5), V = size * (long ? 0.8 : 0.5), ux = Math.cos(a) * U, uz = Math.sin(a) * U, vx = -Math.sin(a) * V, vz = Math.cos(a) * V, u0 = (cell % 4) / 4, v1 = 1 - (cell >> 2) / 4, e = 0.004; g.quad([x - ux + vx, y, z - uz + vz], [x + ux + vx, y, z + uz + vz], [x + ux - vx, y, z + uz - vz], [x - ux - vx, y, z - uz - vz], [0, 1, 0], [u0 + e, v1 - 0.25 + e, u0 + (long ? 0.5 : 0.25) - e, v1 - e], [1, cell < 10 ? 1 : 0, 0]); };
/** The same on a wall: middle, height of the lower edge, size. */
export const markOn = (g: Geo, f: Frame, u: number, y: number, size: number, cell: number, d = 0.014, k = 1) => { const u0 = (cell % 4) / 4, v1 = 1 - (cell >> 2) / 4, e = 0.003; f.face(g, u - size / 2, u + size / 2, y, y + size, d, [k, cell < 10 ? 1 : 0, 0], [u0 + e, v1 - 0.25 + e, u0 + 0.25 - e, v1 - e]); };
export function shop(g: G, f: Frame, w: number, h: number, r: Rng) {
  const trim: Col = pick(r, [[0.08, 0.13, 0.11], [0.2, 0.07, 0.05], [0.1, 0.1, 0.12], [0.3, 0.24, 0.16]] as Col[]), lit = r() < 0.6 ? 0.7 + r() * 0.3 : 0, D = 0.32, top = h - 0.75;
  const P = (a: number, b: number, c: number) => f.P(a, b, c);
  f.box(g.detail, 0, 0.35, 0, h, -D, 0.04, trim); f.box(g.detail, w - 0.35, w, 0, h, -D, 0.04, trim); f.box(g.detail, 0.35, w - 0.35, top, h, -D, 0.05, trim); f.box(g.detail, 0.35, w - 0.35, 0, 0.5, -D, 0.0, mul(trim, 0.8));
  const door = r() < 0.5 ? 0.35 : w - 1.6, a = door < 1 ? 1.65 : 0.35, b = door < 1 ? w - 0.35 : w - 1.7; const n = Math.max(1, Math.round((b - a) / 1.7)), broken = r() < 0.18;
  for (let i = 0; i < n; i++) { const u0 = lerp(a, b, i / n), u1 = lerp(a, b, (i + 1) / n); if (!(broken && i === 0)) f.face(g.glass, u0, u1, 0.5, top, -0.14, [r(), lit, 1], [u0 / 3, 0, u1 / 3, 1]); f.box(g.detail, u0 - 0.04, u0 + 0.04, 0.5, top, -0.18, -0.08, trim, false); }
  f.face(g.detail, 0.35, w - 0.35, 0.5, top, -D, mul([0.3, 0.25, 0.2], 0.4 + lit)); g.detail.quad(P(0.35, 0.02, -D), P(w - 0.35, 0.02, -D), P(w - 0.35, 0.02, 0), P(0.35, 0.02, 0), [0, 1, 0], [0, 0, 1, 1], [0.2, 0.2, 0.2]);
  f.face(g.glass, door, door + 1.25, 0.12, 2.25, -0.2, [r(), lit * 0.8, 1], [0, 0, 0.4, 0.8]); for (const e of [door, door + 1.17]) f.box(g.detail, e, e + 0.08, 0, 2.3, -0.24, -0.14, trim, false); f.box(g.detail, door, door + 1.25, 2.25, top, -0.24, -0.1, trim); f.box(g.metal, door + 0.12, door + 0.16, 0.9, 1.3, -0.14, -0.09, [0.6, 0.55, 0.4]);
  const s = Math.floor(r() * SIGNS.length), on = r() < 0.72 ? 1 : 0.06, sw = Math.min(w - 0.8, 2.9), c0 = (w - sw) / 2, v = 1 - (Math.floor(s / 2) + 1) / 8, uu = (s % 2) / 2;
  f.box(g.detail, c0 - 0.05, c0 + sw + 0.05, top + 0.03, h - 0.02, 0.05, 0.17, [0.05, 0.05, 0.055]); f.face(g.sign, c0, c0 + sw, top + 0.06, h - 0.05, 0.176, [on, on, on], [uu, v, uu + 0.5, v + 0.125]);
  if (r() < 0.45) { // striped awning
    const n2 = Math.round(w / 0.42), ca: Col = pick(r, [[0.5, 0.1, 0.08], [0.1, 0.25, 0.18], [0.14, 0.2, 0.36], [0.55, 0.4, 0.14]] as Col[]), y = top - 0.02;
    for (let i = 0; i < n2; i++) { const u0 = lerp(0.1, w - 0.1, i / n2), u1 = lerp(0.1, w - 0.1, (i + 1) / n2), c: Col = i % 2 ? ca : [0.6, 0.58, 0.52], nn = f.N(0, 0.86, 0.5); g.detail.quad(P(u0, y - 0.55, 1.05), P(u1, y - 0.55, 1.05), P(u1, y, 0.05), P(u0, y, 0.05), nn, [0, 0, 1, 1], c); g.detail.quad(P(u1, y - 0.56, 1.05), P(u0, y - 0.56, 1.05), P(u0, y - 0.01, 0.05), P(u1, y - 0.01, 0.05), [-nn[0], -nn[1], -nn[2]], [0, 0, 1, 1], mul(c, 0.4)); f.face(g.detail, u0, u1, y - 0.75, y - 0.55, 1.05, mul(c, 0.9)); }
  }
}
