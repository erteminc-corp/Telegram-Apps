// Turns the detailed cars of the PC version (pc/detour/game/models) into light ones for phones.
// node tools/pack_cars.mjs <PC models dir> <folder with node_modules/meshoptimizer> <out dir>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const [src, mods, out] = process.argv.slice(2);
const { MeshoptSimplifier: S } = await import(pathToFileURL(join(mods, "node_modules/meshoptimizer/meshopt_simplifier.js")).href);
await S.ready;
// share of triangles to keep and the error allowed, in metres
const KEEP = { body: [0.42, 0.006], wheel: [0.4, 0.004], steer: [0.22, 0.002], cabin: [0.4, 0.004], needle: [1, 0], wiper: [0.6, 0.002], hand: [0.35, 0.0015] };
for (const name of ["car", "saloon", "apc"]) {
  const meta = JSON.parse(readFileSync(join(src, `${name}.json`))), b = readFileSync(join(src, `${name}.bin`)), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), unit = meta.unit ?? 12000, chunks = []; let at = 0, a0 = 0, a1 = 0;
  const put = (a) => { const o = at; chunks.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); at += a.byteLength; const pad = (4 - (at % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); at += pad; } return o; };
  const parts = {};
  for (const [k, m] of Object.entries(meta.parts)) {
    const q = new Int16Array(buf, m.pos, m.nv * 3), n = new Int8Array(buf, m.nor, m.nv * 4), pos = Float32Array.from(q, (v) => v / unit), attr = new Float32Array(m.nv * 4), groups = [], idx = []; for (let i = 0; i < m.nv * 4; i++) attr[i] = n[i] / 127;
    const [keep, err] = KEEP[k] ?? [0.5, 0.004], scale = S.getScale(pos, 3);
    for (const [mat, s, l] of m.groups) { const x = new Uint32Array(buf, m.idx + s * 4, l); a0 += l; const [r] = keep < 1 && l > 900 ? S.simplifyWithAttributes(x, pos, 3, attr, 4, [0.35, 0.35, 0.35, 0.15], null, Math.max(300, Math.floor((l * keep) / 3) * 3), err / scale, []) : [x]; groups.push([mat, idx.length, r.length]); a1 += r.length; for (const v of r) idx.push(v); }
    const map = new Map(), P = [], N = [], I = new Uint16Array(idx.length); idx.forEach((v, i) => { let w = map.get(v); if (w === undefined) { w = map.size; map.set(v, w); P.push(q[v * 3], q[v * 3 + 1], q[v * 3 + 2]); N.push(n[v * 4], n[v * 4 + 1], n[v * 4 + 2], n[v * 4 + 3]); } I[i] = w; });
    if (map.size > 65535) throw new Error(`${name}/${k}: too many vertices`); parts[k] = { nv: map.size, ni: idx.length, pos: put(Int16Array.from(P)), nor: put(Int8Array.from(N)), idx: put(I), groups };
  }
  writeFileSync(join(out, `${name}.bin`), Buffer.concat(chunks)); writeFileSync(join(out, `${name}.json`), JSON.stringify({ ...meta, unit, parts })); console.log(name, at, "bytes", Math.round(a0 / 3), "->", Math.round(a1 / 3), "triangles", Object.entries(parts).map(([k, p]) => `${k} ${p.ni / 3}`).join(", "));
}
