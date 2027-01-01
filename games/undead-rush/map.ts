// Harlow City. The plan is drawn by hand: streets, river, park, landmarks. Everything that needs to know
// "what is at x,z" (ground height, walls, zombies, the paper map) asks this file.
import { clamp, hash, lerp, smooth } from "../first-night/util";

export type P = [number, number];
export interface Road { name: string; w: number; pts: P[]; loop?: boolean; alley?: boolean; line?: P[] }
export const HALF = 224, WALK = 3.4, CURB = 0.15;
/** Half-width w in metres, points in metres from the central square; x goes east, z goes south. */
export const ROADS: Road[] = [
  { name: "Harlow Belt", w: 7.5, loop: true, pts: [[-184, -150], [-146, -186], [-20, -192], [62, -190], [146, -178], [188, -130], [194, -20], [188, 96], [176, 158], [130, 188], [68, 192], [-60, 190], [-150, 184], [-188, 132], [-194, -10]] },
  { name: "Mercer Avenue", w: 7.5, pts: [[-20, -192], [-13, -130], [-14, -86], [-5, -40], [0, 0], [-3, 50], [-8, 95], [-14, 140], [-18, 191]] },
  { name: "Station Street", w: 6.5, pts: [[-194, -10], [-150, 2], [-98, 6], [-48, 1], [0, 0], [40, -4], [80, -10], [128, -8], [194, 8]] },
  { name: "Gallows Hill Road", w: 6, pts: [[-169, -168], [-130, -126], [-96, -84], [-52, -38], [0, 0]] },
  { name: "Orchard Street", w: 5.8, pts: [[-96, -84], [-54, -90], [-14, -86], [28, -92], [72, -96], [128, -92], [192, -84]] },
  { name: "Cannery Row", w: 6, pts: [[-190, 100], [-140, 94], [-92, 96], [-48, 92], [-8, 95], [36, 92], [78, 96], [128, 102], [187, 100]] },
  { name: "Vine Street", w: 5, pts: [[-96, -84], [-102, -40], [-98, 6], [-92, 50], [-92, 96], [-96, 140], [-90, 188]] },
  { name: "Foundry Street", w: 5.5, pts: [[62, -190], [66, -140], [72, -96], [79, -52], [80, -10], [76, 42], [78, 96], [72, 144], [68, 192]] },
  { name: "Dock Road", w: 5.5, pts: [[150, -177], [152, -130], [152, -88], [156, -40], [154, 0], [150, 50], [154, 101], [150, 176]] },
  { name: "Bell Lane", w: 3.6, alley: true, pts: [[35, -92], [38, -50], [40, -4], [36, 44], [36, 92]] },
  { name: "Cooper Lane", w: 3.6, alley: true, pts: [[-5, -45], [38, -50], [79, -52]] },
  { name: "Lantern Lane", w: 3.6, alley: true, pts: [[-3, 48], [36, 44], [76, 42]] },
  { name: "Butcher Row", w: 3.6, alley: true, pts: [[-98, 50], [-48, 46], [-3, 50]] },
  { name: "Weaver Row", w: 3.6, alley: true, pts: [[-48, 1], [-48, 46], [-48, 92]] },
  { name: "Mill Lane", w: 3.8, alley: true, pts: [[-194, -60], [-150, -56], [-101, -44]] },
  { name: "Quarry Lane", w: 3.8, alley: true, pts: [[-150, 2], [-146, 50], [-140, 94]] },
  { name: "North Cut", w: 3.6, alley: true, pts: [[-13, -140], [26, -142], [66, -140]] },
];
export const RIVER: P[] = [[118, -262], [112, -180], [110, -130], [118, -70], [122, -10], [112, 40], [110, 90], [120, 150], [116, 262]], RIVER_W = 13;
export const SQUARE = { x: 0, z: 0, r: 17.5 }, PARK = { x0: -84, z0: 106, x1: -26, z1: 180 }, POND = { x: -56, z: 146, rx: 17, rz: 12 };
/** Landmarks, set by hand: centre, half sizes, turn, floors. */
export interface Mark { id: string; x: number; z: number; hw: number; hd: number; yaw: number; floors: number; num: number; label: string }
export const MARKS: Mark[] = [
  { id: "police", x: 20.5, z: 26.5, hw: 9.5, hd: 8, yaw: Math.PI, floors: 3, num: 1, label: "Police" },
  { id: "odeon", x: 19, z: -23, hw: 9.5, hd: 8.5, yaw: 0, floors: 3, num: 2, label: "Odeon" },
  { id: "hospital", x: -73, z: -17, hw: 15, hd: 10, yaw: 0, floors: 5, num: 3, label: "Hospital" },
  { id: "hotel", x: 59, z: -30, hw: 9, hd: 9, yaw: 0, floors: 7, num: 4, label: "Hotel" },
  { id: "church", x: -24, z: 24, hw: 7, hd: 11, yaw: Math.PI / 2, floors: 3, num: 5, label: "Bell tower" },
  { id: "fuel", x: 171, z: -106, hw: 8, hd: 6, yaw: -Math.PI / 2, floors: 1, num: 6, label: "Fuel" },
  { id: "somna", x: 172, z: 54, hw: 11, hd: 16, yaw: -Math.PI / 2, floors: 4, num: 7, label: "Somna" },
  { id: "garage", x: -122, z: -22, hw: 9, hd: 8, yaw: 0, floors: 1, num: 8, label: "Garage" },
];
/** Single-floor buildings with open fronts: the car goes straight through them. */
export const THROUGH: { x: number; z: number; hw: number; hd: number; yaw: number; sign: number }[] = [
  { x: 57, z: 15, hw: 7, hd: 8.5, yaw: 0, sign: 5 }, { x: -71, z: 72, hw: 7, hd: 9, yaw: 0, sign: 11 }, { x: 15, z: 70, hw: 6.5, hd: 9, yaw: Math.PI / 2, sign: 13 }, { x: 56, z: 68, hw: 7, hd: 9, yaw: 0, sign: 8 }, { x: -46, z: -66, hw: 7, hd: 8, yaw: 0, sign: 3 }, { x: 14, z: -68, hw: 7, hd: 8, yaw: 0, sign: 14 }, { x: 174, z: -46, hw: 9, hd: 8, yaw: 0, sign: 19 },
];
/** Wooden jumps: where, which way they rise, how long, how high. */
export const RAMPS: { x: number; z: number; yaw: number; l: number; w: number; h: number }[] = [
  { x: -188.5, z: 46, yaw: 0, l: 7, w: 2.2, h: 1.7 }, { x: 191, z: 30, yaw: Math.PI, l: 7, w: 2.2, h: 1.7 }, { x: 10, z: 190, yaw: -Math.PI / 2, l: 8, w: 2.4, h: 1.9 }, { x: -62, z: -189.5, yaw: Math.PI / 2, l: 8, w: 2.4, h: 1.9 }, { x: -58, z: 119, yaw: 0.1, l: 7, w: 2.4, h: 1.8 }, { x: 152, z: 128, yaw: 0, l: 6, w: 2, h: 1.5 },
];

function spline(pts: P[], loop = false): P[] {
  const n = pts.length, o: P[] = [], g = (i: number) => (loop ? pts[(i + n) % n]! : pts[clamp(i, 0, n - 1)]!);
  for (let i = 0; i < (loop ? n : n - 1); i++) { const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), k = Math.max(3, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 5)); for (let q = 0; q < k; q++) { const t = q / k, f = (e: 0 | 1) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t); o.push([f(0), f(1)]); } }
  o.push(loop ? o[0]! : pts[n - 1]!); return o;
}
for (const r of ROADS) r.line = spline(r.pts, r.loop);
export const river = spline(RIVER);
/** The city wall: one closed line behind the outer side of the ring road. Nothing that drives gets past it. */
export const RING: P[] = (() => { const l = ROADS[0]!.line!.slice(0, -1), n = l.length, o = ROADS[0]!.w + WALK + 9; return l.map((p, i): P => { const a = l[(i + n - 1) % n]!, b = l[(i + 1) % n]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]); let nx = (b[1] - a[1]) / d, nz = -(b[0] - a[0]) / d; if (nx * p[0] + nz * p[1] < 0) { nx = -nx; nz = -nz; } return [p[0] + nx * o, p[1] + nz * o]; }); })();
export function inside(x: number, z: number): boolean { let c = false; for (let i = 0, j = RING.length - 1; i < RING.length; j = i++) { const a = RING[i]!, b = RING[j]!; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
function toLine(x: number, z: number, l: P[]): number { let b = 1e9; for (let i = 1; i < l.length; i++) { const p = l[i - 1]!, q = l[i]!, ex = q[0] - p[0], ez = q[1] - p[1], t = clamp(((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1), dx = x - p[0] - ex * t, dz = z - p[1] - ez * t, d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); }

// ---- fields sampled once a metre
export const RES = HALF * 2 + 1;
const sdf = new Float32Array(RES * RES), wet = new Float32Array(RES * RES), hill = new Float32Array(RES * RES), own = new Int8Array(RES * RES);
/** Distance to the nearest kerb: negative on the road. Corners of junctions are rounded. */
function fill() {
  sdf.fill(40); const second = new Float32Array(RES * RES).fill(40);
  const splat = (pts: P[], w: number, id: number) => {
    const tmp = new Map<number, number>();
    for (let i = 1; i < pts.length; i++) { const p = pts[i - 1]!, q = pts[i]!, m = w + 14, x0 = Math.max(0, Math.floor(Math.min(p[0], q[0]) - m + HALF)), x1 = Math.min(RES - 1, Math.ceil(Math.max(p[0], q[0]) + m + HALF)), z0 = Math.max(0, Math.floor(Math.min(p[1], q[1]) - m + HALF)), z1 = Math.min(RES - 1, Math.ceil(Math.max(p[1], q[1]) + m + HALF)), ex = q[0] - p[0], ez = q[1] - p[1], l = ex * ex + ez * ez || 1;
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const wx = x - HALF, wz = z - HALF, t = clamp(((wx - p[0]) * ex + (wz - p[1]) * ez) / l, 0, 1), d = Math.hypot(wx - p[0] - ex * t, wz - p[1] - ez * t) - w, k = z * RES + x; if (d < (tmp.get(k) ?? 1e9)) tmp.set(k, d); } }
    for (const [k, d] of tmp) { if (d < sdf[k]!) { second[k] = sdf[k]!; sdf[k] = d; own[k] = id; } else if (d < second[k]!) second[k] = d; }
  };
  ROADS.forEach((r, i) => splat(r.line!, r.w, i)); splat([[SQUARE.x, SQUARE.z], [SQUARE.x + 0.01, SQUARE.z]], SQUARE.r, 99);
  for (let i = 0; i < sdf.length; i++) { const a = sdf[i]!, b = second[i]!, k = 5, h = Math.max(k - Math.abs(a - b), 0) / k; sdf[i] = a - h * h * k * 0.25; }
  for (let z = 0; z < RES; z++) for (let x = 0; x < RES; x++) { const X = x - HALF, Z = z - HALF, i = z * RES + x; wet[i] = Math.abs(X - 116) < 40 ? toLine(X, Z, river) - RIVER_W : 30; const edge = smooth(150, 215, Math.hypot(X, Z)); const hump = smooth(15, 1, wet[i]! + 3) * smooth(12, 3, sdf[i]!) * 1.7; hill[i] = 2.6 * Math.sin(X / 68 + 1.1) * Math.cos(Z / 74 - 0.4) * (1 - 0.3 * edge) + 1.5 * Math.sin(Z / 51 + X / 120) + hump; }
}
fill();
function bil(f: Float32Array, x: number, z: number): number { const u = clamp(x + HALF, 0, RES - 1.001), v = clamp(z + HALF, 0, RES - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * RES + i; return (f[k]! * (1 - a) + f[k + 1]! * a) * (1 - b) + (f[k + RES]! * (1 - a) + f[k + RES + 1]! * a) * b; }
export const road = (x: number, z: number) => bil(sdf, x, z), water = (x: number, z: number) => bil(wet, x, z), base = (x: number, z: number) => bil(hill, x, z);
export const roadId = (x: number, z: number) => own[clamp(Math.round(z + HALF), 0, RES - 1) * RES + clamp(Math.round(x + HALF), 0, RES - 1)]!;
export const inPark = (x: number, z: number) => x > PARK.x0 && x < PARK.x1 && z > PARK.z0 && z < PARK.z1;
const pond = (x: number, z: number) => { const a = (x - POND.x) / POND.rx, b = (z - POND.z) / POND.rz; return 1 - (a * a + b * b); };
/** Height of the ground. hint tells which side of a step counts, for the meshes. */
export function ground(x: number, z: number, raised?: boolean): number {
  const s = road(x, z), b = base(x, z); if (water(x, z) < 0 && s > WALK * 0.6) return b - 5;
  let y = b + ((raised ?? s > 0) ? CURB : 0); const p = pond(x, z); if (p > 0) y -= 0.75 * Math.min(1, p * 2.2); return y;
}
export function ramp(x: number, z: number): number {
  for (const r of RAMPS) { const dx = x - r.x, dz = z - r.z, s = Math.sin(r.yaw), c = Math.cos(r.yaw), v = dx * s + dz * c, u = dx * c - dz * s; if (Math.abs(u) < r.w && Math.abs(v) < r.l / 2) return base(r.x, r.z) + (v / r.l + 0.5) * r.h; } return -99;
}
export const top = (x: number, z: number) => Math.max(ground(x, z), ramp(x, z));
export const inPond = (x: number, z: number) => pond(x, z) > 0.1;

// ---- solid things: turned boxes in a grid
export interface Box { x: number; z: number; hw: number; hd: number; c: number; s: number; h: number; on: boolean; tag?: number }
const CELL = 12, NC = Math.ceil((HALF * 2) / CELL) + 1, cells: Box[][] = Array.from({ length: NC * NC }, () => []);
const cellOf = (v: number) => clamp(Math.floor((v + HALF) / CELL), 0, NC - 1);
export const boxes: Box[] = [];
export function solid(x: number, z: number, hw: number, hd: number, yaw: number, h: number): Box {
  const b: Box = { x, z, hw, hd, c: Math.cos(yaw), s: Math.sin(yaw), h, on: true }, ex = Math.abs(b.c) * hw + Math.abs(b.s) * hd, ez = Math.abs(b.s) * hw + Math.abs(b.c) * hd; boxes.push(b);
  for (let j = cellOf(z - ez); j <= cellOf(z + ez); j++) for (let i = cellOf(x - ex); i <= cellOf(x + ex); i++) cells[j * NC + i]!.push(b); return b;
}
const near: Box[] = []; let stamp = 0; const seen = new WeakMap<Box, number>();
export function around(x: number, z: number, r: number): Box[] { near.length = 0; stamp++; for (let j = cellOf(z - r); j <= cellOf(z + r); j++) for (let i = cellOf(x - r); i <= cellOf(x + r); i++) for (const b of cells[j * NC + i]!) if (b.on && seen.get(b) !== stamp) { seen.set(b, stamp); near.push(b); } return near; }
/** Pushes a circle out of the walls. */
export function push(p: { x: number; z: number }, r: number): boolean {
  let hit = false; for (const b of cells[cellOf(p.z) * NC + cellOf(p.x)]!) { if (!b.on) continue; const dx = p.x - b.x, dz = p.z - b.z, u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c, pu = b.hw + r - Math.abs(u), pv = b.hd + r - Math.abs(v); if (pu <= 0 || pv <= 0) continue; hit = true; const du = pu < pv ? pu * Math.sign(u || 1) : 0, dv = pu < pv ? 0 : pv * Math.sign(v || 1); p.x += du * b.c + dv * b.s; p.z += -du * b.s + dv * b.c; } return hit;
}
/** Two turned boxes: how to move a out of b, or null. */
export interface Rect { x: number; z: number; hw: number; hd: number; c: number; s: number }
export const mtv = { x: 0, z: 0, d: 0 };
/** Footprints of the jumps, with room to spare on each side. */
export const rampRects = (side = 0, ends = 0): Rect[] => RAMPS.map((r) => ({ x: r.x, z: r.z, hw: r.w + side, hd: r.l / 2 + ends, c: Math.cos(r.yaw), s: Math.sin(r.yaw) }));
export function overlap(a: Rect, b: Rect): boolean {
  const dx = a.x - b.x, dz = a.z - b.z, cc = Math.abs(a.c * b.c + a.s * b.s), ss = Math.abs(a.s * b.c - a.c * b.s); let d = 1e9;
  const axis = (x: number, z: number, r: number): boolean => { const p = dx * x + dz * z, o = r - Math.abs(p); if (o <= 0) return false; if (o < d) { d = o; const k = p < 0 ? -1 : 1; mtv.x = x * k; mtv.z = z * k; mtv.d = o; } return true; };
  return axis(b.c, -b.s, b.hw + a.hw * cc + a.hd * ss) && axis(b.s, b.c, b.hd + a.hw * ss + a.hd * cc) && axis(a.c, -a.s, a.hw + b.hw * cc + b.hd * ss) && axis(a.s, a.c, a.hd + b.hw * ss + b.hd * cc);
}
/** How far a ray goes before a wall at least h high. */
export function ray(x: number, z: number, dx: number, dz: number, max: number, h = 0): number {
  let best = max; const n = Math.ceil(max / CELL) + 1; stamp++;
  for (let k = 0; k <= n; k++) { const t = Math.min(max, k * CELL), ci = cellOf(x + dx * t), cj = cellOf(z + dz * t); for (let j = Math.max(0, cj - 1); j <= Math.min(NC - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(NC - 1, ci + 1); i++) for (const b of cells[j * NC + i]!) { if (!b.on || b.h < h || seen.get(b) === stamp) continue; seen.set(b, stamp); const ox = x - b.x, oz = z - b.z, u = ox * b.c - oz * b.s, v = ox * b.s + oz * b.c, du = dx * b.c - dz * b.s, dv = dx * b.s + dz * b.c; let a = 0, e = best; for (const [o, d, w] of [[u, du, b.hw], [v, dv, b.hd]] as const) { if (Math.abs(d) < 1e-6) { if (Math.abs(o) > w) { e = -1; break; } continue; } const p = (-w - o) / d, q = (w - o) / d; a = Math.max(a, Math.min(p, q)); e = Math.min(e, Math.max(p, q)); } if (e >= a && a < best) best = a; } if (best < t - CELL) break; }
  return best;
}
/** Walks along a street: position, heading and the distance from its start. */
export function walk(r: Road, step: number, f: (x: number, z: number, yaw: number, s: number) => void, from = step / 2) { let s = 0, next = from; const l = r.line!; for (let i = 1; i < l.length; i++) { const a = l[i - 1]!, b = l[i]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]); while (next <= s + d) { const t = (next - s) / d; f(lerp(a[0], b[0], t), lerp(a[1], b[1], t), yaw, next); next += step; } s += d; } }
export { hash };
