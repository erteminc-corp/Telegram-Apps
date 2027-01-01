// Triangles that find their own smooth normals, so rounded sheet metal looks round and folds stay sharp.
import type { Shape, Skin, V3 } from "./shape";

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export class Solid {
  private v: number[] = []; private k: Skin[] = [];
  /** -1 draws the mirror image: the right side of a car from the left one. */
  m = 1;
  both(f: (e: number) => void) { for (const e of [1, -1]) { this.m = e; f(e); } this.m = 1; }
  tri(a: V3, b: V3, c: V3, k: Skin) { if (this.m < 0) { const t = b; b = c; c = t; } const m = this.m; this.v.push(a[0] * m, a[1], a[2], b[0] * m, b[1], b[2], c[0] * m, c[1], c[2]); this.k.push(k); }
  quad(a: V3, b: V3, c: V3, d: V3, k: Skin) { this.tri(a, b, c, k); this.tri(a, c, d, k); }
  /** Rows of points. Seen from outside, points run right and rows run up. */
  grid(rows: V3[][], k: Skin | ((row: number, col: number) => Skin | null)) { for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j]!.length; i++) { const q = typeof k === "function" ? k(j, i) : k; if (q) this.quad(rows[j]![i]!, rows[j]![i + 1]!, rows[j + 1]![i + 1]!, rows[j + 1]![i]!, q); } }
  /** Box with its edges cut, which catch the light. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, k: Skin, r = Math.min(w, h, d) * 0.3) {
    const at = (a: number, b: number, c: number, ax: number): V3 => [x + a * (ax === 0 ? w : w - r), y + b * (ax === 1 ? h : h - r), z + c * (ax === 2 ? d : d - r)];
    for (const s of [1, -1]) { const q = (a: V3, b: V3, c: V3, e: V3) => (s > 0 ? this.quad(a, b, c, e, k) : this.quad(e, c, b, a, k)); q(at(s, -1, 1, 0), at(s, -1, -1, 0), at(s, 1, -1, 0), at(s, 1, 1, 0)); q(at(-1, s, 1, 1), at(1, s, 1, 1), at(1, s, -1, 1), at(-1, s, -1, 1)); q(at(-1, -1, s, 2), at(1, -1, s, 2), at(1, 1, s, 2), at(-1, 1, s, 2)); }
    for (const a of [1, -1]) for (const b of [1, -1]) { const g = (p: V3, q: V3, u: V3, v: V3) => (a * b > 0 ? this.quad(p, q, u, v, k) : this.quad(v, u, q, p, k)); g(at(a, b, 1, 0), at(a, b, -1, 0), at(a, b, -1, 1), at(a, b, 1, 1)); g(at(1, a, b, 1), at(-1, a, b, 1), at(-1, a, b, 2), at(1, a, b, 2)); g(at(b, 1, a, 2), at(b, -1, a, 2), at(b, -1, a, 0), at(b, 1, a, 0)); for (const c of [1, -1]) { const p = at(a, b, c, 0), q = at(a, b, c, 1), t = at(a, b, c, 2); if (a * b * c > 0) this.tri(p, q, t, k); else this.tri(p, t, q, k); } }
  }
  /** Turned on a lathe: profile of [along, radius] about the axis x or z through a point. */
  lathe(o: V3, prof: [number, number][], n: number, k: Skin | ((j: number, i: number) => Skin), axis: "x" | "z" = "z") {
    const at = (p: [number, number], i: number): V3 => { const a = (i / n) * Math.PI * 2, c = Math.cos(a) * p[1], s = Math.sin(a) * p[1]; return axis === "z" ? [o[0] + c, o[1] + s, o[2] + p[0]] : [o[0] + p[0], o[1] + c, o[2] + s]; };
    for (let j = 0; j + 1 < prof.length; j++) for (let i = 0; i < n; i++) this.quad(at(prof[j]!, i), at(prof[j]!, i + 1), at(prof[j + 1]!, i + 1), at(prof[j + 1]!, i), typeof k === "function" ? k(j, i) : k);
  }
  /** Hands the triangles over. Faces meeting at less than about 42 degrees share a normal. */
  into(s: Shape, crease = 0.74) {
    const n = this.k.length, v = this.v, fn = new Float32Array(n * 3), at = new Map<number, number[]>(), key = new Float64Array(n * 3);
    for (let f = 0; f < n; f++) { const o = f * 9, ax = v[o + 3]! - v[o]!, ay = v[o + 4]! - v[o + 1]!, az = v[o + 5]! - v[o + 2]!, bx = v[o + 6]! - v[o]!, by = v[o + 7]! - v[o + 1]!, bz = v[o + 8]! - v[o + 2]!, x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; fn[f * 3] = x; fn[f * 3 + 1] = y; fn[f * 3 + 2] = z; if (x * x + y * y + z * z < 1e-13) continue; for (let c = 0; c < 3; c++) { const p = o + c * 3, q = (Math.round(v[p]! * 2000) + 20000) * 1.6e9 + (Math.round(v[p + 1]! * 2000) + 20000) * 40000 + Math.round(v[p + 2]! * 2000) + 20000; key[f * 3 + c] = q; const l = at.get(q); if (l) l.push(f); else at.set(q, [f]); } }
    const made = new Map<number, number[]>();
    for (let f = 0; f < n; f++) { const nx = fn[f * 3]!, ny = fn[f * 3 + 1]!, nz = fn[f * 3 + 2]!, l = Math.hypot(nx, ny, nz); if (l * l < 1e-13) continue; const k = this.k[f]!, c = k.c ?? [1, 1, 1];
      for (let j = 0; j < 3; j++) { const q = key[f * 3 + j]!; let x = 0, y = 0, z = 0; for (const g of at.get(q)!) { const gx = fn[g * 3]!, gy = fn[g * 3 + 1]!, gz = fn[g * 3 + 2]!; if (gx * nx + gy * ny + gz * nz > crease * l * Math.hypot(gx, gy, gz)) { x += gx; y += gy; z += gz; } } const m = Math.hypot(x, y, z) || 1, X = Math.trunc((x / m) * 127), Y = Math.trunc((y / m) * 127), Z = Math.trunc((z / m) * 127); const list = made.get(q) ?? []; if (!list.length) made.set(q, list); const same = list.find((i) => s.n[i * 4] === X && s.n[i * 4 + 1] === Y && s.n[i * 4 + 2] === Z && s.c[i * 4 + 3] === (k.a ?? 1) * 255 && s.c[i * 4] === Math.min(255, c[0] * 255) && s.c[i * 4 + 1] === Math.min(255, c[1] * 255)); if (same !== undefined) { s.i.push(same); continue; } const o = f * 9 + j * 3, i = s.vert(v[o]!, v[o + 1]!, v[o + 2]!, x / m, y / m, z / m, 0, 0, k, true); s.n[i * 4] = X; s.n[i * 4 + 1] = Y; s.n[i * 4 + 2] = Z; list.push(i); s.i.push(i); } }
    this.v = []; this.k = [];
  }
}
