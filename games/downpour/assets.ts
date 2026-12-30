// Loads the packed models and the pictures.
import * as THREE from "three";
import yardUrl from "./assets/yard.pack?url";
import kitUrl from "./assets/kit.pack?url";
import signsUrl from "./assets/signs.webp";
import lightUrl from "./assets/light.webp";
import groundUrl from "./assets/ground.webp";
import asphaltUrl from "./assets/asphalt.webp";
import grimeUrl from "./assets/grime.webp";
import { MAP } from "./world";

interface Head { v: number; i: number; wide: boolean; lo: number[]; sc: number; parts?: Record<string, [number, number]> }
export interface Kit { yard: THREE.BufferGeometry[]; part: Record<string, THREE.BufferGeometry>; signs: THREE.Texture; light: THREE.Texture; ground: THREE.Texture; asphalt: THREE.Texture; grime: THREE.Texture; lightAt(x: number, z: number, out: THREE.Color): THREE.Color }

async function unpack(url: string): Promise<{ g: THREE.BufferGeometry; h: Head }> {
  const res = await fetch(url); if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
  let buf = await res.arrayBuffer();
  // some hosts unzip on the way, so look at the first bytes
  const b2 = new Uint8Array(buf, 0, 2);
  if (b2[0] === 0x1f && b2[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Head;
  let o = 4 + n; const g = new THREE.BufferGeometry(), V = h.v;
  const q = new Uint16Array(buf.slice(o, o += V * 6)), p = new Float32Array(V * 3); for (let i = 0; i < V * 3; i++) p[i] = q[i] * h.sc + h.lo[i % 3];
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(new Uint16Array(buf.slice(o, o += V * 4)), 2, true));
  const four = (from: number, C: Int8ArrayConstructor | Uint8ArrayConstructor) => { const s = new C(buf, from, V * 3), d = new C(V * 4); for (let i = 0; i < V; i++) { d[i * 4] = s[i * 3]; d[i * 4 + 1] = s[i * 3 + 1]; d[i * 4 + 2] = s[i * 3 + 2]; } return d; };
  g.setAttribute("normal", new THREE.BufferAttribute(four(o, Int8Array), 4, true)); o += V * 3;
  g.setAttribute("aCol", new THREE.BufferAttribute(new Uint8Array(buf.slice(o, o += V * 4)), 4, true));
  g.setAttribute("aMat", new THREE.BufferAttribute(new Uint8Array(buf.slice(o, o += V * 4)), 4, true));
  g.setAttribute("aLight", new THREE.BufferAttribute(four(o, Uint8Array), 4, true)); o += V * 3;
  g.setIndex(new THREE.BufferAttribute(h.wide ? new Uint32Array(buf.slice(o, o + h.i * 4)) : new Uint16Array(buf.slice(o, o + h.i * 2)), 1));
  return { g, h };
}

function texture(img: HTMLImageElement, repeat: boolean, srgb = false): THREE.Texture {
  const t = new THREE.Texture(img); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const image = async (u: string) => { const i = new Image(); i.src = u; await i.decode(); return i; };

export async function loadKit(step: (k: number) => void): Promise<Kit> {
  let n = 0; const tick = <T>(p: Promise<T>) => p.then((v) => { step(++n / 7); return v; });
  const [yard, kit, signs, light, ground, asphalt, grime] = await Promise.all([tick(unpack(yardUrl)), tick(unpack(kitUrl)), tick(image(signsUrl)), tick(image(lightUrl)), tick(image(groundUrl)), tick(image(asphaltUrl)), tick(image(grimeUrl))]);
  const part: Kit["part"] = {};
  const idx = kit.g.getIndex()!.array;
  for (const [name, [a, c]] of Object.entries(kit.h.parts!)) {
    // each part gets its own small vertex buffers
    let lo = Infinity, hi = 0; for (let i = a; i < a + c; i++) { lo = Math.min(lo, idx[i]); hi = Math.max(hi, idx[i]); }
    const g = new THREE.BufferGeometry(); for (const [k, at] of Object.entries(kit.g.attributes) as [string, THREE.BufferAttribute][]) g.setAttribute(k, new THREE.BufferAttribute(at.array.slice(lo * at.itemSize, (hi + 1) * at.itemSize), at.itemSize, at.normalized));
    g.setIndex(Array.from(idx.slice(a, a + c), (v) => v - lo)); part[name] = g;
  }
  const cv = document.createElement("canvas"), W = 140, H = 110; cv.width = W; cv.height = H; const cx = cv.getContext("2d", { willReadFrequently: true })!; cx.drawImage(light, 0, 0, W, H); const px = cx.getImageData(0, 0, W, H).data, [bx, bz] = MAP.bounds;
  const lightAt = (x: number, z: number, out: THREE.Color) => {
    const u = Math.max(0, Math.min(W - 1.001, (x + bx) / (2 * bx) * W - 0.5)), v = Math.max(0, Math.min(H - 1.001, (z + bz) / (2 * bz) * H - 0.5)), i = Math.floor(u), k = Math.floor(v), a = u - i, b = v - k, i1 = Math.min(W - 1, i + 1), k1 = Math.min(H - 1, k + 1);
    const q = (c: number) => { const s = (px[(k * W + i) * 4 + c] * (1 - a) + px[(k * W + i1) * 4 + c] * a) * (1 - b) + (px[(k1 * W + i) * 4 + c] * (1 - a) + px[(k1 * W + i1) * 4 + c] * a) * b; return (s / 255) ** 2 * 4; };
    return out.setRGB(q(0), q(1), q(2));
  };
  return { yard: chunks(yard.g), part, signs: texture(signs, false, true), light: texture(light, false), ground: texture(ground, false), asphalt: texture(asphalt, true), grime: texture(grime, true), lightAt };
}

/** Cuts the yard into squares, so that the phone skips the ones out of sight. The vertices stay shared. */
function chunks(g: THREE.BufferGeometry): THREE.BufferGeometry[] {
  const ix = g.getIndex()!.array, p = g.getAttribute("position").array, bins = new Map<string, { i: number[]; box: THREE.Box3 }>(), v = new THREE.Vector3();
  for (let k = 0; k < ix.length; k += 3) {
    const a = ix[k] * 3, key = `${Math.floor((p[a] + 28) / 9.4)}:${Math.floor((p[a + 2] + 22) / 8.8)}`; let b = bins.get(key); if (!b) bins.set(key, b = { i: [], box: new THREE.Box3() });
    for (let q = 0; q < 3; q++) { const n = ix[k + q]; b.i.push(n); b.box.expandByPoint(v.fromArray(p, n * 3)); }
  }
  return [...bins.values()].map((b) => { const c = new THREE.BufferGeometry(); for (const [n, at] of Object.entries(g.attributes)) c.setAttribute(n, at); c.setIndex(b.i); c.boundingBox = b.box; c.boundingSphere = b.box.getBoundingSphere(new THREE.Sphere()); return c; });
}

/** White side view of a weapon for the buttons, drawn from its model. */
export function silhouette(g: THREE.BufferGeometry, w = 132, h = 52): string {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d")!, p = g.getAttribute("position"), i = g.getIndex()!; g.computeBoundingBox(); const b = g.boundingBox!;
  const s = Math.min((w - 8) / (b.max.z - b.min.z), (h - 8) / (b.max.y - b.min.y)), ox = w / 2 - (b.max.z + b.min.z) / 2 * s, oy = h / 2 + (b.max.y + b.min.y) / 2 * s;
  x.fillStyle = x.strokeStyle = "#fff"; x.lineWidth = 0.7; x.beginPath();
  for (let k = 0; k < i.count; k += 3) { for (let q = 0; q < 3; q++) { const v = i.getX(k + q); x[q ? "lineTo" : "moveTo"](ox + p.getZ(v) * s, oy - p.getY(v) * s); } x.closePath(); }
  x.fill(); x.stroke(); return c.toDataURL();
}
