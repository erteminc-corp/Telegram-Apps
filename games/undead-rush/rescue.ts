// The job of the night: find people by their red flares, stop beside them, drive them to the hospital.
import * as THREE from "three";
import { clamp } from "../first-night/util";
import type { Fx } from "./fx";
import type { Horde, Z } from "./horde";
import { MARKS, ROADS, around, inPond, road, top, walk, water } from "./map";

export interface Spot { x: number; z: number; n: number; hold: number; folk: Z[] }
const R = 4.6, SEATS = 4;
/** A ring of light on the road with a faint column over it. */
export const beam = (scene: THREE.Scene, c: number) => { const m = new THREE.Mesh(RING, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) }, a: { value: 1 } }, vertexShader: "varying float h; void main(){ h=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "uniform vec3 c; uniform float a; varying float h; void main(){ gl_FragColor=vec4(c*(pow(1.-h,9.)*.11+smoothstep(.012,.0,h)*.6)*a,1.); }" })); m.visible = false; m.renderOrder = 8; scene.add(m); return m; };
const RING = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);
export class Rescue {
  spots: Spot[] = []; evac: { x: number; z: number }; aboard = 0; saved = 0; hold = 0; private places: { x: number; z: number; yaw: number }[] = []; private posts: THREE.Mesh[]; private t = 0;
  onBoard: (n: number) => void = () => {}; onSaved: (n: number) => void = () => {};
  readonly seats = SEATS;
  constructor(scene: THREE.Scene, private horde: Horde) {
    for (const rd of ROADS) if (!rd.alley) walk(rd, 11, (x, z, yaw) => { for (const e of [-1, 1]) { const o = (rd.w - 1.5) * e, X = x + Math.cos(yaw) * o, Z = z - Math.sin(yaw) * o, d = road(X, Z); if (d < -1 && d > -2.2 && water(X, Z) > 6 && !inPond(X, Z) && !around(X, Z, 3).length) this.places.push({ x: X, z: Z, yaw: yaw + (Math.PI / 2) * e }); } });
    const h = MARKS.find((m) => m.id === "hospital")!; let k = h.hd + 3; while (k < 40 && road(h.x + Math.sin(h.yaw) * k, h.z + Math.cos(h.yaw) * k) > -2.6) k += 0.5; this.evac = { x: h.x + Math.sin(h.yaw) * k, z: h.z + Math.cos(h.yaw) * k };
    this.posts = [0, 1, 2, 3].map((i) => beam(scene, i === 3 ? 0x1f9a4a : 0xc4281a));
  }
  reset(x: number, z: number) { this.spots = []; this.aboard = this.saved = this.hold = 0; this.horde.folk = []; for (let i = 0; i < 3; i++) this.add(x, z); }
  clear() { this.spots = []; this.horde.folk = []; for (const p of this.posts) p.visible = false; }
  private add(x: number, z: number) {
    const r = Math.random; let best = this.places[0]!, score = -1e9; for (let i = 0; i < 40; i++) { const p = this.places[Math.floor(r() * this.places.length)]!, d = Math.hypot(p.x - x, p.z - z), o = Math.min(200, ...this.spots.map((s) => Math.hypot(s.x - p.x, s.z - p.z))), e = Math.hypot(p.x - this.evac.x, p.z - this.evac.z), v = -Math.abs(d - 85 - this.saved * 2) + Math.min(o, 70) * 0.8 - (e < 50 ? 60 : 0) - (d < 45 ? 80 : 0) + r() * 25; if (v > score) { score = v; best = p; } }
    const n = 1 + Math.floor(r() * 2.4), folk: Z[] = []; for (let i = 0; i < n; i++) { const z = this.horde.person(best.x + Math.sin(best.yaw) * (1.9 + (i % 2) * 0.8) + Math.cos(best.yaw) * (i - (n - 1) / 2) * 1.1, best.z + Math.cos(best.yaw) * (1.9 + (i % 2) * 0.8) - Math.sin(best.yaw) * (i - (n - 1) / 2) * 1.1); folk.push(z); } this.spots.push({ x: best.x, z: best.z, n, hold: 0, folk });
  }
  /** The place the arrow shows: the nearest flare, or the hospital once people are aboard and it is the better trip. */
  goal(x: number, z: number): { x: number; z: number; evac: boolean } { let b: { x: number; z: number; evac: boolean } = { ...this.evac, evac: true }, d = this.aboard ? Math.hypot(x - b.x, z - b.z) * (this.aboard >= SEATS ? 0 : 0.55) : 1e9; for (const s of this.spots) { const q = Math.hypot(x - s.x, z - s.z); if (q < d) { d = q; b = { x: s.x, z: s.z, evac: false }; } } return b; }
  update(dt: number, x: number, z: number, speed: number, fx: Fx) {
    this.t += dt; const slow = speed < 2.6; let busy = 0;
    for (const s of [...this.spots]) { const d = Math.hypot(x - s.x, z - s.z), room = this.aboard < SEATS; for (const f of s.folk) { f.ph = (f.ph + dt * (d < 40 ? 0.7 : 0.35)) % 1; f.yaw = Math.atan2(x - f.x, z - f.z); } s.hold = d < R && slow && room ? s.hold + dt / 0.9 : Math.max(0, s.hold - dt); if (d < R) busy = Math.max(busy, s.hold); if (s.hold >= 1) { const n = Math.min(s.n, SEATS - this.aboard); this.aboard += n; this.horde.folk = this.horde.folk.filter((f) => !s.folk.includes(f)); this.spots.splice(this.spots.indexOf(s), 1); this.onBoard(n); this.add(x, z); } }
    const e = Math.hypot(x - this.evac.x, z - this.evac.z); this.hold = this.aboard && e < R + 1.4 && slow ? this.hold + dt / 0.9 : 0; if (this.hold >= 1) { const n = this.aboard; this.aboard = 0; this.hold = 0; this.saved += n; this.onSaved(n); }
    this.posts.forEach((m, i) => { const s = i === 3 ? (this.aboard ? this.evac : null) : this.spots[i]; m.visible = !!s; if (!s) return; const r2 = i === 3 ? R + 1.4 : R, pulse = 1 + Math.sin(this.t * 3 + i) * 0.03; m.position.set(s.x, top(s.x, s.z) + 0.03, s.z); m.scale.set(r2 * pulse, 26, r2 * pulse); (m.material as THREE.ShaderMaterial).uniforms.a!.value = clamp(Math.hypot(x - s.x, z - s.z) / 14, 0.35, 1); });
    if (Math.random() < dt * 9) for (const s of this.spots) { if (Math.hypot(x - s.x, z - s.z) > 110) continue; const f = s.folk[0]!, r = Math.random; fx.add({ x: f.x + 0.5, y: f.y + 0.15, z: f.z + 0.3, vx: 0.5 + r() * 0.3, vy: 1.7 + r(), vz: -0.3, s: 0.35, grow: 0.75, life: 3.2, r: 0.55, c: 0.07, b: 0.05, a: 0.34, spin: 0.4 }); fx.add({ x: f.x + 0.5, y: f.y + 0.12, z: f.z + 0.3, s: 0.8 + r() * 0.5, life: 0.16, kind: 1, r: 2.6, c: 0.5, b: 0.3 }); }
    return Math.max(busy, this.hold);
  }
}
