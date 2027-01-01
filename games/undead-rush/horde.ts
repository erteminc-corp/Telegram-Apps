// The infected. Their moves are worked out once at the start and stored in a texture, so a walking crowd costs the
// processor almost nothing: each one is a position, a heading and the number of a frame.
import * as THREE from "three";
import peopleUrl from "../first-night/assets/people.bin?url";
import meta from "../first-night/assets/people.json";
import { bin } from "../first-night/assets";
import { angDiff, clamp, damp, hash, lerp } from "../first-night/util";
import type { Car } from "./drive";
import { base, ground, inPond, overlap, push, ray, road, top, water } from "./map";
import { make } from "./mats";

const NB = 17,
  [PEL, SPI, CHE, NEC, HEA, UAL, LAL, HAL, UAR, LAR, HAR, THL, CAL, FOL, THR, CAR_, FOR] = Array.from({ length: NB }, (_, i) => i) as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
const PARENT = [-1, PEL, SPI, CHE, NEC, CHE, UAL, LAL, CHE, UAR, LAR, PEL, THL, CAL, PEL, THR, CAR_],
  CLIPS = ["walkA", "walkB", "walkC", "run", "attack", "idle", "crawl", "fly", "downA", "downB", "wave", "scream", "hero"] as const,
  FR = 32;
type Clip = (typeof CLIPS)[number];
const clipId = (c: Clip) => CLIPS.indexOf(c);
type Meta = { joints: number[][]; height: number };
/** Joint turns for a clip at phase p (0..1). */
function pose(c: Clip, p: number): { e: number[]; hip: number; lean: number } {
  const e = new Array<number>(NB * 3).fill(0),
    S = (i: number, x: number, y = 0, z = 0) => {
      e[i * 3] = x;
      e[i * 3 + 1] = y;
      e[i * 3 + 2] = z;
    },
    a = p * Math.PI * 2,
    s = Math.sin(a),
    k = Math.cos(a),
    s2 = Math.sin(a * 2);
  let hip = 0,
    lean = 0;
  const gait = (amp: number, lame: number, up: number, upR: number, tilt: number, head: number) => {
    const run = c === "run";
    S(THL, -s * amp - 0.12);
    S(CAL, 0.18 + Math.max(0, k) * (run ? 1.5 : 0.75));
    S(THR, s * amp * lame - 0.05, -0.25 * (1 - lame));
    S(CAR_, 0.12 + Math.max(0, -k) * (run ? 1.5 : 0.75) * lame);
    S(FOL, s * 0.2);
    S(FOR, -s * 0.2, -0.4 * (1 - lame));
    S(PEL, 0, s * 0.12, (1 - lame) * 0.14 * k);
    S(SPI, 0.22 + tilt, -s * 0.12, s * 0.05);
    S(CHE, 0.2, s2 * 0.05, head * 0.3);
    S(NEC, -0.12, s2 * 0.08, head);
    S(HEA, -0.25, s2 * 0.1, head * 0.5);
    S(UAL, up + s * 0.12, 0.1, 0.08);
    S(UAR, upR - s * 0.12, -0.1, -0.08);
    S(LAL, -0.5);
    S(LAR, -0.55);
    S(HAL, 0.5);
    S(HAR, 0.6);
    hip = -0.03 - Math.abs(s) * (run ? 0.06 : 0.025);
  };
  if (c === "walkA") gait(0.42, 0.45, -1.25, -0.5, 0.05, 0.35);
  else if (c === "walkB") gait(0.45, 0.9, -1.4, -1.25, 0.1, -0.2);
  else if (c === "walkC") gait(0.34, 0.25, -0.15, -0.9, 0.22, -0.5);
  else if (c === "run") gait(0.95, 0.95, -1.5, -1.1, 0.25, 0.1);
  else if (c === "attack") {
    const f = Math.sin(a * 2) * 0.5,
      g = Math.cos(a * 2) * 0.5;
    S(THL, -0.25);
    S(CAL, 0.3);
    S(THR, 0.25);
    S(CAR_, 0.2);
    S(SPI, 0.3, f * 0.3);
    S(CHE, 0.2, f * 0.4);
    S(HEA, -0.4, g * 0.3);
    S(UAL, -2 + f, 0.1, 0.1);
    S(UAR, -1.9 - f, -0.1, -0.1);
    S(LAL, -0.6 - g);
    S(LAR, -0.6 + g);
    hip = -0.05;
  } else if (c === "idle") {
    S(THL, -0.1, 0, 0.05);
    S(CAL, 0.2);
    S(THR, 0.06, 0, -0.06);
    S(CAR_, 0.06);
    S(SPI, 0.28 + s * 0.02, 0, 0.06 + s * 0.04);
    S(CHE, 0.24, s * 0.06);
    S(NEC, 0.1, 0, 0.3);
    S(HEA, 0.1 + s * 0.05, k * 0.1, 0.2);
    S(UAL, -0.1 + s * 0.04);
    S(UAR, -0.2 - s * 0.04);
    S(LAL, -0.25);
    S(LAR, -0.35);
    S(HAL, 0.4);
    S(HAR, 0.4);
  } else if (c === "wave") {
    S(THL, -0.04, 0, 0.06);
    S(THR, 0.04, 0, -0.06);
    S(CAL, 0.06);
    S(CAR_, 0.06);
    S(SPI, 0.02, s * 0.05, s * 0.04);
    S(CHE, 0, s * 0.05);
    S(UAL, -2.75, 0, 0.25 + s * 0.3);
    S(LAL, -0.25, 0, s2 * 0.25);
    S(UAR, -2.6, 0, -0.3 + k * 0.3);
    S(LAR, -0.35, 0, -s2 * 0.25);
    S(HEA, -0.08, s * 0.1);
    hip = -0.02 + Math.abs(s) * 0.03;
  } else if (c === "hero") {
    S(THL, -0.3, 0, 0.1);
    S(CAL, 0.35);
    S(THR, 0.14, 0, -0.1);
    S(CAR_, 0.04);
    S(SPI, -0.04, 0.12);
    S(CHE, -0.08, 0.1);
    S(HEA, -0.18, 0.15);
    S(UAR, -2.9, 0, -0.16);
    S(LAR, -0.12);
    S(UAL, 0.1, 0, 0.18);
    S(LAL, -0.5);
  } else if (c === "scream") {
    const q = Math.sin(a * 6) * 0.05;
    S(THL, -0.15, 0, 0.1);
    S(THR, 0.15, 0, -0.1);
    S(CAL, 0.25);
    S(CAR_, 0.25);
    S(SPI, -0.12 + q);
    S(CHE, -0.3, q);
    S(NEC, -0.3, q);
    S(HEA, -0.5 + q, q * 2);
    S(UAL, 0.5, 0, 0.55 + q);
    S(UAR, 0.5, 0, -0.55 - q);
    S(LAL, -0.5);
    S(LAR, -0.5);
    hip = -0.06;
  } else if (c === "crawl") {
    lean = 1.42;
    hip = -0.74;
    S(UAL, -2.5 + s * 0.6, 0, 0.3);
    S(UAR, -2.5 - s * 0.6, 0, -0.3);
    S(LAL, -0.7 - s * 0.5);
    S(LAR, -0.7 + s * 0.5);
    S(NEC, -0.6);
    S(HEA, -0.45, s * 0.2);
    S(THL, 0.1 + s * 0.15, 0, 0.15);
    S(THR, 0.1 - s * 0.15, 0, -0.15);
    S(CAL, 0.2);
    S(CAR_, 0.2);
  } else if (c === "fly") {
    for (const [i, m, o] of [
      [UAL, 1.5, 0],
      [UAR, 1.5, 2],
      [LAL, 1, 4],
      [LAR, 1, 1],
      [THL, 0.9, 3],
      [THR, 0.9, 5],
      [CAL, 0.8, 2],
      [CAR_, 0.8, 4],
      [SPI, 0.35, 1],
      [NEC, 0.4, 3],
    ] as const)
      S(i, Math.sin(a + o) * m * 0.8 + (i === CAL || i === CAR_ ? 0.6 : 0), 0, Math.cos(a + o * 2) * m * 0.5);
  } else {
    const d = c === "downA" ? 1 : 0;
    S(UAL, d ? -1.3 : -0.2, 0, 0.9);
    S(UAR, d ? -0.3 : -1.5, 0, -0.7);
    S(LAL, -0.7);
    S(LAR, d ? -1 : -0.3);
    S(THL, d ? -0.6 : -0.1, 0, 0.25);
    S(THR, d ? 0 : -0.5, 0, -0.2);
    S(CAL, d ? 1 : 0.2);
    S(CAR_, d ? 0.1 : 0.9);
    S(HEA, 0, d ? 0.7 : -0.6);
  }
  return { e, hip, lean };
}
function bake(list: Meta[]): THREE.DataTexture {
  const W = NB * 3,
    H = list.length * CLIPS.length * FR,
    d = new Float32Array(W * H * 4),
    R = new THREE.Matrix4(),
    T = new THREE.Matrix4(),
    A = new THREE.Matrix4(),
    E = new THREE.Euler(0, 0, 0, "YXZ"),
    w = Array.from({ length: NB }, () => new THREE.Matrix4());
  const about = (o: THREE.Matrix4, j: readonly number[], x: number, y: number, z: number) => {
    o.makeRotationFromEuler(E.set(x, y, z, "YXZ"));
    const m = o.elements;
    m[12] = j[0]! - (m[0]! * j[0]! + m[4]! * j[1]! + m[8]! * j[2]!);
    m[13] = j[1]! - (m[1]! * j[0]! + m[5]! * j[1]! + m[9]! * j[2]!);
    m[14] = j[2]! - (m[2]! * j[0]! + m[6]! * j[1]! + m[10]! * j[2]!);
    return o;
  };
  list.forEach((c, b) => {
    const J = c.joints,
      a0 = J[UAL]!,
      b0 = J[LAL]!,
      fix = Math.atan2(a0[1]! - b0[1]!, b0[0]! - a0[0]!) - 1.42;
    CLIPS.forEach((cl, ci) => {
      for (let f = 0; f < FR; f++) {
        const { e, hip, lean } = pose(cl, f / FR);
        for (let i = 0; i < NB; i++) {
          const j = J[i]!;
          if (i === 0) {
            about(T, j, lean, 0, 0);
            T.elements[13] += hip;
            about(R, j, e[0]!, e[1]!, e[2]!);
            w[0]!.multiplyMatrices(T, R);
            continue;
          }
          const P = w[PARENT[i]!]!,
            x = e[i * 3]!,
            y = e[i * 3 + 1]!,
            z = e[i * 3 + 2]!;
          about(R, j, x, y, z);
          if (i === UAL || i === UAR) R.multiply(about(A, j, 0, 0, (i === UAL ? 1 : -1) * fix));
          else if (i === LAL || i === LAR || i === HAL || i === HAR) {
            const g = (i === LAL || i === HAL ? 1 : -1) * fix;
            about(T, j, 0, 0, -g);
            T.multiply(R).multiply(about(A, j, 0, 0, g));
            R.copy(T);
          }
          w[i]!.multiplyMatrices(P, R);
        }
        for (let i = 0; i < NB; i++) {
          const m = w[i]!.elements,
            o = (((b * CLIPS.length + ci) * FR + f) * W + i * 3) * 4;
          for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) d[o + r * 4 + q] = m[q * 4 + r]!;
        }
      }
    });
  });
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}
/** A body frozen in one pose, for the statue on the square. */
export function figure(buf: ArrayBuffer, b: number, clip: Clip): { p: number[]; n: number[]; i: Uint16Array } {
  const c = Object.values(meta.chars)[b]! as unknown as Meta & { pos: number; nor: number; nv: number; ni: number; si: number; sw: number; idx: number },
    d = bake([c]).image.data as Float32Array,
    row = clipId(clip) * FR * NB * 12,
    q = new Int16Array(buf, c.pos, c.nv * 3),
    nq = new Int8Array(buf, c.nor, c.nv * 4),
    bi = new Uint8Array(buf, c.si, c.nv * 4),
    bw = new Uint8Array(buf, c.sw, c.nv * 4),
    p: number[] = [],
    n: number[] = [];
  let low = 9;
  for (let v = 0; v < c.nv; v++) {
    const x = q[v * 3]! / 16000,
      y = q[v * 3 + 1]! / 16000,
      z = q[v * 3 + 2]! / 16000,
      a = nq[v * 4]!,
      e = nq[v * 4 + 1]!,
      g = nq[v * 4 + 2]!,
      o = [0, 0, 0],
      m = [0, 0, 0];
    let w = 0;
    for (let k = 0; k < 3; k++) {
      const t = bw[v * 4 + k]!,
        r = row + bi[v * 4 + k]! * 12;
      if (!t) continue;
      w += t;
      for (let j = 0; j < 3; j++) {
        const h = r + j * 4;
        o[j]! += (d[h]! * x + d[h + 1]! * y + d[h + 2]! * z + d[h + 3]!) * t;
        m[j]! += (d[h]! * a + d[h + 1]! * e + d[h + 2]! * g) * t;
      }
    }
    const l = Math.hypot(m[0]!, m[1]!, m[2]!) || 1;
    low = Math.min(low, o[1]! / w);
    p.push(o[0]! / w, o[1]! / w, o[2]! / w);
    n.push(m[0]! / l, m[1]! / l, m[2]! / l);
  }
  for (let k = 1; k < p.length; k += 3) p[k]! -= low;
  return { p, n, i: new Uint16Array(buf, c.idx, c.ni) };
}
export interface Z {
  body: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  spd: number;
  want: number;
  ph: number;
  t: number;
  seed: number;
  kind: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  /* walker, runner, crawler, giant, bloater, leaper, screamer, burning */ st: "roam" | "hunt" | "grab" | "fly" | "down" | "perch" | "leap" | "ride";
  age: number;
  hold: number;
  burn: number;
  hp: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  rz: number;
  wx: number;
  wy: number;
  wz: number;
  blood: number;
  cd: number;
  voice: number;
  clip: Clip;
  scale: number;
  tx: number;
  tz: number;
  flash: number;
  stuck: number;
}
export type How = "ram" | "shot" | "blast";
const CELL = 2.4;
/** Not walking about: cannot be aimed at or bumped into. */
export const aloft = (a: Z) => a.st === "fly" || a.st === "down" || a.st === "perch" || a.st === "leap" || a.st === "ride";
export class Horde {
  list: Z[] = [];
  folk: Z[] = [];
  max = 90;
  rage = 0;
  private near: THREE.Mesh[] = [];
  private far: THREE.Mesh[] = [];
  private metas: Meta[];
  private grid = new Map<number, Z[]>();
  private tick = 0;
  onGroan: (z: Z, near: boolean) => void = () => {};
  onClaw: (z: Z, dmg: number) => void = () => {};
  onKill: (z: Z, how: How, v: number) => void = () => {};
  onRam: (z: Z, v: number) => void = () => {};
  onScream: (z: Z) => void = () => {};
  onGrip: (z: Z) => void = () => {};
  onThud: (z: Z, car: boolean) => void = () => {};
  rush = 0;
  private pvx = 0;
  private pvz = 0;
  constructor(scene: THREE.Scene, buf: ArrayBuffer) {
    const chars = Object.values(meta.chars);
    this.metas = chars;
    const tex = bake(chars);
    const geo = (m: (typeof chars)[number]["lod"]) => {
      const g = new THREE.InstancedBufferGeometry(),
        q = new Int16Array(buf, m.pos, m.nv * 3),
        p = new Float32Array(m.nv * 3);
      for (let i = 0; i < p.length; i++) p[i] = q[i]! / 16000;
      g.setAttribute("position", new THREE.BufferAttribute(p, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(buf, m.nor, m.nv * 4), 4, true));
      g.setAttribute("aInfo", new THREE.BufferAttribute(new Uint8Array(buf, m.info, m.nv * 2), 2));
      g.setAttribute("aBone", new THREE.BufferAttribute(new Uint8Array(buf, m.si, m.nv * 4), 4));
      g.setAttribute("aWeight", new THREE.BufferAttribute(new Uint8Array(buf, m.sw, m.nv * 4), 4, true));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, m.idx, m.ni), 1));
      for (const k of ["iA", "iB", "iC"]) {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(128 * 4), 4);
        a.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute(k, a);
      }
      g.instanceCount = 0;
      return g;
    };
    chars.forEach((c, b) => {
      for (const lod of [false, true]) {
        const m = make(
          /* glsl */ `precision highp float; precision highp sampler2D; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D uBones; uniform float uPel; in vec3 position,normal; in vec2 aInfo; in vec4 aBone,aWeight,iA,iB,iC; flat out float vF; out vec3 vP,vN,vR; out vec2 vI; flat out vec4 vZ; out float vG;
      vec4 B(int x,int y){ return texelFetch(uBones,ivec2(x,y),0); }
      void main(){ float kd=mod(iC.z,16.); vF=floor(iC.z/16.+.001); int y=int(iB.w); vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.); for(int i=0;i<3;i++){ int k=int(aBone[i])*3; float w=aWeight[i]; if(w>0.){ a+=B(k,y)*w; b+=B(k+1,y)*w; c+=B(k+2,y)*w; } } float s=1./max(.5,aWeight.x+aWeight.y+aWeight.z); vec4 r=vec4(position,1.); if(kd>3.5&&kd<4.5) r.xyz+=normal*.17*exp(-pow((position.y-1.08)*2.9,2.))*step(aInfo.x,2.5)*smoothstep(.34,.16,abs(position.x)); if(kd>4.5&&kd<5.5) r.xyz-=normal*.018; vec3 p=vec3(dot(a,r),dot(b,r),dot(c,r))*s, n=vec3(dot(a.xyz,normal),dot(b.xyz,normal),dot(c.xyz,normal));
      p.y-=uPel; float cx=cos(iB.x),sx=sin(iB.x),cz=cos(iB.y),sz=sin(iB.y),cy=cos(iA.w),sy=sin(iA.w); mat3 X=mat3(1.,0.,0.,0.,cx,sx,0.,-sx,cx),Q=mat3(cz,sz,0.,-sz,cz,0.,0.,0.,1.),Y=mat3(cy,0.,-sy,0.,1.,0.,sy,0.,cy); mat3 M=Y*X*Q; p=M*p*iB.z+iA.xyz; vN=M*n; vP=p; vR=position; vI=aInfo; vZ=vec4(iC.xy,kd,iC.w); vG=position.y; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
          /* glsl */ `in vec3 vP,vN,vR; in vec2 vI; flat in vec4 vZ; flat in float vF; in float vG; uniform float uMouth;
      vec3 nz(vec2 u){ return texture(uTex,vec3(u,31.)).rgb; } float h1(float x){ return fract(sin(x*127.1)*43758.5); }
      void main(){ melt(vF); int reg=int(vI.x+.5); float sd=vZ.x, bl=vZ.y; vec3 n=normalize(vN); vec2 q=vec2(vR.x+vR.z*.7,vR.y); vec3 a=nz(q*.55+sd*3.),b=nz(q*1.9+sd*5.); vec3 skin=mix(vec3(.30,.27,.20),vec3(.20,.235,.185),h1(sd)); skin=mix(skin,vec3(.36,.30,.25),step(.7,h1(sd+.3))*.6); vec3 c;
        vec3 top=h1(sd+.1)<.4?mix(vec3(.10,.105,.10),vec3(.17,.14,.10),h1(sd+.2)):h1(sd+.1)<.7?vec3(.20,.19,.165):h1(sd+.1)<.85?vec3(.13,.085,.03):vec3(.06,.075,.095); vec3 leg=mix(vec3(.065,.06,.05),vec3(.05,.058,.075),step(.5,h1(sd+.5)));
        vec3 rot=mix(skin*(.55+.8*b.g),vec3(.070,.072,.034),smoothstep(.55,.72,a.r)*.7); rot=mix(rot,vec3(.07,.065,.05),smoothstep(.52,.75,b.r)*.6);
        if(reg==0){ c=rot; float hy=vR.y-uMouth; if(hy>-.12){ float ax=abs(vR.x); float eye=exp(-dot(vec2(ax-.034,hy-.062)*38.,vec2(ax-.034,hy-.062)*38.))*step(.03,vR.z); c*=1.-.85*eye; float mo=exp(-dot(vec2(ax*16.,hy*34.),vec2(ax*16.,hy*34.)))*step(.05,vR.z); c=mix(c,vec3(.018,.020,.012),mo); c=mix(c,vec3(.34,.31,.22),mo*step(.5,fract(vR.x*85.))*step(abs(hy),.010)); c*=1.-.35*smoothstep(.03,.06,ax)*smoothstep(-.01,.03,hy)*(1.-smoothstep(.05,.08,hy)); } }
        else if(reg==1){ float pat=h1(sd+.7); c=top*(.55+.8*b.b); if(pat>.72) c*=mix(.55,1.1,step(.5,fract(vR.y*9.)))*mix(.7,1.,step(.5,fract(vR.x*9.))); float open=step(.45,h1(sd+.9))*smoothstep(.085,.05,abs(vR.x)+(b.r-.5)*.06)*step(0.,vR.z); float tear=smoothstep(.60,.64,a.g*.75+b.r*.3); float ex=max(open,tear); vec3 rib=mix(vec3(.050,.056,.032),skin*1.05,smoothstep(.25,.7,abs(fract(vR.y*17.+abs(vR.x)*3.)-.5)*2.)); c=mix(c,vR.z>0.&&vR.y<uMouth-.14?rib:rot,ex); c*=1.-.5*smoothstep(.56,.60,a.g*.75+b.r*.3)*(1.-tear); if(pat<.3) c*=mix(.45,1.,smoothstep(.0,.014,abs(vR.x))); }
        else if(reg==2){ c=leg*(.6+.8*b.b); c=mix(c,rot,smoothstep(.63,.66,a.b*.7+b.r*.35)); c*=mix(.5,1.,smoothstep(.0,.45,vR.y)); }
        else if(reg==3) c=vec3(.035,.03,.026); else if(reg==4) c=mix(vec3(.05,.04,.03),vec3(.16,.14,.12),h1(sd+.4))*(.5+b.b); else c=vec3(.42,.36,.20);
        float gore=smoothstep(.72,.80,b.r*.45+a.b*.35+bl*.24+.16*exp(-pow((vR.y-uMouth+.06)*9.,2.))*step(0.,vR.z)); c=mix(c,vec3(.040,.085,.018)*(.5+.9*b.g),gore*.65); c*=mix(.4,1.,vI.y/255.);
        vec3 em=vec3(0.); float eyes=reg==0?exp(-dot(vec2(abs(vR.x)-.034,vR.y-uMouth-.062)*70.,vec2(abs(vR.x)-.034,vR.y-uMouth-.062)*70.))*step(.03,vR.z):0.;
        if(vZ.z>3.5&&vZ.z<8.){ if(vZ.z<4.5){ c=mix(c,vec3(.095,.10,.035)*(.25+1.2*b.g),reg<2?.7:.2); c=mix(c,vec3(.06,.085,.02),smoothstep(.56,.66,a.g)*.7); em=vec3(.05,.085,.01)*smoothstep(.55,.75,a.r)*(reg==1?1.:.3)*(.7+.3*sin(uTime*5.+sd*9.)); } else if(vZ.z<5.5){ c*=vec3(.42,.36,.42); em=vec3(1.6,.10,.03)*eyes; } else if(vZ.z<6.5){ c=reg==1||reg==2?mix(vec3(.17,.17,.165)*(.35+1.*b.b),vec3(.045,.08,.022),max(gore,smoothstep(.55,.68,a.r)*.8)):reg==0?mix(c,vec3(.20,.20,.19)*(.5+.7*b.g),.6):c; em=vec3(.8,.85,.9)*eyes; } else { c*=.3; float ht=texture(uTex,vec3(q*1.3+vec2(0.,-uTime*.25),31.)).r*.65+texture(uTex,vec3(q*3.7+vec2(.3,-uTime*.6),31.)).r*.35; ht=smoothstep(.42,.86,ht); em=mix(vec3(.30,.025,.0),vec3(.95,.27,.03),ht)*ht*(.55+.45*a.g); } }
        if(vZ.z>8.){ vec3 sk=mix(vec3(.40,.25,.17),vec3(.20,.115,.075),step(.6,h1(sd))); float fa=reg==0?1.:0.; c=reg==0?sk*(.8+.3*b.g):reg==1?(h1(sd+.1)<.5?vec3(.50,.20,.04):vec3(.10,.26,.40))*(.7+.5*b.b):reg==2?vec3(.07,.09,.14)*(.7+.6*b.b):reg==3?vec3(.05,.035,.025):vec3(.07,.045,.03); float hy=vR.y-uMouth, ax=abs(vR.x); if(fa>.5&&hy>-.1&&vR.z>.03) c*=1.-.8*exp(-dot(vec2(ax-.033,hy-.066)*60.,vec2(ax-.033,hy-.066)*60.)); c*=.5*mix(.45,1.,vI.y/255.); }
        float fr=pow(1.-max(0.,-dot(n,normalize(vP-uEye))),3.); vec3 l=shine(vP,n,vG); c*=l; c+=(uFog*.9+lamps(vP.xz).rgb*.05)*fr*.55; c+=em; if(reg==5&&vZ.z<8.) c+=vec3(.9,.42,.08)*.55; c*=1.+vZ.w*.9; outC=vec4(finish(c,vP),1.); }`,
          { more: { uBones: { value: tex }, uPel: { value: c.joints[0]![1]! }, uMouth: { value: c.height - 0.19 } } },
        );
        const o = new THREE.Mesh(geo(lod ? c.lod : (c as unknown as typeof c.lod)), m);
        o.frustumCulled = false;
        o.renderOrder = -1;
        scene.add(o);
        (lod ? this.far : this.near)[b] = o;
      }
    });
  }
  private pick(): Z["kind"] {
    const g = this.rage,
      w = [
        1,
        0.12 + g * 0.45,
        0.06,
        0.015 + g * 0.05,
        0.05 + g * 0.05,
        0.03 + g * 0.1,
        this.list.some((a) => a.kind === 6 && a.st !== "down") ? 0 : 0.03,
        0.02 + g * 0.06,
      ];
    let t = Math.random() * w.reduce((a, b) => a + b);
    for (let i = 0; i < w.length; i++) if ((t -= w[i]!) < 0) return i as Z["kind"];
    return 0;
  }
  /** One of the dead on a roof edge, about to take a step too far. */
  perch(x: number, y: number, z: number, yaw: number, wait: number) {
    const a = this.make(x, z, 0);
    a.y = y;
    a.yaw = yaw;
    a.st = "perch";
    a.t = -wait;
    return a;
  }
  make(x: number, z: number, kind?: Z["kind"]): Z {
    const r = Math.random;
    const k = kind ?? this.pick(),
      s = r(),
      o: Z = {
        body: Math.floor(r() * this.metas.length),
        x,
        y: top(x, z),
        z,
        yaw: r() * 6.28,
        spd: 0,
        want: 0,
        ph: r(),
        t: r() * 5,
        seed: s,
        kind: k,
        st: "roam",
        hp: [60, 60, 60, 900, 110, 40, 50, 45][k]!,
        age: 0,
        hold: 1,
        burn: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        rz: 0,
        wx: 0,
        wy: 0,
        wz: 0,
        blood: 0.2 + r() * 0.6,
        cd: 0,
        voice: 0.5 + r() * 5,
        clip: "idle",
        scale: k === 3 ? 1.5 : k === 4 ? 1.1 : 0.94 + r() * 0.12,
        tx: x,
        tz: z,
        flash: 0,
        stuck: 0,
      };
    if (k === 3) o.body = 1;
    this.list.push(o);
    return o;
  }
  /** Somebody alive, waiting to be picked up. */
  person(x: number, z: number): Z {
    const o = this.make(x, z, 0);
    this.list.pop();
    o.clip = "wave";
    o.blood = 0;
    o.scale = 0.97 + o.seed * 0.06;
    this.folk.push(o);
    return o;
  }
  spawn(car: Car, budget: number, cam: THREE.Vector3) {
    const r = Math.random;
    this.list = this.list.filter((a) => {
      const d = Math.hypot(a.x - car.pos.x, a.z - car.pos.z);
      return d < 125 && !(a.st === "down" && (a.t > 16 || (a.t > 5 && d > 45)));
    });
    let alive = 0;
    for (const a of this.list) if (!aloft(a)) alive++;
    for (let n = 0; n < budget * 4 && alive < this.max && this.list.length < this.max * 1.6 && budget > 0; n++) {
      const a = car.yaw + (r() - 0.5) * (r() < 0.7 ? 2.2 : 6.28),
        d = lerp(48, 112, r()),
        x = car.pos.x + Math.sin(a) * d,
        z = car.pos.z + Math.cos(a) * d,
        s = road(x, z);
      if (Math.abs(x) > 205 || Math.abs(z) > 205 || s > 3 || inPond(x, z) || water(x, z) < 0) continue;
      const ex = x - cam.x,
        ez = z - cam.z,
        l = Math.hypot(ex, ez);
      if (d < 85 && ray(cam.x, cam.z, ex / l, ez / l, l, 3) >= l - 0.1 && (ex * car.fwd.x + ez * car.fwd.z) / l > 0.3) continue;
      const q = { x, z };
      push(q, 0.5);
      budget--;
      const g = r() < 0.3 ? 2 + Math.floor(r() * 5) : 1;
      for (let k = 0; k < g; k++) {
        alive++;
        const p = { x: q.x + (r() - 0.5) * 6, z: q.z + (r() - 0.5) * 6 };
        push(p, 0.5);
        this.make(p.x, p.z);
      }
    }
  }
  private throw(a: Z, vx: number, vy: number, vz: number, spin: number) {
    const r = Math.random;
    a.st = "fly";
    a.t = 0;
    a.y += this.metas[a.body]!.joints[0]![1]! * a.scale;
    a.vx = vx;
    a.vy = vy;
    a.vz = vz;
    a.wx = (r() - 0.25) * spin;
    a.wy = (r() - 0.5) * spin;
    a.wz = (r() - 0.5) * spin * 0.7;
    a.blood = 1;
  }
  hurt(a: Z, dmg: number, dx: number, dz: number, how: How = "shot") {
    if (a.st === "fly" || a.st === "down") return;
    a.hp -= dmg;
    a.flash = 1;
    a.blood = Math.min(1, a.blood + 0.2);
    a.spd *= a.kind === 3 ? 0.95 : 0.5;
    if (a.hp <= 0) {
      const k = how === "blast" ? 9 : 2.5;
      this.throw(a, dx * k, how === "blast" ? 6 : 1, dz * k, how === "blast" ? 8 : 3);
      this.onKill(a, how, 0);
    }
  }
  blast(x: number, z: number, R: number, k = 400) {
    for (const a of this.list) {
      const dx = a.x - x,
        dz = a.z - z,
        d = Math.hypot(dx, dz);
      if (d < R) this.hurt(a, k * (1.2 - d / R), dx / (d || 1), dz / (d || 1), "blast");
    }
  }
  update(dt: number, car: Car, live: boolean) {
    this.tick++;
    const C = car.rect,
      r = Math.random,
      jolt = Math.hypot(car.v.x - this.pvx, car.v.z - this.pvz) / Math.max(dt, 1e-3);
    this.pvx = car.v.x;
    this.pvz = car.v.z;
    this.rush = Math.max(0, this.rush - dt);
    let riders = 0;
    for (const a of this.list) if (a.st === "ride") riders++;
    this.grid.clear();
    for (const a of this.list)
      if (!aloft(a)) {
        const k = Math.floor(a.x / CELL) * 4096 + Math.floor(a.z / CELL);
        const g = this.grid.get(k);
        if (g) g.push(a);
        else this.grid.set(k, [a]);
      }
    for (let i = 0; i < this.list.length; i++) {
      const a = this.list[i]!;
      a.t += dt;
      a.cd -= dt;
      a.age += dt;
      a.flash = Math.max(0, a.flash - dt * 7);
      if (a.st === "perch") {
        a.clip = a.t > -0.35 ? "walkB" : "idle";
        a.ph = (a.ph + dt * 0.4) % 1;
        if (a.t > 0) {
          const s = Math.sin(a.yaw),
            c = Math.cos(a.yaw),
            v = 1.5 + r() * 1.2;
          a.x += s * 0.55;
          a.z += c * 0.55;
          const b = a.blood;
          this.throw(a, s * v, 0.4, c * v, 2.2);
          a.blood = b;
        }
        continue;
      }
      if (a.st === "leap" || a.st === "ride") {
        const roof = car.pos.y - car.cy + car.S.roof,
          ride = a.st === "ride";
        a.clip = "crawl";
        a.ph = (a.ph + dt * (ride ? 0.9 : 1.6)) % 1;
        if (!ride) {
          a.vy -= 14 * dt;
          a.x += a.vx * dt;
          a.y += a.vy * dt;
          a.z += a.vz * dt;
          const dx = a.x - C.x,
            dz = a.z - C.z,
            u = dx * C.c - dz * C.s,
            v = dx * C.s + dz * C.c;
          if (live && riders < 2 && a.vy < 1 && Math.abs(u) < C.hw + 0.7 && Math.abs(v) < C.hd + 0.7 && a.y < roof + 0.7 && a.y > roof - 1.1) {
            a.st = "ride";
            a.t = 0;
            a.cd = 0.8;
            a.hold = 1;
            a.tx = riders ? -0.36 : 0.36;
            riders++;
            this.onGrip(a);
          } else if (a.y < top(a.x, a.z)) {
            a.y = top(a.x, a.z);
            a.st = "hunt";
            a.cd = 2.5;
          }
          continue;
        }
        a.hold -= dt * (Math.max(0, jolt - 5.5) * 0.11 + 0.06);
        const v = -car.S.len * 0.22;
        a.x = C.x + C.c * a.tx + C.s * v;
        a.z = C.z - C.s * a.tx + C.c * v;
        a.y = roof + 0.12;
        a.yaw = car.yaw;
        if (live && a.cd < 0) {
          a.cd = 0.9;
          this.onClaw(a, 3);
        }
        if (a.hold < 0 || !live) {
          const e = Math.sign(a.tx);
          this.throw(a, car.v.x * 0.55 + C.c * e * 4, 3.5, car.v.z * 0.55 - C.s * e * 4, 7);
          a.hp = 0;
          this.onKill(a, "shot", 0);
        }
        continue;
      }
      if (a.st === "fly") {
        a.vy -= 14 * dt;
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.z += a.vz * dt;
        a.rx += a.wx * dt;
        a.yaw += a.wy * dt;
        a.rz += a.wz * dt;
        a.ph = (a.ph + dt * 1.3) % 1;
        if (a.hp > 0) {
          const dx = a.x - C.x,
            dz = a.z - C.z;
          if (Math.abs(dx * C.c - dz * C.s) < C.hw + 0.3 && Math.abs(dx * C.s + dz * C.c) < C.hd + 0.3 && a.y < car.pos.y - car.cy + car.S.roof + 0.25) {
            a.hp = 0;
            a.vy = 4;
            a.vx = car.v.x * 0.5 + (r() - 0.5) * 5;
            a.vz = car.v.z * 0.5 + (r() - 0.5) * 5;
            a.wx = 6;
            this.onThud(a, true);
          }
        }
        const p = { x: a.x, z: a.z };
        if (push(p, 0.3)) {
          a.x = p.x;
          a.z = p.z;
          a.vx *= 0.3;
          a.vz *= 0.3;
        }
        const g = top(a.x, a.z) + 0.2;
        if (a.y < g) {
          a.y = g;
          if (a.hp > 0) {
            this.onThud(a, false);
            a.blood = 1;
            if (r() < 0.5) {
              a.kind = 2;
              a.st = "hunt";
              a.rx = a.rz = 0;
              a.hp = 40;
              a.y = top(a.x, a.z);
              a.spd = 0;
              a.t = 0;
              continue;
            }
            a.hp = 0;
          }
          if (a.vy < -3.5) {
            a.vy *= -0.25;
            a.vx *= 0.6;
            a.vz *= 0.6;
            a.wx *= 0.4;
            a.wz *= 0.4;
          } else {
            a.st = "down";
            a.t = 0;
            a.rx = angDiff(a.rx, 0);
            a.wx = a.rx > 0 ? 1.52 : -1.52;
            a.clip = r() < 0.5 ? "downA" : "downB";
          }
        }
        continue;
      }
      if (a.st === "down") {
        const k = Math.exp(-4 * dt);
        a.x += a.vx * dt;
        a.z += a.vz * dt;
        a.vx *= k;
        a.vz *= k;
        a.rx = damp(a.rx, a.wx, 9, dt);
        a.rz = damp(a.rz, 0, 9, dt);
        a.y = top(a.x, a.z) + 0.14 * a.scale + Math.abs(Math.cos(a.rx)) * 0.9 * a.scale - Math.max(0, a.t - 11) * 0.12;
        continue;
      }
      if (a.burn > 0) {
        a.burn -= dt;
        a.hp -= 30 * dt;
        if (a.hp <= 0) {
          this.throw(a, 0, 0.5, 0, 1);
          this.onKill(a, "shot", 0);
          continue;
        }
      }
      const dx = car.pos.x - a.x,
        dz = car.pos.z - a.z,
        d2 = dx * dx + dz * dz,
        d = Math.sqrt(d2);
      if (d < 4.5) {
        // under the wheels or at the doors
        const u = -(dx * C.c - dz * C.s),
          v = -(dx * C.s + dz * C.c),
          pu = C.hw + 0.28 - Math.abs(u),
          pv = C.hd + 0.28 - Math.abs(v),
          low = car.pos.y - car.cy < a.y + 1.3;
        if (pu > 0 && pv > 0 && low) {
          const vx = car.v.x,
            vz = car.v.z,
            sp = Math.hypot(vx, vz),
            into = (vx * -dx + vz * -dz) / (d || 1);
          if (live && sp > 4 && into > 1) {
            if (a.kind === 3) {
              if (a.cd < 0) {
                a.cd = 0.5;
                const e = sp * 1100 * 0.06;
                car.v.multiplyScalar(0.55);
                this.onRam(a, sp);
                this.hurt(a, e, vx / sp, vz / sp, "ram");
              }
            } else {
              const e = Math.sign(u || 1) * (Math.abs(u) / C.hw) * sp * 0.3;
              this.throw(a, vx * (0.72 + r() * 0.35) + C.c * e, 2 + sp * 0.17 * (0.7 + r() * 0.6), vz * (0.72 + r() * 0.35) - C.s * e, 2 + sp * 0.5);
              a.hp = 0;
              car.v.multiplyScalar(1 - 55 / (car.S.mass + 400));
              this.onKill(a, "ram", sp);
              continue;
            }
          }
          if (pu < pv) {
            const k = pu * Math.sign(u || 1);
            a.x += C.c * k;
            a.z -= C.s * k;
          } else {
            const k = pv * Math.sign(v || 1);
            a.x += C.s * k;
            a.z += C.c * k;
          }
        }
        if (live && a.cd < 0 && pu > -0.75 && pv > -0.75 && low) {
          a.st = "grab";
          a.cd = 0.75 + r() * 0.5;
          this.onClaw(a, a.kind === 3 ? 9 : 2.2);
        }
      }
      const sees = live && d < (this.rush > 0 ? 120 : a.st === "hunt" ? 90 : (car.v.lengthSq() < 9 ? 95 : 58) + this.rage * 20);
      if (live && a.kind === 5 && a.cd < 0 && a.st === "hunt" && d > 3 && d < 12 && riders < 2 && r() < dt * 3) {
        const t = 0.5 + d * 0.025;
        a.st = "leap";
        a.t = 0;
        a.vx = dx / t + car.v.x;
        a.vz = dz / t + car.v.z;
        a.vy = (car.pos.y - car.cy + car.S.roof + 0.3 - a.y) / t + 7 * t;
        a.yaw = Math.atan2(dx, dz);
        continue;
      }
      if (live && a.kind === 6 && a.cd < 0 && sees && d < 42) {
        a.cd = 16;
        a.hold = 2.2;
        a.yaw = Math.atan2(dx, dz);
        this.rush = 7;
        this.onScream(a);
      }
      if (a.kind === 6 && a.cd > 13.8) {
        a.clip = "scream";
        a.ph = (a.ph + dt * 0.8) % 1;
        continue;
      }
      if (sees) {
        if (a.st === "roam") a.st = "hunt";
        if (a.st === "grab" && d > 5.5) a.st = "hunt";
      } else if (a.st !== "roam") {
        a.st = "roam";
        a.t = 0;
      }
      if ((i + this.tick) % 2 === 0 || a.spd > 2) {
        let tx = a.tx,
          tz = a.tz;
        if (a.st !== "roam") {
          const lead = a.kind === 1 ? Math.min(1, d / 30) : 0;
          tx = car.pos.x + car.v.x * lead;
          tz = car.pos.z + car.v.z * lead;
          a.want =
            a.st === "grab"
              ? 0
              : a.kind === 1
                ? 5.4
                : a.kind === 2
                  ? 0.8
                  : a.kind === 3
                    ? 3.4
                    : a.kind === 4
                      ? 1.3
                      : a.kind === 5
                        ? 5.8
                        : a.kind === 6
                          ? 1.1
                          : a.kind === 7
                            ? 4.4
                            : (1.5 + a.seed * 1.3) * (this.rush > 0 ? 1.7 : 1);
          if (a.st === "grab" && d > C.hd + 1.3) a.st = "hunt";
        } else {
          a.want = a.seed < 0.4 ? 0 : 0.7;
          if (a.t > 6 + a.seed * 6) {
            a.t = 0;
            const e = r() * 6.28;
            a.tx = a.x + Math.sin(e) * 12;
            a.tz = a.z + Math.cos(e) * 12;
          }
        }
        if (a.stuck > 0.5) {
          a.yaw += (a.seed < 0.5 ? 1 : -1) * 1.6;
          a.stuck = -0.9;
        }
        const turn = a.stuck < 0 ? 0 : clamp(angDiff(Math.atan2(tx - a.x, tz - a.z), a.yaw), -5 * dt, 5 * dt) * 1.4;
        a.yaw += turn;
      }
      if (a.stuck < 0) a.stuck = Math.min(0, a.stuck + dt);
      a.spd = damp(a.spd, a.want, 4, dt);
      let sx = 0,
        sz = 0;
      const gx = Math.floor(a.x / CELL),
        gz = Math.floor(a.z / CELL);
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const g = this.grid.get((gx + j) * 4096 + gz + k);
          if (g)
            for (const o of g)
              if (o !== a) {
                const ex = a.x - o.x,
                  ez = a.z - o.z,
                  e2 = ex * ex + ez * ez;
                if (e2 < 0.5 && e2 > 1e-6) {
                  const e = Math.sqrt(e2),
                    f = (0.71 - e) * 3;
                  sx += (ex / e) * f;
                  sz += (ez / e) * f;
                }
              }
        }
      const ox = a.x,
        oz = a.z;
      a.x += (Math.sin(a.yaw) * a.spd + sx) * dt;
      a.z += (Math.cos(a.yaw) * a.spd + sz) * dt;
      const p = { x: a.x, z: a.z };
      push(p, 0.36);
      if (water(p.x, p.z) < 0 && road(p.x, p.z) > 2) {
        p.x = ox;
        p.z = oz;
      }
      a.x = p.x;
      a.z = p.z;
      const gone = Math.hypot(a.x - ox, a.z - oz);
      if (a.spd > 0.5 && gone < a.spd * dt * 0.3) a.stuck += dt;
      else if (a.stuck > 0) a.stuck = Math.max(0, a.stuck - dt);
      a.y = damp(a.y, top(a.x, a.z), 14, dt);
      const run = (a.kind === 1 || a.kind === 5 || a.kind === 7) && a.spd > 2.8;
      a.clip = a.kind === 2 ? "crawl" : a.st === "grab" ? "attack" : a.spd < 0.25 ? "idle" : run ? "run" : a.seed < 0.34 ? "walkA" : a.seed < 0.7 ? "walkB" : "walkC";
      a.ph = (a.ph + (a.clip === "idle" ? dt * 0.35 : a.clip === "attack" ? dt * 1.1 : (gone / a.scale) * (run ? 0.36 : a.kind === 2 ? 0.8 : 0.66) + dt * 0.02)) % 1;
      a.voice -= dt;
      if (a.voice < 0) {
        a.voice = 2.5 + r() * 6;
        if (d < 60) this.onGroan(a, a.st !== "roam");
      }
    }
  }
  /** Writes the ones in view. */
  draw(f: THREE.Frustum, eye: THREE.Vector3, lod: number, far: number, car: { x: number; y: number; z: number }) {
    const n = new Array<number>(10).fill(0),
      sp = SPH,
      vx = car.x - eye.x,
      vz = car.z - eye.z,
      vl = Math.hypot(vx, vz) || 1;
    for (const a of [...this.list, ...this.folk]) {
      const flat = a.st === "fly" || a.st === "down",
        pel = this.metas[a.body]!.joints[0]![1]! * a.scale;
      sp.center.set(a.x, a.y + (flat ? 0 : 0.9), a.z);
      sp.radius = 1.3 * a.scale;
      const d = sp.center.distanceTo(eye);
      if (d > far || !f.intersectsSphere(sp)) continue;
      // whoever stands between the eye and the car is drawn thin, so that the road stays in sight
      const w = ((a.x - eye.x) * vx + (a.z - eye.z) * vz) / vl,
        between = w > 0 && w < vl - 1.6 && Math.abs((a.x - eye.x) * vz - (a.z - eye.z) * vx) / vl < 1.5;
      const mid = lod > 0 && d > lod && d < lod + BAND;
      for (const s of mid ? [0, 1] : [d > lod ? 1 : 0]) {
        const F =
            a.age < 0.94 && a.st !== "fly" && a.clip !== "wave"
              ? Math.max(1, Math.floor(a.age * 16))
              : mid
                ? Math.max(1, Math.min(15, Math.round(((d - lod) / BAND) * 16))) + (s ? 0 : 16)
                : between
                  ? 5
                  : 0,
          k = a.body + s * 5,
          i = n[k]!;
        if (i >= 128) continue;
        n[k] = i + 1;
        const g = (s ? this.far : this.near)[a.body]!.geometry,
          A = g.attributes.iA!.array,
          B = g.attributes.iB!.array,
          C = g.attributes.iC!.array,
          c = clipId(a.st === "fly" ? "fly" : a.clip);
        A[i * 4] = a.x;
        A[i * 4 + 1] = a.y + (flat ? 0 : pel);
        A[i * 4 + 2] = a.z;
        A[i * 4 + 3] = a.yaw;
        B[i * 4] = flat ? a.rx : 0;
        B[i * 4 + 1] = flat ? a.rz : 0;
        B[i * 4 + 2] = a.scale;
        B[i * 4 + 3] = (a.body * CLIPS.length + c) * FR + Math.min(FR - 1, Math.floor(a.ph * FR));
        C[i * 4] = a.seed;
        C[i * 4 + 1] = a.blood;
        C[i * 4 + 2] = (a.clip === "wave" ? 9 : a.burn > 0 ? 7 : a.kind) + 16 * F;
        C[i * 4 + 3] = a.flash;
      }
    }
    for (let b = 0; b < 5; b++)
      for (const s of [0, 1]) {
        const o = (s ? this.far : this.near)[b]!,
          g = o.geometry as THREE.InstancedBufferGeometry,
          c = n[b + s * 5]!;
        g.instanceCount = c;
        o.visible = c > 0;
        if (c)
          for (const k of ["iA", "iB", "iC"]) {
            const q = g.attributes[k] as THREE.InstancedBufferAttribute;
            q.clearUpdateRanges();
            q.addUpdateRange(0, c * 4);
            q.needsUpdate = true;
          }
      }
  }
}
const SPH = new THREE.Sphere(),
  BAND = 7;
void base;
void ground;
void hash;
void overlap;
export const loadPeople = () => bin(peopleUrl, "people.bin");
