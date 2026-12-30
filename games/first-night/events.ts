// Things that happen on the way: hordes, supply drops, people to pick up, giants, blackouts, thick fog, explosions; and the papers to find.
import * as THREE from "three";
import { Acts, GUARD, type World } from "./acts";
import { collide, groundY, rayWall } from "./city";
import type { Agent } from "./crowd";
import { T, box, cyl, merge, paint, solid, type C } from "./kit";
import { NOTES, own } from "./own";
import type { Wreck } from "./props";
import { clamp, damp, smooth } from "./util";

export const TIME = { horde: 45, drop: 65, rescue: 75, giant: 90, dark: 26, mist: 32, burst: 2.2, army: 75, heli: 34, stalker: 100 };
export type Kind = keyof typeof TIME;
const PAY: Record<Kind, number> = { horde: 60, drop: 90, rescue: 80, giant: 0, dark: 30, mist: 30, burst: 0, army: 110, heli: 0, stalker: 70 };
export const HORDE = 10; export { GUARD };
const R = Math.random, BAG: Kind[] = ["horde", "drop", "rescue", "giant", "dark", "mist", "burst", "army", "army", "heli", "stalker", "horde", "drop", "rescue", "burst", "army"];
export class Events {
  kind: Kind | "" = ""; left = 0; count = 0; goal: { x: number; z: number } | null = null; fires: { p: THREE.Vector3; t: number }[] = []; acts: Acts; /** how thick the fog of the event is */ thick = 0;
  onBegin: (k: Kind) => void = () => {}; onEnd: (k: Kind | "away", ok: boolean, pay: number) => void = () => {}; onBoom: (p: THREE.Vector3, r: number) => void = () => {}; onNear: () => void = () => {}; onNote: (n: number) => void = () => {};
  private next = 28; private bag: Kind[] = []; private who: Agent | null = null; private held = 0; private fall = 0; private t = 0; private wreck: Wreck | null = null; private crate = new THREE.Group(); private chute: THREE.Mesh;
  private paper = new THREE.Group(); private at: { x: number; z: number } | null = null; private wait = 34; private told = false;
  constructor(private w: World) {
    this.acts = new Acts(w); this.acts.onFire = (p, sec, r) => { this.fires.push({ p, t: sec }); this.onBoom(p, r); }; const d: C = [0.22, 0.16, 0.1], g: C = [0.1, 0.17, 0.11], k = [box(1.1, 0.8, 0.8, [0.36, 0.27, 0.16], T(0, 0.45, 0))]; for (const y of [0.1, 0.45, 0.8]) k.push(box(1.14, 0.08, 0.84, d, T(0, y, 0))); for (const e of [-0.5, 0.5]) k.push(box(0.09, 0.84, 0.85, d, T(e, 0.45, 0))); k.push(box(0.12, 0.86, 0.86, g, T(-0.2, 0.46, 0)), box(0.12, 0.86, 0.86, g, T(0.2, 0.46, 0))); solid(k, this.crate);
    const N = 20, dome = new THREE.SphereGeometry(2.7, N, 6, 0, Math.PI * 2, 0, Math.PI * 0.46).scale(1, 0.74, 1).translate(0, 3.2, 0).toNonIndexed(); dome.deleteAttribute("uv"); { const p = dome.attributes.position!, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i += 3) { const a = Math.atan2(p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2), p.getX(i) + p.getX(i + 1) + p.getX(i + 2)), q = Math.floor((a / 6.2832 + 1) * 10) % 2 ? [0.42, 0.44, 0.38] : [0.45, 0.1, 0.06]; for (let e = 0; e < 3; e++) c.set(q, (i + e) * 3); } dome.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
    const cords: THREE.BufferGeometry[] = [dome], Y = new THREE.Vector3(0, 1, 0); for (let q = 0; q < 8; q++) { const b = (q * Math.PI) / 4, to = new THREE.Vector3(Math.cos(b) * 2.6, 3.4, Math.sin(b) * 2.6), from = new THREE.Vector3(Math.cos(b) * 0.4, 0.85, Math.sin(b) * 0.3), v = to.clone().sub(from), l = v.length(); cords.push(cyl(0.012, 0.012, l, [0.6, 0.6, 0.55], new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y, v.divideScalar(l)), new THREE.Vector3(1, 1, 1)), 4)); }
    this.chute = new THREE.Mesh(merge(cords), paint(true)); this.chute.frustumCulled = false; this.crate.add(this.chute); this.crate.visible = false; w.scene.add(this.crate);
    const lt: C = [0.16, 0.085, 0.04], br: C = [0.42, 0.33, 0.14], pp: C = [1.5, 1.5, 1.4], st: C = [0.09, 0.05, 0.025]; solid([box(0.34, 0.2, 0.52, lt, T(0, 0.1, 0)), box(0.36, 0.215, 0.05, st, T(0, 0.1, -0.15)), box(0.36, 0.215, 0.05, st, T(0, 0.1, 0.15)), box(0.02, 0.05, 0.06, br, T(0.18, 0.13, -0.15)), box(0.02, 0.05, 0.06, br, T(0.18, 0.13, 0.15)), box(0.21, 0.004, 0.297, pp, T(0.03, 0.208, 0.01, 0, 0.35)), box(0.21, 0.004, 0.297, pp, T(-0.06, 0.214, 0.03, 0, -0.2)), box(0.21, 0.003, 0.297, pp, T(0.42, 0.006, 0.12, 0, 0.9)), box(0.21, 0.003, 0.297, pp, T(-0.36, 0.006, 0.22, 0, 2.2))], this.paper); this.paper.scale.setScalar(1.35); this.paper.visible = false; w.scene.add(this.paper);
  }
  reset() { this.acts.reset(); this.kind = ""; this.next = 28; this.fires = []; this.goal = null; this.who = null; this.wreck = null; this.crate.visible = false; this.thick = 0; this.w.props.dark = 0; this.bag = []; this.at = null; this.wait = 34; this.paper.visible = false; }
  /** How much of a hunt it is right now, for the music. */
  chase() { if (this.kind === "stalker") return 1; if ((this.kind !== "horde" && this.kind !== "giant") || !this.goal) return 0; const c = this.w.car; return 1 - smooth(26, 60, Math.hypot(this.goal.x - c.x, this.goal.z - c.z)); }
  /** How loud the nearest fire is. */
  crackle() { const c = this.w.car; let k = 0; for (const f of this.fires) k = Math.max(k, 0.7 / (1 + (Math.hypot(f.p.x - c.x, f.p.z - c.z) / 8) ** 2)); return k; }
  private ahead(near: number, far: number): [number, number] | null { const c = this.w.car; for (let k = 0; k < 6; k++) { const s = this.w.crowd.spot(c.x, c.z, Math.sin(c.yaw), Math.cos(c.yaw), near, far); if (s) return s; } return null; }
  begin(what?: Kind) {
    if (!what) { if (!this.bag.length) this.bag = BAG.map((k) => [R(), k] as const).sort((a, b) => a[0] - b[0]).map((q) => q[1]); what = this.bag.pop()!; } const { car, crowd, sound, props } = this.w; this.left = TIME[what]; this.count = 0; this.held = 0; this.goal = null; const D: Partial<Record<Kind, [number, number]>> = { horde: [38, 58], drop: [55, 85], rescue: [50, 80], giant: [38, 55], army: [46, 72], stalker: [34, 50] }, r = D[what], s = r ? this.ahead(...r) : null; if (r && !s) { this.next = 3; return; }
    const ring = (n: number, f: (k: number) => [number, number], g: (a: Agent, k: number) => void) => { for (let k = 0; k < n; k++) { const o = f(k), q = { x: s![0] + o[0], z: s![1] + o[1] }; collide(q, 0.4); g(crowd.make(q.x, q.z, true), k); } };
    if (what === "horde") { ring(15, () => [(R() - 0.5) * 9, (R() - 0.5) * 9], (a, k) => { a.lure = true; a.crawl = false; a.runner = k % 4 === 0; }); sound.play("giant", { x: s![0], z: s![1], gain: 2.4, max: 90, rate: 1.5 }); }
    else if (what === "drop") { this.fall = 42; this.crate.visible = this.chute.visible = true; this.chute.scale.setScalar(1); sound.play("radio", { gain: 0.8 }); }
    else if (what === "rescue") { this.who = crowd.waiting(s![0], s![1]); sound.play("radio", { gain: 0.8 }); ring(4, (k) => [Math.cos(k * 1.7) * (11 + k), Math.sin(k * 1.7) * (11 + k)], () => {}); }
    else if (what === "giant") { this.who = crowd.giant(s![0], s![1]); sound.play("giant", { x: s![0], z: s![1], gain: 3.5, max: 120 }); }
    else if (what === "burst") { this.wreck = props.wrecks.find((w) => { const l = car.local(w.x, w.z), d = Math.hypot(l.x, l.z); return l.z > 14 && l.z < 45 && Math.abs(l.x) < 16 && rayWall(car.x, car.z, (w.x - car.x) / d, (w.z - car.z) / d, d) > d - 1.5; }) ?? null; if (!this.wreck) { this.next = 4; return; } this.wreck.alarm = 2.2; }
    else if (what === "dark") sound.play("boom", { gain: 0.5 }); else if (what === "army") { this.acts.army(s![0], s![1]); sound.play("radio", { gain: 0.8 }); } else if (what === "heli") { this.acts.flyIn(); sound.play("radio", { gain: 0.8 }); } else if (what === "stalker") this.acts.hunt(s![0], s![1]);
    if (s && what !== "giant" && what !== "stalker") this.goal = { x: s[0], z: s[1] }; this.kind = what; this.onBegin(what);
  }
  private end(ok: boolean) {
    const k = this.kind; if (!k) return; if (k === "stalker" && this.acts.stalker) this.acts.stalker.lure = false; this.kind = ""; this.goal = null; this.next = 24 + R() * 26; if (k === "stalker" && ok) return; this.crate.visible = false; // that one is paid for as a kill
    const { crowd } = this.w; for (const a of crowd.agents) if (a.zombie && !a.brute) a.lure = false; if (this.who) { if (k === "rescue") crowd.remove(this.who); this.who.lure = false; this.who = null; } this.onEnd(k, ok, ok ? PAY[k] : 0);
  }
  /** One of them died; how does not matter here. */
  felled(a: Agent) { if (this.kind === "horde" && a.lure) { if (++this.count >= HORDE) this.end(true); } else if (this.kind === "army" && this.acts.attackers.includes(a)) { if (++this.count >= GUARD) this.end(true); } else if (this.kind === "giant" && a === this.who) { this.who = null; this.end(true); } }
  ranOver(a: Agent) { if (this.kind === "rescue" && a === this.who) { this.who = null; this.end(false); } }
  private flare(x: number, z: number, dt: number) { const { fx, props } = this.w, y = groundY(x, z) + 0.1; fx.light(new THREE.Vector3(x, y + 0.8, z), 6 + Math.sin(this.t * 21) * 1.2 + Math.sin(this.t * 33), 0xff2012); props.glows.put(x, z, 0, 5, 5, 0.9, 0.06, 0.04); if (R() < dt * 8) fx.add({ x, y, z, vx: 0.4 + R() * 0.4, vy: 1.6 + R(), vz: R() - 0.5, life: 3.2, s0: 0.35, s1: 3.2, a: 0.55, kind: 5 }); if (R() < dt * 26) fx.sparks(x, y, z, 1); }
  update(dt: number, live: boolean) {
    this.t += dt; const { car, crowd, fx, sound, props } = this.w; this.thick = damp(this.thick, this.kind === "mist" ? 1 : 0, 0.5, dt); props.dark = clamp(props.dark + (this.kind === "dark" ? dt : -dt) * 0.8, 0, 1);
    this.fires = this.fires.filter((f) => (f.t -= dt) > 0); for (const f of this.fires) { const d = Math.hypot(f.p.x - car.x, f.p.z - car.z); if (d > 60) continue; if (R() < dt * 24) { fx.fire(f.p.x, f.p.y, f.p.z, 0, 0, 0.75, 1.6); if (R() < 0.3) fx.add({ x: f.p.x + R() - 0.5, y: f.p.y + 1, z: f.p.z + R() - 0.5, vx: R() - 0.5, vy: 2.2, vz: R() - 0.5, life: 3, s0: 0.7, s1: 3.6, a: 0.4, kind: 1 }); } fx.light(new THREE.Vector3(f.p.x, f.p.y + 1.6, f.p.z), (7 + Math.sin(this.t * 17) + Math.sin(this.t * 29) * 0.8) * Math.min(1, f.t / 3) * (d < 30 ? 1 : 0.5), 0xff7324); }
    this.acts.update(dt, live, this.kind === "heli", this.kind === "army"); this.papers(dt, live); if (!live) return; if (!this.kind) { if ((this.next -= dt) <= 0) this.begin(); return; }
    this.left -= dt; const g = this.goal, d = g ? Math.hypot(g.x - car.x, g.z - car.z) : 999, w = this.who;
    if (this.kind === "drop" && g) {
      this.fall = Math.max(0, this.fall - dt * 7); this.crate.position.set(g.x + Math.sin(this.t) * 0.02 * this.fall, groundY(g.x, g.z) + this.fall, g.z); this.crate.rotation.y = this.fall * 0.05; if (this.fall <= 0) { const y = Math.max(0.02, this.chute.scale.y - dt * 0.8); this.chute.scale.set(1.1, y, 1.1); this.chute.visible = y > 0.05; } this.flare(g.x + 1, g.z + 0.4, dt); if (this.fall < 1 && d < car.hl + 1 && Math.abs(car.local(g.x, g.z).x) < car.hw + 0.8) { this.end(true); return; }
    } else if (this.kind === "rescue") {
      if (!w || w.state !== "wait" || !crowd.alive(w)) { this.who = null; this.end(false); return; } this.goal = { x: w.x, z: w.z }; this.flare(w.x + 0.7, w.z + 0.5, dt); if (d < 5.5 && Math.abs(car.speed) < 1.8) { this.held += dt; this.count = Math.min(100, Math.floor((this.held / 1.1) * 100)); if (this.held > 1.1) { this.end(true); return; } } else if (this.held > 0) this.held = this.count = 0; if (this.left % 7 < dt) sound.play(crowd.sex(w) === "male" ? "manScream" : "womanScream", { x: w.x, z: w.z, gain: 1.2, max: 90 });
    } else if (this.kind === "giant") { if (!w || !crowd.agents.includes(w)) { this.end(false); return; } this.goal = { x: w.x, z: w.z }; if (this.left % 9 < dt) sound.play("giant", { x: w.x, z: w.z, gain: 2.2, max: 70 }); }
    else if (this.kind === "army") { if (!this.acts.hold(dt, this.count)) { this.end(false); return; } }
    else if (this.kind === "stalker") { const s = this.acts.chased(dt); if (s === 1) { this.end(true); return; } if (s === 2) { this.kind = ""; this.next = 25 + R() * 25; this.goal = null; this.onEnd("away", true, PAY.stalker); return; } const a = this.acts.stalker!; this.goal = { x: a.x, z: a.z }; }
    else if (this.kind === "burst" && this.left <= 0) { const q = this.wreck!; this.kind = ""; this.next = 14 + R() * 14; q.alarm = 0; q.armed = false; this.fires.push({ p: new THREE.Vector3(q.x, 0.5, q.z), t: 26 }); this.onBoom(new THREE.Vector3(q.x, 0.5, q.z), 6.5); return; }
    if (this.left <= 0) this.end(this.kind === "dark" || this.kind === "mist" || this.kind === "heli");
  }
  /** One paper waits somewhere ahead at a time, in a pale light; driving over it opens it. */
  private papers(dt: number, live: boolean) {
    const { car, props } = this.w; if (!this.at) { if (!live || (this.wait -= dt) > 0) return; this.wait = 2; if (own.notes.length >= NOTES) return; const s = this.ahead(42, 70); if (!s) return; const q = { x: s[0], z: s[1] }; collide(q, 0.7); this.at = q; this.paper.position.set(q.x, groundY(q.x, q.z), q.z); this.paper.rotation.y = R() * 6.28; this.paper.visible = true; this.told = false; return; }
    const l = car.local(this.at.x, this.at.z), d = Math.hypot(l.x, l.z), k = 0.55 + 0.14 * Math.sin(this.t * 1.7); props.glows.put(this.at.x, this.at.z, 0, 2.6, 2.6, k * 0.72, k * 0.86, k); if (d > 120) { this.at = null; this.paper.visible = false; this.wait = 6; return; } if (d < 34 && live && !this.told) { this.told = true; this.onNear(); }
    if (live && Math.abs(l.x) < car.hw + 0.7 && Math.abs(l.z) < car.hl + 0.7) { this.at = null; this.paper.visible = false; this.wait = 70 + R() * 40; for (let n = 0; n < NOTES; n++) if (!own.notes.includes(n)) { this.onNote(n); break; } }
  }
}
