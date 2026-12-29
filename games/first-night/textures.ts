import * as THREE from "three";
import { clamp, lerp, rng, smooth } from "./util";

const S = 512;
/** Tileable value noise. */
function tileNoise(seed: number, period: number): (u: number, v: number) => number {
  const r = rng(seed), t = new Float32Array(period * period).map(() => r());
  const at = (x: number, y: number) => t[((y % period) + period) % period * period + ((x % period) + period) % period]!;
  return (u, v) => { const x = u * period, y = v * period, i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b); };
}
function fbm(seed: number, base: number, oct: number) {
  const n = Array.from({ length: oct }, (_, i) => tileNoise(seed + i * 17, base << i));
  return (u: number, v: number) => { let s = 0, a = 0.5, w = 0; for (const f of n) { s += f(u, v) * a; w += a; a *= 0.5; } return s / w; };
}
type Px = { h: number; c: [number, number, number]; r: number };
function build(fn: (u: number, v: number) => Px, strength: number) {
  const H = new Float32Array(S * S), col = new Uint8Array(S * S * 4), nor = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = fn(x / S, y / S), i = y * S + x; H[i] = p.h;
    for (let k = 0; k < 3; k++) col[i * 4 + k] = clamp(p.c[k]!, 0, 1) * 255; col[i * 4 + 3] = 255; nor[i * 4 + 3] = clamp(p.r, 0, 1) * 255;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, dx = (H[y * S + ((x + 1) % S)]! - H[y * S + ((x + S - 1) % S)]!) * strength, dy = (H[((y + 1) % S) * S + x]! - H[((y + S - 1) % S) * S + x]!) * strength, l = 1 / Math.hypot(dx, dy, 1);
    nor[i * 4] = (-dx * l * 0.5 + 0.5) * 255; nor[i * 4 + 1] = (-dy * l * 0.5 + 0.5) * 255; nor[i * 4 + 2] = (l * 0.5 + 0.5) * 255;
  }
  const tex = (d: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  return { map: tex(col, true), normalMap: tex(nor, false) };
}
export type Tex = ReturnType<typeof build>;

export function brick(): Tex {
  const f = fbm(3, 8, 5), g = fbm(9, 64, 3), r = rng(5), cols = 8, rows = 24, tone = Array.from({ length: cols * rows }, () => r());
  return build((u, v) => {
    const y = v * rows, j = Math.floor(y), x = u * cols + (j % 2) * 0.5, i = Math.floor(x) % cols, fx = x - Math.floor(x), fy = y - j;
    const wob = (f(u, v) - 0.5) * 0.06, ex = Math.min(fx, 1 - fx) * 3 + wob, ey = Math.min(fy, 1 - fy) + wob, m = smooth(0.05, 0.13, Math.min(ex, ey)), t = tone[j * cols + i]!, n = f(u, v), k = g(u, v);
    const b = 0.62 + t * 0.34 + (k - 0.5) * 0.3 - (n - 0.5) * 0.35, mo = 0.55 + (k - 0.5) * 0.25;
    return { h: m * (0.8 + t * 0.2) + k * 0.25, c: [lerp(mo, b, m), lerp(mo * 0.98, b * lerp(0.72, 0.86, t), m), lerp(mo * 0.94, b * lerp(0.62, 0.8, t), m)], r: lerp(0.95, 0.75, m) };
  }, 2.6);
}
export function plaster(): Tex {
  const f = fbm(21, 4, 6), g = fbm(33, 64, 3), c = fbm(44, 6, 5);
  return build((u, v) => {
    const n = f(u, v), k = g(u, v), crack = 1 - smooth(0, 0.012, Math.abs(c(u, v) - 0.5)), peel = smooth(0.62, 0.65, n), b = lerp(0.9 + (k - 0.5) * 0.12 - (n - 0.4) * 0.35, 0.52 + k * 0.2, peel) - crack * 0.25 * smooth(0.4, 0.6, n);
    return { h: (1 - peel) * 0.8 + k * 0.25 - crack * 0.4, c: [b, b * 0.985, b * lerp(0.96, 0.9, peel)], r: 0.85 };
  }, 2.2);
}
export function concrete(): Tex {
  const f = fbm(61, 4, 6), g = fbm(63, 96, 2);
  return build((u, v) => {
    const n = f(u, v), k = g(u, v), px = Math.min((u * 2) % 1, 1 - ((u * 2) % 1)), py = Math.min((v * 2) % 1, 1 - ((v * 2) % 1)), j = smooth(0.004, 0.014, Math.min(px, py)), pit = smooth(0.78, 0.84, k), b = (0.78 + (n - 0.5) * 0.45 + (k - 0.5) * 0.1) * lerp(0.6, 1, j) - pit * 0.2;
    return { h: j * 0.7 - pit * 0.3 + k * 0.12, c: [b, b, b * 0.98], r: 0.82 };
  }, 2.4);
}
export function asphalt(): Tex {
  const f = fbm(81, 6, 5), g = fbm(83, 128, 2), c = fbm(88, 5, 6);
  return build((u, v) => {
    const n = f(u, v), k = g(u, v), crack = (1 - smooth(0, 0.008, Math.abs(c(u, v) - 0.52))) * smooth(0.45, 0.6, n), b = 0.42 + (k - 0.5) * 0.4 + (n - 0.5) * 0.22 - crack * 0.3;
    return { h: k * 0.7 - crack * 0.9, c: [b, b * 1.0, b * 1.03], r: n };
  }, 2.6);
}
export function paving(): Tex {
  const f = fbm(101, 6, 5), g = fbm(103, 96, 2), r = rng(8), N = 6, tone = Array.from({ length: N * N }, () => r());
  return build((u, v) => {
    const x = u * N, y = v * N, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, e = Math.min(fx, 1 - fx, fy, 1 - fy), m = smooth(0.012, 0.045, e + (f(u, v) - 0.5) * 0.02), t = tone[j * N + i]!, k = g(u, v), b = (0.55 + t * 0.16 + (k - 0.5) * 0.22 + (f(u, v) - 0.5) * 0.3) * lerp(0.45, 1, m);
    return { h: m * (0.7 + t * 0.25) + k * 0.2, c: [b, b * 0.99, b * 0.96], r: 0.8 };
  }, 2.4);
}
/** RGBA noise shared by shaders: four independent tileable fbm channels. */
export function noise(): THREE.DataTexture {
  const n = 256, f = [fbm(201, 4, 6), fbm(202, 4, 6), fbm(203, 8, 5), fbm(204, 32, 3)], d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = 0; k < 4; k++) d[(y * n + x) * 4 + k] = clamp((f[k]!(x / n, y / n) - 0.5) * 1.7 + 0.5, 0, 1) * 255;
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export const SIGNS = ["АПТЕКА", "ПРОДУКТИ", "КАВА", "БАР", "ГОТЕЛЬ", "РЕМОНТ ВЗУТТЯ", "ХІМЧИСТКА", "КНИГИ", "ПІЦА 24", "ЛОМБАРД", "КВІТИ", "ПЕРУКАРНЯ", "ПЕКАРНЯ", "ТЮТЮН", "КІНО", "СТОМАТОЛОГ"];
/** 2 x 8 atlas of glowing shop signs; colour in RGB. */
export function signs(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 1024; const g = c.getContext("2d")!;
  const pal = [["#0c2a18", "#54ffa0"], ["#3a0d08", "#ffd9a0"], ["#1c120a", "#ffb35c"], ["#160414", "#ff4f9a"], ["#0a1030", "#7db8ff"], ["#2a2412", "#ffe9b0"], ["#08202a", "#8af0ff"], ["#20140a", "#ffcf8a"]] as const;
  SIGNS.forEach((s, i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 128, [bg, fg] = pal[i % pal.length]!;
    g.save(); g.beginPath(); g.rect(x, y, 512, 128); g.clip(); g.fillStyle = bg; g.fillRect(x, y, 512, 128); g.strokeStyle = fg; g.globalAlpha = 0.55; g.lineWidth = 5; g.strokeRect(x + 12, y + 12, 488, 104); g.globalAlpha = 1;
    g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "600 74px Oswald, 'Arial Narrow', sans-serif"; g.shadowColor = fg; g.shadowBlur = 14; g.fillText(s, x + 256, y + 70, 440); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Headlight beam cookie: two overlapping low beams with a soft cut-off. */
export function beam(): THREE.CanvasTexture {
  const n = 256, c = document.createElement("canvas"); c.width = c.height = n; const g = c.getContext("2d")!, im = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n) * 2 - 1, v = 1 - (y / n) * 2; let s = 0;
    for (const o of [-0.13, 0.13]) { const dx = (u - o) / 0.62, dy = (v + 0.1) / 0.34; s += Math.exp(-(dx * dx + dy * dy) * 1.6) * 0.62 + Math.exp(-((u - o) ** 2 + (v + 0.05) ** 2) * 26) * 0.55; }
    s *= lerp(0.16, 1, 1 - smooth(-0.02, 0.2, v)) * (0.9 + 0.1 * Math.sin(u * 40)) * (1 - smooth(0.82, 1, Math.hypot(u, v)));
    const k = clamp(s, 0, 1) * 255, i = (y * n + x) * 4; im.data[i] = k; im.data[i + 1] = k * 0.96; im.data[i + 2] = k * 0.86; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
