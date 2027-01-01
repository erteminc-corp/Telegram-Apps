// What lies past the last street: fields, dark suburbs and trees that sink into the haze. Nobody can drive there.
import * as THREE from "three";
import { rng } from "../first-night/util";
import { HALF, base, river, road, water } from "./map";
import { earth, leaf, world } from "./mats";
import { L, Shape, type V3 } from "./shape";

export function buildOutskirts(scene: THREE.Scene) {
  const r = rng(77), R = (a: number, b: number) => a + (b - a) * r(), N = 8, mk = () => Array.from({ length: N }, () => new Shape()), W = mk(), E = mk(), T = mk(), at = (x: number, z: number) => Math.floor(((Math.atan2(x, z) / (Math.PI * 2) + 1) % 1) * N) % N, far = 400, ST = 16;
  for (let z = -far; z < far; z += ST) for (let x = -far; x < far; x += ST) {
    const c = ([[x, z], [x, z + ST], [x + ST, z + ST], [x + ST, z]] as const).map(([a, b]) => ({ a, b, d: road(a, b), w: water(a, b) })); if (c.every((q) => q.d < 24) || (c.some((q) => q.w < 1) && Math.abs(z + ST / 2) < HALF + 4)) continue;
    const s = E[at(x + ST / 2, z + ST / 2)]!, k = c.map((q) => { const y = base(q.a, q.b) - 0.1; s.floor = y; return s.vert(q.a, y, q.b, 0, 1, 0, q.a / 7, q.b / 7, { l: L.grass, c: [0.75, 0.78, 0.7], a: 0 }, true); }); s.i.push(k[0]!, k[1]!, k[2]!, k[0]!, k[2]!, k[3]!);
  }
  const wins = [L.wBrick, L.wDark, L.wStone, L.wPlaster, L.wArch, L.wShed];
  for (let i = 0; i < 230; i++) { const a = r() * Math.PI * 2, k = Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))), d = (HALF + R(16, 130)) / k, x = Math.sin(a) * d, z = Math.cos(a) * d; if (water(x, z) < 14 || road(x, z) < 34) continue; const s = W[at(x, z)]!, deep = d * k - HALF, hw = R(6, 13), hd = R(6, 11), h = R(5, 11) + (deep > 50 && r() < 0.3 ? R(6, 26) : 0), l = wins[Math.floor(r() * wins.length)]!, t = R(0.6, 0.9), c: V3 = [t, t, t], y = base(x, z); s.at(x, y, z, Math.atan2(-x, -z) + Math.round(R(-1, 1)) * 0.2); s.box(0, h / 2 - 1, 0, hw, h / 2 + 1, hd, { l, k: 1, seed: Math.floor(r() * 250), c, uv: [0, 0, Math.round(hw / 2.9), Math.round(h / 3.4) / 2] }, "fblr"); s.box(0, h + 0.1, 0, hw + 0.25, 0.25, hd + 0.25, { l: L.roof, s: 4, c: [0.6, 0.6, 0.62] }); }
  for (let i = 0; i < 260; i++) { const a = r() * Math.PI * 2, k = Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))), d = (HALF + R(-4, 70)) / k, x = Math.sin(a) * d, z = Math.cos(a) * d; if (water(x, z) < 6 || road(x, z) < 27) continue; const s = T[at(x, z)]!, y = base(x, z), h = R(5, 9), w = h * 0.55; for (let q = 0; q < 2; q++) { s.at(x, y, z, a + q * 1.57); s.quad([-w, h * 0.2, 0], [w, h * 0.2, 0], [w, h * 1.2, 0], [-w, h * 1.2, 0], { l: L.leaf, uv: [0.02, 0.02, 0.98, 0.98], c: [0.7, 0.72, 0.6] }); } }
  // the river comes out of a culvert at each end of town
  for (const e of [-1, 1]) { const z = (HALF - 3) * e, q = river.reduce((a, b) => (Math.abs(b[1] - z) < Math.abs(a[1] - z) ? b : a)), x = q[0], s = W[at(x, z)]!, y = Math.max(base(x - 24, z), base(x + 24, z)); s.at(x, y, z, 0); s.box(0, -2.2, 0, 27, 4.4, 1.2, { l: L.stone, s: 4, c: [0.7, 0.7, 0.72] }); s.box(0, 2.35, 0, 27.3, 0.22, 1.5, { l: L.stone, s: 3, c: [0.95, 0.95, 0.95] }); for (const k of [-10, 0, 10]) s.box(k, -2.6, -1.25 * e, 3.6, 2.6, 0.1, { l: L.stone, s: 4, c: [0.03, 0.03, 0.035] }); }
  for (const [list, m, o] of [[W, world, 0], [E, earth, 2], [T, leaf, 1]] as const) for (const s of list) if (s.count) { const q = new THREE.Mesh(s.geometry(), m); q.matrixAutoUpdate = false; q.renderOrder = o; scene.add(q); }
}
