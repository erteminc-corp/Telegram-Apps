import * as THREE from "three";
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

export interface Models { people: Record<string, THREE.BufferGeometry>; car: Record<"body" | "wheel" | "steer", THREE.BufferGeometry> }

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
  const car = {} as Models["car"];
  for (const [name, m] of Object.entries(carMeta.parts)) {
    const g = new THREE.BufferGeometry();
    const q = new Int16Array(cb, m.pos, m.nv * 3), n = new Int8Array(cb, m.nor, m.nv * 4), p = new Float32Array(m.nv * 3), c = new Float32Array(m.nv * 3), nn = new Int8Array(m.nv * 4);
    for (let i = 0; i < p.length; i++) p[i] = q[i]! / 12000;
    for (let i = 0; i < m.nv; i++) { const a = 0.25 + 0.75 * (n[i * 4 + 3]! / 127); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = a; for (let k = 0; k < 3; k++) nn[i * 4 + k] = n[i * 4 + k]!; }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nn, 4, true)); g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(cb, m.idx, m.ni), 1));
    for (const [mat, s, l] of m.groups as number[][]) g.addGroup(s!, l!, mat!);
    car[name as "body"] = g;
  }
  return { people, car };
}
