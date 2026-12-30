// Endless procedural town: every block is generated from its grid indices, so
// the same street is always there when you come back to it.
import * as THREE from "three";
import { Frame, Geo, markAt, markOn, mul, shop, sides, type Col, type G, type V3 } from "./geo";
import { buildLot, planBlock, type Plan } from "./lots";
import { SIGNS } from "./textures";
import { clamp, hash, lerp, pick, rng, type Rng } from "./util";

export const ROW = 47, COL = 54, SW = 1.75, CURB = 0.13;
export interface Rect { x0: number; x1: number; z0: number; z1: number }
export interface Emitter { x: number; y: number; z: number; nx: number; nz: number; kind: "manhole" | "vent" | "ac"; seed: number }
export interface Lamp { x: number; z: number; dx: number; dz: number; seed: number; key: string; /** hangs under something: only its light is drawn */ bare?: boolean }
export interface Spawn { x: number; z: number; type: string; yaw: number; seed: number }
export interface Chunk { i: number; j: number; rect: Rect; group: THREE.Group; emitters: Emitter[]; lamps: Lamp[]; spawns: Spawn[]; cars: Spawn[]; geos: THREE.BufferGeometry[] }

let SEED = 1;
const rects = new Map<number, Rect>(), plans = new Map<number, Plan>(), zs = new Map<number, number>(), xs = new Map<number, number>();
export const setSeed = (s: number) => { SEED = s; rects.clear(); plans.clear(); zs.clear(); xs.clear(); };
const memo = <T>(m: Map<number, T>, k: number, f: () => T): T => { let v = m.get(k); if (v === undefined) { if (m.size > 4000) m.clear(); v = f(); m.set(k, v); } return v; };
const ij = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
export const zStreet = (j: number) => memo(zs, j, () => j * ROW + (hash(j, 0, 1, SEED) - 0.5) * 9);
export const zWidth = (j: number) => 9.4 + hash(j, 0, 2, SEED) * 2.6;
export const xStreet = (i: number, j: number) => memo(xs, ij(i, j), () => i * COL + (hash(i, j, 3, SEED) - 0.5) * 24);
export const xWidth = (i: number, j: number) => 8.6 + hash(i, j, 4, SEED) * 2.6;
export const rowOf = (z: number) => { let j = Math.floor(z / ROW); while (zStreet(j) > z) j--; while (zStreet(j + 1) <= z) j++; return j; };
export const colOf = (x: number, j: number) => { let i = Math.floor(x / COL); while (xStreet(i, j) > x) i--; while (xStreet(i + 1, j) <= x) i++; return i; };
/** Building footprint of block (i,j); pavements run around it. */
export function blockRect(i: number, j: number): Rect {
  return memo(rects, ij(i, j), () => ({ x0: xStreet(i, j) + xWidth(i, j) / 2, x1: xStreet(i + 1, j) - xWidth(i + 1, j) / 2, z0: zStreet(j) + zWidth(j) / 2, z1: zStreet(j + 1) - zWidth(j + 1) / 2 }));
}
/** What stands on a block. */
export const plan = (i: number, j: number): Plan => memo(plans, ij(i, j), () => planBlock(i, j, blockRect(i, j), SEED));
/** Everything on the blocks that could touch a circle of radius r. */
export function rectsNear(x: number, z: number, r = 4): Rect[] {
  const out: Rect[] = [];
  for (let j = rowOf(z - r - SW); j <= rowOf(z + r + SW); j++) for (let i = colOf(x - r - SW, j); i <= colOf(x + r + SW, j); i++) {
    const q = blockRect(i, j); if (x < q.x0 - r || x > q.x1 + r || z < q.z0 - r || z > q.z1 + r) continue; const p = plan(i, j); for (const l of [p.solid, p.low]) for (const b of l) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) out.push(b);
  }
  return out;
}
export function groundY(x: number, z: number): number {
  const j = rowOf(z), b = blockRect(colOf(x, j), j);
  return x > b.x0 - SW && x < b.x1 + SW && z > b.z0 - SW && z < b.z1 + SW ? CURB : 0;
}
/** Pushes a circle out of the buildings. Returns true when it touched one. */
export function collide(p: { x: number; z: number }, r: number, n?: { x: number; z: number }): boolean {
  let hit = false;
  for (const b of rectsNear(p.x, p.z, r)) {
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1); let dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d < 1e-4) { // centre is inside: leave through the nearest wall
      const e = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z], k = e.indexOf(Math.min(...e)); dx = k === 0 ? -1 : k === 1 ? 1 : 0; dz = k === 2 ? -1 : k === 3 ? 1 : 0;
      if (dx) p.x = dx < 0 ? b.x0 - r : b.x1 + r; else p.z = dz < 0 ? b.z0 - r : b.z1 + r; d = 1;
    } else { dx /= d; dz /= d; p.x = cx + dx * r; p.z = cz + dz * r; }
    if (n) { n.x = dx; n.z = dz; } hit = true;
  }
  return hit;
}
/** First building that a walker of radius r would bump into on the straight way to a point. */
export function blockOnWay(x: number, z: number, tx: number, tz: number, r: number): Rect | null {
  const dx = tx - x, dz = tz - z, j0 = rowOf(Math.min(z, tz) - r - SW), j1 = rowOf(Math.max(z, tz) + r + SW); let best = 1, out: Rect | null = null;
  for (let j = j0; j <= j1; j++) { const i1 = colOf(Math.max(x, tx) + r + SW, j); for (let i = colOf(Math.min(x, tx) - r - SW, j); i <= i1; i++) { const q = blockRect(i, j); if (enter(x, dx, q.x0 - r, q.x1 + r, z, dz, q.z0 - r, q.z1 + r) >= best) continue; const p = plan(i, j); for (const l of [p.solid, p.low]) for (const b of l) { const t = enter(x, dx, b.x0 - r, b.x1 + r, z, dz, b.z0 - r, b.z1 + r); if (t < best) { best = t; out = b; } } } }
  return out;
}
/** Parameter 0..1 at which a segment enters a box, or 2 when it misses. */
function enter(x: number, dx: number, x0: number, x1: number, z: number, dz: number, z0: number, z1: number): number {
  let a = 0, b = 1; if (Math.abs(dx) < 1e-6) { if (x <= x0 || x >= x1) return 2; } else { const u = (x0 - x) / dx, v = (x1 - x) / dx; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); }
  if (Math.abs(dz) < 1e-6) { if (z <= z0 || z >= z1) return 2; } else { const u = (z0 - z) / dz, v = (z1 - z) / dz; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); }
  return a < b ? a : 2;
}
const cor = { x: 0, z: 0 };
/** Next point to walk to: the target itself, or the corner of the block that stands in the way. */
export function wayTo(x: number, z: number, tx: number, tz: number): { x: number; z: number; free: boolean } {
  const b = blockOnWay(x, z, tx, tz, 0.3); if (!b) return { x: tx, z: tz, free: true };
  let best = 1e9; cor.x = tx; cor.z = tz; const o = 0.85;
  for (let k = 0; k < 4; k++) { const cx = k & 1 ? b.x1 + o : b.x0 - o, cz = k & 2 ? b.z1 + o : b.z0 - o, d = Math.hypot(cx - x, cz - z); if (d < 0.35 || enter(x, cx - x, b.x0 - 0.3, b.x1 + 0.3, z, cz - z, b.z0 - 0.3, b.z1 + 0.3) <= 1) continue; const c = d + Math.hypot(tx - cx, tz - cz); if (c < best) { best = c; cor.x = cx; cor.z = cz; } }
  return { x: cor.x, z: cor.z, free: false };
}
/** Distance along a ray (unit direction) to the first building, up to max. */
export function rayWall(x: number, z: number, dx: number, dz: number, max: number): number {
  const tx = x + dx * max, tz = z + dz * max, j1 = rowOf(Math.max(z, tz) + SW), lo = Math.min(x, tx) - SW, hi = Math.max(x, tx) + SW; let best = 1;
  for (let j = rowOf(Math.min(z, tz) - SW); j <= j1; j++) { const i1 = colOf(hi, j); for (let i = colOf(lo, j); i <= i1; i++) { const q = blockRect(i, j); if (enter(x, tx - x, q.x0, q.x1, z, tz - z, q.z0, q.z1) >= best) continue; for (const b of plan(i, j).solid) { const t = enter(x, tx - x, b.x0, b.x1, z, tz - z, b.z0, b.z1); if (t < best) best = t; } } }
  return best * max;
}

export interface CityMaterials { wall: THREE.Material; near: THREE.Material; detail: THREE.Material; glass: THREE.Material; sign: THREE.Material; paving: THREE.Material; paint: THREE.Material; shadow: THREE.Material; marks: THREE.Material }
const BRICK: Col[] = [[0.56, 0.27, 0.2], [0.48, 0.3, 0.22], [0.62, 0.42, 0.3], [0.38, 0.24, 0.2], [0.6, 0.52, 0.42]];
const PLASTER: Col[] = [[0.72, 0.62, 0.45], [0.52, 0.58, 0.55], [0.7, 0.68, 0.62], [0.62, 0.46, 0.38], [0.46, 0.5, 0.58], [0.66, 0.56, 0.52]];
const CONC: Col[] = [[0.55, 0.55, 0.53], [0.46, 0.47, 0.48], [0.6, 0.57, 0.52]];
function windowAt(g: G, wall: Geo, f: Frame, u0: number, u1: number, y0: number, y1: number, tint: (y: number) => Col, trim: Col, r: Rng, arch: number, lit: number) {
  const D = 0.2, a = tint(y0), b = tint(y1), ra = mul(a, 0.7), k = 1 / 2.4;
  // reveals
  wall.quad(f.P(u0, y0, 0), f.P(u0, y0, -D), f.P(u0, y1, -D), f.P(u0, y1, 0), f.N(1, 0, 0), [0, y0 * k, D * k, y1 * k], ra); wall.quad(f.P(u1, y0, -D), f.P(u1, y0, 0), f.P(u1, y1, 0), f.P(u1, y1, -D), f.N(-1, 0, 0), [0, y0 * k, D * k, y1 * k], ra);
  wall.quad(f.P(u0, y1, -D), f.P(u1, y1, -D), f.P(u1, y1, 0), f.P(u0, y1, 0), [0, -1, 0], [u0 * k, 0, u1 * k, D * k], mul(b, 0.5));
  const seed = r(); f.face(g.glass, u0, u1, y0, y1, -D, [seed, lit, 0], [0, 0, 1, 1]);
  const w = 0.055, n0 = -D, n1 = -D + 0.06; f.box(g.fine, u0, u0 + w, y0, y1, n0, n1, trim, false); f.box(g.fine, u1 - w, u1, y0, y1, n0, n1, trim, false); f.box(g.fine, u0, u1, y1 - w, y1, n0, n1, trim); f.box(g.fine, u0, u1, y0, y0 + w, n0, n1, trim, false);
  const m = (u0 + u1) / 2; f.box(g.fine, m - 0.028, m + 0.028, y0, y1, n0, n1, trim, false); if (arch > 0.35) { const h = lerp(y0, y1, 0.68); f.box(g.fine, u0, u1, h - 0.025, h + 0.025, n0, n1, trim); }
  f.box(g.detail, u0 - 0.09, u1 + 0.09, y0 - 0.09, y0, 0, 0.13, mul(trim, 0.8)); // sill
}
const pane = (r: Rng): number => (r() < 0.26 ? 0.45 + r() * 0.55 : 0);

function ac(g: G, f: Frame, u: number, y: number, em: Emitter[], seed: number) {
  const c: Col = [0.62, 0.62, 0.58]; f.box(g.detail, u - 0.42, u + 0.42, y, y + 0.58, 0.1, 0.42, c); f.disc(g.detail, u - 0.1, y + 0.29, 0.425, 0.24, [0.05, 0.05, 0.055]);
  for (let k = 1; k < 4; k++) { const r = k * 0.07; for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, b = ((i + 1) / 8) * 6.283; f.pipe(g.metal, [u - 0.1 + Math.cos(a) * r, y + 0.29 + Math.sin(a) * r, 0.44], [u - 0.1 + Math.cos(b) * r, y + 0.29 + Math.sin(b) * r, 0.44], 0.008, [0.3, 0.3, 0.3], 3); } }
  for (let i = 0; i < 5; i++) f.box(g.fine, u + 0.2, u + 0.38, y + 0.1 + i * 0.08, y + 0.13 + i * 0.08, 0.42, 0.435, mul(c, 0.6), false);
  f.box(g.metal, u - 0.34, u - 0.3, y - 0.18, y, 0, 0.4, [0.2, 0.2, 0.2]); f.box(g.metal, u + 0.3, u + 0.34, y - 0.18, y, 0, 0.4, [0.2, 0.2, 0.2]); f.pipe(g.detail, [u + 0.4, y + 0.1, 0.05], [u + 0.4, y - 1.6, 0.05], 0.018, [0.7, 0.7, 0.66], 4);
  const p = f.P(u - 0.1, y + 0.3, 0.6); em.push({ x: p[0], y: p[1], z: p[2], nx: f.nx, nz: f.nz, kind: "ac", seed });
}
function vent(g: G, f: Frame, u: number, y: number, top: number, em: Emitter[], seed: number) {
  const c: Col = [0.36, 0.36, 0.35]; // kitchen extractor: duct up the wall plus a grille that breathes steam
  f.box(g.metal, u - 0.24, u + 0.24, y, y + 0.46, 0, 0.34, c); for (let i = 0; i < 6; i++) f.box(g.metal, u - 0.2, u + 0.2, y + 0.05 + i * 0.065, y + 0.075 + i * 0.065, 0.34, 0.37, mul(c, 0.5), false);
  f.box(g.metal, u - 0.15, u + 0.15, y + 0.46, top - 0.3, 0.03, 0.3, c); for (let h = y + 1.2; h < top - 0.5; h += 1.4) f.box(g.metal, u - 0.17, u + 0.17, h, h + 0.05, 0, 0.32, mul(c, 1.25), false);
  const p = f.P(u, y + 0.2, 0.5); em.push({ x: p[0], y: p[1], z: p[2], nx: f.nx, nz: f.nz, kind: "vent", seed });
}
function balcony(g: G, f: Frame, u0: number, u1: number, y: number, r: Rng) {
  const c: Col = [0.4, 0.4, 0.38], m: Col = [0.09, 0.1, 0.1], d = 0.85; f.box(g.detail, u0, u1, y - 0.14, y, 0, d, c);
  f.box(g.metal, u0, u1, y + 0.95, y + 1.0, d - 0.05, d, m); f.box(g.metal, u0, u0 + 0.04, y + 0.95, y + 1.0, 0, d, m); f.box(g.metal, u1 - 0.04, u1, y + 0.95, y + 1.0, 0, d, m);
  for (let u = u0 + 0.02; u < u1; u += 0.16) f.box(g.metal, u, u + 0.018, y, y + 0.95, d - 0.035, d - 0.017, m, false);
  for (let n = 0.1; n < d; n += 0.18) { f.box(g.metal, u0, u0 + 0.018, y, y + 0.95, n, n + 0.018, m, false); f.box(g.metal, u1 - 0.018, u1, y, y + 0.95, n, n + 0.018, m, false); }
  if (r() < 0.45) { let u = u0 + 0.2; while (u < u1 - 0.4) { const w = 0.3 + r() * 0.35, h = 0.4 + r() * 0.5; f.box(g.detail, u, u + w, y + 0.98 - h, y + 1.02, d, d + 0.02, mul(pick(r, [[0.8, 0.8, 0.78], [0.5, 0.15, 0.12], [0.2, 0.3, 0.45], [0.7, 0.6, 0.4]] as Col[]), 0.8)); u += w + 0.08; } }
}
function shutter(g: G, f: Frame, u0: number, u1: number, h: number, r: Rng) {
  const c: Col = pick(r, [[0.26, 0.3, 0.32], [0.34, 0.2, 0.14], [0.2, 0.27, 0.22]] as Col[]), n = Math.floor(h / 0.13);
  for (let i = 0; i < n; i++) f.box(g.metal, u0, u1, i * 0.13, i * 0.13 + 0.1, -0.2, -0.13, c, false);
  f.face(g.detail, u0, u1, 0, h, -0.2, mul(c, 0.4)); f.box(g.metal, u0 - 0.08, u0, 0, h, -0.2, 0.03, mul(c, 0.7), false); f.box(g.metal, u1, u1 + 0.08, 0, h, -0.2, 0.03, mul(c, 0.7), false); f.box(g.metal, u0 - 0.08, u1 + 0.08, h, h + 0.3, -0.2, 0.08, mul(c, 0.8));
}

function facade(g: G, f: Frame, w: number, floors: number, style: { wall: Geo; tint: Col; trim: Col; bay: number; ww: number; wh: number; kind: number; ornate: number; seed: number }, r: Rng, em: Emitter[]): number {
  const GF = 3.9, FH = 3.05, H = GF + floors * FH, { wall, tint, trim } = style;
  // soft contact darkening near the street and under the cornice
  const shade = (y: number): Col => mul(tint, lerp(0.5, 1, clamp(y / 3.5, 0, 1)) * lerp(1, 0.72, clamp((y - H + 1.2) / 1.2, 0, 1)));
  const strip = (u0: number, u1: number, y0: number, y1: number) => f.face(wall, u0, u1, y0, y1, 0, shade(y0), undefined, shade(y1));
  // ground floor
  const t = r();
  if (t < 0.46 && w > 5.5) { shop(g, f, w, GF, r); if (r() < 0.22) markOn(g.marks, f, w * (0.3 + r() * 0.4), 0.7, 1.5, r() < 0.5 ? 14 : 9, -0.13, 0.8); }
  else if (t < 0.62 && w > 5) { const u0 = w / 2 - 1.5, u1 = w / 2 + 1.5; strip(0, u0, 0, GF); strip(u1, w, 0, GF); strip(u0, u1, 2.9, GF); shutter(g, f, u0, u1, 2.6, r); if (r() < 0.75) markOn(g.marks, f, w / 2, 0.25, 2.2, r() < 0.6 ? 10 : r() < 0.6 ? 11 : 9, -0.112, 0.8); if (u0 > 1.4) vent(g, f, u0 - 0.75, 1.9, H, em, r()); }
  else {
    const n = Math.max(1, Math.floor(w / style.bay)), bw = w / n, d = Math.floor(r() * n);
    for (let i = 0; i < n; i++) {
      const a = i * bw, m = a + bw / 2;
      if (i === d) {
        const u0 = m - 0.55, u1 = m + 0.55; strip(a, u0, 0, GF); strip(u1, a + bw, 0, GF); strip(u0, u1, 2.45, GF); const dc: Col = pick(r, [[0.2, 0.1, 0.06], [0.08, 0.14, 0.13], [0.16, 0.16, 0.18]] as Col[]);
        f.face(g.detail, u0, u1, 0, 2.45, -0.28, dc); wall.quad(f.P(u0, 0, 0), f.P(u0, 0, -0.28), f.P(u0, 2.45, -0.28), f.P(u0, 2.45, 0), f.N(1, 0, 0), [0, 0, 0.1, 1], mul(tint, 0.4)); wall.quad(f.P(u1, 0, -0.28), f.P(u1, 0, 0), f.P(u1, 2.45, 0), f.P(u1, 2.45, -0.28), f.N(-1, 0, 0), [0, 0, 0.1, 1], mul(tint, 0.4));
        for (const [x0, y0] of [[0.1, 0.2], [0.1, 1.2]] as const) f.box(g.detail, u0 + x0, u1 - x0, y0, y0 + 0.8, -0.28, -0.25, mul(dc, 1.3), false);
        f.box(g.detail, u0 - 0.15, u1 + 0.15, 0, 0.14, -0.28, 0.35, [0.35, 0.35, 0.34]); f.box(g.detail, u0 - 0.25, u1 + 0.25, 2.55, 2.67, 0, 0.7, [0.3, 0.3, 0.3]);
        f.box(g.glass, m - 0.12, m + 0.12, 2.42, 2.52, 0.1, 0.2, [0.3, r() < 0.7 ? 1 : 0, 0]);
      } else {
        const u0 = m - style.ww / 2, u1 = m + style.ww / 2; strip(a, u0, 0, GF); strip(u1, a + bw, 0, GF); strip(u0, u1, 0, 1.15); strip(u0, u1, 2.85, GF); windowAt(g, wall, f, u0, u1, 1.15, 2.85, shade, trim, r, 1, pane(r));
        { const free = u0 - a; if (free > 0.5 && r() < 0.34) markOn(g.marks, f, a + free / 2, 1.05, Math.min(1, free * 1.4), r() < 0.55 ? 12 : 13); if (r() < 0.12) markOn(g.marks, f, a + free / 2, 0.35, 1.6, r() < 0.5 ? 8 : 9); }
        for (let u = u0 + 0.12; u < u1; u += 0.15) f.box(g.metal, u, u + 0.018, 1.12, 2.88, 0.03, 0.05, [0.08, 0.08, 0.08], false); f.box(g.metal, u0 - 0.03, u1 + 0.03, 2.0, 2.03, 0.025, 0.055, [0.08, 0.08, 0.08]);
      }
    }
    if (r() < 0.4 && n > 1) vent(g, f, ((d + 1) % n) * bw + 0.02 + 0.3, 2.95, H, em, r());
  }
  // upper floors
  const n = Math.max(1, Math.floor(w / style.bay)), bw = w / n, bal = r() < 0.55 ? Math.floor(r() * n) : -1;
  for (let k = 0; k < floors; k++) {
    const y = GF + k * FH, y0 = y + 0.85, y1 = Math.min(y0 + style.wh, y + FH - 0.35);
    strip(0, w, y, y0); strip(0, w, y1, y + FH);
    for (let i = 0; i < n; i++) {
      const a = i * bw, m = a + bw / 2, u0 = m - style.ww / 2, u1 = m + style.ww / 2; strip(a, u0, y0, y1); strip(u1, a + bw, y0, y1); windowAt(g, wall, f, u0, u1, y0, y1, shade, trim, r, style.ornate, pane(r));
      if (style.ornate > 0.6) f.box(g.detail, u0 - 0.14, u1 + 0.14, y1 + 0.03, y1 + 0.2, 0, 0.12, mul(trim, 0.85));
      if (i === bal) balcony(g, f, u0 - 0.35, u1 + 0.35, y + 0.55, r); else if (r() < 0.17) ac(g, f, Math.min(u1 + 0.1, w - 0.6), y0 - 0.85 + 0.05, em, r());
    }
    if (style.ornate > 0.3) f.box(g.detail, 0, w, y - 0.09, y + 0.09, 0, 0.09, mul(trim, 0.7));
  }
  f.box(g.detail, 0, w, H - 0.32, H - 0.1, 0, 0.26, mul(trim, 0.75)); f.box(g.detail, 0, w, H - 0.1, H + 0.06, 0, 0.42, mul(trim, 0.85)); if (style.ornate > 0.5) for (let u = 0.2; u < w - 0.2; u += 0.5) f.box(g.detail, u, u + 0.16, H - 0.55, H - 0.32, 0, 0.22, mul(trim, 0.7));
  strip(0, w, H, H + 0.7);
  const pu = r() < 0.5 ? 0.14 : w - 0.14; f.pipe(g.metal, [pu, 0.25, 0.1], [pu, H - 0.3, 0.1], 0.055, [0.13, 0.135, 0.13]); for (let h = 2; h < H; h += 3) f.box(g.metal, pu - 0.08, pu + 0.08, h, h + 0.05, 0, 0.17, [0.2, 0.2, 0.2], false);
  if (r() < 0.3) { // projecting sign
    const s = Math.floor(r() * SIGNS.length), uu = (s % 2) / 2, v = 1 - (Math.floor(s / 2) + 1) / 8, y = 4.3, n0 = 0.2, n1 = 1.45, h = 0.32, e = 0.5 + r() * 0.5, un = w * (0.3 + r() * 0.4), P = (a: number, b: number, c: number) => f.P(a, b, c);
    f.box(g.detail, un - 0.05, un + 0.05, y - 0.02, y + h + 0.02, n0 - 0.02, n1 + 0.02, [0.05, 0.05, 0.05]); g.sign.quad(P(un + 0.055, y, n1), P(un + 0.055, y, n0), P(un + 0.055, y + h, n0), P(un + 0.055, y + h, n1), f.N(1, 0, 0), [uu, v, uu + 0.5, v + 0.125], [e, e, e]); g.sign.quad(P(un - 0.055, y, n0), P(un - 0.055, y, n1), P(un - 0.055, y + h, n1), P(un - 0.055, y + h, n0), f.N(-1, 0, 0), [uu, v, uu + 0.5, v + 0.125], [e, e, e]);
  }
  return H;
}

const UPF = new Frame(0, 0, 1, 0, 0, 1);
const flat = (g: Geo, x0: number, x1: number, z0: number, z1: number, y: number, c: Col, uv: [number, number, number, number] = [x0 / 3, z1 / 3, x1 / 3, z0 / 3]) => g.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], uv, c);

/** Bodies under sheets on the pavement, with police tape round them. */
function crime(g: G, spawns: Spawn[], x: number, z: number, n: number, r: Rng) {
  const w = 1 + n, f = new Frame(x, z, 1, 0, 0, 1), Y = CURB; for (let k = 0; k < n; k++) { spawns.push({ x: x + 0.9 + k, z: z + 1.05, type: "shroud", yaw: (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.2, seed: r() }); markAt(g.marks, x + 0.9 + k, z + 1, Y + 0.018, 1.2 + r() * 0.5, r() * 6.28, r() < 0.5 ? 0 : 1); }
  for (const u of [0, w]) for (const d of [0.12, 1.75]) { f.pipe(g.metal, [u, Y, d], [u, Y + 0.95, d], 0.018, [0.25, 0.25, 0.26], 4); f.pipe(g.detail, [u, Y, d], [u, Y + 0.04, d], 0.12, [0.06, 0.06, 0.06], 6); }
  for (const [u0, d0, u1, d1] of [[0, 0.12, w, 0.12], [0, 1.75, w, 1.75], [0, 0.12, 0, 1.75], [w, 0.12, w, 1.75]] as const) { const m = Math.max(4, Math.round(Math.hypot(u1 - u0, d1 - d0) / 0.17)); for (let k = 0; k < m; k++) { const p = (t: number, h: number): V3 => f.P(lerp(u0, u1, t), Y + 0.88 - Math.sin(Math.PI * t) * 0.1 + h, lerp(d0, d1, t)), a = k / m, c = (k + 1) / m, q: Col = k % 2 ? [0.62, 0.46, 0.03] : [0.02, 0.02, 0.02], N: V3 = u0 === u1 ? [1, 0, 0] : [0, 0, 1]; g.detail.quad(p(a, -0.07), p(c, -0.07), p(c, 0), p(a, 0), N, [0, 0, 1, 1], q); g.detail.quad(p(c, -0.07), p(a, -0.07), p(a, 0), p(c, 0), [-N[0], 0, -N[2]], [0, 0, 1, 1], q); } }
}

/** Generator: yields between small pieces so that a block is built over several frames. */
export function* buildChunk(i: number, j: number, mats: CityMaterials): Generator<void, Chunk> {
  const r = rng(Math.floor(hash(i, j, 7, SEED) * 4294967295)), b = blockRect(i, j), em: Emitter[] = [], lamps: Lamp[] = [], spawns: Spawn[] = [], cars: Spawn[] = [];
  const g = {} as G; for (const k of ["detail", "glass", "sign", "paving", "paint", "shadow", "marks"] as const) g[k] = new Geo(); g.glow = new Geo(0, g.sign); g.brick = new Geo(0); g.plaster = new Geo(1, g.brick); g.concrete = new Geo(2, g.brick); g.metal = new Geo(0); g.fine = new Geo(255, g.metal);
  const layers = { wall: g.brick, near: g.metal, detail: g.detail, glass: g.glass, sign: g.sign, paving: g.paving, paint: g.paint, shadow: g.shadow, marks: g.marks };
  const P = plan(i, j), open = P.kind !== "built" && P.kind !== "split";
  // --- lots
  const lots: Rect[] = [], split = (q: Rect) => {
    const w = q.x1 - q.x0, d = q.z1 - q.z0, m = Math.max(w, d);
    if (m > 17 || (m > 12.5 && r() < 0.55)) { const k = 0.4 + r() * 0.2; if (w > d) { const x = lerp(q.x0, q.x1, k); split({ ...q, x1: x }); split({ ...q, x0: x }); } else { const z = lerp(q.z0, q.z1, k); split({ ...q, z1: z }); split({ ...q, z0: z }); } } else lots.push(q);
  };
  if (!open) for (const q of P.solid) split(q); else yield* buildLot({ g, b, r, em, lamps, spawns, cars, key: `${i},${j}` }, P);
  if (P.kind === "split") flat(g.paving, P.solid[0]!.x1, P.solid[1]!.x0, b.z0, b.z1, CURB + 0.003, [0.4, 0.4, 0.4]);
  for (const q of lots) {
    const kind = r() < 0.42 ? 0 : r() < 0.7 ? 1 : 2, wall = [g.brick, g.plaster, g.concrete][kind]!, tint = mul(pick(r, [BRICK, PLASTER, CONC][kind]!), 0.75 + r() * 0.35), floors = 2 + Math.floor(r() * r() * 5.5 + r() * 1.4);
    const style = { wall, tint, kind, trim: pick(r, [[0.62, 0.6, 0.55], [0.3, 0.28, 0.25], [0.45, 0.34, 0.24], [0.5, 0.52, 0.52]] as Col[]), bay: 2.5 + r() * 0.9, ww: 1.15 + r() * 0.5, wh: 1.55 + r() * 0.35, ornate: r(), seed: r() };
    const H = 3.9 + floors * 3.05, e = 0.01;
    let s = -1; for (const [f, w] of sides(q)) { s++;
      const street = [Math.abs(q.z1 - b.z1) < e, Math.abs(q.z0 - b.z0) < e, P.solid.some((k) => Math.abs(q.x1 - k.x1) < e), P.solid.some((k) => Math.abs(q.x0 - k.x0) < e)][s];
      if (street) facade(g, f, w, floors, style, r, em); else { f.face(wall, 0, w, 0, H + 0.7, 0, mul(tint, 0.6)); f.face(g.shadow, 0, w, 0, H, -0.05, [0, 0, 0]); }
      if (street) f.face(g.shadow, 0, w, 0, H + 0.6, -0.4, [0, 0, 0]);
      f.box(g.detail, 0, w, H + 0.7, H + 0.8, -0.3, 0.06, mul(style.trim, 0.6)); // parapet cap
      if (street) yield;
    }
    flat(g.detail, q.x0, q.x1, q.z0, q.z1, H + 0.1, [0.16, 0.15, 0.15]); flat(g.shadow, q.x0, q.x1, q.z0, q.z1, H + 0.1, [0, 0, 0]);
    // roof clutter seen against the sky
    for (let k = 0; k < 3; k++) { const x = lerp(q.x0 + 1, q.x1 - 1.6, r()), z = lerp(q.z0 + 1.6, q.z1 - 1, r()), f = new Frame(x, z, 1, 0, 0, 1), h = 0.8 + r() * 1.8; f.box(r() < 0.5 ? g.brick : g.metal, 0, 0.8 + r() * 0.6, H, H + 0.7 + h, -0.7, 0, [0.4, 0.3, 0.27], false); if (r() < 0.5) f.pipe(g.metal, [0.3, H + 0.7 + h, -0.35], [0.3, H + 1.5 + h, -0.35], 0.12, [0.25, 0.25, 0.25]); }
    if (r() < 0.55) { const x = lerp(q.x0 + 1, q.x1 - 1, r()), z = lerp(q.z0 + 1, q.z1 - 1, r()); UPF.pipe(g.metal, [x, H, z], [x, H + 4, z], 0.03, [0.2, 0.2, 0.2], 4); for (let k = 0; k < 4; k++) UPF.pipe(g.metal, [x - 0.6 + k * 0.08, H + 2.6 + k * 0.4, z], [x + 0.6 - k * 0.08, H + 2.6 + k * 0.4, z], 0.018, [0.2, 0.2, 0.2], 3); }
  }
  yield;
  // --- pavement ring and kerb
  const o: Rect = { x0: b.x0 - SW, x1: b.x1 + SW, z0: b.z0 - SW, z1: b.z1 + SW }, pc: Col = [0.78, 0.77, 0.74];
  flat(g.paving, o.x0, o.x1, o.z0, b.z0, CURB, pc); flat(g.paving, o.x0, o.x1, b.z1, o.z1, CURB, pc); flat(g.paving, o.x0, b.x0, b.z0, b.z1, CURB, pc); flat(g.paving, b.x1, o.x1, b.z0, b.z1, CURB, pc);
  for (const [f, w] of sides(o)) { f.face(g.paving, 0, w, 0, CURB, 0, [0.62, 0.62, 0.6]); f.box(g.paving, 0, w, CURB, CURB + 0.012, -0.16, 0, [0.95, 0.94, 0.9], false); }
  // --- streets owned by this block: the one below (z) and the one to the left (x)
  const zc = zStreet(j), zw = zWidth(j), xc = xStreet(i, j), xw = xWidth(i, j), x1 = xStreet(i + 1, j), z1 = zStreet(j + 1);
  const alongX = (t: number) => lerp(o.x0, o.x1, t), alongZ = (t: number) => lerp(o.z0, o.z1, t), hz = zw / 2 - SW, hx = xw / 2 - SW;
  const worn: Col = [0.62, 0.61, 0.56];
  for (let x = o.x0; x < o.x1 - 1.5; x += 4.2) if (r() < 0.86) flat(g.paint, x, x + 1.9, zc - 0.06, zc + 0.06, 0.006, worn, [x, 0, x + 1.9, 0.12]);
  for (let z = o.z0; z < o.z1 - 1.5; z += 4.2) if (r() < 0.86) flat(g.paint, xc - 0.06, xc + 0.06, z, z + 1.9, 0.006, worn, [z, 0, z + 1.9, 0.12]);
  if (r() < 0.75) for (let x = xc - hx + 0.2; x < xc + hx - 0.4; x += 0.85) flat(g.paint, x, x + 0.45, o.z0 + 1.2, o.z0 + 3.4, 0.006, worn, [x, 0, x + 0.45, 2.2]);
  const manhole = (x: number, z: number) => {
    const n = 14, c: Col = [0.1, 0.1, 0.105]; for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832, c1 = ((k + 1) / n) * 6.2832, P = (rad: number, w: number, y: number): V3 => [x + Math.cos(w) * rad, y, z - Math.sin(w) * rad]; for (const [r0, r1, y, m] of [[0, 0.1, 0.02, 1], [0.1, 0.2, 0.014, 0.5], [0.2, 0.27, 0.02, 1.1], [0.27, 0.31, 0.012, 0.15], [0.31, 0.4, 0.018, 0.9]] as const) g.metal.quad(P(r0, a, y), P(r1, a, y), P(r1, c1, y), P(r0, c1, y), [0, 1, 0], [0, 0, 1, 1], mul(c, m * (k % 2 ? 0.8 : 1.15))); }
    em.push({ x, y: 0.05, z, nx: 0, nz: 0, kind: "manhole", seed: r() });
  };
  manhole(alongX(0.15 + r() * 0.7), zc + (r() - 0.5) * hz); if (r() < 0.75) manhole(xc + (r() - 0.5) * hx, alongZ(0.2 + r() * 0.6));
  for (const t of [0.2, 0.75]) { const x = alongX(t), z = o.z0 - 0.22; for (let k = 0; k < 7; k++) flat(g.metal, x + k * 0.09, x + k * 0.09 + 0.05, z - 0.16, z + 0.16, 0.012, [0.16, 0.16, 0.17]); flat(g.metal, x - 0.04, x + 0.66, z - 0.19, z + 0.19, 0.005, [0.02, 0.02, 0.02]); }
  // lamps alternate along the kerb
  const Lx = o.x1 - o.x0, Lz = o.z1 - o.z0, nx = Math.max(1, Math.round(Lx / 21)), nz = Math.max(1, Math.round(Lz / 21));
  for (let k = 0; k < nx; k++) { const up = (k + i) % 2 === 0; lamps.push({ x: alongX((k + 0.5) / nx), z: up ? o.z0 + 0.3 : zc - hz - 0.3, dx: 0, dz: up ? -1 : 1, seed: r(), key: `${i},${j},x${k}` }); }
  for (let k = 0; k < nz; k++) { const up = (k + j) % 2 === 0; lamps.push({ x: up ? o.x0 + 0.3 : xc - hx - 0.3, z: alongZ((k + 0.5) / nz), dx: up ? -1 : 1, dz: 0, seed: r(), key: `${i},${j},z${k}` }); }
  // cables across the street
  for (let k = 0; k < 3; k++) { const x = alongX(r()), y = 6.5 + r() * 3.5, x2 = x + (r() - 0.5) * 5, z0 = zc - zw / 2, dz = zw; for (let s = 0; s < 6; s++) { const p = (t: number): V3 => [lerp(x, x2, t), y - Math.sin(t * Math.PI) * 0.5, z0 + dz * t]; UPF.pipe(g.metal, p(s / 6), p((s + 1) / 6), 0.014, [0.03, 0.03, 0.03], 3); } }
  yield;
  // --- loose things
  const at = (type: string, along: boolean, t: number, off: number, yaw = r() * 6.28) => spawns.push(along ? { x: alongX(t), z: off > 0 ? o.z0 + off : zc - hz + off, type, yaw, seed: r() } : { x: off > 0 ? o.x0 + off : xc - hx + off, z: alongZ(t), type, yaw, seed: r() });
  for (const along of [true, false]) {
    const heaps = 2 + Math.floor(r() * 3);
    for (let h = 0; h < heaps; h++) {
      const t = 0.08 + r() * 0.84, s = r() < 0.6 ? 1 : -1, dt = 0.9 / (along ? Lx : Lz), y = along ? (s > 0 ? Math.PI : 0) : s > 0 ? -Math.PI / 2 : Math.PI / 2; const n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) at(r() < 0.7 ? "bin" : "can", along, t + k * dt, s * (0.5 + r() * 0.2), y + (r() - 0.5) * 0.5);
      for (let k = 0; k < 3; k++) if (r() < 0.75) at(pick(r, ["bag", "bag", "box", "box", "bottle"]), along, t + (r() - 0.3) * 4 * dt, s * (0.15 + r() * 1.2));
    }
    const road = (type: string, t: number, k: number) => spawns.push(along ? { x: alongX(t), z: zc + k * hz, type, yaw: r() * 6.28, seed: r() } : { x: xc + k * hx, z: alongZ(t), type, yaw: r() * 6.28, seed: r() });
    for (let k = 0; k < 5; k++) road(pick(r, ["bottle", "tin", "box", "tin", "bag"]), r(), r() * 1.8 - 0.9);
    if (r() < 0.4) { const t = r(), side = r() < 0.5 ? 1 : -1; for (let k = 0; k < 3; k++) road("cone", t + k * 0.04, side * (0.85 - k * 0.25)); }
  }
  // what the evening left behind: blood, footprints, bodies under sheets
  for (let k = 1 + Math.floor(r() * 3); k > 0; k--) { const long = r() < 0.4, cell = long ? (r() < 0.33 ? 6 : 4) : Math.floor(r() * 4); if (r() < 0.5) markAt(g.marks, alongX(r()), zc + (r() - 0.5) * hz * 1.5, 0.012, 1.3 + r() * 1.3, r() * 6.28, cell, long); else markAt(g.marks, xc + (r() - 0.5) * hx * 1.5, alongZ(r()), 0.012, 1.3 + r() * 1.3, r() * 6.28, cell, long); }
  if (r() < 0.6) markAt(g.marks, alongX(0.1 + r() * 0.8), o.z0 + 0.85, CURB + 0.016, 1.1 + r() * 0.5, r() * 6.28, r() < 0.6 ? 15 : Math.floor(r() * 4));
  if (r() < 0.2) crime(g, spawns, alongX(0.1 + r() * 0.6), o.z0 - 0.1, 1 + Math.floor(r() * 3), r);
  if (r() < 0.05) spawns.push({ x: alongX(0.2 + r() * 0.6), z: zc + (r() - 0.5) * hz * 1.2, type: "fix", yaw: r() * 6.28, seed: r() }); if (r() < 0.05) spawns.push({ x: xc + (r() - 0.5) * hx * 1.2, z: alongZ(0.2 + r() * 0.6), type: "fix", yaw: r() * 6.28, seed: r() });
  // abandoned cars half on the pavement
  if (r() < 0.62) cars.push({ x: alongX(0.2 + r() * 0.6), z: r() < 0.5 ? o.z0 - 0.35 : zc - hz + 0.35, type: "car", yaw: (r() < 0.5 ? 1 : -1) * Math.PI / 2 + (r() - 0.5) * 0.25, seed: r() });
  if (r() < 0.5) cars.push({ x: r() < 0.5 ? o.x0 - 0.35 : xc - hx + 0.35, z: alongZ(0.25 + r() * 0.5), type: "car", yaw: (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.25, seed: r() });
  void x1; void z1;
  const group = new THREE.Group(), geos: THREE.BufferGeometry[] = [];
  for (const k of Object.keys(layers) as (keyof CityMaterials)[]) {
    if (layers[k].empty) continue; yield; const geo = layers[k].build(), m = new THREE.Mesh(geo, mats[k]); geos.push(geo); m.matrixAutoUpdate = false; m.name = k;
    if (k === "shadow") { m.castShadow = true; shadowOnly(m); } else m.receiveShadow = k !== "sign"; if (k === "paint" || k === "marks") m.renderOrder = 1;
    group.add(m);
  }
  return { i, j, rect: b, group, emitters: em, lamps, spawns, cars, geos };
}

/** What the camera can see on the ground plane; everything past far is hidden by fog. */
export const VIEW = { x: 0, z: 0, fx: 0, fz: 1, t: 3, far: 70, lod: 16 };
export function seen(x: number, z: number, m = 4): boolean { const dx = x - VIEW.x, dz = z - VIEW.z, l = dx * VIEW.fx + dz * VIEW.fz; return l > -m && l < VIEW.far && Math.abs(dx * VIEW.fz - dz * VIEW.fx) < Math.max(0, l) * VIEW.t + m; }

/** On lighter levels the sky's shadow map holds buildings only and is redrawn once in a while; moving things get soft blobs instead. */
export const SUN = { dynamic: true };
type ShadowHook = (r: unknown, o: unknown, c: unknown, sc: THREE.Camera) => void;
const casts = (sc: THREE.Camera) => SUN.dynamic || !(sc as THREE.OrthographicCamera).isOrthographicCamera;
/** A visible moving mesh that also casts shadows. */
export function mover(m: THREE.Mesh) { m.onBeforeShadow = ((_r, _o, _c, sc) => { m.geometry.drawRange.count = casts(sc) ? Infinity : 0; }) as ShadowHook as never; m.onBeforeRender = () => { m.geometry.drawRange.count = Infinity; }; }
/** Draws a mesh into shadow maps only, never into the picture. */
export function shadowOnly(m: THREE.Mesh, moving = false) { m.onBeforeRender = () => { m.geometry.drawRange.count = 0; }; m.onBeforeShadow = ((_r, _o, _c, sc) => { m.geometry.drawRange.count = !moving || casts(sc) ? Infinity : 0; }) as ShadowHook as never; }

/** Keeps the blocks around a point alive. */
export class City {
  chunks = new Map<string, Chunk>(); version = 0; far = 70; private job: { k: string; g: Generator<void, Chunk> } | null = null; private wait = 0;
  constructor(private scene: THREE.Scene, private mats: CityMaterials) {}
  private next(x: number, z: number, vx: number, vz: number) {
    const reach = this.far + 16, j0 = rowOf(z), R = Math.ceil(reach / ROW); let best = 1e9, pick_: [number, number] | null = null;
    for (const [k, c] of this.chunks) if (dist(c.rect, x, z) > reach + 26) { this.scene.remove(c.group); c.geos.forEach((g) => g.dispose()); this.chunks.delete(k); this.version++; }
    for (let j = j0 - R; j <= j0 + R; j++) { const i0 = colOf(x, j); for (let i = i0 - R; i <= i0 + R; i++) { if (this.chunks.has(`${i},${j}`)) continue; const b = blockRect(i, j); if (dist(b, x, z) > reach) continue; const d = dist(b, x + vx, z + vz); if (d < best) { best = d; pick_ = [i, j]; } } }
    if (pick_) this.job = { k: `${pick_[0]},${pick_[1]}`, g: buildChunk(pick_[0], pick_[1], this.mats) };
  }
  /** Spends at most ms milliseconds on building. */
  update(x: number, z: number, ms: number, vx = 0, vz = 0) {
    if (!this.job) { if (ms < 1e3 && this.wait-- > 0) return; this.wait = 8; this.next(x, z, vx, vz); if (!this.job) return; }
    const t = performance.now(); do { const s = this.job.g.next(); if (s.done) { this.scene.add(s.value.group); this.chunks.set(this.job.k, s.value); this.version++; this.job = null; return; } } while (performance.now() - t < ms);
  }
  clear() { this.job = null; this.wait = 0; for (const c of this.chunks.values()) { this.scene.remove(c.group); c.geos.forEach((g) => g.dispose()); } this.chunks.clear(); this.version++; }
}
export const dist = (b: Rect, x: number, z: number) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
