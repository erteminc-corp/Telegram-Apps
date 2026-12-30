// Transparent layer drawn after fog: smoke, steam, spray, sparks, blood, rain, splashes, blood decals.
import * as THREE from "three";
import type { Chunk, Emitter } from "./city";
import { groundY } from "./city";
import { BOLT, U } from "./materials";
import type { Pipeline } from "./render";
import { clamp, damp, lerp } from "./util";

const MAXP = 420;
type Kind = 0 | 1 | 2 | 3 | 4 | 5 | 6; // steam, dark smoke, spark, blood, fire, red signal smoke, splinters of glass
const soft = (k: Kind) => k < 2 || k === 4 || k === 5;
interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; age: number; s0: number; s1: number; a: number; rot: number; kind: Kind; g: number }
const LIT = /* glsl */ `uniform vec4 uLamps[LN]; uniform vec3 uLampCol,uAmb,uHeadPos,uHeadDir; uniform float uHead,uFlash;
vec3 litAt(vec3 p){ vec3 c=uAmb+vec3(.30,.34,.45)*uFlash; for(int i=0;i<LN;i++){ vec3 d=p-uLamps[i].xyz; c+=uLampCol*uLamps[i].w*1.5/(1.+dot(d,d)*.22)*(.35+.65*smoothstep(1.2,-.6,d.y)); }
  vec3 h=p-uHeadPos; float l=length(h); float k=smoothstep(.80,.97,dot(h/max(l,.01),uHeadDir)); c+=vec3(1.,.9,.75)*uHead*k*2.6/(1.+l*l*.03); return c; }`;
const SOFT = /* glsl */ `uniform sampler2D tDepth; uniform vec2 uRes; uniform mat4 uIP; float softFade(float vz,float k){ vec2 q=gl_FragCoord.xy/uRes; vec4 s=uIP*vec4(vec3(q,texture2D(tDepth,q).x)*2.-1.,1.); return clamp((-s.z/s.w-vz)*k,0.,1.); }`;

const BM = new THREE.Matrix4(), BQ = new THREE.Quaternion(), BP = new THREE.Vector3(), BS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** Soft contact shadows in a single draw call. */
export class Blobs extends THREE.InstancedMesh {
  private k = new THREE.InstancedBufferAttribute(new Float32Array(96), 1);
  constructor() {
    super(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: "attribute float aK; varying vec2 v; varying float k; void main(){ v=uv*2.-1.; k=aK; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }", fragmentShader: "varying vec2 v; varying float k; void main(){ float r=1.-min(1.,length(v)); gl_FragColor=vec4(0.,0.,0.,k*r*r*(3.-2.*r)); }" }), 96);
    this.geometry.setAttribute("aK", this.k); this.frustumCulled = false; this.renderOrder = 2; this.count = 0;
  }
  begin() { this.count = 0; }
  put = (x: number, z: number, yaw: number, w: number, l: number, k: number) => { if (this.count >= 96) return; BM.compose(BP.set(x, groundY(x, z) + 0.02, z), BQ.setFromAxisAngle(UP, yaw), BS.set(w, 1, l)); this.k.array[this.count] = k; this.setMatrixAt(this.count++, BM); };
  end() { this.instanceMatrix.clearUpdateRanges(); this.instanceMatrix.addUpdateRange(0, this.count * 16); this.instanceMatrix.needsUpdate = true; this.k.needsUpdate = true; }
}

export class Effects {
  private ps: P[] = []; private g = new THREE.InstancedBufferGeometry(); private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private acc = new Map<Emitter, number>(); private rain: THREE.Mesh; private splash: THREE.Mesh; private rg: THREE.InstancedBufferGeometry; private sg: THREE.InstancedBufferGeometry; private mats: THREE.ShaderMaterial[] = []; private decal: THREE.InstancedMesh; private dn = 0;
  /** auto: showers come and go; dry: none; storm: always heavy. */
  weather: "auto" | "dry" | "storm" = "auto"; rainLevel = 0.5; private target = 0.5; private tRain = 12; private tBolt = 9; private seq: number[] = [];
  onThunder: (delay: number, near: number) => void = () => {};
  constructor(pipe: Pipeline, scene: THREE.Scene) {
    const common = () => ({ ...U, tDepth: pipe.depth, uRes: pipe.res, uIP: pipe.invProj, uSize: { value: 1 } });
    const mk = (o: THREE.ShaderMaterialParameters) => { const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: common(), defines: { LN: 4 }, ...o }); this.mats.push(m); return m; };
    const q = new THREE.PlaneGeometry(1, 1); this.g.index = q.index; this.g.setAttribute("position", q.attributes.position!);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4); this.g.setAttribute("iA", this.a); this.g.setAttribute("iB", this.b);
    const pm = mk({ blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: `attribute vec4 iA,iB; varying vec2 v; varying vec3 vL; varying vec2 vK; varying float vZ,vS; ${LIT}
        void main(){ float c=cos(iB.x),s=sin(iB.x); vec2 q=position.xy; q=mat2(c,s,-s,c)*q; vec4 p=viewMatrix*vec4(iA.xyz,1.); p.xy+=q*iA.w; vZ=-p.z; vS=iB.w; v=position.xy*2.; vK=iB.yz; vL=litAt(iA.xyz); gl_Position=projectionMatrix*p; }`,
      fragmentShader: `varying vec2 v; varying vec3 vL; varying vec2 vK; varying float vZ,vS; uniform sampler2D uNoise; ${SOFT}
        void main(){ float r=length(v); if(r>1.) discard; if(vK.y>3.5&&vK.y<4.5){ float n=texture2D(uNoise,v*.22+vS).r*.6+texture2D(uNoise,v*.6-vS*2.).g*.4; float q=smoothstep(1.,.2,r+(.5-n)*1.1)*vK.x*softFade(vZ,2.); gl_FragColor=vec4(mix(vec3(1.1,.12,.01),vec3(6.,2.9,.7),smoothstep(.25,.8,q*n*2.))*q,q*.35); return; }
          if(vK.y>1.5&&vK.y<4.5||vK.y>5.5){ if(softFade(vZ,20.)<=0.) discard; if(vK.y>5.5) gl_FragColor=vec4((vL*.8+.12)*vK.x*step(r,.8),vK.x*.5); else if(vK.y<2.5) gl_FragColor=vec4(vec3(5.,2.3,.6)*vK.x*(1.-r),0.); else { float a=vK.x*smoothstep(1.,.5,r+.3*texture2D(uNoise,v*.2+vS).r); gl_FragColor=vec4(vec3(.05,.002,.002)*(vL+.1)*a,a); } return; }
          float n=texture2D(uNoise,v*.16+vS).r*.6+texture2D(uNoise,v*.42+vS*3.).g*.4; float a=vK.x*smoothstep(1.,.15,r+(.5-n)*.9)*smoothstep(.18,.75,n)*softFade(vZ,1.4)*smoothstep(.3,1.6,vZ); vec3 c=vK.y>4.5?vec3(.75,.05,.03)*(vL+.35):mix(vec3(.62,.66,.72),vec3(.06,.06,.065),vK.y)*vL; gl_FragColor=vec4(c*a,a); }` });
    const pmesh = new THREE.Mesh(this.g, pm); pmesh.frustumCulled = false; pmesh.renderOrder = 1; pipe.fx.add(pmesh);
    // rain: streaks wrapped in a box around the camera
    const inst = (n: number) => { const g = new THREE.InstancedBufferGeometry(), r = new Float32Array(n * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); g.index = q.index; g.setAttribute("position", q.attributes.position!); g.setAttribute("iR", new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n; return g; };
    this.rg = inst(2600); const rm = mk({ blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 iR; varying vec2 v; varying vec3 vL; varying float vZ; uniform float uTime,uRain; uniform vec2 uWind; ${LIT}
        void main(){ vec3 B=vec3(26.,15.,26.); vec3 vel=vec3(uWind.x*2.2,-13.-3.*iR.w,uWind.y*2.2); vec3 p=iR.xyz*B+vel*uTime; vec3 o=cameraPosition-B*vec3(.5,.45,.5); p=o+mod(p-o,B); vec3 d=normalize(vel); vec3 c=normalize(cross(d,cameraPosition-p)); float keep=step(iR.w,.25+uRain*.75); float len=(.34+.4*uRain); vec3 w=p+d*position.y*len+c*position.x*.0085*keep; if(p.y<0.) w.y=-99.;
          vec4 q=viewMatrix*vec4(w,1.); vZ=-q.z; v=position.xy*2.; vL=litAt(p)*keep; gl_Position=projectionMatrix*q; }`,
      fragmentShader: `varying vec2 v; varying vec3 vL; varying float vZ; ${SOFT} void main(){ if(softFade(vZ,50.)<=0.) discard; float a=(1.-abs(v.x))*(1.-v.y*v.y)*smoothstep(.4,1.5,vZ)*.42; gl_FragColor=vec4(vL*a,1.); }` });
    this.rain = new THREE.Mesh(this.rg, rm); this.rain.frustumCulled = false; this.rain.renderOrder = 2; pipe.fx.add(this.rain);
    this.sg = inst(900); const sm = mk({ blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 iR; varying vec2 v; varying vec3 vL; varying float vZ,vT; uniform float uTime,uRain; ${LIT} float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
        void main(){ float T=uTime*3.2+iR.w*7.; float id=floor(T); vT=fract(T); vec2 r=vec2(h(vec2(iR.x+id*.013,iR.y)),h(vec2(iR.y+id*.017,iR.z))); vec2 B=vec2(24.); vec2 o=cameraPosition.xz-B*.5; vec2 xz=o+mod(r*B-o,B); float keep=step(iR.z,uRain); float s=.05+.09*vT; vec4 q=viewMatrix*vec4(xz.x,.02,xz.y,1.); q.xy+=vec2(position.x*s*1.6,(position.y+.5)*s*1.2)*keep; vZ=-q.z; v=vec2(position.x*2.,position.y+.5); vL=litAt(vec3(xz.x,.1,xz.y)); gl_Position=projectionMatrix*q; }`,
      fragmentShader: `varying vec2 v; varying vec3 vL; varying float vZ,vT; ${SOFT} void main(){ if(softFade(vZ+.06,50.)<=0.) discard; float c=abs(v.y-(.25+.75*vT)*(1.-v.x*v.x*.6)); float a=smoothstep(.22,.0,c)*(1.-vT)*.22*smoothstep(1.4,2.6,vZ); gl_FragColor=vec4(vL*a,1.); }` });
    this.splash = new THREE.Mesh(this.sg, sm); this.splash.frustumCulled = false; pipe.fx.add(this.splash);
    // blood on the road
    const dg = new THREE.PlaneGeometry(1, 1); dg.rotateX(-Math.PI / 2); const dm = new THREE.MeshStandardMaterial({ color: 0x2a0202, roughness: 0.12, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); dm.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vD; varying vec2 vO;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvD=uv*2.-1.; vO=instanceMatrix[3].xz;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vD; varying vec2 vO; uniform sampler2D uNoise;").replace("#include <color_fragment>", "float r=length(vD); float n=texture2D(uNoise,vD*.13+vO*.37).r*.6+texture2D(uNoise,vD*.6+vO).a*.4; diffuseColor.a=smoothstep(.0,.06,n-r*.75+.02)*.92;"); };
    this.decal = new THREE.InstancedMesh(dg, dm, 60); this.decal.count = 0; this.decal.frustumCulled = false; this.decal.receiveShadow = true; this.decal.renderOrder = 2; scene.add(this.decal);
  }
  private maxP = MAXP;
  quality(lights: number, rain: number, parts: number) { this.maxP = Math.min(MAXP, parts); for (const m of this.mats) if (m.defines.LN !== lights) { m.defines.LN = lights; m.needsUpdate = true; } this.rg.instanceCount = rain; this.sg.instanceCount = Math.min(900, rain * 0.45) | 0; }
  add(p: Partial<P> & { x: number; y: number; z: number }) { if (this.ps.length >= this.maxP) { if (p.kind === 0 || p.kind === 1 || p.kind === undefined) return; this.ps.shift(); } this.ps.push({ vx: 0, vy: 0, vz: 0, life: 2, age: 0, s0: 0.3, s1: 1.4, a: 0.4, rot: Math.random() * 6.28, kind: 0, g: 0, ...p }); }
  blood(x: number, y: number, z: number, vx: number, vz: number, n: number) {
    for (let i = 0; i < n; i++) this.add({ x, y: y + Math.random() * 0.6, z, vx: vx * (0.3 + Math.random() * 0.7) + (Math.random() - 0.5) * 4, vy: 1 + Math.random() * 4, vz: vz * (0.3 + Math.random() * 0.7) + (Math.random() - 0.5) * 4, kind: 3, life: 0.9, s0: 0.05 + Math.random() * 0.16, s1: 0.08, a: 0.9, g: 11 });
    const m = new THREE.Matrix4(), dx = x + vx * 0.25, dz = z + vz * 0.25, s = 0.9 + Math.random() * 1.3; m.compose(new THREE.Vector3(dx, groundY(dx, dz) + 0.016, dz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(vx, vz)), new THREE.Vector3(s, 1, s * (1.2 + Math.hypot(vx, vz) * 0.09))); this.decal.setMatrixAt(this.dn % 60, m); this.dn++; this.decal.count = Math.min(60, this.dn); this.decal.instanceMatrix.needsUpdate = true;
  }
  sparks(x: number, y: number, z: number, n: number, vx = 0, vz = 0) { for (let i = 0; i < n; i++) this.add({ x, y, z, vx: vx * 0.4 + (Math.random() - 0.5) * 7, vy: Math.random() * 5, vz: vz * 0.4 + (Math.random() - 0.5) * 7, kind: 2, life: 0.3 + Math.random() * 0.5, s0: 0.05, s1: 0.02, a: 1, g: 12 }); }
  /** Fire that licks upwards. */
  fire(x: number, y: number, z: number, vx: number, vz: number, s = 0.5, wide = 0.3) { const r = () => Math.random() - 0.5; this.add({ x: x + r() * wide, y: y + Math.random() * 0.3 * wide, z: z + r() * wide, vx: vx + r() * 0.5, vy: 1.4 + Math.random() * 1.3, vz: vz + r() * 0.5, life: 0.45 + Math.random() * 0.4, s0: s * 1.6, s1: s * 0.6, a: 0.9, kind: 4 }); }
  explosion(p: THREE.Vector3, r: number) {
    const R = Math.random, m = this.maxP > 200 ? 1 : 0.6; for (let i = 0; i < 24 * m; i++) { const a = R() * 6.28, q = R(); this.add({ x: p.x + Math.cos(a) * r * 0.22, y: p.y + R() * r * 0.18, z: p.z + Math.sin(a) * r * 0.22, vx: Math.cos(a) * r * q * 1.7, vy: 1 + R() * r * 0.9, vz: Math.sin(a) * r * q * 1.7, life: 0.45 + R() * 0.55, s0: r * 0.42, s1: r * 0.8, a: 1, kind: 4 }); }
    for (let i = 0; i < 14 * m; i++) { const a = R() * 6.28; this.add({ x: p.x + Math.cos(a) * r * 0.3, y: p.y + 0.3, z: p.z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * r * 0.5, vy: 1.5 + R() * 2.2, vz: Math.sin(a) * r * 0.5, life: 2.6 + R() * 2, s0: r * 0.4, s1: r * 1.3, a: 0.5, kind: 1 }); }
    this.sparks(p.x, p.y + 0.4, p.z, 40 * m); this.light(new THREE.Vector3(p.x, p.y + 1.6, p.z), 60);
  }
  glass(x: number, y: number, z: number, nx: number, nz: number, n: number) { const R = Math.random; for (let i = 0; i < n; i++) this.add({ x, y: y + R() * 1.6, z, vx: nx * (2 + R() * 4) + R() - 0.5, vy: R() * 3, vz: nz * (2 + R() * 4) + R() - 0.5, life: 0.9, s0: 0.06, s1: 0.04, a: 0.9, kind: 6, g: 12 }); }
  /** The one free light of the scene goes to whatever is brightest: a blast, a flare, a fire, the muzzle. */
  lamp = { p: new THREE.Vector3(), k: 0, c: new THREE.Color(1, 0.55, 0.22) };
  light(p: THREE.Vector3, k: number, c = 0xff8c38) { if (k < this.lamp.k) return; this.lamp.p.copy(p); this.lamp.k = k; this.lamp.c.setHex(c); }
  clear() { this.ps = []; this.decal.count = 0; this.dn = 0; this.lamp.k = 0; }
  strike() { this.tBolt = 0; }
  update(dt: number, cam: THREE.Vector3, chunks: Iterable<Chunk>, wind: THREE.Vector2, light: number) {
    this.lamp.k *= Math.exp(-7 * dt); if (this.lamp.k < 0.1) this.lamp.k = 0;
    // weather
    this.tRain -= dt; if (this.tRain < 0) { this.tRain = 14 + Math.random() * 22; this.target = Math.random() < 0.35 ? 0.8 + Math.random() * 0.2 : 0.15 + Math.random() * 0.4; } { const w = this.weather, to = w === "dry" ? 0 : w === "storm" ? 0.95 : this.target; this.rainLevel = damp(this.rainLevel, to, w === "auto" ? 0.22 : 1.5, dt); if (this.rainLevel < 0.02 && w === "dry") this.rainLevel = 0; this.rain.visible = this.splash.visible = this.rainLevel > 0.02; } U.uRain.value = this.rainLevel;
    this.tBolt -= dt; if (this.tBolt < 0) { this.tBolt = 9 + Math.random() * 22 - this.rainLevel * 5; const near = Math.random(), a = Math.random() * 6.28; BOLT.dir.value.set(Math.sin(a), 0.3, Math.cos(a)).normalize(); BOLT.seed.value = Math.random() * 9; this.seq = near > 0.4 ? [1, 0.15, 0.8, 0.3, 0.55, 0.1] : [0.5, 0.1, 0.35]; this.seq = this.seq.map((v) => v * (0.5 + near * 0.6)); this.onThunder(0.3 + (1 - near) * 2.6, near); BOLT.on.value = near > 0.3 ? 1 : 0; }
    if (this.seq.length) { U.uFlash.value = damp(U.uFlash.value, this.seq[0]!, 45, dt); if (Math.random() < dt * 17) this.seq.shift(); } else { U.uFlash.value *= Math.exp(-6 * dt); BOLT.on.value *= Math.exp(-14 * dt); }
    // emitters close to the camera breathe
    for (const c of chunks) for (const e of c.emitters) {
      const dx = e.x - cam.x, dz = e.z - cam.z, d2 = dx * dx + dz * dz; if (d2 > 40 * 40 || e.y > 16) continue; const rate = (e.kind === "manhole" ? 5.5 : e.kind === "vent" ? 4 : e.seed < 0.5 ? 1.5 : 0) * (d2 > 900 ? 0.6 : 1) * light; let t = (this.acc.get(e) ?? Math.random()) + dt * rate;
      while (t > 1) { t--; const j = () => Math.random() - 0.5; if (e.kind === "manhole") this.add({ x: e.x + j() * 0.4, y: 0.1, z: e.z + j() * 0.4, vx: j() * 0.2, vy: 0.9 + Math.random() * 0.7, vz: j() * 0.2, life: 3.2 + Math.random() * 1.6, s0: 0.5, s1: 3.2, a: 0.34 }); else if (e.kind === "vent") this.add({ x: e.x, y: e.y, z: e.z, vx: e.nx * 1.5 + j() * 0.3, vy: 0.35 + Math.random() * 0.3, vz: e.nz * 1.5 + j() * 0.3, life: 2.8, s0: 0.35, s1: 2.3, a: 0.36, kind: e.seed > 0.7 ? 1 : 0 }); else this.add({ x: e.x, y: e.y, z: e.z, vx: e.nx * 0.8, vy: -0.1, vz: e.nz * 0.8, life: 1.7, s0: 0.25, s1: 1.1, a: 0.16 }); } this.acc.set(e, t);
    }
    if (this.acc.size > 900) this.acc.clear();
    let n = 0; const A = this.a.array as Float32Array, B = this.b.array as Float32Array;
    this.ps = this.ps.filter((p) => (p.age += dt) < p.life);
    for (const p of this.ps) { const smoke = p.kind < 2 || p.kind === 5; if (smoke) { const k = Math.min(1, p.age * 0.5) * dt; p.vx += wind.x * 0.9 * k; p.vz += wind.y * 0.9 * k; const d = Math.exp(-0.7 * dt); p.vx *= d; p.vz *= d; p.vy *= Math.exp(-0.25 * dt); } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.g && p.y < 0.03) { p.y = 0.03; p.vx = p.vz = 0; } }
    // back to front so that dark and light smoke mix properly
    const key = (p: P) => (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2; const list = this.ps.map((p) => [key(p), p] as const).sort((a, b) => b[0] - a[0]);
    for (const [, p] of list) { const t = p.age / p.life, i = n++ * 4, sm = soft(p.kind); A[i] = p.x; A[i + 1] = p.y; A[i + 2] = p.z; A[i + 3] = lerp(p.s0, p.s1, Math.sqrt(t)); B[i] = p.rot + (sm ? t * 0.8 : 0); B[i + 1] = p.a * (sm ? clamp(t * (p.kind === 4 ? 20 : 6), 0, 1) * (1 - t) ** 1.3 : 1 - t * t); B[i + 2] = p.kind; B[i + 3] = p.rot * 3 + (p.kind === 4 ? t * 0.6 : 0); }
    this.g.instanceCount = n; for (const q of [this.a, this.b]) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); } this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
