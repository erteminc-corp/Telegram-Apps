// People and the infected: one instanced, GPU-skinned draw per body type.
// Poses are computed on the CPU for a 17-bone rig and sent as a bone texture.
import * as THREE from "three";
import { peopleMeta } from "./assets";
import { CURB, SW, VIEW, blockOnWay, blockRect, wayTo, collide, colOf, groundY, mover, rayWall, rowOf, seen, shadowOnly, xStreet, xWidth, zStreet, zWidth } from "./city";
import { U } from "./materials";
import { angDiff, clamp, damp, hash, lerp, pick, rng, smooth } from "./util";

const NB = 17, TEX = NB * 3 + 5, MAX = 64;
const [PEL, SPI, CHE, NEC, HEA, UAL, LAL, HAL, UAR, LAR, HAR, THL, CAL, FOL, THR, CAR_, FOR] = Array.from({ length: NB }, (_, i) => i) as number[] as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
const PARENT = [-1, PEL, SPI, CHE, NEC, CHE, UAL, LAL, CHE, UAR, LAR, PEL, THL, CAL, PEL, THR, CAR_];
type State = "wait" | "walk" | "flee" | "wander" | "chase" | "attack" | "caught" | "turn" | "fly" | "down";
export interface Agent {
  body: number; zombie: boolean; state: State; x: number; y: number; z: number; yaw: number; spd: number; want: number; phase: number; t: number; seed: number; runner: boolean; cw: number;
  vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; wx: number; wy: number; wz: number; blood: number; scale: number; foe: Agent | null; voice: number; dead: boolean; crawl: boolean; pal: Float32Array; tx: number; tz: number; turn: number; hitCd: number; nav: number; px: number; pz: number; free: boolean; stuck: number; hold: number;
  /** Life; giants have a lot of it. lure: belongs to a random event and always comes for the car. */
  hp: number; brute: boolean; lure: boolean; arms: boolean; aim: number; kick: number; stalk: boolean; falls: boolean; rises: boolean; shown: boolean;
}
export type How = "shot" | "blast" | "cut" | "ram";
export interface CrowdEvents { hit(a: Agent, speed: number): void; scream(a: Agent, kind: "panic" | "caught"): void; groan(a: Agent, attack: boolean): void; claw(a: Agent): void; step(a: Agent): void; turned(a: Agent): void; killed(a: Agent, how: How): void; fell(a: Agent, speed: number): void; rammed(a: Agent, speed: number): void }
export interface CarBody { x: number; z: number; yaw: number; vx: number; vz: number; speed: number; hl: number; hw: number; push: number; shove(k: number): void }

type M = Float32Array; // 3x4 row-major
const mat = (): M => new Float32Array(12);
function mul(o: M, a: M, b: M) {
  for (let r = 0; r < 3; r++) { const i = r * 4, x = a[i]!, y = a[i + 1]!, z = a[i + 2]!; for (let c = 0; c < 4; c++) o[i + c] = x * b[c]! + y * b[4 + c]! + z * b[8 + c]! + (c === 3 ? a[i + 3]! : 0); }
}
/** Rotation (Y * X * Z order) about a pivot, plus optional translation. */
function rot(o: M, x: number, y: number, z: number, p: readonly number[], tx = 0, ty = 0, tz = 0) {
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  o[0] = cy * cz + sy * sx * sz; o[1] = -cy * sz + sy * sx * cz; o[2] = sy * cx; o[4] = cx * sz; o[5] = cx * cz; o[6] = -sx; o[8] = -sy * cz + cy * sx * sz; o[9] = sy * sz + cy * sx * cz; o[10] = cy * cx;
  const [a, b, c] = p as [number, number, number]; o[3] = a + tx - (o[0]! * a + o[1]! * b + o[2]! * c); o[7] = b + ty - (o[4]! * a + o[5]! * b + o[6]! * c); o[11] = c + tz - (o[8]! * a + o[9]! * b + o[10]! * c);
}
const SKIN = [[0.78, 0.56, 0.44], [0.68, 0.47, 0.35], [0.5, 0.33, 0.24], [0.84, 0.64, 0.53], [0.34, 0.22, 0.16]], ZSKIN = [[0.42, 0.46, 0.36], [0.5, 0.48, 0.4], [0.36, 0.4, 0.38]];
const TOPS = [[0.45, 0.1, 0.09], [0.12, 0.2, 0.34], [0.55, 0.52, 0.44], [0.12, 0.13, 0.14], [0.16, 0.28, 0.2], [0.6, 0.42, 0.12], [0.3, 0.22, 0.32], [0.62, 0.6, 0.58], [0.2, 0.32, 0.4]], PANTS = [[0.1, 0.13, 0.2], [0.09, 0.09, 0.1], [0.27, 0.23, 0.17], [0.18, 0.2, 0.22]], HAIR = [[0.05, 0.035, 0.025], [0.14, 0.08, 0.04], [0.35, 0.24, 0.12], [0.3, 0.3, 0.3], [0.22, 0.07, 0.03]];

export class Crowd {
  agents: Agent[] = []; max = 40; heat = 0; private tex: THREE.DataTexture; private data: Float32Array; private near: THREE.Mesh[] = []; private cast: THREE.Mesh[] = []; private far: THREE.Mesh[] = []; private joints: number[][][]; private sexes: string[]; private r = rng((Math.random() * 1e9) | 0);
  private w = Array.from({ length: NB }, mat); private l = mat(); private tmp = mat(); private fix: number[][];
  constructor(geos: Record<string, THREE.BufferGeometry>, scene: THREE.Scene, private ev: CrowdEvents) {
    const chars = Object.entries(peopleMeta.chars); this.joints = chars.map(([, c]) => c.joints); this.sexes = chars.map(([, c]) => c.sex);
    // angle that brings the A-pose arm down to the side
    this.fix = this.joints.map((j) => { const a = j[UAL]!, b = j[LAL]!; return [Math.atan2(a[1]! - b[1]!, b[0]! - a[0]!) - 1.42]; });
    this.data = new Float32Array(TEX * MAX * 4); this.tex = new THREE.DataTexture(this.data as Float32Array<ArrayBuffer>, TEX, MAX, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    const geo = (n: string) => { const g = new THREE.InstancedBufferGeometry(), q = geos[n]!; g.index = q.index; for (const k of Object.keys(q.attributes)) g.setAttribute(k, q.attributes[k]!); g.instanceCount = 0; return g; };
    const make = (b: number): [THREE.Material, THREE.Material] => {
      const u = { uBones: { value: this.tex }, uRow: { value: 0 }, uMouth: { value: chars[b]![1].height - 0.19 } };
      const vert = (v: string, depth: boolean) => v.replace("#include <common>", `#include <common>
        attribute vec4 aBone,aWeight; attribute vec2 aInfo; uniform sampler2D uBones; uniform float uRow; varying vec3 vRest; varying vec2 vInfo; flat varying int vRow;
        mat4 boneM(float b){ int x=int(b)*3,y=int(uRow)+gl_InstanceID; return transpose(mat4(texelFetch(uBones,ivec2(x,y),0),texelFetch(uBones,ivec2(x+1,y),0),texelFetch(uBones,ivec2(x+2,y),0),vec4(0.,0.,0.,1.))); }`)
        .replace(depth ? "#include <begin_vertex>" : "#include <beginnormal_vertex>", `mat4 sk=boneM(aBone.x)*aWeight.x+boneM(aBone.y)*aWeight.y+boneM(aBone.z)*aWeight.z+boneM(aBone.w)*aWeight.w; ${depth ? "" : "vec3 objectNormal=mat3(sk)*normal;"} ${depth ? "vec3 transformed=(sk*vec4(position,1.)).xyz;" : ""}`)
        .replace("#include <begin_vertex>", "vec3 transformed=(sk*vec4(position,1.)).xyz; vRest=position; vInfo=aInfo; vRow=int(uRow)+gl_InstanceID;");
      const m = new THREE.MeshLambertMaterial();
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, U, u); sh.vertexShader = vert(sh.vertexShader, false);
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest; varying vec2 vInfo; flat varying int vRow; uniform sampler2D uBones,uNoise; float gRough;")
          .replace("#include <color_fragment>", `int reg=int(vInfo.x+.5); vec4 A=texelFetch(uBones,ivec2(${NB * 3},vRow),0),B=texelFetch(uBones,ivec2(${NB * 3 + 1},vRow),0),C=texelFetch(uBones,ivec2(${NB * 3 + 2},vRow),0),D=texelFetch(uBones,ivec2(${NB * 3 + 3},vRow),0);
            float blood=A.a,sd=B.a,zz=C.a; vec2 ru=vec2(vRest.x+vRest.z*.7,vRest.y); vec4 n1=texture2D(uNoise,ru*1.1+sd),n2=texture2D(uNoise,ru*4.3+sd*3.); vec3 col; gRough=.78;
            if(reg==0){ col=A.rgb*(.86+.3*n2.g); col=mix(col,col*vec3(1.12,.78,.74),(1.-zz)*smoothstep(.4,.7,n1.g)*.5); col=mix(col,vec3(.16,.13,.15),zz*smoothstep(.55,.7,n1.r)*.55); gRough=.48; }
            else if(reg==1){ float pat=D.a; col=B.rgb; if(pat>.7) col*=mix(.55,1.,step(.5,fract(vRest.y*13.))); else if(pat>.5) col*=mix(.6,1.,step(.5,fract(vRest.y*9.)))*mix(.6,1.,step(.5,fract(vRest.x*9.+.25))); if(pat<.18) col*=mix(1.,.45,smoothstep(.012,.006,abs(vRest.x))*step(0.,vRest.z)); col*=.72+.5*n2.b; }
            else if(reg==2) col=C.rgb*(.7+.5*n2.b); else if(reg==3){ col=vec3(.045,.04,.038); gRough=.4; } else if(reg==4){ col=D.rgb*(.55+.8*texture2D(uNoise,vec2(vRest.x*9.+vRest.z*5.,vRest.y*.6)).a); gRough=.5; } else { col=mix(vec3(.75),vec3(.62,.60,.42),zz); gRough=.12; }
            float mouth=exp(-pow(length((vRest-vec3(0.,uMouth,.11))*vec3(24.,24.,8.)),2.))*zz; float bl=smoothstep(.70,.75,n1.b*.5+n2.a*.25+n1.a*.25+blood*.135+mouth*.6); bl*=step(.02,blood); col=mix(col,vec3(.16,.010,.008)*(.7+.6*n2.r),bl*.93); gRough=mix(gRough,.34,bl);
            col*=mix(1.,.7,zz*n1.r); diffuseColor.rgb=col*mix(.35,1.,vInfo.y);`)
          .replace("#include <roughnessmap_fragment>", "float roughnessFactor=gRough*mix(1.,.85,uRainW);").replace("uniform sampler2D uBones,uNoise;", "uniform sampler2D uBones,uNoise; uniform float uRainW,uMouth;");
        sh.uniforms.uRainW = U.uRain;
      }; m.customProgramCacheKey = () => "crowd";
      const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); d.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u); sh.vertexShader = vert(sh.vertexShader, true); }; d.customProgramCacheKey = () => "crowdDepth";
      m.userData.u = u; return [m, d];
    };
    // near bodies use the full mesh, but cast the shadow of the light one
    const put = (g: THREE.BufferGeometry, [m, d]: [THREE.Material, THREE.Material], shadow: boolean) => { const o = new THREE.Mesh(g, m); o.customDepthMaterial = d; o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = true; scene.add(o); return o; };
    chars.forEach(([name], b) => { const n = make(b); this.near.push(put(geo(name), n, false)); const c = put(geo(`${name}:far`), n, true); shadowOnly(c, true); this.cast.push(c); const f = put(geo(`${name}:far`), make(b), true); mover(f); this.far.push(f); });
  }
  sex(a: Agent) { return this.sexes[a.body]!; }
  palette(a: Agent) {
    if (a.arms) { a.pal.set([0.5, 0.36, 0.28, a.blood * 0.4, 0.085, 0.1, 0.05, 0.3, 0.07, 0.085, 0.045, 0, 0.05, 0.05, 0.04, 0.3]); return; } if (a.stalk) { a.pal.set([0.42, 0.42, 0.4, 0.2, 0.02, 0.02, 0.022, 0.3, 0.015, 0.015, 0.018, 1, 0.05, 0.05, 0.04, 0.3]); return; }
    const r = rng((a.seed * 1e9) | 0), p = a.pal, s = pick(r, a.zombie ? ZSKIN : SKIN), t = pick(r, TOPS), q = pick(r, PANTS), h = pick(r, HAIR), k = a.zombie ? 0.7 : 1; r();
    p.set([s[0]!, s[1]!, s[2]!, a.blood, t[0]! * k, t[1]! * k, t[2]! * k, a.seed * 7.3 % 1, q[0]! * k, q[1]! * k, q[2]! * k, a.zombie ? 1 : 0, h[0]!, h[1]!, h[2]!, r()]);
  }
  make(x: number, z: number, zombie: boolean, body = -1): Agent {
    const r = this.r, a: Agent = { body: body >= 0 ? body : Math.floor(r() * this.near.length), zombie, state: zombie ? "wander" : "walk", x, y: groundY(x, z), z, yaw: r() * 6.28, spd: 0, want: 0, phase: r() * 6.28, t: r() * 4, seed: r(), runner: zombie && r() < 0.16 + this.heat * 0.25, cw: r() < 0.5 ? 1 : -1, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, blood: zombie ? 0.25 + r() * 0.75 : 0, scale: 0.95 + r() * 0.1, foe: null, voice: 1 + r() * 6, dead: false, crawl: zombie && r() < 0.07, pal: new Float32Array(16), tx: x, tz: z, turn: 0, hitCd: 0, nav: 0, px: x, pz: z, free: true, stuck: 0, hold: 0, hp: 100, brute: false, lure: false, arms: false, aim: 0, kick: 0, stalk: false, falls: false, rises: false, shown: false };
    this.palette(a); this.agents.push(a); return a;
  }
  clear() { this.agents.length = 0; }
  /** A big one that bullets wear down slowly. */
  giant(x: number, z: number, body = -1): Agent { const a = this.make(x, z, true, body); a.brute = a.lure = true; a.hp = 1500; a.scale = 1.55; a.runner = a.crawl = false; a.state = "chase"; a.blood = 0.9; this.palette(a); return a; }
  /** Someone who stands and waits by the road. */
  waiting(x: number, z: number, body = -1): Agent { const a = this.make(x, z, false, body); a.state = "wait"; a.lure = true; return a; }
  remove(a: Agent) { const i = this.agents.indexOf(a); if (i >= 0) this.agents.splice(i, 1); }
  alive(a: Agent | null): a is Agent { return !!a && !a.dead && a.state !== "fly" && a.state !== "down" && a.state !== "turn" && this.agents.includes(a); }
  /** Damage from a gun. The dead fall the way the bullet flew. */
  shoot(a: Agent, dmg: number, dx: number, dz: number) { if (!standing(a)) return; a.hp -= dmg; a.blood = Math.min(1, a.blood + 0.12); a.pal[3] = a.stalk ? 0.2 : a.blood; a.spd *= a.brute ? 0.94 : 0.5; if (a.hp <= 0) { this.throw(a, dx * 3, 1.2, dz * 3, 3); this.ev.killed(a, "shot"); } }
  blast(x: number, z: number, r: number): number { let n = 0; for (const a of [...this.agents]) { if (!a.zombie || !standing(a)) continue; const dx = a.x - x, dz = a.z - z, l = Math.hypot(dx, dz); if (l > r) continue; a.hp -= 700 * (1 - (0.6 * l) / r); a.blood = 1; if (!a.stalk) a.pal[3] = 1; if (a.hp > 0) continue; const f = (1.3 - l / r) * 9, q = Math.max(l, 0.2); n++; this.throw(a, (dx / q) * f, f * 0.7, (dz / q) * f, f); this.ev.killed(a, "blast"); } return n; }
  throw(a: Agent, vx: number, vy: number, vz: number, spin: number) { const r = this.r; a.state = "fly"; a.t = 0; a.foe = null; a.vx = vx; a.vy = vy; a.vz = vz; a.wx = (r() - 0.3) * spin; a.wy = (r() - 0.5) * spin; a.wz = (r() - 0.5) * spin * 0.7; }
  /** Saws on the bumper: how sharp and how much wider than the car. Zero means none. */
  blades = 0; bladeW = 0;
  /** Matrices of the bones of the one who follows, for the things hung on them. */
  hang = { head: new THREE.Matrix4(), spine: new THREE.Matrix4(), on: false };
  /** Random spot on a street or pavement at a distance the fog can hide. */
  spot(cx: number, cz: number, dx: number, dz: number, near: number, far: number): [number, number] | null {
    const r = this.r;
    for (let k = 0; k < 14; k++) {
      const d = lerp(near, far, r()), a = Math.atan2(dx, dz) + (r() - 0.5) * (r() < 0.75 ? 1.5 : 6.28), px = cx + Math.sin(a) * d, pz = cz + Math.cos(a) * d; let x: number, z: number;
      if (r() < 0.5) { const j = rowOf(pz + 20), h = zWidth(j) / 2 - 0.7; z = zStreet(j) + (r() * 2 - 1) * h; x = px; } else { const j = rowOf(pz), i = colOf(px + 20, j), h = xWidth(i, j) / 2 - 0.7; x = xStreet(i, j) + (r() * 2 - 1) * h; z = pz; }
      const e = Math.hypot(x - cx, z - cz); if (e < near || e > far + 25) continue; const q = { x, z }; if (collide(q, 0.5)) continue; return [x, z];
    }
    return null;
  }
  populate(car: CarBody, near: number, budget: number) {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), r = this.r;
    this.agents = this.agents.filter((a) => { const dx = a.x - car.x, dz = a.z - car.z, d = Math.hypot(dx, dz), f = (dx * fx + dz * fz) / (d || 1); return a.lure ? d < 150 : d < VIEW.far + 14 && !(d > 34 && f < -0.2) && !(a.dead && a.t > 14 && f < 0.2); });
    while (budget-- > 0 && this.agents.length < this.max) {
      const s = this.spot(car.x, car.z, fx, fz, near, VIEW.far + 4); if (!s) break;
      if (budget < 1) { const dx = s[0] - car.x, dz = s[1] - car.z, d = Math.hypot(dx, dz); if (d < VIEW.far * 0.9 && (dx * fx + dz * fz) / d > 0.6 && rayWall(car.x, car.z, dx / d, dz / d, d) >= d - 0.5) continue; } // never pop up in plain sight
      const roll = r(), civ = 0.4 - this.heat * 0.2;
      if (roll < civ) this.make(s[0], s[1], false);
      else if (roll < civ + 0.16 && this.agents.length < this.max - 3) { // someone already running for their life
        const p = this.make(s[0], s[1], false); p.state = "flee"; const n = 1 + Math.floor(r() * 3); for (let k = 0; k < n; k++) { const q = { x: s[0] + (r() - 0.5) * 7, z: s[1] + (r() - 0.5) * 7 }; collide(q, 0.4); const z = this.make(q.x, q.z, true); z.state = "chase"; z.foe = p; z.runner = z.runner || r() < 0.5; z.crawl = false; }
      } else if (roll < civ + 0.3 && this.heat > 0.15) { for (let k = 0; k < 4 && this.agents.length < this.max; k++) { const q = { x: s[0] + (r() - 0.5) * 6, z: s[1] + (r() - 0.5) * 6 }; collide(q, 0.4); this.make(q.x, q.z, true); } }
      else this.make(s[0], s[1], true);
    }
  }
  /** Next corner of the pavement loop around the agent's block. */
  private corner(a: Agent) {
    const j = rowOf(a.z), b = blockRect(colOf(a.x, j), j), o = 0.55 + (a.seed * 3 % 1) * 0.75, c = [[b.x0 - o, b.z0 - o], [b.x1 + o, b.z0 - o], [b.x1 + o, b.z1 + o], [b.x0 - o, b.z1 + o]] as const; let k = 0;
    const side = [a.z - (b.z0 - o), b.x1 + o - a.x, b.z1 + o - a.z, a.x - (b.x0 - o)].map(Math.abs); const s = side.indexOf(Math.min(...side)); k = a.cw > 0 ? (s + 1) % 4 : s; const t = c[k]!; a.tx = t[0]; a.tz = t[1];
    if (Math.hypot(a.x - a.tx, a.z - a.tz) < 0.9) { const u = c[(k + a.cw + 4) % 4]!; a.tx = u[0]; a.tz = u[1]; }
  }
  /** Heading to run in: away from danger, but only where the street is open. */
  private open(a: Agent, dx: number, dz: number): [number, number] {
    let best = -9, bx = dx, bz = dz; const hx = Math.sin(a.yaw), hz = Math.cos(a.yaw), base = Math.atan2(dx, dz);
    for (let k = 0; k < 12; k++) { const q = base + (k / 12) * Math.PI * 2, x = Math.sin(q), z = Math.cos(q), w = rayWall(a.x, a.z, x, z, 9), s = x * dx + z * dz + Math.min(1, (w - 0.6) / 7) * 1.5 + (x * hx + z * hz) * 0.35; if (s > best) { best = s; bx = x * Math.max(1, w - 0.7); bz = z * Math.max(1, w - 0.7); } }
    return [a.x + bx, a.z + bz];
  }
  /** Seconds the horn still echoes: the infected come from farther away. */
  horn = 0;
  /** Parked cars people walk around. */
  cars: { x: number; z: number; yaw: number }[] = [];
  update(dt: number, car: CarBody, active: boolean) {
    this.horn -= dt; const n = this.agents.length, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), r = this.r;
    for (let i = 0; i < n; i++) {
      const a = this.agents[i]!; a.t += dt; a.hitCd -= dt; const cdx = car.x - a.x, cdz = car.z - a.z, cd = Math.hypot(cdx, cdz);
      if (a.state === "fly") {
        a.vy -= 13 * dt; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; a.rx += a.wx * dt; a.ry += a.wy * dt; a.rz += a.wz * dt; const wn = { x: 0, z: 0 }, q = { x: a.x, z: a.z };
        if (collide(q, 0.35, wn)) { a.x = q.x; a.z = q.z; const d = a.vx * wn.x + a.vz * wn.z; if (d < 0) { a.vx -= 1.4 * d * wn.x; a.vz -= 1.4 * d * wn.z; } }
        const g = groundY(a.x, a.z); if (a.y < g) { a.y = g; if (a.falls && a.vy < -7) { a.falls = false; this.ev.fell(a, -a.vy); a.vy *= 0.3; } if (a.vy < -3) { a.vy *= -0.28; a.vx *= 0.6; a.vz *= 0.6; a.wx *= 0.4; a.wy *= 0.4; a.wz *= 0.4; } else { a.state = "down"; a.t = 0; a.dead = true; a.vy = 0; a.rx = angDiff(a.rx, 0); a.rz = angDiff(a.rz, 0); a.wx = a.rx > 0 ? 1.52 : -1.52; } }
        continue;
      }
      if (a.state === "down") { if (a.rises && a.t > 0.8) { a.rises = false; a.dead = false; a.state = "turn"; a.t = 1.8; a.ry = 0; a.rz = 0; a.rx = 1.5; a.vx = a.vz = 0; continue; } a.rx = damp(a.rx, a.wx, 9, dt); a.rz = damp(a.rz, 0, 9, dt); const k = Math.exp(-4 * dt); a.x += a.vx * dt; a.z += a.vz * dt; a.vx *= k; a.vz *= k; continue; }
      if (a.state === "turn") { // bitten: lies still, then gets up as one of them
        if (a.t > 3.4) { a.turn = 1; if (!a.zombie) { a.zombie = true; a.blood = 0.8; a.runner = r() < 0.6; this.palette(a); this.ev.turned(a); } }
        a.rx = a.t < 0.7 ? smooth(0, 0.7, a.t) * 1.5 : a.t > 4 ? 1.5 * (1 - smooth(4, 5.4, a.t)) : 1.5; if (a.t > 5.5) { a.state = "wander"; a.rx = 0; a.turn = 0; } continue;
      }
      if (a.state === "wait") { const w = a.arms ? 6 : 3; a.yaw += clamp(angDiff(a.arms ? a.aim : Math.atan2(cdx, cdz), a.yaw), -w * dt, w * dt); a.spd = 0; a.phase += dt * 5; a.kick = Math.max(0, a.kick - dt * 12); }
      // --- being hit by the car
      const lx = -cdx * fz + cdz * fx, lz = -cdx * fx - cdz * fz, rel = car.speed; // car space: x right, z forward
      const saw = this.blades > 0 && a.zombie && lz > car.hl - 0.5 && lz < car.hl + 0.75 && Math.abs(lx) < car.hw + 0.1 + this.bladeW;
      if (active && (saw || (Math.abs(lx) < car.hw + 0.24 && Math.abs(lz) < car.hl + 0.24))) {
        if (saw && a.brute) { a.hp -= this.blades * 420 * dt; if (a.hp <= 0) { this.throw(a, car.vx, 3, car.vz, 6); this.ev.killed(a, "cut"); continue; } }
        else if (saw && rel > -1) { const o = (r() - 0.5) * 3; a.blood = 1; a.pal[3] = 1; this.throw(a, car.vx * 0.8 + fz * o, 3, car.vz * 0.8 - fx * o, 8); this.ev.killed(a, "cut"); continue; }
        if (a.brute) { if (a.hitCd < 0 && Math.abs(rel) > 4) { a.hitCd = 0.6; a.hp -= Math.abs(rel) * 26 * Math.sqrt(car.push); car.shove(0.35); this.ev.rammed(a, Math.abs(rel)); if (a.hp <= 0) { this.throw(a, car.vx * 2, 4, car.vz * 2, 5); this.ev.killed(a, "ram"); continue; } } }
        else if (Math.abs(rel) > 3.2) {
          const s = Math.hypot(car.vx, car.vz), up = 1.6 + s * 0.2 * (0.7 + r() * 0.6), side = Math.sign(lx || 1) * (Math.abs(lx) / car.hw) * s * 0.32; a.state = "fly"; a.t = 0; a.foe = null; a.vx = car.vx * (0.75 + r() * 0.4) + fz * side; a.vz = car.vz * (0.75 + r() * 0.4) - fx * side; a.vy = up; a.wx = (r() - 0.3) * s * 0.9; a.wy = (r() - 0.5) * s * 0.8; a.wz = (r() - 0.5) * s * 0.7; a.blood = Math.min(1, a.blood + 0.45); a.pal[3] = a.blood; this.ev.hit(a, s); continue;
        }
        const px = Math.abs(lx) / car.hw > Math.abs(lz) / car.hl ? Math.sign(lx || 1) : 0, pz = px ? 0 : Math.sign(lz || 1), ex = px ? (car.hw + 0.25 - Math.abs(lx)) * px : 0, ez = pz ? (car.hl + 0.25 - Math.abs(lz)) * pz : 0; a.x += fz * ex + fx * ez; a.z += -fx * ex + fz * ez;
      }
      if (a.state === "wait") { a.y = damp(a.y, groundY(a.x, a.z), 14, dt); continue; }
      let tx = a.tx, tz = a.tz, turnRate = 3;
      if (a.zombie) {
        // --- infected
        if (a.foe && (a.foe.zombie || a.foe.dead || a.foe.state === "turn")) a.foe = null;
        if (!a.foe && (i + Math.floor(a.t * 4)) % 9 === 0) { let best = 15; for (const p of this.agents) if (!p.zombie && !p.dead && p.state !== "turn" && p.state !== "fly") { const d = Math.hypot(p.x - a.x, p.z - a.z); if (d < best) { best = d; a.foe = p; } } }
        const fd = a.foe ? Math.hypot(a.foe.x - a.x, a.foe.z - a.z) : 1e9, sees = (cd < (this.horn > 0 ? 50 : 26) || a.brute || a.lure) && active; const reach = Math.max(Math.abs(lx) - car.hw, Math.abs(lz) - car.hl);
        if (sees && (a.brute || (a.lure && !a.foe) || cd < fd + 4)) { a.state = "chase"; tx = car.x + fz * clamp(lx, -car.hw, car.hw) + fx * clamp(lz, -car.hl, car.hl); tz = car.z - fx * clamp(lx, -car.hw, car.hw) + fz * clamp(lz, -car.hl, car.hl); a.want = a.crawl ? 0.7 : a.runner ? 4.6 : 1.7 + a.seed * 0.9; if (a.brute) a.want = a.stalk ? 3.8 + Math.min(4.4, cd * 0.12) : 3.3 + Math.min(2.2, cd * 0.05); if (reach < (a.brute ? 1.1 : 0.75)) { a.state = "attack"; a.want = 0.2; if (a.hitCd < 0) { a.hitCd = 0.7 + r() * 0.5; this.ev.claw(a); } } }
        else if (a.foe) { a.state = "chase"; tx = a.foe.x; tz = a.foe.z; a.want = a.crawl ? 0.7 : a.runner ? 4.4 : 2; if (fd < 0.75) { const p = a.foe; if (p.state !== "caught") { p.state = "caught"; p.t = 0; this.ev.scream(p, "caught"); } a.want = 0; a.state = "attack"; p.blood = Math.min(1, p.blood + dt * 0.5); p.pal[3] = p.blood; if (p.t > 2.6) { p.state = "turn"; p.t = 0; a.foe = null; a.state = "wander"; } } }
        else { a.state = "wander"; a.want = a.crawl ? 0.35 : 0.55 + a.seed * 0.5; if (a.t > 5 + a.seed * 5 || Math.hypot(tx - a.x, tz - a.z) < 0.8) { a.t = 0; const s = this.spot(a.x, a.z, r() - 0.5, r() - 0.5, 4, 14); if (s) { a.tx = s[0]; a.tz = s[1]; } } }
        a.voice -= dt; if (a.voice < 0) { a.voice = 2.5 + r() * 7; if (cd < 34) this.ev.groan(a, a.state === "chase" || a.state === "attack"); }
      } else if (a.state === "caught") { a.want = 0; if (a.t > 4) a.state = "flee"; }
      else {
        // --- civilians
        let ax = 0, az = 0, danger = 0; for (const q of this.agents) if (q.zombie && !q.dead && q.state !== "turn") { const dx = a.x - q.x, dz = a.z - q.z, d = Math.hypot(dx, dz); if (d < 11 && d > 0.01) { const k = (11 - d) / 11; ax += (dx / d) * k; az += (dz / d) * k; danger += k; } }
        const closing = (car.vx * -cdx + car.vz * -cdz) / (cd || 1); if (cd < 16 && closing > 4 && Math.abs(lx) < 3) { const s = Math.sign(lx || a.cw), k = 1.6; ax += fz * s * k; az += -fx * s * k; danger += k; }
        if (danger > 0.12) { if (a.state !== "flee" && a.voice < 3) { this.ev.scream(a, "panic"); a.voice = 5 + r() * 6; } a.state = "flee"; a.t = 0; if (a.nav <= 0 || Math.hypot(a.tx - a.x, a.tz - a.z) < 1) { const l = Math.hypot(ax, az) || 1; [a.tx, a.tz] = this.open(a, ax / l, az / l); } tx = a.tx; tz = a.tz; } else if (a.state === "flee" && a.t > 5) a.state = "walk";
        a.voice -= dt; if (a.state === "flee") { a.want = 4.3 + a.seed * 1.4; turnRate = 7; if (a.t > 0.1 && Math.hypot(tx - a.x, tz - a.z) < 1.5) { [a.tx, a.tz] = this.open(a, Math.sin(a.yaw), Math.cos(a.yaw)); } if (a.voice < 0) { a.voice = 4 + r() * 8; if (cd < 45) this.ev.scream(a, "panic"); } }
        else { a.want = 1.3 + a.seed * 0.4; if (Math.hypot(tx - a.x, tz - a.z) < 1 || a.t > 1.5) { a.t = 0; this.corner(a); } }
      }
      // --- walk around buildings instead of into them
      a.nav -= dt; if (a.nav <= 0 || (!a.free && Math.hypot(a.px - a.x, a.pz - a.z) < 0.5)) { a.nav = 0.22 + r() * 0.12; const held = !a.free && (a.hold -= 0.28) > 0 && Math.hypot(a.px - a.x, a.pz - a.z) > 0.5 && !blockOnWay(a.x, a.z, a.px, a.pz, 0.3), w = wayTo(a.x, a.z, tx, tz); if (w.free || !held) { a.px = w.x; a.pz = w.z; a.free = w.free; a.hold = 3; } }
      if (!a.free) { tx = a.px; tz = a.pz; turnRate = Math.max(turnRate, 5); }
      const da = angDiff(Math.atan2(tx - a.x, tz - a.z), a.yaw); a.yaw += clamp(da, -turnRate * dt, turnRate * dt); a.spd = damp(a.spd, a.want * (a.want > 2 ? Math.max(0.35, Math.cos(Math.min(1.5, Math.abs(da)))) : 1), 5, dt);
      let sx = 0, sz = 0; for (let k = 0; k < n; k++) if (k !== i) { const q = this.agents[k]!, dx = a.x - q.x, dz = a.z - q.z, d2 = dx * dx + dz * dz; if (d2 < 0.36 && d2 > 1e-5 && !q.dead && q.state !== "fly" && q !== a.foe && q.foe !== a) { const d = Math.sqrt(d2); sx += (dx / d) * (0.6 - d); sz += (dz / d) * (0.6 - d); } }
      const mv = a.spd * dt * (a.zombie && !a.runner && !a.crawl ? 0.7 + 0.5 * Math.abs(Math.sin(a.phase)) : 1); a.x += Math.sin(a.yaw) * mv + sx * 4 * dt; a.z += Math.cos(a.yaw) * mv + sz * 4 * dt; const ox = a.x - Math.sin(a.yaw) * mv, oz = a.z - Math.cos(a.yaw) * mv;
      for (const w of this.cars) { const ex = a.x - w.x, ez = a.z - w.z; if (ex * ex + ez * ez > 9) continue; const c = Math.cos(w.yaw), s = Math.sin(w.yaw), u = ex * c - ez * s, v = ex * s + ez * c, pu = 1.2 - Math.abs(u), pv = 2.5 - Math.abs(v); if (pu <= 0 || pv <= 0) continue; const du = pu < pv ? pu * Math.sign(u || 1) : Math.sign(u || 1) * mv * 0.8, dv = pu < pv ? 0 : pv * Math.sign(v || 1); a.x += du * c + dv * s; a.z += -du * s + dv * c; }
      const q = { x: a.x, z: a.z }, wn = { x: 0, z: 0 }; if (collide(q, 0.38, wn)) { a.x = q.x; a.z = q.z; if (a.state === "wander") a.t += dt * 6; const side = Math.sin(a.yaw) * wn.z - Math.cos(a.yaw) * wn.x >= 0 ? 1 : -1; if (Math.sin(a.yaw) * wn.x + Math.cos(a.yaw) * wn.z < 0) a.yaw += clamp(angDiff(Math.atan2(wn.z * side, -wn.x * side), a.yaw), -9 * dt, 9 * dt); }
      // legs follow the distance really covered, and whoever makes no headway picks another way
      const gone = Math.min(mv, Math.hypot(a.x - ox, a.z - oz)); a.stuck = mv > 0.005 && gone < mv * 0.35 ? a.stuck + dt : Math.max(0, a.stuck - dt * 2); if (a.stuck > 0.4) { a.stuck = 0; a.nav = 0; if (a.state === "wander") a.t = 99; else if (a.state === "walk") { a.cw = -a.cw; this.corner(a); } }
      const foot = Math.floor(a.phase / Math.PI); a.phase += Math.max(gone, mv * 0.25) * (a.crawl ? 5 : a.spd > 3 ? 2.35 : 3.9) / a.scale; a.y = damp(a.y, groundY(a.x, a.z), 14, dt); if ((cd < 20 || (a.brute && cd < 45)) && a.spd > 2.4 && Math.floor(a.phase / Math.PI) !== foot) this.ev.step(a);
    }
  }
  /** Builds the bone rows for the people in view. */
  pose() {
    const time = U.uTime.value, lists: Agent[][] = Array.from({ length: this.near.length * 2 }, () => []); let total = 0;
    this.hang.on = false; for (const a of this.agents) a.shown = false; for (const a of this.agents) if (total < MAX && seen(a.x, a.z, a.brute ? 6 : 4)) { total++; a.shown = true; lists[a.body * 2 + (Math.hypot(a.x - VIEW.x, a.z - VIEW.z) < VIEW.lod ? 0 : 1)]!.push(a); }
    const set = (m: THREE.Mesh, start: number, n: number) => { (m.geometry as THREE.InstancedBufferGeometry).instanceCount = n; m.visible = n > 0; ((m.material as THREE.Material).userData.u as { uRow: { value: number } }).uRow.value = start; };
    let start = 0; this.near.forEach((m, b) => { const n = lists[b * 2]!.length, f = lists[b * 2 + 1]!.length; set(m, start, n); set(this.cast[b]!, start, n); set(this.far[b]!, start + n, f); start += n + f; });
    let row = 0; for (const a of lists.flat()) {
      const b = a.body, J = this.joints[b]!, W = this.w, fx = this.fix[b]![0]!;
      const e = Array.from(E0) as number[]; const s = Math.sin(a.phase), c = Math.cos(a.phase), S = (i: number, x: number, y = 0, z = 0) => { e[i * 3] = x; e[i * 3 + 1] = y; e[i * 3 + 2] = z; }; let hipY = 0, lean = 0, rollZ = 0; const h = (q: number) => hash((a.seed * 1e6) | 0, q);
      const run = a.spd > 2.9;
      if (a.state === "fly") { const t = a.t * 9 + a.seed * 9; for (const [i, m] of [[UAL, 1.5], [UAR, 1.5], [LAL, 1], [LAR, 1], [THL, 0.9], [THR, 0.9], [CAL, 0.8], [CAR_, 0.8], [SPI, 0.35], [NEC, 0.4]] as const) S(i, Math.sin(t + i * 2.3) * m * 0.8 + (i === CAL || i === CAR_ ? 0.6 : 0), 0, Math.cos(t * 0.8 + i) * m * 0.5); }
      else if (a.state === "down" || a.state === "turn") { S(UAL, h(1) * -1.6, 0, 0.3 + h(2) * 1.1); S(UAR, h(3) * -1.6, 0, -0.3 - h(4) * 1.1); S(LAL, -h(5) * 1.2); S(LAR, -h(6) * 1.2); S(THL, -h(7) * 0.7, 0, h(8) * 0.35); S(THR, -h(9) * 0.7, 0, -h(10) * 0.35); S(CAL, h(7) * 1.1); S(CAR_, h(9) * 1.1); S(HEA, 0, (h(11) - 0.5) * 1.4); if (a.state === "turn" && a.t > 3) { const q = Math.sin(a.t * 26) * 0.15; S(CHE, q, q); S(NEC, -q * 2, q); } }
      else if (a.state === "wait" && a.arms) { const q = a.kick * 0.06; S(UAR, -0.95 + q, 0, 0.42); S(LAR, -1.15); S(UAL, -1.3 + q, 0, -0.55); S(LAL, -0.45); S(THL, -0.28, 0, 0.1); S(CAL, 0.3); S(THR, 0.18, 0, -0.1); S(CAR_, 0.14); S(SPI, 0.06 - q); S(HEA, 0.08); hipY = -0.05; }
      else if (a.state === "wait") { const q = Math.sin(a.phase); S(UAL, -2.7 + q * 0.12, 0, 0.35 + q * 0.4); S(UAR, -2.6 - q * 0.1, 0, -0.35 + q * 0.35); S(LAL, -0.4 - q * 0.2); S(LAR, -0.4 + q * 0.2); S(SPI, 0, 0, q * 0.06); S(HEA, -0.12); S(THL, -0.08, 0, 0.06); S(THR, 0.06, 0, -0.06); S(CAL, 0.12); }
      else if (a.state === "caught") { const q = time * 11 + a.seed * 9; S(SPI, -0.25 + Math.sin(q) * 0.14, Math.sin(q * 0.7) * 0.3); S(CHE, -0.15); S(HEA, -0.5, Math.sin(q * 0.6) * 0.5); S(UAL, -1.9 + Math.sin(q) * 0.5, 0, 0.5); S(UAR, -1.7 + Math.cos(q) * 0.6, 0, -0.5); S(LAL, -0.9 + Math.sin(q * 1.3) * 0.5); S(LAR, -0.9 + Math.cos(q * 1.2) * 0.5); S(THL, -0.3); S(CAL, 0.5); S(THR, 0.2); S(CAR_, 0.5); hipY = -0.07; }
      else if (a.crawl && a.zombie) { lean = 1.42; hipY = -0.72; S(UAL, -2.5 + s * 0.6, 0, 0.3); S(UAR, -2.5 - s * 0.6, 0, -0.3); S(LAL, -0.7 - s * 0.5); S(LAR, -0.7 + s * 0.5); S(NEC, -0.6); S(HEA, -0.45, Math.sin(time + a.seed * 9) * 0.3); S(THL, 0.1 + s * 0.15, 0, 0.15); S(THR, 0.1 - s * 0.15, 0, -0.15); S(CAL, 0.2); S(CAR_, 0.2); }
      else if (a.zombie) {
        const att = a.state === "attack" ? 1 : 0, ch = a.state === "chase" ? 1 : 0, lim = 0.35 + h(1) * 0.65, tw = Math.sin(time * (1.5 + h(2) * 2) + h(3) * 9), jr = texNoise(time * 2.2 + a.seed * 40) * 0.5, amp = run ? 0.95 : 0.42, up = -(0.35 + ch * 0.95 + att * 1.15) - h(4) * 0.25;
        S(THL, -s * amp - 0.12); S(CAL, 0.18 + Math.max(0, c) * (run ? 1.5 : 0.75)); S(THR, s * amp * lim - 0.05, -0.25 * (1 - lim)); S(CAR_, 0.12 + Math.max(0, -c) * (run ? 1.5 : 0.75) * lim); S(FOL, s * 0.2); S(FOR, -s * 0.2, -0.3 * (1 - lim));
        S(PEL, 0, s * 0.12, (1 - lim) * 0.12 * c); S(SPI, 0.16 + h(5) * 0.22 + ch * 0.12, -s * 0.12, tw * 0.07); S(CHE, 0.14 + h(6) * 0.15, tw * 0.1 + att * Math.sin(time * 9 + h(1) * 9) * 0.25, (h(7) - 0.5) * 0.25); S(NEC, -0.12, jr * 0.3, (h(8) - 0.5) * 0.7 + jr * 0.2); S(HEA, -0.18 - ch * 0.12, jr * 0.6, (h(9) - 0.5) * 0.35);
        const f = Math.sin(time * 10 + h(1) * 9) * 0.45 * att, g = Math.cos(time * 9 + h(2) * 9) * 0.45 * att; S(UAL, up + s * 0.12 + f + tw * 0.08, 0.1, 0.08); S(UAR, up * (0.55 + h(10) * 0.5) - s * 0.12 + g, -0.1, -0.08); S(LAL, -0.35 - h(11) * 0.5 - f); S(LAR, -0.3 - h(12) * 0.7 - g); S(HAL, 0.5 + jr * 0.4); S(HAR, 0.6 - jr * 0.3); hipY = -0.03 - Math.abs(s) * (run ? 0.06 : 0.025); rollZ = tw * 0.04;
      } else if (run) {
        S(THL, -s * 1.0 - 0.22); S(THR, s * 1.0 - 0.22); S(CAL, 0.3 + Math.max(0, c) * 1.65); S(CAR_, 0.3 + Math.max(0, -c) * 1.65); S(FOL, 0.1 - s * 0.35); S(FOR, 0.1 + s * 0.35); S(PEL, 0, s * 0.16); S(SPI, 0.12, -s * 0.2); S(CHE, 0.1, -s * 0.18); S(HEA, -0.12, Math.sin(time * 1.7 + a.seed * 9) * 0.5);
        S(UAL, s * 1.05, 0, 0.1); S(UAR, -s * 1.05, 0, -0.1); S(LAL, -1.45 + s * 0.3); S(LAR, -1.45 - s * 0.3); lean = 0.12; hipY = -0.05 + Math.abs(c) * 0.07;
      } else { S(THL, -s * 0.46); S(THR, s * 0.46); S(CAL, 0.08 + Math.max(0, c) * 0.8); S(CAR_, 0.08 + Math.max(0, -c) * 0.8); S(FOL, -s * 0.15); S(FOR, s * 0.15); S(PEL, 0, s * 0.08); S(CHE, 0.03, -s * 0.12); S(HEA, 0.02, Math.sin(time * 0.9 + a.seed * 9) * 0.45); S(UAL, s * 0.45); S(UAR, -s * 0.45); S(LAL, -0.25 - Math.max(0, -s) * 0.3); S(LAR, -0.25 - Math.max(0, s) * 0.3); hipY = -0.015 - Math.abs(s) * 0.025; }
      // root: heading, whole-body tilt, position
      const pv = J[PEL]!, flying = a.state === "fly" || a.state === "down" || a.state === "turn", root = this.l, sc = a.scale;
      if (flying) { rot(this.tmp, a.rx, a.yaw + a.ry, a.rz, [0, 0, 0]); const down = a.state === "fly" ? 0.9 : Math.abs(Math.cos(a.rx)) * pv[1]! + Math.abs(Math.sin(a.rx)) * 0.13; const m = this.tmp; for (let q = 0; q < 3; q++) { root[q * 4] = m[q * 4]! * sc; root[q * 4 + 1] = m[q * 4 + 1]! * sc; root[q * 4 + 2] = m[q * 4 + 2]! * sc; root[q * 4 + 3] = -(m[q * 4 + 1]! * pv[1]!) * sc + [a.x, a.y + down, a.z][q]!; } }
      else { rot(this.tmp, lean, a.yaw, rollZ, [0, 0, 0]); const m = this.tmp, py = lean > 1 ? pv[1]! : 0; for (let q = 0; q < 3; q++) { root[q * 4] = m[q * 4]! * sc; root[q * 4 + 1] = m[q * 4 + 1]! * sc; root[q * 4 + 2] = m[q * 4 + 2]! * sc; root[q * 4 + 3] = -(m[q * 4 + 1]! * py) * sc + [a.x, a.y + (py + hipY) * sc, a.z][q]!; } }
      const rowO = row++ * TEX * 4, L = L0;
      for (let i = 0; i < NB; i++) {
        rot(L, e[i * 3]!, e[i * 3 + 1]!, e[i * 3 + 2]!, J[i]!); const P = i ? W[PARENT[i]!]! : root;
        if (i === UAL || i === UAR) { const sg = i === UAL ? 1 : -1; rot(F0, 0, 0, sg * fx, J[i]!); mul(T0, L, F0); mul(W[i]!, P, T0); }
        else if (i === LAL || i === LAR || i === HAL || i === HAR) { const sg = i === LAL || i === HAL ? 1 : -1, z = [0, 0, 0]; rot(F0, 0, 0, sg * fx, z); rot(F1, 0, 0, -sg * fx, z); rot(L, e[i * 3]!, e[i * 3 + 1]!, e[i * 3 + 2]!, z); mul(T0, L, F0); mul(T1, F1, T0); const p = J[i]!; for (let q = 0; q < 3; q++) T1[q * 4 + 3] = p[q]! - (T1[q * 4]! * p[0]! + T1[q * 4 + 1]! * p[1]! + T1[q * 4 + 2]! * p[2]!); mul(W[i]!, P, T1); }
        else mul(W[i]!, P, L);
        this.data.set(W[i]!, rowO + i * 12);
      }
      this.data.set(a.pal, rowO + NB * 12); if (a.stalk) { const put = (m: THREE.Matrix4, q: M) => m.set(q[0]!, q[1]!, q[2]!, q[3]!, q[4]!, q[5]!, q[6]!, q[7]!, q[8]!, q[9]!, q[10]!, q[11]!, 0, 0, 0, 1); put(this.hang.head, W[HEA]!); put(this.hang.spine, W[SPI]!); this.hang.on = true; }
    }
    this.tex.needsUpdate = true;
  }
}
const standing = (a: Agent) => !a.dead && a.state !== "fly" && a.state !== "down" && a.state !== "turn";
const E0 = new Float32Array(NB * 3), L0 = mat(), F0 = mat(), F1 = mat(), T0 = mat(), T1 = mat();
const texNoise = (t: number) => Math.sin(t * 1.7) * Math.sin(t * 2.9 + 1) + Math.sin(t * 7.1) * 0.3 * (Math.sin(t * 0.6) > 0.5 ? 1 : 0);
void CURB; void SW;
