// Weather. Drops and ash live in the vertex shader: the processor only moves a few numbers, and one draw call paints them all.
import * as THREE from "three";
import { damp } from "../first-night/util";
import { HALF } from "./map";
import { U } from "./mats";

const KINDS = {
  clear: { mist: 1, wet: 0, gloom: 0, drops: 0, ash: 0, wind: 0.35, fog: [0.03, 0.036, 0.047] },
  fog: { mist: 2.7, wet: 0.25, gloom: 0.7, drops: 0, ash: 0, wind: 0.2, fog: [0.044, 0.051, 0.057] },
  rain: { mist: 1.3, wet: 1, gloom: 0.75, drops: 0.7, ash: 0, wind: 0.5, fog: [0.031, 0.038, 0.048] },
  storm: { mist: 1.45, wet: 1, gloom: 1, drops: 1, ash: 0, wind: 0.9, fog: [0.027, 0.033, 0.044] },
  ash: { mist: 1.4, wet: 0, gloom: 0.5, drops: 0.9, ash: 1, wind: 0.45, fog: [0.043, 0.039, 0.038] },
} as const;
export type Sky = keyof typeof KINDS;
export class Weather {
  now: Sky = "clear";
  rain = 0;
  wind = 0.35;
  calm = false;
  onThunder: (near: number) => void = () => {};
  private left = 1e9;
  private drops = 0;
  private ash = 0;
  private bolt = 9;
  private again = 0;
  private mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private m: THREE.RawShaderMaterial;
  constructor(scene: THREE.Scene) {
    const N = 4000,
      a = new Float32Array(N * 4);
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    this.geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute("iR", new THREE.InstancedBufferAttribute(a, 4));
    this.m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...U, uDrops: { value: 0 }, uAsh: { value: 0 }, uSide: { value: new THREE.Vector2(2, 1) } },
      vertexShader: /* glsl */ `precision highp float; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uEye,uLamp,uDir; uniform vec2 uSide; uniform float uTime,uDrops,uAsh,uBolt; uniform sampler2D uLight; in vec3 position; in vec4 iR; out vec4 vC; out vec2 vU;
      void main(){ vec3 B=uAsh>.5?vec3(26.,12.,26.):vec3(30.,16.,30.); float sp=uAsh>.5?.5+iR.w*.5:15.+iR.w*5.; vec3 v=vec3(uSide.x,-sp,uSide.y); if(uAsh>.5) v.xz*=.35;
        vec3 p=iR.xyz*B+v*uTime; if(uAsh>.5) p.xz+=vec2(sin(uTime*.9+iR.w*40.),cos(uTime*.7+iR.w*60.))*.5; p=mod(p-uEye+B*.5,B)-B*.5+uEye; vec3 to=p-uEye; float d=length(to);
        vec3 x,y; if(uAsh>.5){ float a=uTime*(iR.w-.5)*5.+iR.w*50.; vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); x=(r*cos(a)+u*sin(a))*(.014+.024*iR.x); y=(u*cos(a)-r*sin(a))*(.02+.05*iR.y); } else { y=normalize(v)*-(.42+.3*iR.w); x=normalize(cross(y,to))*max(.006,d*.0013); }
        vec3 q=p+x*position.x+y*position.y; vec4 m=texture(uLight,p.xz/${(HALF * 2).toFixed(1)}+.5); vec3 l=m.rgb*m.rgb*2.2; vec3 k=p-uLamp; float r=length(k); l+=vec3(1.,.86,.62)*smoothstep(.86,.97,dot(k/max(r,.1),uDir))*1.1/(1.+r*r*.02);
        float on=step(fract(iR.z*7.3+iR.x*3.1),uDrops); vC=vec4(vec3(.34,.39,.47)+l*.7+uBolt*.4,(uAsh>.5?.8:.5)*on*smoothstep(.5,2.5,d)*smoothstep(14.,8.,d)); if(uAsh>.5) vC.rgb=mix(vC.rgb,iR.w>.93?vec3(1.3,.5,.12):vec3(.40,.39,.38),.7); vU=position.xy; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); if(on<.5) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: "precision mediump float; in vec4 vC; in vec2 vU; out vec4 o; void main(){ o=vec4(min(vC.rgb,1.),vC.a*(1.-vU.x*vU.x)); }",
    });
    this.mesh = new THREE.Mesh(this.geo, this.m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    scene.add(this.mesh);
    this.most(1300);
  }
  /** How many drops this machine draws. */
  most(n: number) {
    this.geo.instanceCount = n;
  }
  set(k: Sky, left = 60 + Math.random() * 40) {
    this.now = k;
    this.left = left;
  }
  update(dt: number, moving: boolean) {
    if (moving && (this.left -= dt) < 0) {
      const all = (Object.keys(KINDS) as Sky[]).filter((k) => k !== this.now);
      this.set(all[Math.floor(Math.random() * all.length)]!);
    }
    const k = KINDS[this.now],
      s = 0.4,
      want = k.drops && k.ash !== this.ash ? 0 : k.drops;
    this.drops = damp(this.drops, want, want > this.drops ? 0.5 : 0.9, dt);
    if (this.drops < 0.02) this.ash = k.ash;
    this.rain = this.ash ? 0 : this.drops;
    this.wind = damp(this.wind, k.wind, s, dt);
    U.uMist.value = damp(U.uMist.value, k.mist, s, dt);
    U.uWet.value = damp(U.uWet.value, k.wet, k.wet > U.uWet.value ? 0.25 : 0.06, dt);
    U.uGloom.value = damp(U.uGloom.value, k.gloom, s, dt);
    U.uRain.value = this.rain;
    const f = U.uFog.value,
      [r, g, b] = k.fog;
    f.setRGB(damp(f.r, r, s, dt), damp(f.g, g, s, dt), damp(f.b, b, s, dt));
    const u = this.m.uniforms;
    u.uDrops!.value = this.drops;
    u.uAsh!.value = this.ash;
    this.mesh.visible = this.drops > 0.02;
    U.uBolt.value *= Math.exp(-7 * dt);
    if (this.again > 0 && (this.again -= dt) <= 0) U.uBolt.value = this.calm ? 0.12 : 0.6;
    if (this.now === "storm" && this.drops > 0.4 && (this.bolt -= dt) < 0) {
      this.bolt = 9 + Math.random() * 12;
      U.uBolt.value = this.calm ? 0.15 : 0.8;
      this.again = this.calm ? 0 : 0.3;
      this.onThunder(Math.random());
    }
  }
}
