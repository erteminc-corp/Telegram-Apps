import * as THREE from "three";
import peopleUrl from "./assets/people.bin?url";
import carUrl from "./assets/car.bin?url";
import saloonUrl from "./assets/saloon.bin?url";
import apcUrl from "./assets/apc.bin?url";
import peopleMeta from "./assets/people.json";
import jeepMeta from "./assets/car.json";
import saloonMeta from "./assets/saloon.json";
import apcMeta from "./assets/apc.json";

export async function bin(url: string, name: string): Promise<ArrayBuffer> {
  // A single-file build inlines assets as data: URIs, which a strict CSP will not let us fetch.
  if (url.startsWith("data:")) { const s = atob(url.slice(url.indexOf(",") + 1)), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
}
export { peopleMeta };

type Three = [number, number, number];
interface PartMeta { nv: number; ni: number; pos: number; nor: number; idx: number; groups: number[][] }
/** Measures of a car: where the wheels, the eyes, the dials and the lamps are. */
export interface CarMeta { materials: string[]; unit: number; parts: Record<string, PartMeta>; axles: number[]; wheelRadius: number; track: number; steer: Three; tilt: number; rim: number; dials: { at: Three; tilt: number; r: number; a0: number; a1: number; kind: string; top: number }[]; eye: Three; wipers: [number, number, number, number][]; lean: number; alone?: number; lamps: Three; tail: Three; roof: Three; bumper: [number, number]; half: [number, number]; pipe: Three; steers: number }
export type CarParts = Record<"body" | "glass" | "wheel" | "cabin" | "steer" | "needle" | "wiper" | "hand", THREE.BufferGeometry> & { pane?: THREE.BufferGeometry; meta: CarMeta };
export interface Models { people: Record<string, THREE.BufferGeometry>; car: CarParts }
export type CarFile = "car" | "saloon" | "apc";

const JEEP = { lamps: [0.62, 0.92, 2.32], tail: [0.75, 0.9, 2.7], roof: [0, 1.97, -1.62], bumper: [0.62, 2.44], half: [0.98, 2.3], pipe: [-0.62, 0.36, 2.45], steers: 1 };
const METAS = { car: { ...JEEP, ...jeepMeta }, saloon: saloonMeta, apc: apcMeta } as unknown as Record<CarFile, CarMeta>, URLS: Record<CarFile, string> = { car: carUrl, saloon: saloonUrl, apc: apcUrl }, got = new Map<CarFile, Promise<CarParts>>();
/** Loads a car once; the ones nobody drives are never downloaded. */
export function loadCar(f: CarFile): Promise<CarParts> { let p = got.get(f); if (!p) { p = unpack(f); got.set(f, p); p.catch(() => got.delete(f)); } return p; }
async function unpack(f: CarFile): Promise<CarParts> {
  const b = await bin(URLS[f], `${f}.bin`), meta = METAS[f], solid = (n: string) => n !== "glass", clear = (n: string) => n === "glass";
  // the vertex colour carries the shade in its colour and the number of the material in its alpha, so a car is one draw call
  const part = (m: PartMeta, want: (n: string) => boolean) => {
    const q = new Int16Array(b, m.pos, m.nv * 3), n = new Int8Array(b, m.nor, m.nv * 4), I = new Uint16Array(b, m.idx, m.ni), P: number[] = [], N: number[] = [], C: number[] = [], X: number[] = [];
    for (const [mat, s, l] of m.groups as Three[]) { if (!want(meta.materials[mat]!)) continue; const map = new Map<number, number>(); for (let i = s; i < s + l; i++) { const v = I[i]!; let k = map.get(v); if (k === undefined) { k = P.length / 3; map.set(v, k); P.push(q[v * 3]! / meta.unit, q[v * 3 + 1]! / meta.unit, q[v * 3 + 2]! / meta.unit); N.push(n[v * 4]!, n[v * 4 + 1]!, n[v * 4 + 2]!, 0); const sh = n[v * 4 + 3]! / 127, a = meta.materials[mat] === "paint" ? 150 + 105 * sh : 64 + 191 * sh; // big painted panels have few corners, so strong shade would streak across them
      C.push(a, a, a, mat); } X.push(k); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(N), 4, true)); g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(C), 4, true)); g.setIndex(P.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(X), 1) : new THREE.BufferAttribute(new Uint16Array(X), 1)); return g;
  };
  const p = meta.parts, o = { meta, body: part(p.body!, solid), glass: part(p.body!, clear), wheel: part(p.wheel!, solid), cabin: part(p.cabin!, solid), steer: part(p.steer!, solid), needle: part(p.needle!, solid), wiper: part(p.wiper!, solid), hand: part(p.hand!, solid) } as CarParts;
  if (meta.alone) o.pane = part(p.cabin!, clear); return o;
}

export async function loadModels(file: CarFile): Promise<Models> {
  const [pb, car] = await Promise.all([bin(peopleUrl, "people.bin"), loadCar(file)]);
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
  return { people, car };
}
