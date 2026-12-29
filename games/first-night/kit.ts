// Small helpers to put objects together from tinted boxes and cylinders.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { lit } from "./materials";

export type C = [number, number, number];
export function tint(g: THREE.BufferGeometry, c: C, m?: THREE.Matrix4): THREE.BufferGeometry {
  let q = g.index ? g.toNonIndexed() : g; if (m) q = q.applyMatrix4(m); q.deleteAttribute("uv"); const n = q.attributes.position!.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); q.setAttribute("color", new THREE.BufferAttribute(a, 3)); return q;
}
/** Place, turn, stretch. */
export const T = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
export const box = (w: number, h: number, d: number, c: C, m: THREE.Matrix4) => tint(new THREE.BoxGeometry(w, h, d), c, m), cyl = (a: number, b: number, h: number, c: C, m: THREE.Matrix4, n = 14, open = false) => tint(new THREE.CylinderGeometry(a, b, h, n, 1, open), c, m);
export const merge = (g: THREE.BufferGeometry[]) => mergeGeometries(g)!;
let one: THREE.Material | undefined, two: THREE.Material | undefined;
/** The shared material of all such things; both sides for cloth and sheet metal. */
export const paint = (both = false): THREE.Material => (both ? (two ??= lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))) : (one ??= lit(new THREE.MeshLambertMaterial({ vertexColors: true }))));
export function solid(g: THREE.BufferGeometry[], to: THREE.Object3D, both = false): THREE.Mesh { const o = new THREE.Mesh(merge(g), paint(both)); o.frustumCulled = false; to.add(o); return o; }
/** Glowing streaks of bullets, all in one draw. */
export class Tracers {
  private list: { p: THREE.Vector3; d: THREE.Vector3; at: number; end: number }[] = []; private mesh: THREE.InstancedMesh; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private s = new THREE.Vector3(); private c = new THREE.Vector3();
  constructor(scene: THREE.Scene, private speed: number, private len: number) { this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.03, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.8, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 32); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false; scene.add(this.mesh); }
  add(from: THREE.Vector3, dir: THREE.Vector3, end: number) { if (this.list.length < 32) this.list.push({ p: from.clone(), d: dir.clone(), at: 1, end }); }
  clear() { this.list.length = 0; this.mesh.visible = false; }
  update(dt: number) {
    if (!this.list.length && !this.mesh.visible) return; for (const q of this.list) q.at += dt * this.speed; this.list = this.list.filter((q) => q.at < q.end); this.mesh.count = this.list.length; this.mesh.visible = this.list.length > 0;
    this.list.forEach((q, i) => { this.q.setFromUnitVectors(Z, q.d); this.mesh.setMatrixAt(i, this.m.compose(this.c.copy(q.p).addScaledVector(q.d, q.at), this.q, this.s.set(1, 1, Math.min(this.len, q.end - q.at + 1)))); }); this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const Z = new THREE.Vector3(0, 0, 1);
