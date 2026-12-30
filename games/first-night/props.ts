// Loose street objects: bins, bags, boxes, leaves, abandoned cars, street lamps.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { collide, groundY, mover, seen, type Chunk, type Lamp } from "./city";
import type { CarBody } from "./crowd";
import { T, box, cyl, tint, type C } from "./kit";
import { U, lit, patch, uDark } from "./materials";
import { clamp, damp, rng, smooth } from "./util";

function blob(r: number, c: C, seed: number, sy = 1) { const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position!, k = rng(seed), o = [k() * 9, k() * 9, k() * 9]; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, s = 1 + 0.1 * Math.sin(x * 5 + o[0]!) * Math.sin(z * 5 + o[1]!) + 0.05 * Math.sin(y * 13 + x * 7 + o[2]!); p.setXYZ(i, x * r * s, Math.max(y * r * s * sy, -r * sy * 0.8), z * r * s); } g.computeVertexNormals(); return tint(g, c); }

/** A body under a sheet: a height field over head, chest and legs. */
function sheet(): THREE.BufferGeometry {
  const X = 12, Z = 28, L = [[0, 0.74, 0.125, 0.15, 0.24], [0, 0.36, 0.25, 0.34, 0.235], [0.27, 0.3, 0.08, 0.36, 0.13], [-0.27, 0.3, 0.08, 0.36, 0.13], [0.1, -0.26, 0.1, 0.52, 0.155], [-0.1, -0.26, 0.1, 0.52, 0.155], [0.1, -0.78, 0.07, 0.09, 0.25], [-0.11, -0.77, 0.07, 0.09, 0.24]] as const;
  const h = (x: number, z: number) => { let y = 0; for (const [cx, cz, rx, rz, t] of L) { const d2 = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2; y = Math.max(y, d2 < 1 ? t * Math.sqrt(1 - d2) : 0, t * Math.exp(-d2 * 1.1) * 0.8); } const e = Math.max(Math.abs(x) / 0.4, Math.abs(z) / 0.98); return y * smooth(1.02, 0.72, e) + Math.sin(x * 21 + z * 5 + Math.sin(z * 9) * 2) * 0.01 * smooth(1, 0.6, e) + Math.sin(z * 31 + x * 13) * 0.006 - 0.15; };
  const g = new THREE.PlaneGeometry(0.84, 2, X, Z).rotateX(-Math.PI / 2), p = g.attributes.position!; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x + Math.sin(z * 7) * 0.015, h(x, z), z + Math.sin(x * 11) * 0.02); } g.computeVertexNormals(); const t = tint(g, [0.55, 0.54, 0.5]), q = t.attributes.position!, c = t.attributes.color!;
  for (let i = 0; i < q.count; i++) { const b = smooth(0.24, 0.05, Math.hypot(q.getX(i) - 0.06, (q.getZ(i) - 0.45) * 0.7) + 0.05 * Math.sin(q.getX(i) * 40) * Math.sin(q.getZ(i) * 33)); c.setXYZ(i, 0.55 - 0.33 * b, 0.54 - 0.52 * b, 0.5 - 0.48 * b); } return t;
}
function shapes(): Record<string, { g: THREE.BufferGeometry; e: C; m: number; n: number; rough: number }> {
  const k: C = [0.55, 0.55, 0.55], dk: C = [0.05, 0.05, 0.05];
  const tub = new THREE.CylinderGeometry(0.40, 0.31, 0.92, 4, 1); tub.rotateY(Math.PI / 4); tub.scale(1, 1, 1.12); const ribs = [0.2, 0.42].map((y) => box(0.58 - (0.42 - y) * 0.12, 0.03, 0.66 - (0.42 - y) * 0.12, [0.42, 0.42, 0.42], T(0, y - 0.05, 0)));
  const wheelie = [tint(tub, k, T(0, 0.02, 0)), ...ribs, box(0.62, 0.05, 0.70, [0.44, 0.44, 0.44], T(0, 0.50, 0.01, -0.05)), box(0.5, 0.03, 0.5, [0.5, 0.5, 0.5], T(0, 0.535, 0.02, -0.05)), cyl(0.025, 0.025, 0.5, dk, T(0, 0.45, -0.38, 0, 0, Math.PI / 2), 8), cyl(0.1, 0.1, 0.05, dk, T(0.25, -0.43, -0.27, 0, 0, Math.PI / 2)), cyl(0.1, 0.1, 0.05, dk, T(-0.25, -0.43, -0.27, 0, 0, Math.PI / 2)), box(0.2, 0.2, 0.01, [0.9, 0.9, 0.85], T(0, 0.12, 0.345, 0.1))];
  const can: THREE.BufferGeometry[] = [cyl(0.29, 0.25, 0.72, [0.5, 0.51, 0.53], T(0, 0, 0), 20), cyl(0.31, 0.31, 0.04, [0.42, 0.43, 0.45], T(0, 0.37, 0), 20), cyl(0.05, 0.3, 0.09, [0.5, 0.51, 0.53], T(0, 0.43, 0), 20), box(0.14, 0.03, 0.03, dk, T(0, 0.49, 0))]; for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283; can.push(box(0.025, 0.62, 0.02, [0.4, 0.41, 0.43], T(Math.sin(a) * 0.275, 0, Math.cos(a) * 0.275, 0, a))); }
  const cone = [cyl(0.03, 0.15, 0.5, [0.8, 0.2, 0.04], T(0, 0.04, 0), 14), cyl(0.082, 0.112, 0.12, [0.85, 0.85, 0.82], T(0, 0.09, 0), 14, true), box(0.38, 0.04, 0.38, [0.6, 0.14, 0.03], T(0, -0.23, 0))];
  const carton = [box(0.46, 0.34, 0.36, [0.42, 0.3, 0.18], T(0, 0, 0)), box(0.47, 0.02, 0.07, [0.6, 0.5, 0.34], T(0, 0.165, 0)), box(0.2, 0.01, 0.38, [0.38, 0.27, 0.16], T(0.3, 0.2, 0, 0, 0, 0.5)), box(0.2, 0.01, 0.38, [0.38, 0.27, 0.16], T(-0.3, 0.2, 0, 0, 0, -0.6))];
  const wood: C = [0.3, 0.2, 0.12], st: C = [0.34, 0.34, 0.33], bench: THREE.BufferGeometry[] = []; for (let q = 0; q < 3; q++) bench.push(box(1.7, 0.035, 0.11, wood, T(0, 0.02, -0.14 + q * 0.13)), box(1.7, 0.11, 0.035, wood, T(0, 0.18 + q * 0.14, -0.24 - q * 0.03, 0.18))); for (const e of [-0.7, 0.7]) bench.push(box(0.05, 0.42, 0.42, dk, T(e, -0.2, -0.02)), box(0.05, 0.5, 0.05, dk, T(e, 0.25, -0.27, 0.18)));
  const stone = [box(0.62, 0.8, 0.14, st, T(0, -0.1, 0)), cyl(0.31, 0.31, 0.14, st, T(0, 0.3, 0, Math.PI / 2), 16), box(0.8, 0.12, 0.3, [0.28, 0.28, 0.27], T(0, -0.5, 0)), box(0.06, 0.34, 0.16, [0.2, 0.2, 0.2], T(0, 0.22, 0)), box(0.22, 0.06, 0.16, [0.2, 0.2, 0.2], T(0, 0.27, 0))];
  return {
    bench: { g: mergeGeometries(bench)!, e: [0.86, 0.42, 0.28], m: 16, n: 40, rough: 0.7 }, stone: { g: mergeGeometries(stone)!, e: [0.35, 0.56, 0.12], m: 22, n: 60, rough: 0.85 }, shroud: { g: sheet(), e: [0.3, 0.15, 0.92], m: 26, n: 30, rough: 0.82 },
    bin: { g: mergeGeometries(wheelie)!, e: [0.3, 0.53, 0.35], m: 12, n: 150, rough: 0.45 }, can: { g: mergeGeometries(can)!, e: [0.3, 0.42, 0.3], m: 9, n: 90, rough: 0.35 },
    bag: { g: mergeGeometries([blob(0.3, [0.035, 0.035, 0.04], 1, 0.85), cyl(0.09, 0.03, 0.14, [0.03, 0.03, 0.035], T(0.02, 0.3, 0.02, 0.2), 8)])!, e: [0.27, 0.22, 0.27], m: 4, n: 170, rough: 0.25 },
    box: { g: mergeGeometries(carton)!, e: [0.23, 0.17, 0.18], m: 1.5, n: 190, rough: 0.9 }, cone: { g: mergeGeometries(cone)!, e: [0.19, 0.25, 0.19], m: 2, n: 60, rough: 0.55 },
    bottle: { g: mergeGeometries([cyl(0.04, 0.04, 0.18, [0.05, 0.13, 0.06], T(0, 0, 0), 9), cyl(0.014, 0.036, 0.1, [0.05, 0.13, 0.06], T(0, 0.13, 0), 9)])!, e: [0.04, 0.11, 0.04], m: 0.5, n: 130, rough: 0.12 }, tin: { g: mergeGeometries([cyl(0.034, 0.034, 0.12, [0.6, 0.12, 0.1], T(0, 0, 0), 10), cyl(0.035, 0.035, 0.012, [0.7, 0.7, 0.7], T(0, 0.06, 0), 10)])!, e: [0.034, 0.066, 0.034], m: 0.3, n: 130, rough: 0.25 },
  };
}
const BIN: C[] = [[0.12, 0.3, 0.16], [0.09, 0.13, 0.24], [0.2, 0.2, 0.21], [0.36, 0.26, 0.05], [0.3, 0.09, 0.07]];

interface Body { type: string; x: number; y: number; z: number; q: THREE.Quaternion; vx: number; vy: number; vz: number; w: THREE.Vector3; awake: boolean; chunk: Chunk; col: THREE.Color; cd: number }
export interface PropEvents { knock(type: string, x: number, z: number, speed: number): void; lamp(x: number, z: number): void; carHit(speed: number, x: number, z: number, w: Wreck): void; /** the car drove over a repair box; true when it was used up */ fix(k: Fix): boolean; beep(x: number, z: number): void }
export interface Fix { x: number; z: number; yaw: number; key: string; chunk: Chunk }
/** drive: seconds it still runs wild, smash: how hard that ended; armed: may burn after a hit. */
export interface Wreck { alarm: number; armed: boolean; drive: number; turn: number; smash: number; x: number; z: number; yaw: number; vx: number; vz: number; w: number; chunk: Chunk; col: THREE.Color; cd: number; roof: number }
interface LampState { l: Lamp; a: number; v: number; fx: number; fz: number; down: boolean; on: number }

/** A generic four-door saloon for abandoned cars. */
function saloon(): { body: THREE.BufferGeometry; trim: THREE.BufferGeometry } {
  const s = new THREE.Shape(); s.moveTo(-2.2, 0.32); const arch = (c: number) => s.absarc(c, 0.33, 0.37, Math.PI, 0, true);
  s.lineTo(-1.72, 0.27); arch(-1.33); s.lineTo(0.95, 0.27); arch(1.35); s.lineTo(2.12, 0.3); s.lineTo(2.2, 0.55); s.quadraticCurveTo(2.18, 0.76, 1.9, 0.82); s.lineTo(1.0, 0.93); s.lineTo(-1.45, 0.96); s.lineTo(-2.12, 0.92); s.quadraticCurveTo(-2.25, 0.7, -2.2, 0.32);
  const ex = (sh: THREE.Shape, w: number, b: number) => { const g = new THREE.ExtrudeGeometry(sh, { depth: w - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 10 }); g.translate(0, 0, -w / 2 + b); g.rotateY(-Math.PI / 2); return g; };
  const white: C = [1, 1, 1], bl: C = [0.03, 0.03, 0.035], gl: C = [0.03, 0.04, 0.045];
  const cab = new THREE.Shape(); cab.moveTo(1.02, 0.9); cab.lineTo(0.28, 1.36); cab.quadraticCurveTo(0.1, 1.42, -0.2, 1.425); cab.lineTo(-0.85, 1.4); cab.lineTo(-1.55, 0.93); const cg = ex(cab, 1.46, 0.09); { const p = cg.attributes.position!; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - Math.max(0, p.getY(i) - 0.92) * 0.32)); cg.computeVertexNormals(); }
  const parts = [tint(ex(s, 1.74, 0.07), white), box(1.12, 0.03, 1.05, white, T(0, 1.435, -0.3))];
  for (const x of [-1, 1]) { for (const [z, y0, z1, y1] of [[1.0, 0.92, 0.27, 1.38], [-0.24, 0.94, -0.3, 1.41], [-1.5, 0.95, -0.86, 1.4]] as const) { const dy = y1 - y0, dz = z1 - z, L = Math.hypot(dy, dz); parts.push(box(0.05, L, 0.09, white, T(x * 0.665, (y0 + y1) / 2, (z + z1) / 2, Math.atan2(dz, dy), 0, x * 0.16))); } parts.push(box(0.14, 0.1, 0.08, white, T(x * 0.93, 0.98, 0.78))); }
  const tr = [tint(cg, gl), box(1.7, 0.14, 0.1, bl, T(0, 0.42, 2.2)), box(1.7, 0.14, 0.1, bl, T(0, 0.42, -2.22)), box(0.9, 0.12, 0.05, bl, T(0, 0.64, 2.17)), box(0.5, 0.11, 0.02, [0.75, 0.75, 0.7], T(0, 0.45, 2.26)), box(0.5, 0.11, 0.02, [0.75, 0.75, 0.7], T(0, 0.62, -2.24))];
  for (const x of [-1, 1]) {
    tr.push(box(0.34, 0.13, 0.06, [0.6, 0.62, 0.62], T(x * 0.64, 0.64, 2.185)), box(0.3, 0.15, 0.05, [0.35, 0.02, 0.02], T(x * 0.66, 0.74, -2.225))); for (const z of [0.4, -0.85]) tr.push(box(0.03, 0.03, 0.16, bl, T(x * 0.875, 0.8, z - 0.25))); for (const z of [0.92, -0.26]) tr.push(box(0.006, 0.55, 0.008, bl, T(x * 0.872, 0.62, z)));
    for (const z of [1.35, -1.33]) { tr.push(cyl(0.325, 0.325, 0.2, [0.025, 0.025, 0.027], T(x * 0.76, 0.325, z, 0, 0, Math.PI / 2), 22), cyl(0.2, 0.2, 0.205, [0.35, 0.36, 0.37], T(x * 0.762, 0.325, z, 0, 0, Math.PI / 2), 10), cyl(0.06, 0.06, 0.215, bl, T(x * 0.762, 0.325, z, 0, 0, Math.PI / 2), 8)); }
  }
  return { body: mergeGeometries(parts)!, trim: mergeGeometries(tr)! };
}

/** Uploads only the instances in use. */
function send(m: THREE.InstancedMesh) { m.visible = m.count > 0; if (!m.visible) return; for (const [a, k] of [[m.instanceMatrix, 16], [m.instanceColor, 3]] as const) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, m.count) * k); a.needsUpdate = true; } }
/** Pools of coloured light on the ground, for things too small to deserve a lamp. */
class Glows extends THREE.InstancedMesh {
  constructor() { super(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: "varying vec2 v; varying vec3 c; void main(){ v=uv*2.-1.; c=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }", fragmentShader: "varying vec2 v; varying vec3 c; void main(){ float r=max(0.,1.-length(v)); gl_FragColor=vec4(c*r*r,1.); }" }), 40); this.frustumCulled = false; this.renderOrder = 3; this.setColorAt(0, new THREE.Color()); this.count = 0; }
  put(x: number, z: number, yaw: number, w: number, l: number, r: number, g: number, b: number) { if (this.count >= 40 || !seen(x, z, l)) return; dummy.position.set(x, groundY(x, z) + 0.03, z); dummy.rotation.set(0, yaw, 0, "YXZ"); dummy.scale.set(w, 1, l); dummy.updateMatrix(); this.setMatrixAt(this.count, dummy.matrix); this.setColorAt(this.count++, gc.setRGB(r, g, b)); }
}
const gc = new THREE.Color();
const NL = 420, MAXL = 220, dummy = new THREE.Object3D(), mtx = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), tq = new THREE.Quaternion(), tv = new THREE.Vector3();
export class Props {
  private defs = shapes(); private mesh: Record<string, THREE.InstancedMesh> = {}; bodies: Body[] = []; wrecks: Wreck[] = []; lamps: LampState[] = []; private known = new Set<Chunk>(); private felled = new Map<string, LampState>();
  private lp: THREE.InstancedMesh; private lh: THREE.InstancedMesh; private wb: THREE.InstancedMesh; private wt: THREE.InstancedMesh;
  private leaf: THREE.InstancedMesh; private L = { p: new Float32Array(NL * 3), v: new Float32Array(NL * 3), r: new Float32Array(NL * 3), w: new Float32Array(NL * 3), s: new Float32Array(NL), awake: new Float32Array(NL) };
  glows = new Glows(); kits: Fix[] = []; private taken = new Map<string, number>(); private box: THREE.InstancedMesh; private sign: THREE.InstancedMesh; private clock = 0;
  /** 1 while the power is out. */
  dark = 0;
  constructor(scene: THREE.Scene, private ev: PropEvents) {
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number, shadow = true) => { const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = true; if (shadow) mover(o); scene.add(o); return o; };
    for (const [k, d] of Object.entries(this.defs)) { const m = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: k === "cone" ? THREE.DoubleSide : THREE.FrontSide })); this.mesh[k] = inst(d.g, m, d.n, d.m >= 1); this.mesh[k]!.setColorAt(0, new THREE.Color()); }
    { // a repair box: dark green tin with a glowing wrench on the lid and the sides
      const c: C = [0.05, 0.13, 0.08], d: C = [0.03, 0.05, 0.04], W: C = [1, 1, 1]; this.box = inst(mergeGeometries([box(0.62, 0.34, 0.4, c, T(0, 0.17, 0)), box(0.65, 0.05, 0.43, d, T(0, 0.3, 0)), box(0.2, 0.03, 0.03, d, T(0, 0.42, 0)), box(0.03, 0.09, 0.03, d, T(-0.1, 0.38, 0)), box(0.03, 0.09, 0.03, d, T(0.1, 0.38, 0)), box(0.07, 0.07, 0.02, [0.3, 0.3, 0.3], T(-0.2, 0.28, 0.215)), box(0.07, 0.07, 0.02, [0.3, 0.3, 0.3], T(0.2, 0.28, 0.215))])!, lit(new THREE.MeshLambertMaterial({ vertexColors: true })), 24);
      const wr = (m: THREE.Matrix4) => [box(0.26, 0.045, 0.012, W, T(0, 0, 0)), box(0.05, 0.05, 0.012, W, T(0.14, 0.035, 0, 0, 0, 0.5)), box(0.05, 0.05, 0.012, W, T(0.14, -0.035, 0, 0, 0, -0.5)), box(0.06, 0.09, 0.012, W, T(-0.14, 0, 0))].map((g) => g.applyMatrix4(m)); this.sign = inst(mergeGeometries([...wr(T(0, 0.15, 0.208, 0, 0, 0.5)), ...wr(T(0, 0.15, -0.208, 0, Math.PI, 0.5)), ...wr(T(0, 0.335, 0, -Math.PI / 2, 0, 0.5))])!, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.5, 0.6) }), 24, false); scene.add(this.glows);
    }
    const mt = lit(new THREE.MeshLambertMaterial({ vertexColors: true })), c: C = [0.1, 0.12, 0.12];
    const pole = mergeGeometries([cyl(0.09, 0.12, 0.7, c, T(0, 0.35, 0), 10), cyl(0.045, 0.07, 4.6, c, T(0, 3, 0), 10), cyl(0.11, 0.11, 0.04, c, T(0, 0.72, 0), 10), cyl(0.03, 0.035, 1.1, c, T(0, 5.25, 0.5, 1.25), 8), box(0.24, 0.1, 0.55, c, T(0, 5.38, 1.12, -0.08)), cyl(0.07, 0.07, 0.03, c, T(0, 4.5, 0), 10)])!;
    this.lp = inst(pole, mt, MAXL); const hm = patch(new THREE.MeshLambertMaterial({ color: 0x201810, emissive: 0xffa050, emissiveIntensity: 14 }), "lamphead", (s) => { s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "#ifdef USE_INSTANCING_COLOR\n#endif\ntotalEmissiveRadiance*=vColor.r;"); }); this.lh = inst(tint(new THREE.BoxGeometry(0.19, 0.035, 0.46), [1, 1, 1], T(0, 5.32, 1.13, -0.08)), hm, MAXL, false); (hm as THREE.MeshLambertMaterial).vertexColors = true; this.lh.setColorAt(0, new THREE.Color());
    const s = saloon(); this.wb = inst(s.body, lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.2 })), 60); this.wt = inst(s.trim, lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, envMapIntensity: 1.4 })), 60); this.wb.setColorAt(0, new THREE.Color());
    // leaves and scraps of paper
    const lg = new THREE.PlaneGeometry(1, 0.62, 2, 1); { const p = lg.attributes.position!; for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.35); lg.computeVertexNormals(); }
    const lm = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), "leaf", (q) => { q.vertexShader = q.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvL=uv*2.-1.;"); q.fragmentShader = q.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vL;").replace("#include <color_fragment>", "#include <color_fragment>\nif(vColor.b<.3){ float w=(1.-vL.x*vL.x)*(.95-.25*vL.x); if(abs(vL.y)>w) discard; diffuseColor.rgb*=.75+.5*smoothstep(.0,.12,abs(vL.y)); }"); });
    this.leaf = inst(lg, lm, NL, false); this.leaf.count = NL; const r = rng(4), pal: C[] = [[0.42, 0.2, 0.05], [0.5, 0.3, 0.07], [0.3, 0.13, 0.04], [0.45, 0.38, 0.1], [0.24, 0.17, 0.08]]; for (let i = 0; i < NL; i++) { const paper = i % 9 === 0; this.L.s[i] = paper ? 0.2 + r() * 0.08 : 0.075 + r() * 0.06; const p = pal[Math.floor(r() * 5)]!; this.leaf.setColorAt(i, paper ? new THREE.Color(0.62, 0.6, 0.55) : new THREE.Color(...p)); this.L.p[i * 3 + 1] = -99; }
  }
  private n = NL;
  quality(leaves: number) { this.n = this.leaf.count = Math.min(NL, leaves); }
  /** Soft contact shadows under heavy things. */
  blobs(add: (x: number, z: number, yaw: number, w: number, l: number, k: number) => void) { for (const w of this.wrecks) if (seen(w.x, w.z, 6)) add(w.x, w.z, w.yaw, 2.3, 5, 0.75); for (const b of this.bodies) if (b.y < 0.9 && this.defs[b.type]!.m > 3 && seen(b.x, b.z, 2)) add(b.x, b.z, 0, 1.1, 1.1, 0.6); }
  clear() { this.bodies = []; this.wrecks = []; this.lamps = []; this.kits = []; this.taken.clear(); this.dark = 0; this.known.clear(); this.felled.clear(); for (let i = 0; i < NL; i++) this.L.p[i * 3 + 1] = -99; }
  sync(chunks: Map<string, Chunk>, cx: number, cz: number) {
    const live = new Set(chunks.values()); this.bodies = this.bodies.filter((b) => live.has(b.chunk)); this.wrecks = this.wrecks.filter((w) => live.has(w.chunk)); this.kits = this.kits.filter((k) => live.has(k.chunk));
    for (const c of live) if (!this.known.has(c)) {
      for (const s of c.spawns) { const q = { x: s.x, z: s.z }; collide(q, 0.32); if (Math.hypot(q.x - cx, q.z - cz) < 8.5) continue; if (s.type === "fix") { const key = `${s.x.toFixed(1)},${s.z.toFixed(1)}`; if ((this.taken.get(key) ?? -999) < this.clock - 240) { collide(q, 0.5); this.kits.push({ x: q.x, z: q.z, yaw: s.yaw, key, chunk: c }); } continue; } const e = this.defs[s.type]!.e, lay = s.type === "bottle" || s.type === "tin" || (s.type === "can" && s.seed > 0.7) || (s.type === "bin" && s.seed > 0.86), o = new THREE.Quaternion().setFromEuler(new THREE.Euler(lay ? Math.PI / 2 : 0, s.yaw, 0, "YXZ")); this.bodies.push({ type: s.type, x: q.x, y: groundY(q.x, q.z) + (lay ? e[2] : e[1]), z: q.z, q: o, vx: 0, vy: 0, vz: 0, w: new THREE.Vector3(), awake: false, chunk: c, cd: 0, col: s.type === "bin" ? new THREE.Color(...BIN[Math.floor(s.seed * 5)]!).multiplyScalar(1.9) : new THREE.Color(1, 1, 1).multiplyScalar(0.8 + s.seed * 0.4) }); }
      for (const s of c.cars) { if (Math.hypot(s.x - cx, s.z - cz) < 9) continue; const pal: C[] = [[0.32, 0.05, 0.04], [0.35, 0.36, 0.37], [0.05, 0.08, 0.16], [0.03, 0.03, 0.035], [0.5, 0.49, 0.45], [0.09, 0.17, 0.13], [0.42, 0.3, 0.08]]; this.wrecks.push({ x: s.x, z: s.z, yaw: s.yaw, vx: 0, vz: 0, w: 0, chunk: c, col: new THREE.Color(...pal[Math.floor(s.seed * 7)]!), cd: 0, roof: 0, alarm: 0, armed: (s.seed * 13) % 1 < 0.3, drive: 0, turn: 0, smash: 0 }); }
    }
    this.known = live; this.lamps = []; for (const c of live) for (const l of c.lamps) { const f = this.felled.get(l.key); this.lamps.push(f ?? { l, a: 0, v: 0, fx: 0, fz: 0, down: false, on: l.seed < 0.1 ? 0 : 1 }); } if (this.lamps.length > MAXL) this.lamps.length = MAXL;
    const count: Record<string, number> = {}; this.bodies = this.bodies.filter((b) => (count[b.type] = (count[b.type] ?? 0) + 1) <= this.defs[b.type]!.n); if (this.wrecks.length > 60) this.wrecks.length = 60;
  }
  /** Lit head position of a lamp and its current strength (flicker included). */
  head(s: LampState, out: THREE.Vector3): number { const t = U.uTime.value, f = s.l.seed; out.set(s.l.x + s.l.dx * 1.15, 5.25, s.l.z + s.l.dz * 1.15); if (s.down) return 0; return (1 - this.dark) * s.on * (f > 0.86 ? (Math.sin(t * 13 + f * 90) * Math.sin(t * 4.7 + f * 50) > -0.25 ? 1 : 0.12) : 1); }
  /** Throws loose things and abandoned cars away from an explosion. */
  blast(x: number, z: number, r: number) {
    const R = () => Math.random() - 0.5; for (const b of this.bodies) { const dx = b.x - x, dz = b.z - z, l = Math.max(0.1, Math.hypot(dx, dz)); if (l > r * 1.4) continue; const f = ((1.4 - l / r) * 11) / (1 + this.defs[b.type]!.m * 0.06); b.vx = (dx / l) * f; b.vy = f * 0.7; b.vz = (dz / l) * f; b.w.set(R(), R(), R()).multiplyScalar(f * 2); b.awake = true; }
    for (const w of this.wrecks) { const dx = w.x - x, dz = w.z - z, l = Math.max(0.1, Math.hypot(dx, dz)); if (l > r * 1.3) continue; const f = (1.3 - l / r) * 7; w.vx += (dx / l) * f; w.vz += (dz / l) * f; w.w += R() * f * 0.6; w.col.lerp(gc.setRGB(0.02, 0.02, 0.02), 0.7); }
  }
  update(dt: number, car: CarBody, cam: THREE.Vector3, wind: THREE.Vector2, shove: (k: number) => void, push: (dx: number, dz: number) => void) {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), sp = Math.hypot(car.vx, car.vz), t0 = (this.clock += dt); this.glows.count = 0;
    // --- repair boxes
    let kn = 0, got: Fix | null = null; for (const k of this.kits) { const dx = k.x - car.x, dz = k.z - car.z; if (Math.abs(dx * fz - dz * fx) < car.hw + 0.55 && Math.abs(dx * fx + dz * fz) < car.hl + 0.55) got = k; if (kn >= 24 || !seen(k.x, k.z, 2)) continue; dummy.position.set(k.x, groundY(k.x, k.z), k.z); dummy.rotation.set(0, k.yaw, 0, "YXZ"); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); this.box.setMatrixAt(kn, dummy.matrix); this.sign.setMatrixAt(kn++, dummy.matrix); const q = 0.05 + 0.02 * Math.sin(t0 * 2 + k.x); this.glows.put(k.x, k.z, 0, 1.9, 1.9, q * 0.35, q * 1.4, q * 0.6); }
    this.box.count = this.sign.count = kn; send(this.box); send(this.sign); if (got && this.ev.fix(got)) { this.taken.set(got.key, t0); this.kits.splice(this.kits.indexOf(got), 1); }
    // --- rigid bodies
    const cnt: Record<string, number> = {};
    for (const b of this.bodies) {
      const d = this.defs[b.type]!, dx = b.x - car.x, dz = b.z - car.z; b.cd -= dt;
      if (dx * dx + dz * dz < 12) {
        const lx = dx * fz - dz * fx, lz = dx * fx + dz * fz, r = Math.min(d.e[0], d.e[2]) * 0.8, ex = car.hw + r - Math.abs(lx), ez = car.hl + r - Math.abs(lz);
        if (ex > 0 && ez > 0 && b.y < 1.5) {
          const small = d.m < 1; if (ez < ex) { const s = Math.sign(lz || 1); b.x += fx * ez * s; b.z += fz * ez * s; } else { const s = Math.sign(lx || 1); b.x += fz * ex * s; b.z -= fx * ex * s; }
          if (sp > 0.6) { const k = small ? 0.9 : 1.12, sd = Math.sign(lx || 1) * (Math.abs(lx) / car.hw) * sp * 0.3; b.vx = car.vx * k + fz * sd; b.vz = car.vz * k - fx * sd; b.vy = Math.max(b.vy, Math.min(6.5, sp * (0.14 + Math.random() * 0.2))); b.w.set(fz, 0, -fx).multiplyScalar(sp * (0.5 + Math.random() * 0.5)).add(tv.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(sp * 0.7)); b.awake = true; if (b.cd < 0) { b.cd = 0.5; this.ev.knock(b.type, b.x, b.z, sp); if (d.m > 3) shove(1 - Math.min(0.06, d.m * 0.004)); } }
        }
      }
      if (b.awake) {
        b.vy -= 12 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const w = b.w.length(); if (w > 1e-3) { tq.setFromAxisAngle(tv.copy(b.w).divideScalar(w), w * dt); b.q.premultiply(tq).normalize(); }
        const n = { x: 0, z: 0 }, p = { x: b.x, z: b.z }; if (collide(p, d.e[0] * 0.8, n)) { b.x = p.x; b.z = p.z; const k = b.vx * n.x + b.vz * n.z; if (k < 0) { b.vx -= 1.35 * k * n.x; b.vz -= 1.35 * k * n.z; b.w.multiplyScalar(0.7); if (k < -3 && b.cd < 0) { b.cd = 0.3; this.ev.knock(b.type, b.x, b.z, -k * 0.6); } } }
        const m = mtx.makeRotationFromQuaternion(b.q).elements, ys = [m[1]!, m[5]!, m[9]!], h = Math.abs(ys[0]!) * d.e[0] + Math.abs(ys[1]!) * d.e[1] + Math.abs(ys[2]!) * d.e[2], g = groundY(b.x, b.z) + h;
        if (b.y < g) {
          b.y = g; const hit = -b.vy; if (hit > 1.4) { b.vy = hit * 0.32; if (hit > 3 && b.cd < 0) { b.cd = 0.3; this.ev.knock(b.type, b.x, b.z, hit * 0.5); } } else b.vy = 0;
          const f = Math.exp(-2.6 * dt); b.vx *= f; b.vz *= f; const e = d.e[0]; tv.set(b.vz / e, 0, -b.vx / e).multiplyScalar(0.5); b.w.lerp(tv, 1 - Math.exp(-6 * dt));
          const v2 = b.vx * b.vx + b.vz * b.vz; if (v2 < 2.5) { let k = 0; for (let i = 1; i < 3; i++) if (Math.abs(ys[i]!) > Math.abs(ys[k]!)) k = i; const ax = tv.set(m[k * 4]!, m[k * 4 + 1]!, m[k * 4 + 2]!).multiplyScalar(Math.sign(ys[k]!)); const c = ax.clone().cross(new THREE.Vector3(0, 1, 0)); b.w.lerp(c.multiplyScalar(9), 1 - Math.exp(-10 * dt)); if (v2 < 0.02 && c.lengthSq() < 0.02 && hit < 0.4) { b.awake = false; b.w.set(0, 0, 0); b.vx = b.vz = b.vy = 0; } }
        }
      }
      if (!seen(b.x, b.z, d.m > 3 ? 4 : 1.5)) continue; const i = (cnt[b.type] = (cnt[b.type] ?? 0) + 1) - 1, me = this.mesh[b.type]!; mtx.compose(tv.set(b.x, b.y, b.z), b.q, one); me.setMatrixAt(i, mtx); me.setColorAt(i, b.col);
    }
    for (const [k, me] of Object.entries(this.mesh)) { me.count = cnt[k] ?? 0; send(me); }
    // --- abandoned cars: heavy, but they give way
    const give = clamp(0.65 / car.push ** 0.7, 0.1, 0.85); let wn = 0; this.wrecks.forEach((w) => {
      if (w.alarm > 0) { const was = w.alarm; w.alarm = Math.max(0, w.alarm - dt); if (Math.floor(was / 0.8) !== Math.floor(w.alarm / 0.8)) this.ev.beep(w.x, w.z); if (w.alarm % 0.8 < 0.4) for (const [a, b] of [[1, 2.4], [-1, 2.4], [1, -2.4], [-1, -2.4]] as const) this.glows.put(w.x + Math.cos(w.yaw) * a + Math.sin(w.yaw) * b, w.z - Math.sin(w.yaw) * a + Math.cos(w.yaw) * b, 0, 1.2, 1.2, 0.9, 0.38, 0.04); }
      if (w.drive > 0) { w.drive -= dt; w.yaw += w.turn * dt; w.vx = Math.sin(w.yaw) * 17; w.vz = Math.cos(w.yaw) * 17; w.w = 0; this.glows.put(w.x + Math.sin(w.yaw) * 8, w.z + Math.cos(w.yaw) * 8, w.yaw, 2.6, 7, 0.9, 0.8, 0.62); }
      w.cd -= dt; const dx = w.x - car.x, dz = w.z - car.z; if (dx * dx + dz * dz < 30) for (const a of [car.hl - 0.9, 0, 0.9 - car.hl]) for (const b of [1.35, 0, -1.35]) {
        const px = w.x + Math.sin(w.yaw) * b, pz = w.z + Math.cos(w.yaw) * b, qx = car.x + fx * a, qz = car.z + fz * a, ex = px - qx, ez = pz - qz, l = Math.hypot(ex, ez), o = car.hw + 0.78 - l; if (o <= 0 || l < 1e-3) continue;
        const nx = ex / l, nz = ez / l, rv = (car.vx - w.vx) * nx + (car.vz - w.vz) * nz; w.x += nx * o * (1 - give); w.z += nz * o * (1 - give); push(-nx * o * give, -nz * o * give); if (rv > 0) { if (w.drive > 0) { w.drive = 0; w.smash = rv; } w.vx += nx * rv * (1 - give) * 1.5; w.vz += nz * rv * (1 - give) * 1.5; w.w += b * (Math.cos(w.yaw) * nx - Math.sin(w.yaw) * nz) * rv * 0.18; shove(1 - Math.min(0.5, rv * 0.035)); if (w.cd < 0 && rv > 1.5) { w.cd = 0.5; this.ev.carHit(rv, (px + qx) / 2, (pz + qz) / 2, w); } }
      }
      const f = Math.exp(-3.2 * dt); w.x += w.vx * dt; w.z += w.vz * dt; w.yaw += w.w * dt; w.vx *= f; w.vz *= f; w.w *= f; for (const b of [1.35, -1.35]) { const p = { x: w.x + Math.sin(w.yaw) * b, z: w.z + Math.cos(w.yaw) * b }, q = { ...p }, n = { x: 0, z: 0 }; if (collide(q, 0.86, n)) { w.x += q.x - p.x; w.z += q.z - p.z; if (w.drive > 0 && Math.abs(w.vx * n.x + w.vz * n.z) > 4) { w.drive = 0; w.smash = 15; w.vx *= -0.15; w.vz *= -0.15; w.w = (Math.random() - 0.5) * 3; } } }
      if (!seen(w.x, w.z, 6)) return; const i = wn++; const hy = (groundY(w.x + Math.cos(w.yaw) * 0.76, w.z - Math.sin(w.yaw) * 0.76) - groundY(w.x - Math.cos(w.yaw) * 0.76, w.z + Math.sin(w.yaw) * 0.76)) / 1.52, y = (groundY(w.x + Math.cos(w.yaw) * 0.76, w.z - Math.sin(w.yaw) * 0.76) + groundY(w.x - Math.cos(w.yaw) * 0.76, w.z + Math.sin(w.yaw) * 0.76)) / 2;
      dummy.position.set(w.x, y, w.z); dummy.rotation.set(0, w.yaw, hy, "YXZ"); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); this.wb.setMatrixAt(i, dummy.matrix); this.wt.setMatrixAt(i, dummy.matrix); this.wb.setColorAt(i, w.col);
    });
    this.wb.count = this.wt.count = wn; send(this.wb); send(this.wt);
    // --- lamps
    uDark.value = this.dark;
    const hp = new THREE.Vector3(), lc = new THREE.Color();
    let ln = 0; this.lamps.forEach((s) => {
      const dx = s.l.x - car.x, dz = s.l.z - car.z; if (!s.l.bare && !s.down && dx * dx + dz * dz < 9) { const lx = dx * fz - dz * fx, lz = dx * fx + dz * fz; if (Math.abs(lx) < car.hw + 0.1 && Math.abs(lz) < car.hl + 0.1) { if (sp > 3.5) { s.down = true; s.fx = car.vx / sp; s.fz = car.vz / sp; s.v = 0.8 + sp * 0.06; this.felled.set(s.l.key, s); this.ev.lamp(s.l.x, s.l.z); shove(0.82); } else { const k = car.hl + 0.1 - Math.abs(lz); push(-fx * k * Math.sign(lz), -fz * k * Math.sign(lz)); shove(0.3); } } }
      if (s.down && s.a < 1.5) { s.v += Math.sin(s.a + 0.15) * 5 * dt; s.a += s.v * dt; if (s.a >= 1.5) { s.a = 1.5; s.v = 0; } }
      if (s.l.bare || !seen(s.l.x, s.l.z, 7)) return; const i = ln++; dummy.position.set(s.l.x, 0.05, s.l.z); dummy.scale.set(1, 1, 1); dummy.quaternion.setFromAxisAngle(tv.set(0, 1, 0), Math.atan2(s.l.dx, s.l.dz)); if (s.a) dummy.quaternion.premultiply(tq.setFromAxisAngle(tv.set(s.fz, 0, -s.fx).normalize(), s.a)); dummy.updateMatrix(); this.lp.setMatrixAt(i, dummy.matrix); this.lh.setMatrixAt(i, dummy.matrix); const k = this.head(s, hp); lc.setRGB(k, k, k); this.lh.setColorAt(i, lc);
    });
    this.lp.count = this.lh.count = ln; send(this.lp); send(this.lh);
    // --- leaves
    const { p, v, r, w, s, awake } = this.L, gust = Math.max(0, Math.sin(U.uTime.value * 0.37) * Math.sin(U.uTime.value * 0.23 + 1) - 0.35) * 4;
    let moved = false; for (let i = 0; i < this.n; i++) {
      const a = i * 3; let fresh = false, dx = p[a]! - car.x, dz = p[a + 2]! - car.z; const f = dx * fx + dz * fz;
      if (p[a + 1]! < -50 || dx * dx + dz * dz > 46 * 46 || f < -20) { fresh = true; // reuse behind the car, ahead of it
        const q = { x: 0, z: 0 }; const first = p[a + 1]! < -50; const d = first ? 2 + Math.random() * 40 : 26 + Math.random() * 18, an = car.yaw + (Math.random() - 0.5) * (first ? 6 : 1.1); q.x = car.x + Math.sin(an) * d; q.z = car.z + Math.cos(an) * d; collide(q, 0.15 + Math.random() * 0.8); p[a] = q.x; p[a + 2] = q.z; p[a + 1] = groundY(q.x, q.z) + 0.012; v[a] = v[a + 1] = v[a + 2] = 0; r[a] = -Math.PI / 2 + (Math.random() - 0.5) * 0.3; r[a + 1] = Math.random() * 6.28; r[a + 2] = 0; awake[i] = 0; w[a] = w[a + 1] = w[a + 2] = 0; dx = q.x - car.x; dz = q.z - car.z;
      }
      const lx = dx * fz - dz * fx, near = Math.abs(lx) < 2.1 && f > -4.6 && f < 2.6 && p[a + 1]! < 2.2;
      if (near && sp > 2.5) { const k = sp * dt * (1 - Math.abs(lx) / 2.4); v[a]! += (car.vx * 0.8 + fz * Math.sign(lx) * sp * 0.35 + (Math.random() - 0.5) * sp) * k * 0.35; v[a + 2]! += (car.vz * 0.8 - fx * Math.sign(lx) * sp * 0.35 + (Math.random() - 0.5) * sp) * k * 0.35; v[a + 1]! += (0.5 + Math.random()) * sp * k * 0.5; w[a] = (Math.random() - 0.5) * 16; w[a + 1] = (Math.random() - 0.5) * 14; w[a + 2] = (Math.random() - 0.5) * 16; awake[i] = 1; }
      else if (!awake[i] && gust > 0.2 && Math.random() < gust * dt * 0.5) { awake[i] = 1; v[a + 1] = 0.5 + Math.random() * 1.4; v[a] = wind.x * 1.6; v[a + 2] = wind.y * 1.6; w[a] = (Math.random() - 0.5) * 10; w[a + 2] = (Math.random() - 0.5) * 10; }
      if (awake[i]) {
        const dr = Math.exp(-1.7 * dt), t = U.uTime.value * 3 + i; v[a] = v[a]! * dr + (wind.x * (0.5 + gust) + Math.sin(t) * 1.4) * dt; v[a + 2] = v[a + 2]! * dr + (wind.y * (0.5 + gust) + Math.cos(t * 0.8) * 1.4) * dt; v[a + 1] = v[a + 1]! * Math.exp(-2.4 * dt) - 3.4 * dt + Math.sin(t * 1.7) * dt; const q = { x: p[a]! + v[a]! * dt, z: p[a + 2]! + v[a + 2]! * dt }; if (collide(q, 0.1)) { v[a]! *= 0.3; v[a + 2]! *= 0.3; } p[a] = q.x; p[a + 2] = q.z; p[a + 1]! += v[a + 1]! * dt; for (let k = 0; k < 3; k++) { r[a + k]! += w[a + k]! * dt; w[a + k]! *= Math.exp(-0.7 * dt); }
        const g = groundY(q.x, q.z) + 0.012; if (p[a + 1]! < g) { p[a + 1] = g; v[a + 1] = 0; const fr = Math.exp(-6 * dt); v[a]! *= fr; v[a + 2]! *= fr; w[a] = w[a + 2] = 0; r[a] = damp(r[a]! % 6.283, -Math.PI / 2, 14, dt); r[a + 2] = damp(r[a + 2]! % 6.283, 0, 14, dt); if (v[a]! ** 2 + v[a + 2]! ** 2 < 0.02 && Math.abs(r[a]! + Math.PI / 2) < 0.1) awake[i] = 0; }
      }
      if (!awake[i] && !fresh && !near) continue; moved = true; dummy.position.set(p[a]!, p[a + 1]!, p[a + 2]!); dummy.rotation.set(r[a]!, r[a + 1]!, r[a + 2]!, "YXZ"); dummy.scale.setScalar(s[i]!); dummy.updateMatrix(); this.leaf.setMatrixAt(i, dummy.matrix);
    }
    if (moved) send(this.leaf); void cam; void smooth; void clamp;
  }
}
