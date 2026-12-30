// Everything is synthesised on the phone: no audio files. Each sound is computed
// once into a buffer. The background grows with the garden: every part that wakes
// up adds its own voice. On iPhone the silent switch mutes web audio in Telegram.
let ctx: AudioContext | null = null;
let out: GainNode, dry: GainNode, wet: GainNode, amb: GainNode;
let on = true, live = 0;
const cache = new Map<string, AudioBuffer>();
const beds = new Map<number, GainNode>();
let chimeAt = 0;

const BED = 22050; // loops carry no high notes, so half the rate is enough
const TAU = Math.PI * 2;
const S = (x: number) => Math.sin(TAU * x);
const E = (t: number, d: number) => Math.exp(-t / d);
const noise = () => Math.random() * 2 - 1;
const BASE = 74; // buffers are rendered at D5
const F = 440 * 2 ** ((BASE - 69) / 12);
const rate = (m: number) => 2 ** ((m - BASE) / 12);
const PENTA = [0, 2, 4, 7, 9];
const note = (deg: number) => 62 + PENTA[((deg % 5) + 5) % 5] + 12 * Math.floor(deg / 5);

export function setOn(v: boolean) { on = v; if (ctx) out.gain.setTargetAtTime(v ? 0.85 : 0, ctx.currentTime, 0.08); }
export function hide(h: boolean) { if (ctx) void (h ? ctx.suspend() : ctx.resume()); }

/** Must run inside a touch: iOS keeps audio locked until then. */
export function unlock(awake: boolean[]) {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    build(new AC({ latencyHint: "interactive" }));
    awake.forEach((a, i) => { if (a) setTimeout(() => wake(i, 4), 300 + i * 250); });
  }
  if (ctx!.state !== "running") void ctx!.resume();
}

export function build(c: BaseAudioContext) {
  ctx = c as AudioContext;
  out = ctx.createGain(); out.gain.value = on ? 0.85 : 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 3; comp.release.value = 0.3;
  dry = ctx.createGain(); wet = ctx.createGain(); wet.gain.value = 0.5; amb = ctx.createGain();
  const room = ctx.createConvolver();
  const n = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; y += (noise() - y) * (0.12 + 0.5 * E(t, 0.35)); d[i] = y * E(t, 0.55) * Math.min(1, t / 0.012); } }
  room.buffer = ir;
  const pre = ctx.createGain(); pre.gain.value = 2.3; pre.connect(comp);
  dry.connect(pre); wet.connect(room); room.connect(pre); amb.connect(pre); comp.connect(out); out.connect(ctx.destination);
}

function make(key: string, sec: number, f: (t: number, i: number) => number, loop = false): AudioBuffer {
  let b = cache.get(key);
  if (b) return b;
  const sr = loop ? BED : ctx!.sampleRate, n = Math.floor(sec * sr);
  b = ctx!.createBuffer(1, n, sr);
  const d = b.getChannelData(0);
  let peak = 0.001;
  for (let i = 0; i < n; i++) { const v = f(i / sr, i) * (loop ? 1 : Math.min(1, (n - i) / (0.05 * sr))); d[i] = v; peak = Math.max(peak, Math.abs(v)); }
  for (let i = 0; i < n; i++) d[i] *= 0.9 / peak;
  cache.set(key, b);
  return b;
}

// A water bowl: slightly uneven partials that beat against each other, and a drop falling in.
const bowl = () => make("bowl", 3, (t) => Math.min(1, t / 0.005) * (S(F * t) * E(t, 0.75) + 0.45 * S(F * 1.004 * t) * E(t, 0.9) + 0.22 * S(F * 2.74 * t) * E(t, 0.32) + 0.09 * S(F * 5.3 * t) * E(t, 0.12))
  + 0.35 * E(t, 0.045) * Math.min(1, t / 0.004) * Math.sin(TAU * (520 * t + 5200 * t * t)));
const drop = () => make("drop", 0.22, (t) => E(t, 0.035) * Math.min(1, t / 0.003) * Math.sin(TAU * (430 * t + 4600 * t * t)));
const stone = () => { let l = 0; return make("stone", 0.12, (t) => { l += (noise() - l) * 0.35; return l * E(t, 0.008) * 0.7 + 0.6 * S(1650 * t) * E(t, 0.012) + 0.4 * S(2480 * t) * E(t, 0.008); }); };
const air = () => make("air", 4, (t) => { const e = Math.sin(Math.PI * Math.min(1, t / 4)) ** 2; return e * (S(F * 0.5 * t) + 0.6 * S(F * 0.502 * t) + 0.35 * S(F * t) + 0.2 * S(F * 1.5 * t)); });

function hit(b: () => AudioBuffer, vol: number, r = 1, when = 0, pan = 0, send = 0.8) {
  if (!ctx || !on || live > 28) return;
  const s = ctx.createBufferSource(), g = ctx.createGain(), e = ctx.createGain();
  s.buffer = b(); s.playbackRate.value = r; g.gain.value = vol; e.gain.value = send;
  s.connect(g);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(dry); p.connect(e); } else { g.connect(dry); g.connect(e); }
  e.connect(wet);
  live++;
  s.onended = () => { live--; e.disconnect(); g.disconnect(); };
  s.start(ctx.currentTime + when);
}

// ---------- Beds: seamless loops, one per part of the garden ----------

function bed(i: number): AudioBuffer {
  const old = cache.get("bed" + i);
  if (old) return old;
  const sr = BED;
  if (i === 0) { // brook: many tiny drops wrapped round the loop
    const sec = 7, n = Math.floor(sec * sr), m = new Float32Array(n);
    for (let k = 0; k < 170; k++) {
      const at = Math.floor(Math.random() * n), f = 420 + 1300 * Math.random() ** 2, len = 0.02 + 0.05 * Math.random(), v = 0.2 + 0.8 * Math.random() ** 3, up = 4 + 10 * Math.random();
      for (let j = 0, l = Math.floor(len * 5 * sr); j < l; j++) { const t = j / sr; m[(at + j) % n] += v * E(t, len) * Math.min(1, t / 0.004) * Math.sin(TAU * f * (t + up * t * t)); }
    }
    return make("bed0", sec, (_, j) => m[j], true);
  }
  if (i === 1) return make("bed1", 6, (t) => { // crickets
    const c = (f: number, p: number, w: number) => { const x = (t * p) % 1; return x < w ? S(f * t) * Math.sin((Math.PI * x) / w) * Math.abs(S(16 * t)) : 0; };
    return c(4100, 1, 0.32) * (0.6 + 0.4 * S(t / 6)) + 0.5 * c(4620, 5 / 6, 0.25);
  }, true);
  if (i === 2) { // wind in the leaves: filtered noise, its end folded into its start
    const sec = 9, over = 2, a = new Float32Array(Math.floor((sec + over) * sr)), n = Math.floor(sec * sr), o = Math.floor(over * sr);
    let y = 0, z = 0;
    for (let j = 0; j < a.length; j++) { y += (noise() - y) * 0.09; z += (y - z) * 0.02; a[j] = y - z; }
    return make("bed2", sec, (t, j) => { const m = j < o ? a[j] * Math.sqrt(j / o) + a[n + j] * Math.sqrt(1 - j / o) : a[j]; return m * (0.62 + 0.38 * S((2 * t) / sec - 0.25)); }, true);
  }
  // lanterns: a warm chord; whole cycles in 8 s keep the loop clean
  const tone = [73.375, 110, 146.875, 185, 220.125].map((f) => Math.round(f * 8) / 8);
  return make("bed3", 8, (t) => tone.reduce((v, f, k) => v + (S(f * t) + 0.5 * S((f + 0.25) * t) + 0.2 * S(f * 2 * t)) * (0.5 + 0.5 * S((k % 2 ? 1 : 2) * t / 8 + k * 0.21)) * [0.9, 0.9, 0.7, 0.45, 0.4][k], 0), true);
}
const LEVEL = [0.10, 0.012, 0.11, 0.075];

/** Starts the background voice of a garden part. */
export function wake(i: number, fade = 5) {
  if (!ctx || beds.has(i)) return;
  const g = ctx.createGain(); g.gain.value = 0; beds.set(i, g);
  if (i === 4) { chimeAt = ctx.currentTime + 6; return; } // mushrooms ring now and then, see tick()
  const s = ctx.createBufferSource(); s.buffer = bed(i); s.loop = true;
  s.connect(g); g.connect(amb);
  if (i === 3) { const e = ctx.createGain(); e.gain.value = 0.5; g.connect(e); e.connect(wet); }
  g.gain.setTargetAtTime(LEVEL[i], ctx.currentTime, fade / 3);
  s.start();
  (g as GainNode & { src?: AudioBufferSourceNode }).src = s;
}
export function sleep() {
  if (!ctx) return;
  beds.forEach((g) => { g.gain.setTargetAtTime(0, ctx!.currentTime, 0.8); (g as GainNode & { src?: AudioBufferSourceNode }).src?.stop(ctx!.currentTime + 5); });
  beds.clear();
}
/** Call every frame: lets the mushrooms chime. */
export function tick() {
  if (!ctx || !beds.has(4) || ctx.currentTime < chimeAt) return;
  chimeAt = ctx.currentTime + 4 + Math.random() * 7;
  const d = 10 + Math.floor(Math.random() * 5), p = Math.random() * 1.4 - 0.7;
  hit(bowl, 0.035, rate(note(d)), 0, p, 1.6);
  if (Math.random() < 0.5) hit(bowl, 0.025, rate(note(d + 2)), 0.28, -p, 1.6);
}

// ---------- One-off sounds ----------

const pan = (well: number) => (well - 3) * 0.16;
export const sfx = {
  lift(well: number) { hit(drop, 0.3, 1.25, 0, pan(well), 0.7); },
  /** Same kinds climb a chord as the well fills, so a finished well is a small tune. */
  place(k: number, slot: number, well: number, match: boolean) {
    hit(stone, 0.16, 0.9 + 0.05 * slot, 0, pan(well), 0.25);
    hit(bowl, 0.24, rate(note(k + slot * 2)), 0.012, pan(well));
    if (match) hit(bowl, 0.1, rate(note(k + slot * 2 + 3)), 0.11, -pan(well));
  },
  rise(k: number) { [0, 2, 4, 5, 7].forEach((d, i) => hit(bowl, 0.13, rate(note(k + d)), 0.12 + i * 0.19, (i - 2) * 0.25, 1.2)); },
  bloom(k: number) { [0, 2, 4].forEach((d, i) => hit(air, 0.13, rate(note(k + d) - 12) * 2, i * 0.12, (i - 1) * 0.5, 1)); hit(bowl, 0.2, rate(note(k + 5)), 0.05, 0, 1.4); hit(bowl, 0.12, rate(note(k + 9)), 0.4, 0.3, 1.4); },
  touch(k: number, d: number) { if (k === 0) hit(drop, 0.2, 0.8 + Math.random() * 0.4, 0, 0, 1); hit(bowl, 0.14, rate(note(k + d)), 0.02, Math.random() - 0.5, 1.2); },
  breath(inn: boolean) { hit(air, inn ? 0.12 : 0.15, rate(inn ? 69 : 62) * (inn ? 1 : 0.8), 0, 0, 1); },
  pebble(i: number) { hit(stone, 0.07, 0.9 + Math.random() * 0.25, 0, (i % 7 - 3) * 0.2, 0.4); },
};
/** Computes sounds ahead of time, one per pause, so that no move waits for one. */
let warmed = false;
export function warm() {
  if (!ctx || warmed) return;
  warmed = true;
  [drop, stone, bowl, air, () => bed(1), () => bed(0), () => bed(2), () => bed(3)].forEach((f, i) => setTimeout(f, i < 3 ? 0 : i * 350));
}
