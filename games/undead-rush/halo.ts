// A soft ring of light round every street lamp that still works. One draw call for the whole town.
import * as THREE from "three";
import { make } from "./mats";

const mat = make(
  /* glsl */ `precision highp float; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uEye; uniform float uRain,uMist,uGloom,uFar; in vec2 position; in vec4 iA; in vec3 iC; out vec2 vU; out vec3 vC;
void main(){ vec3 to=uEye-iA.xyz; float d=length(to), s=(1.1+.5*uRain+.5*clamp(uMist-1.,0.,1.5)+d*.010)*iA.w; vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vec3 p=iA.xyz+to/max(d,.1)*.35+(r*position.x+u*position.y)*s; vU=position; vC=iC*(.30+.16*uRain+.10*uGloom)*smoothstep(uFar,uFar*.3,d)*smoothstep(1.,6.,d); gl_Position=s>0.?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`,
  /* glsl */ `in vec2 vU; in vec3 vC; void main(){ float r=length(vU), g=max(0.,1.-r); outC=vec4(vC*(g*g*.55+pow(g,7.)*1.6),0.); }`,
  { transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor },
);
export class Halos {
  private a: THREE.InstancedBufferAttribute;
  constructor(scene: THREE.Scene, list: { x: number; y: number; z: number; c: number[] }[]) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => [l.x, l.y, l.z, 1])), 4);
    g.setAttribute("iA", this.a);
    g.setAttribute("iC", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((l) => { const m = Math.max(...l.c); return l.c.map((v) => v / m); })), 3));
    g.boundingSphere = new THREE.Sphere();
    const o = new THREE.Mesh(g, mat);
    o.frustumCulled = false;
    o.renderOrder = 8;
    scene.add(o);
  }
  reset() {
    for (let i = 0; i < this.a.count; i++) this.a.setW(i, 1);
    this.a.needsUpdate = true;
  }
  off(i: number) {
    this.a.setW(i, 0);
    this.a.needsUpdate = true;
  }
}
