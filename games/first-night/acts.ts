// Scenes with people in them: soldiers holding a street, the helicopter, the one who follows you;
// and the small shocks in between: somebody falls off a roof, a shop window bursts, a car goes wild.
import * as THREE from "three";
import type { Car } from "./car";
import { collide, colOf, groundY, plan, rayWall, rowOf } from "./city";
import { conf } from "./conf";
import type { Agent, Crowd } from "./crowd";
import type { Effects } from "./fx";
import { T, Tracers, box, cyl, merge, paint, solid, type C } from "./kit";
import type { Pipeline } from "./render";
import type { Props, Wreck } from "./props";
import type { Sound } from "./sound";
import { angDiff, clamp, damp, lerp, rng } from "./util";

/** How many infected come at the soldiers. */
export const GUARD = 16;
export interface World { scene: THREE.Scene; car: Car; crowd: Crowd; props: Props; fx: Effects; sound: Sound; pipe: Pipeline }
export type Shock = "fall" | "drop" | "window" | "wild" | "chase";
const R = Math.random, J = () => Math.random() - 0.5, H = Math.PI / 2, W: C = [1, 1, 1], mul = (c: C, k: number): C => [c[0] * k, c[1] * k, c[2] * k], va = new THREE.Vector3(), vb = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

export class Acts {
  attackers: Agent[] = []; stalker: Agent | null = null; /** a shot of somebody else, not of the player */ helping = false; onFire: (p: THREE.Vector3, sec: number, r: number) => void = () => {}; onGlass: () => void = () => {};
  scare = 15; copter = new THREE.Group(); private squad: Agent[] = []; private gear: THREE.InstancedMesh; private bags = new THREE.Group(); private cool = new Map<Agent, number>(); private rotor!: THREE.Mesh; private tail!: THREE.Mesh; private beam: THREE.Mesh; private spot = new THREE.Vector3(); private fire = 0; private gone = 0; private wild: Wreck | null = null; private t = 0; private mask: THREE.Mesh; private coat: THREE.Mesh; private trace: Tracers; private later: [number, () => void][] = [];
  constructor(private w: World) {
    const s = w.scene, ol: C = [0.1, 0.115, 0.06], bk: C = [0.025, 0.025, 0.028]; this.trace = new Tracers(s, 170, 3);
    // what a soldier wears and carries, in the space of the person: helmet, vest, pack, rifle
    const k = [cyl(0.075, 0.135, 0.075, ol, T(0, 1.755, 0.035), 12), cyl(0.135, 0.142, 0.07, ol, T(0, 1.69, 0.03), 12), box(0.36, 0.4, 0.27, mul(ol, 0.8), T(0, 1.27, -0.02)), box(0.27, 0.34, 0.13, [0.08, 0.09, 0.05], T(0, 1.28, -0.21, 0.08)), box(0.3, 0.1, 0.1, [0.06, 0.07, 0.04], T(0, 1.49, -0.2)), cyl(0.055, 0.055, 0.34, [0.1, 0.105, 0.07], T(0, 1.1, -0.21, 0, 0, H), 8), box(0.045, 0.075, 0.4, bk, T(-0.1, 1.4, 0.4)), cyl(0.012, 0.012, 0.34, bk, T(-0.1, 1.41, 0.74, H), 6), box(0.035, 0.16, 0.05, bk, T(-0.1, 1.3, 0.42, -0.25)), box(0.035, 0.1, 0.22, bk, T(-0.1, 1.38, 0.12)), box(0.03, 0.05, 0.1, bk, T(-0.1, 1.47, 0.38))]; for (const q of [-0.11, 0, 0.11]) k.push(box(0.085, 0.13, 0.05, mul(ol, 0.7), T(q, 1.16, 0.13)));
    this.gear = new THREE.InstancedMesh(merge(k), paint(), 8); this.gear.count = 0; this.gear.visible = false; this.gear.frustumCulled = false; s.add(this.gear);
    // a low wall of sandbags, bent round the squad
    { const r = rng(5), g: THREE.BufferGeometry[] = []; for (let l = 0; l < 4; l++) for (let q = 0; q < 15 - (l % 2); q++) { const a = (q + (l % 2) * 0.5 - 7) * 0.155; g.push(cyl(0.1, 0.1, 0.54, mul([0.2, 0.17, 0.115], 0.75 + r() * 0.4), new THREE.Matrix4().makeRotationZ(H).premultiply(T(Math.sin(a) * 3.4, 0.08 + l * 0.155, Math.cos(a) * 3.4 - 1.2, 0, a + (r() - 0.5) * 0.16, (r() - 0.5) * 0.08, 1, 0.85, 1.6)), 7)); } g.push(box(0.5, 0.32, 0.3, ol, T(-1.2, 0.16, -0.4)), box(0.5, 0.32, 0.3, ol, T(-1.1, 0.48, -0.42, 0, 0.2)), box(0.5, 0.32, 0.3, ol, T(1.5, 0.16, -0.8, 0, 0.7))); solid(g, this.bags); this.bags.visible = false; s.add(this.bags); }
    this.build(); this.copter.visible = false; s.add(this.copter);
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 1, 1, 20, 1, true).translate(0, -0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { tDepth: w.pipe.depth, uRes: w.pipe.res }, vertexShader: "varying vec3 n,p; varying float h; void main(){ h=-position.y; vec4 q=modelViewMatrix*vec4(position,1.); p=q.xyz; n=normalMatrix*normal; gl_Position=projectionMatrix*q; }", fragmentShader: "varying vec3 n,p; varying float h; uniform sampler2D tDepth; uniform vec2 uRes; void main(){ if(texture2D(tDepth,gl_FragCoord.xy/uRes).x<gl_FragCoord.z) discard; float k=abs(dot(normalize(n),normalize(p))); gl_FragColor=vec4(vec3(.75,.86,1.)*k*k*(.55-.38*h),0.); }", depthTest: false })); this.beam.frustumCulled = false; this.beam.visible = false; w.pipe.fx.add(this.beam);
    // the one who follows: an iron muzzle riveted round the jaw, a hood and a long rubber coat with the number 9 of the sample
    const iron: C = [0.13, 0.13, 0.135], rub: C = [0.016, 0.016, 0.018], pale: C = [0.35, 0.34, 0.28], hood = merge([cyl(0.06, 0.135, 0.13, rub, T(0, 1.79, 0.025), 20, true), cyl(0.135, 0.16, 0.26, rub, T(0, 1.6, 0.025), 20, true)]); { const p = hood.attributes.position!; for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0.06 && p.getY(i) < 1.8) { p.setZ(i, 0.05); p.setX(i, p.getX(i) * 1.05); } hood.computeVertexNormals(); }
    const h = [hood, cyl(0.112, 0.104, 0.085, iron, T(0, 1.592, 0.06), 20, true), box(0.115, 0.1, 0.05, iron, T(0, 1.59, 0.17)), box(0.022, 0.15, 0.02, iron, T(0, 1.68, 0.162)), cyl(0.11, 0.112, 0.024, [0.08, 0.08, 0.08], T(0, 1.745, 0.05), 20, true)]; for (let q = 0; q < 4; q++) h.push(box(0.01, 0.08, 0.012, bk, T(-0.036 + q * 0.024, 1.59, 0.198))); for (const q of [-1, 1]) h.push(cyl(0.016, 0.016, 0.03, [0.2, 0.2, 0.2], T(q * 0.112, 1.6, 0.06, 0, 0, H), 6));
    const c = [cyl(0.19, 0.235, 0.3, rub, T(0, 1.3, -0.01), 20, true), cyl(0.1, 0.19, 0.1, rub, T(0, 1.49, -0.01), 20, true), cyl(0.232, 0.39, 0.95, rub, T(0, 0.69, -0.02), 20, true), cyl(0.24, 0.24, 0.06, [0.09, 0.055, 0.03], T(0, 1.155, -0.01), 20, true), box(0.07, 0.07, 0.02, iron, T(0, 1.155, 0.235))]; for (const [x, y, a, b] of [[0, 1.42, 0.07, 0.012], [0, 1.37, 0.07, 0.012], [0, 1.3, 0.07, 0.012], [-0.03, 1.395, 0.012, 0.06], [0.03, 1.36, 0.012, 0.13]] as const) c.push(box(a, b, 0.004, pale, T(x, y, -0.232)));
    this.mask = solid(h, s, true); this.coat = solid(c, s, true); for (const o of [this.mask, this.coat]) { o.matrixAutoUpdate = false; o.visible = false; }
  }
  private build() {
    const c: C = [0.09, 0.1, 0.075], g: C = [0.02, 0.025, 0.03], bk: C = [0.03, 0.03, 0.03], sh = new THREE.Shape(([[3.1, 0.1], [3, 0.7], [2.2, 1.45], [1.2, 1.75], [-1.6, 1.75], [-2.4, 1.2], [-2.4, 0.2], [-1.4, -0.25], [2.4, -0.25]] as const).map(([x, y]) => new THREE.Vector2(x, y))), hull = new THREE.ExtrudeGeometry(sh, { depth: 1.34, bevelEnabled: true, bevelSize: 0.28, bevelThickness: 0.28, bevelSegments: 2 }).translate(0, 0, -0.67).rotateY(-H);
    const k = [cyl(0.09, 0.09, 0.6, bk, T(0, 2.3, -0.2), 8), box(1.7, 0.62, 0.9, g, T(0, 1.02, 2.15, -0.5)), box(1.96, 0.55, 0.9, g, T(0, 0.95, 1)), box(1.1, 0.5, 1.9, c, T(0, 1.95, -0.4)), cyl(0.16, 0.34, 5.2, c, T(0, 1.15, -4.8, -H + 0.04), 10), box(0.12, 1.7, 0.8, c, T(0, 1.95, -7.3, -0.35)), box(2, 0.08, 0.5, c, T(0, 1.3, -6.7)), box(0.9, 0.06, 0.3, c, T(1.2, 0.35, 0)), box(0.16, 0.16, 1.3, bk, T(1.55, 0.25, 0.2))]; { const n = hull.attributes.position!.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); hull.deleteAttribute("uv"); hull.setAttribute("color", new THREE.BufferAttribute(a, 3)); k.push(hull.index ? hull.toNonIndexed() : hull); }
    for (const e of [-1, 1]) { k.push(cyl(0.05, 0.05, 3.6, bk, T(e * 1.15, -0.95, 0.3, H), 6)); for (const z of [-0.7, 1.3]) k.push(cyl(0.035, 0.035, 0.85, bk, T(e * 0.98, -0.6, z, 0, 0, e * 0.4), 5)); } solid(k, this.copter);
    const lamp = (col: number, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(5) })); o.position.set(x, y, z); this.copter.add(o); return o; }; lamp(0x10ff40, 1.15, 0.5, 1.2); lamp(0xff1008, -1.15, 0.5, 1.2); lamp(0xff1008, 0, -0.35, -1).name = "blink"; lamp(0xdfe8ff, 0, -0.5, 2.2);
    const m = new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }); this.rotor = new THREE.Mesh(merge([box(0.28, 0.02, 11.4, W, T(0, 0, 0)), box(11.4, 0.02, 0.28, W, T(0, 0, 0)), cyl(5.7, 5.7, 0.005, W, T(0, 0, 0), 24)]), m); this.rotor.position.set(0, 2.62, -0.2); this.tail = new THREE.Mesh(box(0.02, 1.9, 0.14, W, T(0, 0, 0)), m); this.tail.position.set(0.16, 2.2, -7.4); this.copter.add(this.rotor, this.tail);
  }
  reset() { this.squad = []; this.attackers = []; this.stalker = null; this.copter.visible = this.beam.visible = this.bags.visible = this.gear.visible = this.mask.visible = this.coat.visible = false; this.wild = null; this.scare = 14; this.trace.clear(); this.later = []; this.cool.clear(); }
  private at(sec: number, f: () => void) { this.later.push([sec, f]); }

  // --- soldiers
  army(x: number, z: number) {
    const { crowd, car } = this.w; this.squad = []; this.attackers = []; this.cool.clear(); const out = Math.atan2(car.x - x, car.z - z), side = rayWall(x, z, Math.sin(out + H), Math.cos(out + H), 20) > 15, to = side ? out + (R() < 0.5 ? H : -H) : out + Math.PI; this.bags.position.set(x, groundY(x, z), z); this.bags.rotation.y = to; this.bags.visible = true;
    for (let i = 0; i < 5; i++) { const u = (i - 2) * 0.95, v = 0.9 - Math.abs(i - 2) * 0.35, a = crowd.waiting(x + Math.cos(to) * u + Math.sin(to) * v, z - Math.sin(to) * u + Math.cos(to) * v, 0); a.arms = true; a.aim = to + (i - 2) * 0.2; a.yaw = a.aim; a.scale = 1; crowd.palette(a); this.squad.push(a); }
    this.reinforce(x, z, to, 9);
  }
  private reinforce(x: number, z: number, to: number, n: number) { for (let i = 0; i < n; i++) { const a = to + J() * 1.3, d = Math.min(16 + R() * 12, rayWall(x, z, Math.sin(a), Math.cos(a), 28) - 0.8), q = { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d }; collide(q, 0.4); if (Math.hypot(q.x - x, q.z - z) < 7) continue; const e = this.w.crowd.make(q.x, q.z, true); e.crawl = false; e.runner = R() < 0.25; e.lure = true; e.state = "chase"; this.attackers.push(e); } }
  /** Lets the soldiers fight; returns how many still stand. */
  hold(dt: number, count: number): number {
    const { crowd, sound } = this.w, p = this.bags.position; this.attackers = this.attackers.filter((a) => crowd.alive(a)); const up = this.squad.filter((a) => crowd.alive(a) && a.state === "wait"); if (this.attackers.length < 5 && count < GUARD - 3) this.reinforce(p.x, p.z, this.bags.rotation.y, 4);
    for (const z of this.attackers) if ((!z.foe || !crowd.alive(z.foe)) && up.length) z.foe = up[Math.floor(R() * up.length)]!; // they want the soldiers, unless the car is closer
    for (const a of up) {
      let best: Agent | null = null, far = 27; for (const z of this.attackers) { const d = Math.hypot(z.x - a.x, z.z - a.z) * (1 + ((z.seed * 7 + a.seed) % 1) * 0.5); if (d < far) { far = d; best = z; } } if (!best) continue; a.aim = Math.atan2(best.x - a.x, best.z - a.z); const c = (this.cool.get(a) ?? R()) - dt; this.cool.set(a, c); if (c > 0 || Math.abs(angDiff(a.aim, a.yaw)) > 0.2) continue;
      this.cool.set(a, R() < 0.7 ? 0.13 : 0.7 + R() * 1.3); a.kick = 1; const s = Math.sin(a.yaw), k = Math.cos(a.yaw); this.shot(va.set(a.x + s * 0.9 - k * 0.1, a.y + 1.41, a.z + k * 0.9 + s * 0.1), best, 24, R() < 0.55); sound.play("rifle", { x: a.x, z: a.z, gain: 1.5, max: 95, gap: 0.04, rate: 0.94 + R() * 0.12 });
    } return up.length;
  }
  private shot(m: THREE.Vector3, z: Agent, dmg: number, hits: boolean) {
    const s = hits ? 0.3 : 1.6, p = vb.set(z.x + J() * s, z.y + 1.1 + J() * s, z.z + J() * s), d = p.distanceTo(m), dir = p.clone().sub(m).divideScalar(d), { fx, crowd } = this.w; this.trace.add(m, dir, hits ? d : 30); fx.light(m, 5, 0xffbf66); fx.add({ x: m.x, y: m.y, z: m.z, kind: 2, life: 0.05, s0: 0.4, s1: 0.5, a: 1.2 }); if (!hits) return;
    if (conf.blood) for (let i = 0; i < 2; i++) fx.add({ x: p.x, y: p.y, z: p.z, vx: dir.x * 2 + J(), vy: 1 + R(), vz: dir.z * 2 + J(), life: 0.5, s0: 0.05, s1: 0.1, a: 0.8, kind: 3, g: 11 }); this.helping = true; crowd.shoot(z, dmg, dir.x, dir.z); this.helping = false;
  }
  // --- helicopter
  flyIn() { const c = this.w.car; this.copter.visible = true; this.gone = 0; this.copter.position.set(c.x + Math.sin(c.yaw + 0.15) * 110, 30, c.z + Math.cos(c.yaw + 0.15) * 110); this.spot.set(c.x, 0, c.z); }
  /** How loud the rotor is where the player is. */
  hum() { if (!this.copter.visible) return 0; const p = this.copter.position, c = this.w.car; return clamp(1.1 / (1 + (Math.hypot(p.x - c.x, p.y, p.z - c.z) / 26) ** 2), 0, 0.8); }
  private hover(dt: number, leave: boolean) {
    const o = this.copter; if (!o.visible) { this.beam.visible = false; return; } const { car: c, crowd, sound, fx, props } = this.w, p = o.position, fx_ = Math.sin(c.yaw), fz = Math.cos(c.yaw), t = this.t, want = va.set(c.x + fx_ * 34 + Math.cos(t * 0.35) * 5, 16, c.z + fz * 34 + Math.sin(t * 0.35) * 5); if (leave) { this.gone += dt; want.set(p.x + Math.sin(o.rotation.y) * 60, p.y + 30, p.z + Math.cos(o.rotation.y) * 60); }
    const d = want.sub(p), l = Math.hypot(d.x, d.z); o.rotation.order = "YXZ"; if (l > 2) o.rotation.y += angDiff(Math.atan2(d.x, d.z), o.rotation.y) * (1 - Math.exp(-1.2 * dt)); p.addScaledVector(d, 1 - Math.exp(-(l > 20 ? 0.45 : 0.8) * dt)); o.rotation.x = damp(o.rotation.x, clamp(l * 0.012, 0, 0.28), 1.5, dt); o.rotation.z = Math.sin(t * 0.9) * 0.05; this.rotor.rotation.y += dt * 27; this.tail.rotation.x += dt * 41; o.getObjectByName("blink")!.visible = t % 1.1 < 0.09; if (this.gone > 7) { o.visible = this.beam.visible = false; return; }
    let best: Agent | null = null, far = 34; for (const a of crowd.agents) if (a.zombie && crowd.alive(a) && !a.stalk) { const q = Math.hypot(a.x - c.x - fx_ * 13, a.z - c.z - fz * 13) + ((a.seed * 9) % 1) * 5; if (q < far) { far = q; best = a; } }
    const aim = best ? new THREE.Vector3(best.x, 0, best.z) : new THREE.Vector3(c.x + fx_ * 15 + Math.sin(t * 0.8) * 5, 0, c.z + fz * 15 + Math.cos(t * 0.6) * 5), s = this.spot.lerp(aim, 1 - Math.exp(-3.2 * dt)), from = new THREE.Vector3(p.x + Math.sin(o.rotation.y) * 2, p.y - 0.7, p.z + Math.cos(o.rotation.y) * 2), len = from.distanceTo(s); this.beam.visible = !leave; if (!leave) { this.beam.position.copy(from); this.beam.scale.set(3.4, len, 3.4); this.beam.quaternion.setFromUnitVectors(UP, va.copy(from).sub(s).divideScalar(len)); props.glows.put(s.x, s.z, 0, 4.6, 4.6, 1.5, 1.7, 2); fx.light(vb.set(s.x, 3.2, s.z), 9, 0xd8ecff); }
    this.fire -= dt; if (!best || leave || this.fire > 0 || s.distanceTo(aim) > 2) return; this.fire = R() < 0.86 ? 0.085 : 0.9; this.shot(from, best, 30, R() < 0.5); sound.play("rifle", { x: from.x, z: from.z, gain: 1.3, max: 95, gap: 0.05, rate: 0.74 });
  }
  // --- the one who follows
  hunt(x: number, z: number) { const { crowd, sound } = this.w, a = (this.stalker = crowd.giant(x, z, 1)); a.stalk = true; a.hp = 2300; a.scale = 1.34; crowd.palette(a); this.gone = 0; sound.play("sting", { gain: 0.9 }); sound.play("roar", { x, z, gain: 3.2, max: 130, gap: 0 }); }
  /** 0 while it is after you, 1 killed, 2 shaken off. */
  chased(dt: number): 0 | 1 | 2 {
    const { crowd, car, sound } = this.w, a = this.stalker; if (!a || !crowd.alive(a)) return 1; const d = Math.hypot(a.x - car.x, a.z - car.z); this.gone = d > 58 ? this.gone + dt : Math.max(0, this.gone - dt); if (this.t % 8 < dt) sound.play("roar", { x: a.x, z: a.z, gain: 2.4, max: 90 }); if (this.gone > 5) { crowd.remove(a); return 2; }
    if (d > 36 && this.gone > 1.5 && R() < dt * 0.22) { const s = crowd.spot(car.x, car.z, Math.sin(car.yaw), Math.cos(car.yaw), 30, 46); if (s) { a.x = s[0]; a.z = s[1]; a.nav = 0; a.y = groundY(a.x, a.z); this.gone = 0; sound.play("sting", { gain: 0.7 }); } } return 0; // it knows a short cut
  }
  // --- shocks
  /** The wall of a house ahead: a point before it and its normal. */
  private wall(near: number, far: number): [number, number, number, number] | null {
    const c = this.w.car, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); for (let k = 0; k < 8; k++) { const d = lerp(near, far, R()); if (rayWall(c.x, c.z, fx, fz, d + 1) < d) continue; const x = c.x + fx * d, z = c.z + fz * d, s = R() < 0.5 ? 1 : -1, ux = fz * s, uz = -fx * s, w = rayWall(x, z, ux, uz, 12); if (w > 11.5 || w < 2) continue; const j = rowOf(z + uz * (w + 1)); if (plan(colOf(x + ux * (w + 1), j), j).kind !== "built") continue; return [x + ux * (w - 0.6), z + uz * (w - 0.6), -ux, -uz]; } return null;
  }
  shock(what: Shock = (["fall", "fall", "drop", "window", "window", "wild", "chase"] as const)[Math.floor(R() * 7)]!): boolean {
    const { crowd: c, sound: s, car, props, fx } = this.w;
    if (what === "fall" || what === "drop") { // someone jumps, or one of them walks off the edge
      const w = this.wall(17, 34); if (!w) return false; const dead = what === "drop", o = 0.5 + R() * 0.5, x = w[0] + w[2] * o, z = w[1] + w[3] * o, a = c.make(x, z, dead); a.crawl = false; a.y = 11 + R() * 5; a.falls = true; a.blood = dead ? 0.8 : 0.1; c.palette(a); c.throw(a, w[2] * (1.2 + R()), 1, w[3] * (1.2 + R()), 3.5); a.rises = dead && R() < 0.6; if (dead) s.play("zombieAttack", { x, z, gain: 1.6, max: 80 }); else s.play(c.sex(a) === "male" ? "manScream" : "womanScream", { x, z, gain: 2.4, max: 90, gap: 0 });
    } else if (what === "window") {
      const w = this.wall(9, 20); if (!w) return false; const [x, z, nx, nz] = w; s.play("glass", { x, z, gain: 2.2, max: 70, gap: 0 }); s.play("sting", { gain: 0.55 }); fx.glass(x, 0.8, z, nx, nz, 26); this.onGlass();
      for (let i = 0; i < 3; i++) { const q = { x: x + nz * (i - 1) * 0.8 + nx * 0.3, z: z - nx * (i - 1) * 0.8 + nz * 0.3 }; collide(q, 0.4); const a = c.make(q.x, q.z, true); a.lure = true; a.crawl = false; a.runner = i < 2; a.state = "chase"; a.spd = 4; a.yaw = Math.atan2(nx, nz); }
    } else if (what === "wild") {
      if (this.wild || !props.wrecks.length) return false; const fx_ = Math.sin(car.yaw), fz = Math.cos(car.yaw), d = 50; if (rayWall(car.x, car.z, fx_, fz, d + 4) < d) return false; const e = R() < 0.5 ? 2.4 : -2.4, q = { x: car.x + fx_ * d + fz * e, z: car.z + fz * d - fx_ * e }; collide(q, 1);
      this.wild = { x: q.x, z: q.z, yaw: car.yaw + Math.PI + J() * 0.1, vx: 0, vz: 0, w: 0, chunk: props.wrecks[0]!.chunk, col: new THREE.Color().setHSL(R(), 0.4, 0.2), cd: 0, roof: 0, alarm: 0, armed: false, drive: 9, turn: J() * 0.1, smash: 0 }; props.wrecks.push(this.wild); s.play("skid", { x: q.x, z: q.z, gain: 2, max: 90 }); s.play("horn", { x: q.x, z: q.z, gain: 1.6, max: 90 });
    } else { // a handful of people run for their lives, with the dead behind them
      const f = [Math.sin(car.yaw), Math.cos(car.yaw)] as const, q = c.spot(car.x, car.z, f[0], f[1], 26, 44); if (!q) return false; for (let i = 0; i < 3; i++) { const a = c.make(q[0] + R() * 2, q[1] + R() * 2, false); a.state = "flee"; a.spd = 4; } for (let i = 0; i < 5; i++) { const k = 6 + R() * 4, e = { x: q[0] + f[0] * k + J() * 4, z: q[1] + f[1] * k + J() * 4 }; collide(e, 0.4); const a = c.make(e.x, e.z, true); a.runner = true; a.crawl = false; a.state = "chase"; a.spd = 4; }
    } return true;
  }
  private runaway() {
    const w = this.wild, { crowd, sound, fx, props } = this.w; if (!w) return; if (!props.wrecks.includes(w)) { this.wild = null; return; } const s = Math.sin(w.yaw), c = Math.cos(w.yaw);
    if (w.drive > 0) { fx.light(va.set(w.x + s * 4, 1.1, w.z + c * 4), 7, 0xffedcc); for (const a of crowd.agents) { const dx = a.x - w.x, dz = a.z - w.z; if (!crowd.alive(a) || a.brute || dx * dx + dz * dz > 5) continue; crowd.throw(a, w.vx * 0.9 + J(), 4 + R() * 2, w.vz * 0.9 + J(), 8); sound.play("flesh", { x: a.x, z: a.z }); if (conf.blood) fx.blood(a.x, 0.9, a.z, w.vx * 0.7, w.vz * 0.7, 9); } return; }
    this.wild = null; if (w.smash < 6) return; const p = new THREE.Vector3(w.x + s * 1.6, 0.6, w.z + c * 1.6); sound.play("crash", { x: w.x, z: w.z, gain: 2, max: 90 }); sound.play("glass", { x: w.x, z: w.z, gain: 1.2 }); fx.sparks(p.x, p.y, p.z, 40); w.alarm = 14; this.at(1.4 + R() * 2, () => { if (props.wrecks.includes(w)) { w.alarm = 0; this.onFire(p, 24, 5); } });
  }
  update(dt: number, live: boolean, heli: boolean, army: boolean) {
    this.t += dt; for (const q of [...this.later]) if ((q[0] -= dt) < 0) { this.later.splice(this.later.indexOf(q), 1); q[1](); } this.trace.update(dt); this.hover(dt, !heli); this.runaway(); const b = this.bags, c = this.w.car; if (b.visible && !army && Math.hypot(b.position.x - c.x, b.position.z - c.z) > 100) { b.visible = false; this.squad = []; }
    if (live && (this.scare -= dt) < 0) this.scare = this.shock() ? 13 + R() * 17 : 1.5;
  }
  /** What people of these scenes wear; called when everybody stands where they will be drawn. */
  dress() {
    const { crowd } = this.w; let n = 0; for (const a of this.squad) { if (n >= 8 || !a.shown || a.state !== "wait" || !crowd.alive(a)) continue; const k = a.kick * 0.03; this.gear.setMatrixAt(n++, M.compose(va.set(a.x - Math.sin(a.yaw) * k, a.y - 0.02, a.z - Math.cos(a.yaw) * k), Q.setFromAxisAngle(UP, a.yaw), vb.setScalar(a.scale))); } this.gear.count = n; this.gear.visible = n > 0; if (n) this.gear.instanceMatrix.needsUpdate = true;
    const on = crowd.hang.on; this.mask.visible = this.coat.visible = on; if (on) { this.mask.matrix.copy(crowd.hang.head); this.coat.matrix.copy(crowd.hang.spine); this.mask.matrixWorldNeedsUpdate = this.coat.matrixWorldNeedsUpdate = true; }
  }
}
