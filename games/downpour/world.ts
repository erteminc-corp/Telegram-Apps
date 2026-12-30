// The yard as the rules see it: what stops people and bullets, and how to walk around it.
import map from "./assets/map.json";
import { BARREL, RADIUS } from "./conf";

export const MAP = map as unknown as {
  size: [number, number]; bounds: [number, number]; solids: number[][]; barrels: number[][];
  lamps: { x: number; y: number; z: number; col: number[]; p: number; cone: boolean; head?: number }[];
  neons: { x: number; y: number; z: number; w: number; h: number; ry: number; col: number[]; p: number }[];
  spawn: number[][]; loot: number[][];
};

/** r > 0 is a round thing, otherwise a box turned by c, s. */
export interface Solid { x: number; z: number; hx: number; hz: number; c: number; s: number; r: number; h: number; reach: number }
export const solids: Solid[] = MAP.solids.map(([x, z, hx, hz, a, h]) => a === -1
  ? { x, z, hx, hz, c: 1, s: 0, r: hx, h, reach: hx }
  : { x, z, hx, hz, c: Math.cos(a), s: Math.sin(a), r: 0, h, reach: Math.hypot(hx, hz) });
export const barrelUp: boolean[] = MAP.barrels.map(() => true);
const barrels: Solid[] = MAP.barrels.map(([x, z]) => ({ x, z, hx: BARREL.r, hz: BARREL.r, c: 1, s: 0, r: BARREL.r, h: 0.9, reach: BARREL.r }));

export interface Hit { t: number; nx: number; nz: number; barrel: number }
const hit: Hit = { t: 0, nx: 0, nz: 0, barrel: -1 };

function rayOne(o: Solid, x: number, z: number, dx: number, dz: number, best: number): boolean {
  const px = x - o.x, pz = z - o.z, along = -(px * dx + pz * dz);
  if (along < -o.reach || along > best + o.reach) return false;
  const off = px * dz - pz * dx;
  if (off > o.reach || off < -o.reach) return false;
  if (o.r) {
    const h2 = o.r * o.r - off * off;
    if (h2 < 0) return false;
    const t = along - Math.sqrt(h2);
    if (t < 0 || t >= best) return false;
    hit.t = t; hit.nx = (px + dx * t) / o.r; hit.nz = (pz + dz * t) / o.r;
    return true;
  }
  // into the box's own axes (a turn by a around y takes local x to (cos a, -sin a))
  const lx = px * o.c - pz * o.s, lz = px * o.s + pz * o.c, ux = dx * o.c - dz * o.s, uz = dx * o.s + dz * o.c;
  let t0 = -Infinity, t1 = Infinity, ax = 0, az = 0;
  if (Math.abs(ux) < 1e-9) { if (Math.abs(lx) > o.hx) return false; }
  else { const a = (-Math.sign(ux) * o.hx - lx) / ux, b = (Math.sign(ux) * o.hx - lx) / ux; if (a > t0) { t0 = a; ax = -Math.sign(ux); az = 0; } if (b < t1) t1 = b; }
  if (Math.abs(uz) < 1e-9) { if (Math.abs(lz) > o.hz) return false; }
  else { const a = (-Math.sign(uz) * o.hz - lz) / uz, b = (Math.sign(uz) * o.hz - lz) / uz; if (a > t0) { t0 = a; ax = 0; az = -Math.sign(uz); } if (b < t1) t1 = b; }
  if (t0 > t1 || t0 < 0 || t0 >= best) return false;
  hit.t = t0; hit.nx = ax * o.c + az * o.s; hit.nz = -ax * o.s + az * o.c;
  return true;
}

/** First thing on the way, or null. The answer is reused by the next call. */
export function ray(x: number, z: number, dx: number, dz: number, far: number, withBarrels = true, minH = 0): Hit | null {
  let best = far, found = false; hit.barrel = -1;
  for (const o of solids) if (o.h >= minH && rayOne(o, x, z, dx, dz, best)) { best = hit.t; found = true; }
  if (withBarrels) for (let i = 0; i < barrels.length; i++) if (barrelUp[i] && rayOne(barrels[i], x, z, dx, dz, best)) { best = hit.t; hit.barrel = i; found = true; }
  hit.t = best;
  return found ? hit : null;
}
export function sees(ax: number, az: number, bx: number, bz: number, minH = 0): boolean {
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
  return d < 0.01 || !ray(ax, az, dx / d, dz / d, d, false, minH);
}

function pushOut(p: { x: number; z: number }, o: Solid, r: number): boolean {
  const px = p.x - o.x, pz = p.z - o.z, m = o.reach + r;
  if (px * px + pz * pz > m * m) return false;
  if (o.r) { const d = Math.hypot(px, pz) || 1e-6; p.x = o.x + px / d * m; p.z = o.z + pz / d * m; return true; }
  const lx = px * o.c - pz * o.s, lz = px * o.s + pz * o.c;
  const qx = Math.max(-o.hx, Math.min(o.hx, lx)), qz = Math.max(-o.hz, Math.min(o.hz, lz));
  let ex = lx - qx, ez = lz - qz; const d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return false;
  let nx = lx, nz = lz;
  if (d2 > 1e-10) { const d = Math.sqrt(d2); ex /= d; ez /= d; nx = qx + ex * r; nz = qz + ez * r; }
  else if (o.hx - Math.abs(lx) < o.hz - Math.abs(lz)) nx = (lx < 0 ? -1 : 1) * (o.hx + r);
  else nz = (lz < 0 ? -1 : 1) * (o.hz + r);
  p.x = o.x + nx * o.c + nz * o.s; p.z = o.z - nx * o.s + nz * o.c;
  return true;
}
/** Moves a round body out of everything it overlaps. */
export function collide(p: { x: number; z: number }, r = RADIUS): boolean {
  let any = false;
  for (let k = 0; k < 3; k++) {
    let moved = false;
    for (const o of solids) if (pushOut(p, o, r)) moved = true;
    for (let i = 0; i < barrels.length; i++) if (barrelUp[i] && pushOut(p, barrels[i], r)) moved = true;
    if (!moved) break;
    any = true;
  }
  const [sx, sz] = MAP.size, m = r + 0.15;
  p.x = Math.max(-sx + m, Math.min(sx - m, p.x)); p.z = Math.max(-sz + m, Math.min(sz - m, p.z));
  return any;
}

/** True under the open sky; the two sheds stay dry. */
export function wet(x: number, z: number): boolean {
  const s = x < 0 ? 1 : -1, u = x * s, v = z * s;
  return !(u > -22 && u < -13.2 && v > -16 && v < -7.6);
}

// ---------- Walking map ----------
const C = 0.5, NX = MAP.size[0] * 2 / C, NZ = MAP.size[1] * 2 / C;
const free = new Uint8Array(NX * NZ), near = new Uint8Array(NX * NZ);
const cx = (i: number) => (i % NX + 0.5) * C - MAP.size[0], cz = (i: number) => (Math.floor(i / NX) + 0.5) * C - MAP.size[1];
for (let i = 0; i < NX * NZ; i++) {
  const p = { x: cx(i), z: cz(i) };
  free[i] = collide(p, RADIUS + 0.04) || Math.hypot(p.x - cx(i), p.z - cz(i)) > 0.01 ? 0 : 1;
}
for (let i = 0; i < NX * NZ; i++) if (free[i]) for (const d of [1, -1, NX, -NX]) if (!free[i + d]) near[i] = 1;
function cell(x: number, z: number): number {
  const i = Math.max(0, Math.min(NX - 1, Math.floor((x + MAP.size[0]) / C))), k = Math.max(0, Math.min(NZ - 1, Math.floor((z + MAP.size[1]) / C)));
  let best = k * NX + i, bd = Infinity;
  if (free[best]) return best;
  for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
    const u = i + a, v = k + b; if (u < 0 || v < 0 || u >= NX || v >= NZ || !free[v * NX + u]) continue;
    const d = Math.hypot(cx(v * NX + u) - x, cz(v * NX + u) - z); if (d < bd) { bd = d; best = v * NX + u; }
  }
  return best;
}
const cost = new Float32Array(NX * NZ), from = new Int32Array(NX * NZ);
/** Way from a to b as a list of corners, or an empty list. */
export function path(ax: number, az: number, bx: number, bz: number): [number, number][] {
  const a = cell(ax, az), b = cell(bx, bz); if (a === b) return [[bx, bz]];
  cost.fill(Infinity); cost[a] = 0; from[a] = -1;
  const h = (i: number) => { const u = Math.abs(i % NX - b % NX), v = Math.abs(Math.floor(i / NX) - Math.floor(b / NX)); return Math.max(u, v) + 0.41 * Math.min(u, v); };
  const buckets: number[][] = []; let cur = 0;
  const put = (i: number, f: number) => { const k = Math.floor(f * 2); (buckets[k] ??= []).push(i); if (k < cur) cur = k; };
  put(a, h(a));
  for (; cur < buckets.length; cur++) {
    const q = buckets[cur]; if (!q) continue;
    while (q.length) {
      const i = q.pop()!; if (i === b) { cur = buckets.length; break; }
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const u = i % NX + dx, v = Math.floor(i / NX) + dz; if (u < 0 || v < 0 || u >= NX || v >= NZ) continue;
        const j = v * NX + u; if (!free[j] || (dx && dz && (!free[i + dx] || !free[i + dz * NX]))) continue;
        const g = cost[i] + (dx && dz ? 1.41 : 1) + near[j] * 0.6; if (g < cost[j] - 1e-4) { cost[j] = g; from[j] = i; put(j, g + h(j)); }
      }
      if (cur >= buckets.length) break;
    }
  }
  if (cost[b] === Infinity) return [];
  const pts: [number, number][] = []; for (let i = b; i !== -1; i = from[i]) pts.push([cx(i), cz(i)]);
  pts.reverse(); const out: [number, number][] = []; let p: [number, number] = [ax, az];
  for (let i = 1; i < pts.length; i++) if (!clear(p, pts[i])) { p = pts[i - 1]; out.push(p); }
  out.push([bx, bz]); return out;
}
/** A body fits on the straight line between two points. */
function clear(a: [number, number], b: [number, number]): boolean {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.25);
  for (let i = 1; i <= n; i++) {
    const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n;
    if (!free[Math.floor((z + MAP.size[1]) / C) * NX + Math.floor((x + MAP.size[0]) / C)]) return false;
  }
  return true;
}
export function randomFree(rnd: () => number): [number, number] {
  for (;;) { const i = Math.floor(rnd() * NX * NZ); if (free[i]) return [cx(i), cz(i)]; }
}
