// What can stand on the roof. Each weapon is a head that tips up and down on a mount bolted to the car.
import * as THREE from "three";
import { AMBER, BRIGHT, DARK, LAMP, paint as q } from "./cars";
import { Shape, type V3 } from "./shape";
import { Solid } from "./solid";

export type Arm = "mini" | "scatter" | "flame" | "tesla" | "rocket";
export interface ArmSpec { price: number; gap: number; range: number; dmg: number; mag: number; load: number; name: [string, string] }
export const ARMS: Record<Arm, ArmSpec> = {
  mini: { price: 0, gap: 0.085, range: 38, dmg: 15, mag: 100, load: 4.5, name: ["Minigun", "Кулемет"] },
  scatter: { price: 250, gap: 0.62, range: 21, dmg: 75, mag: 12, load: 3.4, name: ["Scattergun", "Картечниця"] },
  flame: { price: 400, gap: 0.05, range: 14, dmg: 4.5, mag: 130, load: 3.8, name: ["Flamethrower", "Вогнемет"] },
  tesla: { price: 600, gap: 0.5, range: 25, dmg: 62, mag: 16, load: 4, name: ["Tesla coil", "Блискавка"] },
  rocket: { price: 850, gap: 0.95, range: 46, dmg: 260, mag: 6, load: 5, name: ["Rockets", "Ракети"] },
};
export const LIST = Object.keys(ARMS) as Arm[], STEP = [0, 100, 200, 350, 600, 950], TOP = 6;
/** Height of the pivot above the roof: over the racks and what lies on them. */
export const PIVOT = { rat: 0.4, old: 0.31, tin: 0.43, high: 0.46 } as const;

const K = q(DARK, 0.1), BLK = q(DARK, 0.03), M = q(BRIGHT, 0.24), GREEN = q(DARK, 1, [0.13, 0.15, 0.08]), BRASS = q(BRIGHT, 0.7, [1, 0.72, 0.3]), TANK = q(DARK, 1, [0.42, 0.06, 0.035]);
/** Foot plate sunk into the roof, column and fork. */
export function mountGeometry(h: number): THREE.BufferGeometry {
  const s = new Shape(), d = new Solid(); s.tube([0, -0.1, 0], [0, 0.03, 0], 0.27, 0.25, K, 20, true); s.tube([0, 0.03, 0], [0, 0.07, 0], 0.19, 0.17, M, 20, true); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; s.tube([Math.cos(a) * 0.22, 0.02, Math.sin(a) * 0.22], [Math.cos(a) * 0.22, 0.05, Math.sin(a) * 0.22], 0.018, 0.018, M, 6, true); }
  s.tube([0, 0.05, 0], [0, h - 0.13, 0], 0.125, 0.095, q(BRIGHT, 0.17), 16); s.tube([0, h - 0.17, 0], [0, h - 0.13, 0], 0.13, 0.13, K, 16, true); d.box(0, h - 0.12, 0, 0.17, 0.028, 0.07, K); d.both(() => d.box(0.155, h - 0.02, 0, 0.018, 0.115, 0.055, K)); for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.2832 + 0.5; s.tube([Math.cos(a) * 0.2, 0.03, Math.sin(a) * 0.2], [Math.cos(a) * 0.07, h * 0.55, Math.sin(a) * 0.07], 0.016, 0.016, M, 6); } d.into(s); return s.geometry();
}
/** Head at the pivot, pointing along +z; spin is the part that turns. */
export function armGeometry(id: Arm): { head: THREE.BufferGeometry; spin: THREE.BufferGeometry | null } {
  const a = new Shape(), b = new Shape(), d = new Solid(), tube = (p: V3, r: V3, w: number, k = M, n = 12) => a.tube(p, r, w, w, k, n, true); tube([-0.17, 0, 0], [0.17, 0, 0], 0.026); let spin = false;
  if (id === "mini") { spin = true; d.box(0, 0, -0.1, 0.085, 0.075, 0.24, K, 0.02); d.box(0.23, -0.02, -0.08, 0.055, 0.1, 0.13, GREEN, 0.02); d.box(0.13, 0.06, -0.05, 0.06, 0.016, 0.05, BRASS); d.both(() => d.box(0.05, 0.02, -0.4, 0.012, 0.05, 0.05, K)); tube([0, 0, 0.12], [0, 0, 0.24], 0.1, M, 16); for (let i = 0; i < 6; i++) { const g = (i / 6) * 6.2832, x = Math.cos(g) * 0.056, y = Math.sin(g) * 0.056; b.tube([x, y, 0.2], [x, y, 0.95], 0.019, 0.019, M, 8, true); } for (const z of [0.45, 0.82]) b.tube([0, 0, z], [0, 0, z + 0.04], 0.085, 0.085, K, 16, true); }
  else if (id === "scatter") { d.box(0, 0, -0.12, 0.12, 0.09, 0.24, K, 0.025); for (const e of [-1, 1]) { d.lathe([e * 0.062, 0.015, 0], [[0.08, 0.05], [0.72, 0.05], [0.74, 0.068], [0.84, 0.072], [0.84, 0.05], [0.7, 0.045], [0.7, 0]], 16, (j) => (j > 3 ? BLK : j > 0 ? K : M)); } d.box(0, -0.03, 0.34, 0.1, 0.035, 0.15, q(DARK, 1, [0.2, 0.1, 0.04]), 0.02); d.lathe([0, -0.13, -0.08], [[-0.09, 0], [-0.09, 0.13], [0.09, 0.13], [0.09, 0]], 18, GREEN); }
  else if (id === "flame") { d.box(0, 0, -0.05, 0.08, 0.07, 0.16, K, 0.02); tube([0, 0, 0.1], [0, 0, 0.62], 0.032); d.lathe([0, 0, 0.56], [[0, 0.03], [0.02, 0.07], [0.24, 0.085], [0.24, 0.07], [0.05, 0]], 16, (j) => (j > 2 ? BLK : K)); tube([0, -0.085, 0.3], [0, -0.06, 0.78], 0.012, BRASS, 8); d.box(0, -0.058, 0.8, 0.014, 0.014, 0.02, q(AMBER, 1, [0.3, 0.7, 3])); for (const e of [-1, 1]) { d.lathe([e * 0.11, 0.02, -0.42], [[-0.27, 0], [-0.25, 0.06], [-0.19, 0.098], [0.19, 0.098], [0.25, 0.06], [0.27, 0]], 18, TANK); for (const z of [-0.55, -0.29]) tube([e * 0.11, 0.02, z], [e * 0.11, 0.02, z + 0.03], 0.104, K, 18); } tube([-0.06, 0.05, -0.14], [0, 0.03, 0.02], 0.014, BRASS, 8); }
  else if (id === "tesla") { d.box(0, 0, -0.16, 0.13, 0.1, 0.2, K, 0.03); for (let i = 0; i < 7; i++) { const z = 0.06 + i * 0.075; d.lathe([0, 0, z], [[-0.022, 0.05], [-0.016, 0.1 - i * 0.008], [0.016, 0.1 - i * 0.008], [0.022, 0.05]], 18, i % 2 ? q(BRIGHT, 0.6, [1, 0.5, 0.25]) : M); } tube([0, 0, 0], [0, 0, 0.64], 0.045, K); d.lathe([0, 0, 0.72], [[-0.11, 0], [-0.085, 0.07], [0, 0.11], [0.085, 0.07], [0.11, 0]], 18, q(AMBER, 1, [0.7, 1.9, 3.3])); for (const e of [-1, 1]) { tube([e * 0.12, 0.04, -0.05], [e * 0.15, 0.05, 0.55], 0.014); d.lathe([e * 0.15, 0.05, 0.57], [[-0.03, 0], [0, 0.035], [0.03, 0]], 10, M); } d.box(0, 0.125, -0.18, 0.07, 0.03, 0.11, q(LAMP, 0.5), 0.01); }
  else { d.box(0, 0.05, -0.02, 0.25, 0.175, 0.36, GREEN, 0.02); for (const z of [-0.3, 0.26]) d.box(0, 0.05, z, 0.258, 0.183, 0.022, K, 0.01); for (let i = 0; i < 6; i++) { const x = ((i % 3) - 1) * 0.155, y = 0.05 + (i < 3 ? -0.08 : 0.08); d.lathe([x, y, 0], [[0.34, 0.07], [0.37, 0.07], [0.37, 0.058], [0.3, 0.056], [0.3, 0]], 16, (j) => (j > 2 ? BLK : M)); d.lathe([x, y, 0], [[0.2, 0.05], [0.3, 0.042], [0.35, 0]], 12, TANK); tube([x, y, -0.4], [x, y, -0.36], 0.06, BLK, 14); } d.box(0.19, 0.27, 0.05, 0.045, 0.04, 0.12, K, 0.015); d.box(0.19, 0.27, 0.175, 0.03, 0.028, 0.004, q(LAMP, 0.6), 0.002); }
  d.into(a); return { head: a.geometry(), spin: spin ? b.geometry() : null };
}
