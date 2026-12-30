// Everything soft: rain, glows, smoke, tracers, light on the ground, shadows from lamps.
import * as THREE from "three";
import type { Kit } from "./assets";
import { MAP } from "./world";
import { U } from "./shade";

const QUAD = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
export const GLOW = 0, STREAK = 1, SMOKE = 2, RING = 3, FIRE = 4, DROP = 5;

/** Billboards in one draw. Colour is added, the last number says how much they cover what is behind. */
export class Sprites {
  mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private g = QUAD(); private n = 0;
  constructor(private max: number) {
    const at = (k: string) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); q.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(k, q); return q; };
    this.a = at("iA"); this.b = at("iB"); this.c = at("iC");
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: U.time }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 iA, iB, iC; varying vec2 vU; varying vec4 vC; flat varying float vT; flat varying float vG;
        void main() { vU = position.xy; vC = iC; vT = floor(iA.w); vG = fract(iA.w); vec4 p;
          if (vT == 1.) { vec4 a = viewMatrix * vec4(iA.xyz, 1.), b = viewMatrix * vec4(iB.xyz, 1.); vec3 d = b.xyz - a.xyz; vec3 s = normalize(cross(d, vec3(0., 0., 1.))); p = vec4(mix(a.xyz, b.xyz, position.x * .5 + .5) + s * position.y * iB.w, 1.); }
          else { p = viewMatrix * vec4(iA.xyz, 1.); float c = cos(iB.z), s = sin(iB.z); p.xy += mat2(c, s, -s, c) * (position.xy * iB.xy); }
          gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC; flat varying float vT, vG; uniform float uTime;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() { float d = length(vU), k; vec3 c = vC.rgb;
          if (vT == 0.) { k = max(0., 1. - d); k = k * k * (.35 + .65 * k); }
          else if (vT == 1.) { k = (1. - abs(vU.y)); k *= k * smoothstep(-1., .7, vU.x); c = mix(c, vec3(max(c.r, max(c.g, c.b))), pow(1. - abs(vU.y), 6.) * .6); }
          else if (vT == 2.) { k = smoothstep(1., .1, d + (n(vU * 2.2 + vG * 40.) - .5) * .9 + (n(vU * 5. + vG * 70.) - .5) * .35); }
          else if (vT == 3.) { k = smoothstep(.72, .92, d) * smoothstep(1., .94, d); }
          else if (vT == 4.) { float q = n(vU * 2.6 + vec2(vG * 50., -uTime * 1.5)) * .6 + n(vU * 6. + vG * 90.) * .4; k = smoothstep(1., .25, d + (q - .5) * 1.1); c = mix(c * vec3(1., .35, .12), c, k * k); }
          else { k = smoothstep(1., 0., d) * .8; }
          gl_FragColor = vec4(c * k, vC.a * k);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
  clear(): void { this.n = 0; }
  add(kind: number, x: number, y: number, z: number, sx: number, sy: number, rot: number, r: number, g: number, b: number, cover = 0, seed = 0): void {
    if (this.n >= this.max) return; const i = this.n++; this.a.setXYZW(i, x, y, z, kind + seed * 0.99); this.b.setXYZW(i, sx, sy, rot, 0); this.c.setXYZW(i, r, g, b, cover);
  }
  line(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, r: number, g: number, b: number): void {
    if (this.n >= this.max) return; const i = this.n++; this.a.setXYZW(i, ax, ay, az, STREAK); this.b.setXYZW(i, bx, by, bz, w); this.c.setXYZW(i, r, g, b, 0);
  }
  flush(): void { this.g.instanceCount = this.n; for (const q of [this.a, this.b, this.c]) { q.clearUpdateRanges(); q.addUpdateRange(0, this.n * 4); q.needsUpdate = true; } }
}

/** Marks lying on the ground. "light" multiplies what is there, "mark" covers it. */
export class Floor {
  mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private g = QUAD(); private n = 0;
  constructor(private max: number, light: boolean) {
    const at = (k: string) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); q.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(k, q); return q; };
    this.a = at("iA"); this.b = at("iB"); this.c = at("iC");
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.CustomBlending, side: THREE.DoubleSide, toneMapped: false,
      blendSrc: light ? THREE.DstColorFactor : THREE.OneFactor, blendDst: light ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 iA, iB, iC; varying vec2 vU; varying vec4 vC; flat varying float vT;
        void main() { vU = position.xy; vC = iC; vT = iB.w; float c = cos(iB.z), s = sin(iB.z); vec2 q = position.xy * iB.xy; vec3 p = vec3(iA.x + c * q.x + s * q.y, iA.y, iA.z - s * q.x + c * q.y); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC; flat varying float vT; float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() { float d = length(vU), k;
          if (vT == 0.) { k = max(0., 1. - d * d); k *= k; }
          else if (vT == 1.) { k = smoothstep(1., .3, d + (n(vU * 4. + vC.r * 9.) - .5) * .8); }
          else if (vT == 2.) { k = smoothstep(.80, .92, d) * smoothstep(1., .95, d); }
          else if (vT == 3.) { float t = vU.y * .5 + .5, w = abs(vU.x) / mix(.45, 1., t); k = smoothstep(1., .35, w) * (1. - t) * smoothstep(0., .06, t); }
          else { k = smoothstep(.62, .72, d) * smoothstep(1., .9, d) * .7 + smoothstep(.62, 0., d) * .35; }
          gl_FragColor = vT == 1. || vT == 3. ? vec4(0., 0., 0., vC.a * k) : vec4(vC.rgb * k, vC.a * k); }`,
    });
    this.mesh = new THREE.Mesh(this.g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = light ? 3 : 2;
  }
  clear(): void { this.n = 0; }
  /** kind: 0 soft spot, 1 scorch, 2 thin ring, 3 long shadow, 4 disc under loot */
  add(kind: number, x: number, z: number, sx: number, sz: number, rot: number, r: number, g: number, b: number, a = 0, y = 0.02): void {
    if (this.n >= this.max) return; const i = this.n++; this.a.setXYZW(i, x, y, z, 0); this.b.setXYZW(i, sx, sz, rot, kind); this.c.setXYZW(i, r, g, b, a);
  }
  flush(): void { this.g.instanceCount = this.n; for (const q of [this.a, this.b, this.c]) { q.clearUpdateRanges(); q.addUpdateRange(0, this.n * 4); q.needsUpdate = true; } }
}

const DRY = `bool dry(vec2 p) { float s = p.x < 0. ? 1. : -1.; p *= s; return p.x > -22.1 && p.x < -13. && p.y > -16.1 && p.y < -7.4; }`;
/** Falling drops, brighter near lamps, and the little crowns where they land. */
export function rain(kit: Kit, drops: number, splashes: number): { group: THREE.Group; uCam: THREE.IUniform<THREE.Vector3> } {
  const group = new THREE.Group(), uCam = { value: new THREE.Vector3() }, [bx, bz] = MAP.bounds;
  const make = (n: number, vs: string, fs: string) => {
    const g = QUAD(), r = new Float32Array(n * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); g.setAttribute("iR", new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uCam, tLight: { value: kit.light } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: `attribute vec4 iR; uniform float uTime; uniform vec3 uCam; uniform sampler2D tLight; varying vec2 vU; varying vec3 vC; varying float vK; ${DRY}
        vec3 lt(vec2 p) { vec3 c = textureLod(tLight, vec2((p.x + ${bx}.) / ${bx * 2}., 1. - (p.y + ${bz}.) / ${bz * 2}.), 2.).rgb; return c * c * 4.; }
        void main() { vU = position.xy; ${vs} }`,
      fragmentShader: `varying vec2 vU; varying vec3 vC; varying float vK; void main() { ${fs} }`,
    })); m.frustumCulled = false; m.renderOrder = 12; group.add(m); return m;
  };
  if (drops) make(drops, `
    vec3 vol = vec3(26., 11., 26.), vel = vec3(-1.6, -17. - iR.w * 5., .9); vec3 p = iR.xyz * vol + vel * uTime; p.xz = mod(p.xz - uCam.xz + vol.xz * .5, vol.xz) + uCam.xz - vol.xz * .5; p.y = mod(p.y, vol.y);
    if (dry(p.xz) && p.y < 4.) p.y = -50.;
    vec4 a = viewMatrix * vec4(p, 1.), b = viewMatrix * vec4(p + vel * .03, 1.); vec2 d = normalize(b.xy - a.xy); vec4 q = mix(a, b, vU.y * .5 + .5); q.xy += vec2(-d.y, d.x) * vU.x * .0075;
    vC = lt(p.xz) * .34 + vec3(.022, .028, .04); vC = min(vC, vec3(.4)); gl_Position = projectionMatrix * q;`, "gl_FragColor = vec4(vC * (1. - abs(vU.x)) * (1. - vU.y * vU.y), 0.);");
  if (splashes) make(splashes, `
    float sp = 2.6 + iR.z, t = uTime * sp + iR.w * 9., k = fract(t); vec2 h = fract(iR.xy + floor(t) * vec2(.7548, .5698)); vec2 p = (h - .5) * vec2(20., 24.) + uCam.xz; vK = k;
    float s = dry(p) ? 0. : .035 + .07 * k; vec4 q = viewMatrix * vec4(p.x, .015 + k * (1. - k) * .22, p.y, 1.); q.xy += position.xy * vec2(s, s * .75); vC = min(lt(p) * .75 + vec3(.02, .026, .036), vec3(.5)); gl_Position = projectionMatrix * q;`,
    "float d = length(vU * vec2(1., 1.2) - vec2(0., -.2)); float r = smoothstep(.55, .8, d) * smoothstep(1., .85, d); gl_FragColor = vec4(vC * (r + smoothstep(.3, 0., d) * .7) * (1. - vK), 0.);");
  return { group, uCam };
}

/** Cones of lit rain under the lamps. */
export function cones(): THREE.Mesh {
  const pos: number[] = [], data: number[] = [], col: number[] = [], idx: number[] = [];
  for (const l of MAP.lamps) {
    if (l.head !== undefined) continue; const r = l.cone ? 3.1 : 2.4, h = l.y, n = 20, b = pos.length / 3, k = l.cone ? 0.3 : 0.13;
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(l.x + c * 0.14, h, l.z + s * 0.14, l.x + c * r, 0.3, l.z + s * r); data.push(c, s, 0, c, s, 1); for (let q = 0; q < 2; q++) col.push(l.col[0] * k, l.col[1] * k, l.col[2] * k); if (i < n) idx.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 2, b + i * 2 + 2, b + i * 2 + 1, b + i * 2 + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aD", new THREE.Float32BufferAttribute(data, 3)); g.setAttribute("aC", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.FrontSide, toneMapped: false,
    vertexShader: "attribute vec3 aD, aC; varying vec3 vC; varying float vK, vE; void main() { vC = aC; vK = aD.z; vec3 v = normalize(cameraPosition - position); vec3 n = normalize(vec3(aD.x, .55, aD.y)); vE = abs(dot(n, v)); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }",
    fragmentShader: "varying vec3 vC; varying float vK, vE; void main() { float k = pow(1. - vK, 1.7) * smoothstep(.05, .75, vE); gl_FragColor = vec4(vC * k, 0.); }",
  }));
  m.renderOrder = 9; m.frustumCulled = false; return m;
}
