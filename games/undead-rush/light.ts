// Paints the light of every lamp, sign and fire into one picture of the city, with the houses casting shadows.
import * as THREE from "three";
import { HALF, boxes } from "./map";
import { U } from "./mats";
import type { Emit } from "./city";

const N = 1024,
  K = N / (HALF * 2);
export class Lights {
  private sum = new Float32Array(N * N * 3);
  private em = new Float32Array(N * N * 3);
  private solid = new Uint8Array(N * N);
  private a: THREE.DataTexture;
  private b: THREE.DataTexture;
  private da = new Uint8Array(N * N * 4);
  private db = new Uint8Array(N * N * 4);
  private out = new Set<number>();
  private dirty = false;
  constructor(private list: Emit[]) {
    for (const q of boxes) {
      if (q.h < 3) continue;
      const ex = Math.abs(q.c) * q.hw + Math.abs(q.s) * q.hd,
        ez = Math.abs(q.s) * q.hw + Math.abs(q.c) * q.hd;
      for (let j = this.px(q.z - ez); j <= this.px(q.z + ez); j++)
        for (let i = this.px(q.x - ex); i <= this.px(q.x + ex); i++) {
          const dx = (i + 0.5) / K - HALF - q.x,
            dz = (j + 0.5) / K - HALF - q.z;
          if (Math.abs(dx * q.c - dz * q.s) < q.hw && Math.abs(dx * q.s + dz * q.c) < q.hd) this.solid[j * N + i] = 1;
        }
    }
    for (const e of list) this.splat(e, 1);
    // open sky: darker next to tall walls
    const bl = new Float32Array(N * N),
      t = new Float32Array(N * N);
    for (let i = 0; i < bl.length; i++) bl[i] = this.solid[i]!;
    for (const [s, d, st] of [
      [bl, t, 1],
      [t, bl, N],
    ] as const)
      for (let j = 0; j < N; j++) {
        let w = 0;
        const o = st === 1 ? j * N : j,
          W = 9;
        for (let i = -W; i < N; i++) {
          if (i + W < N) w += s[o + (i + W) * st]!;
          if (i - W - 1 >= 0) w -= s[o + (i - W - 1) * st]!;
          if (i >= 0) d[o + i * st] = w / (2 * W + 1);
        }
      }
    for (let i = 0; i < bl.length; i++) this.da[i * 4 + 3] = 255 * (1 - Math.min(0.85, bl[i]! * 1.5));
    for (let i = 0; i < N * N; i++) this.pack(i);
    const tex = (d: Uint8Array, mip: boolean) => {
      const q = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, N, N, THREE.RGBAFormat);
      q.magFilter = THREE.LinearFilter;
      q.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      q.generateMipmaps = mip;
      q.needsUpdate = true;
      return q;
    };
    U.uLight.value = this.a = tex(this.da, false);
    U.uEmit.value = this.b = tex(this.db, true);
  }
  private px = (v: number) => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) * K)));
  private pack(i: number) {
    for (let c = 0; c < 3; c++) {
      this.da[i * 4 + c] = Math.min(255, 255 * Math.sqrt(Math.max(0, this.sum[i * 3 + c]!) / 3.2));
      this.db[i * 4 + c] = Math.min(255, 255 * Math.sqrt(Math.max(0, this.em[i * 3 + c]!) / 3));
    }
    this.db[i * 4 + 3] = 255;
  }
  private splat(e: Emit, k: number) {
    const w = e.w ?? 0,
      X = (e.x + HALF) * K,
      Z = (e.z + HALF) * K,
      R = (e.r + w) * K,
      dx = e.dx ?? 1,
      dz = e.dz ?? 0;
    for (let j = Math.max(0, Math.floor(Z - R)); j <= Math.min(N - 1, Z + R); j++)
      for (let i = Math.max(0, Math.floor(X - R)); i <= Math.min(N - 1, X + R); i++) {
        let u = i + 0.5 - X,
          v = j + 0.5 - Z;
        const l = Math.max(-w * K, Math.min(w * K, u * dx + v * dz));
        u -= l * dx;
        v -= l * dz;
        const d = Math.hypot(u, v) / K;
        if (d > e.r) continue;
        const q = j * N + i;
        let see = 1;
        if (!this.solid[q]) {
          const n = Math.min(14, Math.ceil(d * K * 0.5));
          for (let s = 1; s < n; s++) {
            const f = s / n;
            if (this.solid[Math.floor(j + 0.5 - v * f) * N + Math.floor(i + 0.5 - u * f)]) {
              see -= 0.34;
              if (see <= 0.06) {
                see = 0.06;
                break;
              }
            }
          }
        } else see = 0.5;
        const t = 1 - d / e.r,
          p = ((t * t * 1.15) / (1 + d * d * 0.045)) * see * k;
        this.sum[q * 3] += e.c[0] * p;
        this.sum[q * 3 + 1] += e.c[1] * p;
        this.sum[q * 3 + 2] += e.c[2] * p;
        const g = Math.exp(-d * d * 0.75) * k;
        if (g > 0.01 || g < -0.01) {
          this.em[q * 3] += e.c[0] * g;
          this.em[q * 3 + 1] += e.c[1] * g;
          this.em[q * 3 + 2] += e.c[2] * g;
        }
      }
  }
  /** A lamp post went down: take its light off the street. */
  off(id: number) {
    const e = this.list[id];
    if (!e || this.out.has(id)) return;
    this.out.add(id);
    this.splat(e, -1);
    const R = e.r + (e.w ?? 0);
    for (let j = this.px(e.z - R); j <= this.px(e.z + R); j++) for (let i = this.px(e.x - R); i <= this.px(e.x + R); i++) this.pack(j * N + i);
    this.dirty = true;
  }
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
