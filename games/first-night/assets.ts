import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import peopleUrl from "./assets/people.bin?url";
import carUrl from "./assets/car.bin?url";
import peopleMeta from "./assets/people.json";
import carMeta from "./assets/car.json";

export async function bin(url: string, name: string): Promise<ArrayBuffer> {
  // A single-file build inlines assets as data: URIs, which a strict CSP will not let us fetch.
  if (url.startsWith("data:")) { const s = atob(url.slice(url.indexOf(",") + 1)), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
}
export { peopleMeta, carMeta };

export interface Models { people: Record<string, THREE.BufferGeometry>; car: Record<"body" | "glass" | "wheel", THREE.BufferGeometry> }

export async function loadModels(): Promise<Models> {
  const [pb, cb] = await Promise.all([bin(peopleUrl, "people.bin"), bin(carUrl, "car.bin")]);
  const people: Models["people"] = {};
  type Rec = { nv: number; ni: number; pos: number; nor: number; info: number; si: number; sw: number; idx: number };
  const body = (m: Rec) => {
    const g = new THREE.BufferGeometry();
    const q = new Int16Array(pb, m.pos, m.nv * 3), p = new Float32Array(m.nv * 3);
    for (let i = 0; i < p.length; i++) p[i] = q[i]! / 16000;
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(pb, m.nor, m.nv * 4), 4, true));
    const inf = new Uint8Array(pb, m.info, m.nv * 2), si = new Uint8Array(pb, m.si, m.nv * 4);
    const f = new Float32Array(m.nv * 2); for (let i = 0; i < m.nv; i++) { f[i * 2] = inf[i * 2]!; f[i * 2 + 1] = inf[i * 2 + 1]! / 255; }
    g.setAttribute("aInfo", new THREE.BufferAttribute(f, 2));
    g.setAttribute("aBone", new THREE.BufferAttribute(new Float32Array(si), 4));
    g.setAttribute("aWeight", new THREE.BufferAttribute(new Uint8Array(pb, m.sw, m.nv * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(pb, m.idx, m.ni), 1));
    return g;
  };
  for (const [name, m] of Object.entries(peopleMeta.chars)) { people[name] = body(m); people[`${name}:far`] = body(m.lod); }
  // the vertices of every material group are split off so that each can carry its material number
  const part = (m: { nv: number; pos: number; nor: number; idx: number; groups: number[][] }, pickG: (mat: string) => boolean) => {
    const q = new Int16Array(cb, m.pos, m.nv * 3), n = new Int8Array(cb, m.nor, m.nv * 4), P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [];
    for (const [mat, s, l] of m.groups as [number, number, number][]) { if (!pickG(carMeta.materials[mat]!)) continue; const x = new Uint32Array(cb, m.idx + s * 4, l), map = new Map<number, number>(); for (const v of x) { let k = map.get(v); if (k === undefined) { k = P.length / 3; map.set(v, k); P.push(q[v * 3]! / 12000, q[v * 3 + 1]! / 12000, q[v * 3 + 2]! / 12000); N.push(n[v * 4]!, n[v * 4 + 1]!, n[v * 4 + 2]!, 0); const a = 64 + 191 * (n[v * 4 + 3]! / 127); C.push(a, a, a, mat); } I.push(k); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(N), 4, true)); g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(C), 4, true)); g.setIndex(P.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(I), 1) : new THREE.BufferAttribute(new Uint16Array(I), 1)); return g;
  };
  const solid = (n: string) => n !== "glass", { body: B, wheel: W, steer: S } = carMeta.parts, st = part(S, solid).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.45).setPosition(carMeta.steer[0]!, carMeta.steer[1]!, carMeta.steer[2]!));
  const car = { body: mergeGeometries([part(B, solid), st])!, glass: part(B, (n) => !solid(n)), wheel: part(W, solid) };
  return { people, car };
}
