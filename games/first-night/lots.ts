// What stands on the open blocks: parks, a church, a petrol station, a market, a building site, an army camp.
// planBlock() says where things are, so that cars, bullets and people know about them; buildLot() draws them.
import type { Emitter, Lamp, Rect, Spawn } from "./city";
import { Frame, Geo, at, cube, mul, shop, sides, type Col, type G, type V3 } from "./geo";
import { clamp, hash, lerp, pick, rng, type Rng } from "./util";

export type Kind = "built" | "split" | "park" | "church" | "parking" | "fuel" | "site" | "market" | "camp";
type Item = [name: string, x: number, z: number, a: number, w?: number, l?: number];
/** solid stops everything, low stops cars and walkers but not the eye, thin is posts and trunks. */
export interface Plan { kind: Kind; solid: Rect[]; low: Rect[]; items: Item[] }
const box = (x: number, z: number, w: number, d: number): Rect => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });

export function planBlock(i: number, j: number, b: Rect, seed: number): Plan {
  const r = rng(Math.floor(hash(i, j, 23, seed) * 4294967295)), w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, o: Plan = { kind: "built", solid: [], low: [], items: [] }, home = i >= -1 && i <= 0 && j >= -1 && j <= 0, roll = r(), side = r() < 0.5 ? 1 : -1;
  if (!home && w > 24 && d > 24 && roll < 0.36) o.kind = pick(r, ["park", "park", "church", "parking", "fuel", "site", "market", "camp"] as Kind[]); else if (!home && w > 30 && roll < 0.55) o.kind = "split";
  const put = (list: Rect[], name: string, x: number, z: number, W: number, D: number, a = 0, ...more: number[]) => { list.push(box(x, z, W, D)); o.items.push([name, x, z, a, ...more] as Item); };
  switch (o.kind) {
    case "split": { const x = cx + (r() - 0.5) * w * 0.2, g = 2.5; o.solid.push({ ...b, x1: x - g }, { ...b, x0: x + g }); break; } // a lane just wide enough for the APC
    case "park":
      put(o.low, "fountain", cx, cz, 4.4, 4.4); for (let k = 0; k < Math.min(13, (w * d) / 95); k++) { const x = lerp(b.x0 + 1.5, b.x1 - 1.5, r()), z = lerp(b.z0 + 1.5, b.z1 - 1.5, r()); if (Math.abs(x - cx) > 3.4 && Math.abs(z - cz) > 3.4) put(o.low, "tree", x, z, 0.5, 0.5, r()); } break;
    case "church": { const l = Math.min(d - 12, 20); put(o.solid, "nave", cx, cz + 3, 10, l, 0, l); put(o.solid, "tower", cx, cz + 3 - l / 2 - 2.6, 5.4, 5.4); for (const e of [-1, 1]) for (let q = 0; q < 2; q++) put(o.low, "tree", cx + e * (w / 2 - 2 - r() * 1.5), lerp(b.z0 + 2, b.z1 - 2, (q + r()) / 2), 0.5, 0.5, r()); break; }
    case "parking": put(o.low, "bus", cx - w * 0.2 * side, cz, 10.6, 2.6, Math.PI / 2); for (const e of [-0.25, 0.25]) put(o.low, "mast", cx + w * e, cz + 3, 0.4, 0.4); put(o.solid, "booth", side > 0 ? b.x1 - 2.5 : b.x0 + 2.5, b.z0 + 2.5, 3, 3); break;
    case "fuel": {
      const sz = side > 0 ? b.z1 - 4.5 : b.z0 + 4.5, sw = Math.min(w - 6, 18), z = cz - side * 3.5; put(o.solid, "store", cx, sz, sw, 8, side < 0 ? 0 : Math.PI, sw); o.items.push(["canopy", cx, z, 0]);
      for (const e of [-5, 5]) { put(o.low, "pump", cx + e, z, 1.3, 3.6); for (const q of [-1, 1]) o.low.push(box(cx + e, z + q * 2.6, 0.45, 0.45)); } put(o.low, "pylon", b.x0 + 1.6, cz - side * (d / 2 - 1.6), 0.9, 0.4); break;
    }
    case "site": { const nx = clamp(Math.floor((w - 8) / 6.5), 2, 4), nz = clamp(Math.floor((d - 8) / 6.5), 2, 3), ax = (nx - 1) * 6.5, az = (nz - 1) * 6.5; o.items.push(["frame", cx, cz, 0, nx, nz]); for (let q = 0; q < nx; q++) for (let e = 0; e < nz; e++) o.low.push(box(cx - ax / 2 + q * 6.5, cz - az / 2 + e * 6.5, 0.55, 0.55)); put(o.low, "crane", side > 0 ? b.x0 + 2.2 : b.x1 - 2.2, b.z1 - 2.2, 2, 2, r() * 6.28); put(o.solid, "cabin", side < 0 ? b.x0 + 4.2 : b.x1 - 4.2, b.z0 + 1.6, 6.1, 2.5); break; }
    case "market": { const nx = Math.floor((w - 3) / 7.6), nz = Math.floor((d - 3) / 6.8); for (let q = 0; q < nx; q++) for (let e = 0; e < nz; e++) if (r() > 0.16) put(o.low, "stall", cx + (q - (nx - 1) / 2) * 7.6, cz + (e - (nz - 1) / 2) * 6.8, 3.2, 1.7, r()); break; }
    case "camp": put(o.low, "truck", cx - w * 0.22, cz, 7.2, 2.6, Math.PI / 2); put(o.low, "tent", cx + w * 0.22, cz - 3.5, 5.4, 4.4); put(o.low, "tent", cx + w * 0.22, cz + 3.5, 5.4, 4.4); for (const e of [-1, 1]) for (const q of [-1, 1]) put(o.low, "bags", cx + e * w * 0.26, cz + q * (d / 2 - 1.2), 4.2, 1); put(o.low, "flag", cx, cz, 0.4, 0.4); break;
    default: o.solid.push(b);
  }
  return o;
}

const RUST: Col = [0.2, 0.11, 0.07], STEEL: Col = [0.16, 0.17, 0.17], SOOT: Col = [0.045, 0.042, 0.04], BLACK: Col = [0, 0, 0], STONE: Col = [0.58, 0.55, 0.48], TAINT: Col[] = [[0.34, 0.1, 0.07], [0.1, 0.2, 0.3], [0.36, 0.28, 0.1], [0.12, 0.24, 0.16], [0.4, 0.4, 0.38], [0.42, 0.2, 0.07]], ONE: [number, number, number, number] = [0, 0, 1, 1];
const Y0 = 0.13;
export interface Lot { g: G; b: Rect; r: Rng; em: Emitter[]; lamps: Lamp[]; spawns: Spawn[]; cars: Spawn[]; key: string }

/** Yields between the big things, so that a block is built over several frames. */
export function* buildLot(o: Lot, p: Plan): Generator<void> {
  const { g, b, r } = o, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, y = Y0 + 0.004, flat = (to: Geo, x0: number, x1: number, z0: number, z1: number, h: number, c: Col) => to.quad([x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], [0, 1, 0], [x0 / 3, z1 / 3, x1 / 3, z0 / 3], c), add = (type: string, x: number, z: number, yaw: number) => o.spawns.push({ x, z, type, yaw, seed: r() });
  if (p.kind === "park" || p.kind === "church") {
    const W = 2.4, grass: Col = [0.06, 0.075, 0.035], path: Col = [0.5, 0.47, 0.42]; for (const [x0, x1] of [[b.x0, cx - W], [cx + W, b.x1]] as const) for (const [z0, z1] of [[b.z0, cz - W], [cz + W, b.z1]] as const) flat(g.detail, x0, x1, z0, z1, y + 0.03, grass);
    flat(g.paving, cx - W, cx + W, b.z0, b.z1, y, path); flat(g.paving, b.x0, cx - W, cz - W, cz + W, y, path); flat(g.paving, cx + W, b.x1, cz - W, cz + W, y, path);
    for (let k = 0; k < 60; k++) { const x = lerp(b.x0, b.x1, r()), z = lerp(b.z0, b.z1, r()); if (Math.abs(x - cx) < W || Math.abs(z - cz) < W) continue; const a = r() * 6.28, h = 0.1 + r() * 0.18, u = Math.cos(a) * 0.16, v = Math.sin(a) * 0.16, c = mul(grass, 1.4); for (const s of [1, -1]) g.detail.quad([x - u * s, y, z - v * s], [x + u * s, y, z + v * s], [x + u * 1.3 * s, y + h, z + v * 1.3 * s], [x - u * 1.3 * s, y + h, z - v * 1.3 * s], [0, 1, 0], ONE, c); }
    for (let k = 0; k < (p.kind === "park" ? 8 : 20); k++) { const x = lerp(b.x0 + 3, b.x1 - 3, r()), e = k % 2 ? 1 : -1; if (p.kind === "park") { if (Math.abs(x - cx) > 4) add("bench", x, cz + e * (W + 0.5), e < 0 ? 0 : Math.PI); } else if (Math.abs(x - cx) > 7) add("stone", x, b.z0 + 3 + Math.floor((r() * (b.z1 - b.z0 - 6)) / 2.4) * 2.4, (r() - 0.5) * 0.3); }
  } else {
    flat(g.paving, b.x0, b.x1, b.z0, b.z1, y - 0.002, p.kind === "market" ? [0.6, 0.6, 0.58] : [0.36, 0.36, 0.36]);
    if (p.kind === "parking") for (let x = b.x0 + 1.5; x < b.x1 - 1.5; x += 2.6) for (const [z0, z1] of [[b.z0 + 0.4, b.z0 + 5.2], [b.z1 - 5.2, b.z1 - 0.4]] as const) { flat(g.paint, x - 0.05, x + 0.05, z0, z1, y + 0.01, [0.62, 0.61, 0.56]); if (r() < 0.36 && x < b.x1 - 4 && x > b.x0 + 6) o.cars.push({ x: x + 1.3, z: (z0 + z1) / 2, type: "car", yaw: (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.16, seed: r() }); }
  }
  yield; for (const q of p.items) { item(o, q); yield; }
}

function twig(D: Geo, f: Frame, o: V3, d: V3, l: number, w: number, n: number, r: Rng, c: Col) {
  for (let k = 0; k < (n < 1 ? 3 : 2); k++) {
    const a = r() * 6.28, m = 0.75 + r() * 0.35; let v: V3 = [d[0] + Math.cos(a) * m, d[1] + 0.25 * m, d[2] + Math.sin(a) * m]; const q = Math.hypot(...v); v = [v[0] / q, v[1] / q, v[2] / q]; const s = l * (0.7 + r() * 0.5), e: V3 = [o[0] + v[0] * s, o[1] + v[1] * s, o[2] + v[2] * s]; f.pipe(D, o, e, w, c, n < 1 ? 4 : 3);
    if (n < 2) twig(D, f, e, v, l * 0.66, w * 0.55, n + 1, r, c); else if (r() < 0.6) { const h = 0.22, P = (x: number, y: number, z: number) => f.P(e[0] + x, e[1] + y, e[2] + z), t = r() * 3, u = Math.cos(t) * h, z = Math.sin(t) * h; D.quad(P(0, 0, 0), P(u, 0.05, z), P(u, h, z), P(0, h, 0), [0, 1, 0], ONE, [0.22, 0.11, 0.03]); D.quad(P(u, 0.05, z), P(0, 0, 0), P(0, h, 0), P(u, h, z), [0, 1, 0], ONE, [0.2, 0.1, 0.03]); }
  }
}
function wheel(D: Geo, f: Frame, u: number, y: number, n: number, rad: number, c: Col, hub: Col) { f.disc(D, u, y, n, rad, c, 12); f.disc(D, u, y, n + 0.015, rad * 0.48, hub, 10); }
function hut(o: Lot, x: number, z: number, w: number, d: number, h: number, c: Col) {
  const { g, r } = o, y = Y0; for (const [f, l] of sides(box(x, z, w, d))) { f.face(g.detail, 0, l, y, y + h, 0, mul(c, 0.7), undefined, c); f.box(g.detail, -0.05, l + 0.05, y + h, y + h + 0.16, -0.2, 0.1, mul(c, 0.7)); f.face(g.shadow, 0, l, y, y + h, -0.1, BLACK); const u = l * 0.2, v = l * 0.8; f.face(g.glass, u, v, y + 1, y + 2, 0.02, [r(), r() < 0.4 ? 0.7 : 0, 0.2], ONE); for (const q of [0.94, 2]) f.box(g.detail, u - 0.05, v + 0.05, y + q, y + q + 0.06, 0, 0.06, mul(c, 0.5)); }
  g.detail.quad([x - w / 2, y + h + 0.15, z + d / 2], [x + w / 2, y + h + 0.15, z + d / 2], [x + w / 2, y + h + 0.15, z - d / 2], [x - w / 2, y + h + 0.15, z - d / 2], [0, 1, 0], ONE, mul(c, 0.6));
}
const lid = (g: G, x0: number, x1: number, z0: number, z1: number, y: number) => g.shadow.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], ONE, BLACK);

function item(o: Lot, [name, x, z, a, w = 0, l = 0]: Item) {
  const { g, r } = o, D = g.detail, y = Y0;
  switch (name) {
    case "tree": { const q = rng(Math.floor(a * 1e9)), f = at(x, z), c: Col = [0.085, 0.066, 0.05], h = 2.4 + q() * 1.2, e: V3 = [(q() - 0.5) * 0.5, h, (q() - 0.5) * 0.5]; f.pipe(D, [0, y, 0], e, 0.17, c, 6); f.pipe(D, [0, y - 0.05, 0], [e[0] * 0.15, h * 0.15, e[2] * 0.15], 0.25, c, 6); twig(D, f, e, [0, 1, 0], 1.9, 0.1, 0, q, c); break; }
    case "fountain": {
      const c: Col = [0.4, 0.4, 0.38], N = 14; for (let k = 0; k < N; k++) { const p = (q: number, R: number, h: number): V3 => { const t = (q * 6.2832) / N; return [x + Math.sin(t) * R, h, z + Math.cos(t) * R]; }, t = ((k + 0.5) * 6.2832) / N, n: V3 = [Math.sin(t), 0, Math.cos(t)]; for (const [r0, y0, r1, y1, up] of [[2.2, y, 2.2, 0.62, 0], [2.2, 0.62, 1.9, 0.62, 1], [0.9, y, 0.5, 1.5, 0], [1, 1.5, 1.05, 1.62, 0], [1.05, 1.62, 0.2, 1.66, 1]] as const) g.concrete.quad(p(k, r0, y0), p(k + 1, r0, y0), p(k + 1, r1, y1), p(k, r1, y1), up ? [0, 1, 0] : n, ONE, c); g.concrete.quad(p(k + 1, 1.9, 0.2), p(k, 1.9, 0.2), p(k, 1.9, 0.62), p(k + 1, 1.9, 0.62), [-n[0], 0, -n[2]], ONE, mul(c, 0.6)); g.paving.quad([x, 0.42, z], p(k, 1.9, 0.42), p(k + 1, 1.9, 0.42), [x, 0.42, z], [0, 1, 0], ONE, [0.12, 0.14, 0.16]); }
      const f = at(x, z, 0.4); cube(f, g.concrete, 0, 0, 0.7, 0.7, 1.6, 2.5, c); f.pipe(g.concrete, [0, 2.5, 0], [0, 3.7, 0], 0.26, c, 10); f.pipe(g.concrete, [0, 3.5, 0], [0.55, 3.1, 0.35], 0.09, c, 6); f.pipe(g.concrete, [0, 3.5, 0], [-0.3, 4.3, 0.2], 0.09, c, 6); f.pipe(g.concrete, [0, 3.7, 0], [0, 4.05, 0], 0.15, c, 8); break;
    }
    case "mast": { const f = at(x, z); f.pipe(D, [0, y, 0], [0, 7.5, 0], 0.11, STEEL, 8); for (const e of [-1, 1]) { cube(f, D, e * 0.75, 0, 1.1, 0.1, 7.4, 7.5, STEEL); cube(f, D, e * 1.2, 0, 0.5, 0.35, 7.36, 7.46, STEEL); } o.lamps.push({ x: x - 1.15, z, dx: 1, dz: 0, seed: 0.5, key: `${o.key},m${x.toFixed(1)}`, bare: true }); break; }
    case "booth": hut(o, x, z, 3, 3, 2.6, [0.34, 0.36, 0.34]); break;
    case "cabin": hut(o, x, z, 6.1, 2.5, 2.7, [0.38, 0.27, 0.08]); break;
    case "bus": {
      const burnt = r() < 0.5, c: Col = burnt ? [0.1, 0.075, 0.06] : pick(r, [[0.45, 0.33, 0.08], [0.38, 0.1, 0.07], [0.16, 0.24, 0.3]] as Col[]), t = a - Math.PI / 2, f0 = at(x, z, t), L = 5.2, W = 1.24; cube(f0, D, 0, 0, L * 2, W * 2, y + 0.34, y + 1.15, c); cube(f0, D, 0, 0, L * 2, W * 2, y + 2.35, y + 2.85, mul(c, 0.9)); cube(f0, D, 0, 0, L * 2 - 0.3, W * 2 - 0.3, y + 1, y + 2.4, SOOT); cube(f0, D, -2, 0, 2.4, 1.4, y + 2.85, y + 3.05, mul(c, 0.7));
      for (const e of [0, Math.PI]) {
        const f = at(x, z, t + e); f.box(D, -L, L, y + 1.1, y + 1.16, W - 0.02, W + 0.03, mul(c, 0.5)); for (let k = 0; k < 8; k++) { const u = -L + 0.15 + k * 1.29; f.box(D, u - 0.1, u, y + 1.1, y + 2.4, W - 0.12, W, mul(c, 0.9)); if (!e && (k === 1 || k === 5)) { f.face(D, u + 0.05, u + 1.1, y + 0.4, y + 2.3, W + 0.01, mul(SOOT, 1.5)); continue; } if (!burnt || r() < 0.2) f.face(g.glass, u + 0.02, u + 1.17, y + 1.18, y + 2.32, W - 0.05, [r(), 0, 0], ONE); }
        for (const u of [-3.4, 3.1]) wheel(D, f, u, y + 0.46, W + 0.01, 0.48, burnt ? [0.12, 0.08, 0.06] : [0.02, 0.02, 0.02], [0.18, 0.17, 0.16]); const q = at(...flat2(f0.P(L * Math.cos(e), 0, 0)), t + e + Math.PI / 2); q.face(g.glass, -1, 1, y + 1.2, y + 2.3, 0.02, [0.3, 0, 0], ONE); q.box(D, -1.24, 1.24, y + 0.3, y + 0.5, 0, 0.1, SOOT); for (const u of [-0.9, 0.9]) q.box(D, u - 0.13, u + 0.13, y + 0.62, y + 0.8, 0, 0.03, e ? [0.3, 0.03, 0.02] : [0.6, 0.6, 0.55]);
      }
      lid(g, x - L, x + L, z - W, z + W, y + 2.8); break;
    }
    case "truck": {
      const t = a - Math.PI / 2, f = at(x, z, t), c: Col = [0.13, 0.15, 0.085], cv: Col = [0.2, 0.2, 0.13]; cube(f, D, 0, 0, 7, 1, y + 0.75, y + 0.95, SOOT); cube(f, D, -1.1, 0, 4.6, 2.5, y + 0.95, y + 1.75, c); cube(f, D, -1.1, 0, 4.6, 2.4, y + 1.75, y + 2.7, cv); cube(f, D, -1.1, 0, 4.6, 1.9, y + 2.7, y + 2.95, mul(cv, 1.1)); for (let k = 0; k < 5; k++) cube(f, D, -3.3 + k * 1.1, 0, 0.07, 2.48, y + 1.75, y + 2.76, mul(cv, 0.7));
      cube(f, D, 2.15, 0, 1.5, 2.3, y + 0.8, y + 1.7, c); cube(f, D, 2.05, 0, 1.25, 2.1, y + 1.7, y + 2.45, mul(SOOT, 0.8)); cube(f, D, 2.05, 0, 1.3, 2.2, y + 2.45, y + 2.55, c); cube(f, D, 3.2, 0, 0.9, 1.7, y + 0.85, y + 1.6, mul(c, 0.9)); cube(f, D, 3.62, 0, 0.12, 2.4, y + 0.6, y + 0.85, STEEL);
      for (const n of [1, -1]) { const q = at(x, z, t + (n > 0 ? 0 : Math.PI)); cube(f, D, 3.66, n * 0.65, 0.05, 0.24, y + 1.05, y + 1.28, [0.6, 0.6, 0.55]); for (const u of [-2.7, -1.5, 2.6]) { cube(q, D, u * n, 1.02, 0.7, 0.34, y + 0.15, y + 0.85, [0.02, 0.02, 0.02]); wheel(D, q, u * n, y + 0.5, 1.2, 0.5, [0.025, 0.025, 0.025], mul(c, 0.8)); } } lid(g, x - 3.4, x + 3.4, z - 1.2, z + 1.2, y + 2.6); break;
    }
    case "store": {
      const f = at(x, z, a), p = f.P(-w / 2, 0, 4), q = at(p[0], p[2], a), h = w / 2; shop(g, q, h, 3.9, r); const p2 = q.P(h, 0, 0); shop(g, at(p2[0], p2[2], a), h, 3.9, r); const c: Col = [0.52, 0.52, 0.5];
      for (const [e, u] of sides(box(x, z, w, 8))) { if (e.nx * f.nx + e.nz * f.nz < 0.5) e.face(g.plaster, 0, u, 0, 3.9, 0, mul(c, 0.7), undefined, c); e.box(D, 0, u, 3.9, 4.5, -0.3, 0.15, [0.42, 0.08, 0.05]); e.face(g.shadow, 0, u, 0, 4.4, -0.3, BLACK); } D.quad([x - w / 2, 4.45, z + 4], [x + w / 2, 4.45, z + 4], [x + w / 2, 4.45, z - 4], [x - w / 2, 4.45, z - 4], [0, 1, 0], ONE, [0.12, 0.12, 0.12]); lid(g, x - w / 2, x + w / 2, z - 4, z + 4, 4.4); break;
    }
    case "canopy": { const f = at(x, z), c: Col = [0.55, 0.55, 0.52]; cube(f, D, 0, 0, 15, 8, 4.7, 5.5, c); cube(f, D, 0, 0, 15.1, 8.1, 4.95, 5.2, [0.42, 0.08, 0.05]); lid(g, x - 7.5, x + 7.5, z - 4, z + 4, 5.4); for (const e of [-5, 5]) { for (const q of [-2.6, 2.6]) cube(f, g.concrete, e, q, 0.42, 0.42, y, 4.7, c); for (const q of [-1.6, 1.6]) g.glow.quad(f.P(e - 0.9, 4.69, q - 0.25), f.P(e + 0.9, 4.69, q - 0.25), f.P(e + 0.9, 4.69, q + 0.25), f.P(e - 0.9, 4.69, q + 0.25), [0, -1, 0], ONE, [0.85, 0.95, 1]); o.lamps.push({ x: x + e - 1.15, z, dx: 1, dz: 0, seed: 0.6, key: `${o.key},f${e}`, bare: true }); } break; }
    case "pump": { const f = at(x, z); cube(f, g.concrete, 0, 0, 1.3, 3.6, y, y + 0.18, [0.5, 0.5, 0.48]); for (const q of [-0.8, 0.8]) { cube(f, D, 0, q, 0.62, 0.85, y + 0.18, y + 1.75, [0.46, 0.46, 0.44]); cube(f, D, 0, q, 0.66, 0.89, y + 1.5, y + 1.85, [0.42, 0.08, 0.05]); f.face(g.glow, -0.2, 0.2, y + 1.15, y + 1.38, q + 0.43, [0.1, 0.3, 0.16]); f.pipe(D, [0.36, y + 1.2, q], [0.52, y + 0.5, q + 0.2], 0.025, [0.03, 0.03, 0.03], 5); } break; }
    case "pylon": for (const e of [0, Math.PI]) { const f = at(x, z, e); if (!e) cube(f, D, 0, 0, 0.9, 0.3, y, 6.4, [0.3, 0.06, 0.04]); for (let k = 0; k < 4; k++) f.face(g.glow, -0.36, 0.36, 5.3 - k * 0.7, 5.75 - k * 0.7, 0.16, k === 2 ? [0.05, 0.02, 0.02] : [0.55, 0.5, 0.35]); } break;
    case "nave": {
      const c = STONE, H = 7, R = 4.2, W = 10, hw = W / 2; for (const [f, u] of sides(box(x, z, W, w))) {
        f.face(g.plaster, 0, u, 0, H, 0, mul(c, 0.55), undefined, c); f.face(g.shadow, 0, u, 0, H, -0.4, BLACK); f.box(D, 0, u, H - 0.3, H, 0, 0.25, mul(c, 0.7)); f.box(D, 0, u, 0, 0.8, 0, 0.18, [0.3, 0.3, 0.28]); if (Math.abs(f.nx) < 0.5) continue;
        const n = Math.max(1, Math.floor(u / 3.4)); for (let m = 0; m < n; m++) { const s = ((m + 0.5) * u) / n, on = r() < 0.5 ? 0.16 : 0.02, t = mul(pick(r, [[0.3, 0.1, 0.04], [0.05, 0.1, 0.28], [0.26, 0.2, 0.05]] as Col[]), on * 3); f.box(g.plaster, s - u / n / 2 - 0.25, s - u / n / 2 + 0.25, 0, H - 1.2, 0, 0.6, mul(c, 0.8)); for (let v = 0; v < 6; v++) { const y0 = 2 + v * 0.62, e = 0.55 * (v < 4 ? 1 : v === 4 ? 0.75 : 0.4); f.face(g.glow, s - e, s + e, y0, y0 + 0.58, 0.02, v % 2 ? [t[2], t[0], t[1]] : t); f.box(D, s - e - 0.1, s + e + 0.1, y0 + 0.58, y0 + 0.62, 0, 0.07, mul(c, 0.4)); } }
      }
      for (const e of [-1, 1]) { const A: V3 = [x + e * (hw + 0.4), H - 0.25, z - (w / 2 + 0.4) * -e], B: V3 = [x + e * (hw + 0.4), H - 0.25, z + (w / 2 + 0.4) * -e], T: V3 = [x, H + R, B[2]], S: V3 = [x, H + R, A[2]], q = Math.hypot(R, hw); D.quad(A, B, T, S, [(e * R) / q, hw / q, 0], [0, 0, w / 3, 2], [0.1, 0.11, 0.12], [0.13, 0.14, 0.15]); g.shadow.quad(A, B, T, S, [0, 1, 0], ONE, BLACK); const zz = z + (e * w) / 2, G: V3 = [x, H + R - 0.1, zz]; g.plaster.quad([x - hw * e, H, zz], [x + hw * e, H, zz], G, G, [0, 0, e], [0, 0, W / 2.4, R / 2.4], c); } break;
    }
    case "tower": {
      const c = STONE, W = 5.4, H = 15; for (const [f] of sides(box(x, z, W, W))) {
        f.face(g.plaster, 0, W, 0, H, 0, mul(c, 0.55), undefined, c); f.face(g.shadow, 0, W, 0, H, -0.3, BLACK); for (const h of [5, 9.5, H - 0.35]) f.box(D, -0.2, W + 0.2, h, h + 0.3, 0, 0.28, mul(c, 0.75)); for (const e of [0, W]) f.box(g.plaster, e - 0.3, e + 0.3, 0, 9.5, 0, 0.22, mul(c, 0.85)); for (let v = 0; v < 7; v++) { const e = 0.8 * (v < 5 ? 1 : v === 5 ? 0.75 : 0.42); f.face(D, W / 2 - e, W / 2 + e, 10.2 + v * 0.55, 10.75 + v * 0.55, 0.02, mul(SOOT, 0.5)); }
        if (f.nz < -0.5) { f.face(D, W / 2 - 1.1, W / 2 + 1.1, 0, 3, 0.03, [0.14, 0.08, 0.05]); f.box(D, W / 2 - 1.3, W / 2 + 1.3, 3, 3.3, 0, 0.3, mul(c, 0.7)); f.disc(g.glow, W / 2, 7.6, 0.06, 0.95, [0.35, 0.28, 0.14], 16); f.box(D, W / 2 - 0.03, W / 2 + 0.03, 7.6, 8.3, 0.06, 0.09, SOOT); f.box(D, W / 2 - 0.5, W / 2, 7.57, 7.63, 0.06, 0.09, SOOT); }
        const T: V3 = [x, H + 8, z]; D.quad(f.P(-0.3, H, 0.3), f.P(W + 0.3, H, 0.3), T, T, [f.nx * 0.93, 0.37, f.nz * 0.93], ONE, [0.13, 0.14, 0.15]);
      } const f = at(x, z); f.pipe(D, [0, H + 7.8, 0], [0, H + 9.8, 0], 0.05, [0.4, 0.32, 0.12], 5); f.pipe(D, [-0.45, H + 9.2, 0], [0.45, H + 9.2, 0], 0.05, [0.4, 0.32, 0.12], 5); break;
    }
    case "frame": {
      const nx = w, nz = l, c: Col = [0.46, 0.46, 0.44], ax = (nx - 1) * 6.5, az = (nz - 1) * 6.5, f = at(x, z), levels = 3 + Math.floor(r() * 2); for (let k = 0; k < levels; k++) { const y0 = y + k * 3.6, part = k < levels - 1 ? 1 : 0.55, len = ax * part + 1.6; for (let q = 0; q < nx; q++) if (k < levels - 1 || q <= nx * part) for (let e = 0; e < nz; e++) cube(f, g.concrete, -ax / 2 + q * 6.5, -az / 2 + e * 6.5, 0.5, 0.5, y0, y0 + 3.6, c); cube(f, g.concrete, -ax / 2 - 0.8 + len / 2, 0, len, az + 1.6, y0 + 3.35, y0 + 3.6, mul(c, 0.9)); lid(g, x - ax / 2 - 0.8, x - ax / 2 - 0.8 + len, z - az / 2 - 0.8, z + az / 2 + 0.8, y0 + 3.5); }
      for (let k = 0; k < 4; k++) { const q = at(x + (r() - 0.5) * ax, z + az / 2 + 2.4, r() * 0.6); for (let m = 0; m < 4; m++) q.pipe(D, [-1.6, y + 0.12 + (m >> 1) * 0.2, (m % 2) * 0.22], [1.6, y + 0.12 + (m >> 1) * 0.2, (m % 2) * 0.22], 0.1, RUST, 6); } break;
    }
    case "crane": { const f = at(x, z, a), c: Col = [0.46, 0.3, 0.05], H = 27; cube(f, g.concrete, 0, 0, 2, 2, y, y + 0.7, [0.5, 0.5, 0.48]); for (const u of [-0.6, 0.6]) for (const n of [-0.6, 0.6]) f.pipe(D, [u, y, n], [u, H, n], 0.06, c, 4); for (let k = 0; k < 18; k++) { const h = 0.7 + k * 1.45, s = k % 2 ? 1 : -1; for (const n of [-0.6, 0.6]) f.pipe(D, [-0.6 * s, h, n], [0.6 * s, h + 1.45, n], 0.035, c, 3); for (const u of [-0.6, 0.6]) f.pipe(D, [u, h, -0.6 * s], [u, h + 1.45, 0.6 * s], 0.035, c, 3); } for (const n of [-0.5, 0.5]) f.pipe(D, [-8, H, n], [24, H, n], 0.06, c, 4); f.pipe(D, [-8, H + 1.2, 0], [23, H + 1.2, 0], 0.06, c, 4); for (let k = 0; k < 22; k++) f.pipe(D, [-8 + k * 1.45, H, k % 2 ? -0.5 : 0.5], [-6.55 + k * 1.45, H + 1.2, 0], 0.035, c, 3); cube(f, D, -7, 0, 2.4, 1.2, H - 1.6, H, [0.4, 0.4, 0.38]); cube(f, D, 1.2, 0, 1.3, 1.2, H - 1.5, H - 0.1, c); break; }
    case "stall": {
      const f = at(x, z, a < 0.5 ? 0 : Math.PI), c = TAINT[Math.floor(a * 97) % 6]!, wood: Col = [0.26, 0.18, 0.11]; cube(f, D, 0, 0.1, 3, 1.2, y + 0.75, y + 0.85, wood); for (let k = 0; k < 7; k++) { const u = lerp(-1.5, 1.5, k / 7); f.box(D, u, u + 0.41, y + 0.1, y + 0.75, 0.66, 0.69, mul(wood, 0.7 + r() * 0.5)); } for (const u of [-1.5, 1.5]) for (const n of [-0.75, 0.75]) f.pipe(D, [u, y, n], [u, y + (n > 0 ? 2.2 : 2.6), n], 0.03, STEEL, 4);
      for (let k = 0; k < 8; k++) { const u0 = lerp(-1.7, 1.7, k / 8), u1 = lerp(-1.7, 1.7, (k + 1) / 8), q: Col = k % 2 ? c : [0.5, 0.48, 0.42]; D.quad(f.P(u0, y + 2.15, 1), f.P(u1, y + 2.15, 1), f.P(u1, y + 2.62, -0.85), f.P(u0, y + 2.62, -0.85), [0, 0.98, 0.2], ONE, q); D.quad(f.P(u1, y + 2.14, 1), f.P(u0, y + 2.14, 1), f.P(u0, y + 2.61, -0.85), f.P(u1, y + 2.61, -0.85), [0, -0.98, -0.2], ONE, mul(q, 0.4)); f.face(D, u0, u1, y + 1.95, y + 2.15, 1, q); } for (let k = 0; k < 6; k++) if (r() < 0.7) cube(f, D, -1.25 + k * 0.5, 0.15, 0.42, 0.6, y + 0.85, y + 0.98 + r() * 0.1, mul(pick(r, TAINT), 0.9)); if (r() < 0.4) f.box(g.glow, -1.4, 1.4, y + 2.02, y + 2.05, 0.95, 0.98, [1, 0.55, 0.2]); break;
    }
    case "bags": for (const e of [0, Math.PI]) { const f = at(x, z, e); for (let k = 0; k < 4; k++) for (let q = 0; q < 9 - (k % 2); q++) { const u = -1.9 + q * 0.47 + (k % 2) * 0.23; f.box(D, u - 0.22, u + 0.22, y + k * 0.2, y + k * 0.2 + 0.185, 0, 0.32 - k * 0.05, mul([0.33, 0.28, 0.19], 0.75 + r() * 0.4)); } } break;
    case "tent": { const c: Col = [0.16, 0.18, 0.11]; for (const e of [0, Math.PI]) { const f = at(x, z, e); f.face(D, -2.7, 2.7, y, y + 1.7, 2.2, c); D.quad(f.P(-2.8, y + 1.65, 2.35), f.P(2.8, y + 1.65, 2.35), f.P(2.8, y + 3, 0), f.P(-2.8, y + 3, 0), [f.nx * 0.5, 0.86, f.nz * 0.5], ONE, mul(c, 1.1)); } for (const e of [-1, 1]) { const f = at(x + 2.7 * e, z, (Math.PI / 2) * e), T = f.P(0, y + 3, 0); f.face(D, -2.2, 2.2, y, y + 1.7, 0, mul(c, 0.8)); f.face(D, -0.8, 0.8, y, y + 2, 0.02, SOOT); D.quad(f.P(-2.2, y + 1.7, 0), f.P(2.2, y + 1.7, 0), T, T, [f.nx, 0, f.nz], ONE, mul(c, 0.8)); f.box(D, -0.5, -0.1, y + 2.15, y + 2.25, 0, 0.03, [0.5, 0.05, 0.04]); f.box(D, -0.35, -0.25, y + 2, y + 2.4, 0, 0.03, [0.5, 0.05, 0.04]); } lid(g, x - 2.6, x + 2.6, z - 2, z + 2, y + 2); break; }
    case "flag": { const f = at(x, z); f.pipe(D, [0, y, 0], [0, 9, 0], 0.06, [0.5, 0.5, 0.5], 8); for (let k = 0; k < 6; k++) { const w0 = Math.sin((k / 6) * 5) * 0.18, w1 = Math.sin(((k + 1) / 6) * 5) * 0.18, c: Col = [0.22, 0.24, 0.16], P = [f.P(k * 0.3, 7.6 - k * 0.06, w0), f.P(k * 0.3 + 0.3, 7.54 - k * 0.06, w1), f.P(k * 0.3 + 0.3, 8.7 - k * 0.06, w1), f.P(k * 0.3, 8.76 - k * 0.06, w0)] as const; D.quad(P[0], P[1], P[2], P[3], [0, 0, 1], ONE, c); D.quad(P[1], P[0], P[3], P[2], [0, 0, -1], ONE, c); } break; }
  }
}
const flat2 = (p: V3): [number, number] => [p[0], p[2]];
