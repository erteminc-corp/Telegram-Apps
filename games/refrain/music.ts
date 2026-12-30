// The whole soundtrack is played live by the game: drums and bass follow the
// loop number, and every phantom repeats the notes it collected. Each sound is
// computed once into a short buffer, so playing one costs almost nothing.
// On iPhone the silent switch mutes web audio inside Telegram.
import { STEPS, type Sim } from "./sim";
import type { Song } from "./tracks";

let ctx: AudioContext | null = null;
let bus: GainNode, filter: BiquadFilterNode, out: GainNode, echo: DelayNode, echoIn: GainNode;
let on = true;
let song: Song | null = null;
let voice = "pluck";
let live = 0; // sounds playing right now
const cache = new Map<string, AudioBuffer>();

const BASE = 72; // buffers are rendered at C5 and pitched from there
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export function setOn(v: boolean) { on = v; if (out && ctx) out.gain.setTargetAtTime(v ? 0.8 : 0, ctx.currentTime, 0.02); }
export function setVoice(id: string) { voice = id; }
export function hide(h: boolean) { if (!ctx) return; if (h) void ctx.suspend(); else void ctx.resume(); }

/** Must run inside a touch: iOS keeps audio locked until then. */
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC({ latencyHint: "interactive" });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.release.value = 0.18;
    out = ctx.createGain(); out.gain.value = on ? 0.8 : 0;
    filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 18000; filter.Q.value = 0.8;
    bus = ctx.createGain(); bus.gain.value = 1;
    bus.connect(filter); filter.connect(comp); comp.connect(out); out.connect(ctx.destination);
    echoIn = ctx.createGain(); echoIn.gain.value = 0.3;
    echo = ctx.createDelay(1); echo.delayTime.value = 0.3;
    const fb = ctx.createGain(); fb.gain.value = 0.36;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600;
    echoIn.connect(echo); echo.connect(lp); lp.connect(fb); fb.connect(echo); lp.connect(bus);
  }
  if (ctx.state !== "running") void ctx.resume();
}

// ---------- Sound design ----------

function make(key: string, sec: number, f: (t: number, i: number) => number): AudioBuffer {
  let b = cache.get(key);
  if (b) return b;
  const sr = ctx!.sampleRate, n = Math.floor(sec * sr);
  b = ctx!.createBuffer(1, n, sr);
  const d = b.getChannelData(0);
  let peak = 0.001;
  for (let i = 0; i < n; i++) { const v = f(i / sr, i) * Math.min(1, (n - i) / (0.02 * sr)); d[i] = v; peak = Math.max(peak, Math.abs(v)); }
  for (let i = 0; i < n; i++) d[i] *= 0.9 / peak;
  cache.set(key, b);
  return b;
}

const S = (x: number) => Math.sin(Math.PI * 2 * x);
const E = (t: number, d: number) => Math.exp(-t / d);
const A = (t: number, a: number) => Math.min(1, t / a);
const F = hz(BASE);

function instrument(id: string): AudioBuffer {
  const saw = (t: number, f: number, n: number, bright: (k: number) => number) => { let v = 0; for (let k = 1; k <= n; k++) v += (S(f * k * t) / k) * bright(k); return v; };
  switch (id) {
    case "marimba": return make(id, 0.7, (t) => A(t, 0.002) * (S(F * t) * E(t, 0.16) + 0.35 * S(F * 3.93 * t) * E(t, 0.035) + 0.1 * S(F * 9.2 * t) * E(t, 0.012)));
    case "glass": return make(id, 1.5, (t) => A(t, 0.004) * (S(F * t) * E(t, 0.42) + 0.4 * S(F * 2.76 * t) * E(t, 0.2) + 0.2 * S(F * 5.4 * t) * E(t, 0.09)));
    case "saw": return make(id, 0.8, (t) => A(t, 0.004) * E(t, 0.2) * (saw(t, F * 0.997, 12, (k) => Math.exp(-k * t * 9)) + saw(t, F * 1.004, 12, (k) => Math.exp(-k * t * 9))));
    case "bell": return make(id, 1.6, (t) => A(t, 0.002) * E(t, 0.45) * Math.sin(Math.PI * 2 * F * t + 2.4 * E(t, 0.25) * S(F * 3.5 * t)));
    case "chip": return make(id, 0.4, (t) => E(t, 0.13) * (((F * t) % 1) < 0.25 ? 1 : -0.6));
    case "flute": return make(id, 0.8, (t) => A(t, 0.045) * E(Math.max(0, t - 0.15), 0.18) * (S(F * t + 0.004 * S(5.5 * t)) + 0.22 * S(F * 2 * t) + 0.05 * (Math.random() * 2 - 1)));
    case "organ": return make(id, 0.8, (t) => A(t, 0.01) * E(Math.max(0, t - 0.2), 0.14) * (S(F * 0.5 * t) + S(F * t) + 0.6 * S(F * 1.5 * t) + 0.4 * S(F * 2 * t) + 0.25 * S(F * 4 * t)));
    case "choir": return make(id, 1.2, (t) => A(t, 0.07) * E(Math.max(0, t - 0.2), 0.28) * [0.994, 1, 1.007].reduce((v, q) => v + saw(t, F * q, 6, (k) => (k === 2 ? 1.6 : 0.8 / k)), 0));
    case "star": return make(id, 1.7, (t) => A(t, 0.003) * (S(F * t) * E(t, 0.4) + 0.5 * S(F * 2.002 * t) * E(t, 0.5) * (0.6 + 0.4 * S(7 * t)) + 0.3 * S(F * 3.01 * t) * E(t, 0.25)));
    default: return make("pluck", 1.0, (t) => A(t, 0.002) * saw(t, F, 9, (k) => E(t, 0.34 / k)));
  }
}

const noise = () => Math.random() * 2 - 1;
const kick = () => make("kick", 0.32, (t) => E(t, 0.11) * Math.sin(Math.PI * 2 * (46 * t + 5.2 * (1 - Math.exp(-t * 28)))) + 0.25 * noise() * E(t, 0.003));
const snare = () => { let l = 0; return make("snare", 0.24, (t) => { const n = noise(), h = n - l; l = n; return h * E(t, 0.06) + 0.5 * S(185 * t) * E(t, 0.04); }); };
const hat = () => { let l = 0; return make("hat", 0.06, (t) => { const n = noise(), h = n - l; l = n; return h * E(t, 0.014); }); };
const open = () => { let l = 0; return make("open", 0.25, (t) => { const n = noise(), h = n - l; l = n; return h * E(t, 0.07); }); };
const bass = () => make("bass", 0.9, (t) => A(t, 0.006) * E(t, 0.3) * (S((F / 8) * t) + 0.45 * S((F / 4) * t) * E(t, 0.12) + 0.2 * S((F / 2.667) * t) * E(t, 0.06)));
const pad = () => make("pad", 3, (t) => Math.min(1, t / 0.5) * Math.min(1, (3 - t) / 1) * [0.996, 1, 1.005].reduce((v, q) => v + S((F / 2) * q * t) + 0.35 * S(F * q * t) + 0.12 * S(F * 1.5 * q * t), 0));
const swell = () => { let y = 0; return make("swell", 0.9, (t) => { y += (noise() - y) * (0.05 + 0.5 * t); return y * t * t; }); };
const crash = () => { let l = 0; return make("crash", 1.3, (t) => { const n = noise(), h = n - 0.8 * l; l = n; return h * E(t, 0.32); }); };
const boom = () => make("boom", 0.7, (t) => E(t, 0.2) * Math.sin(Math.PI * 2 * (38 * t + 8 * (1 - Math.exp(-t * 14)))) + 0.5 * noise() * E(t, 0.03));

function hit(b: AudioBuffer, when: number, vol: number, rate = 1, send = 0) {
  if (!ctx || !on || live > 40 || ctx.state !== "running") return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol;
  s.connect(g); g.connect(bus);
  if (send) { const e = ctx.createGain(); e.gain.value = send; g.connect(e); e.connect(echoIn); }
  live++;
  s.onended = () => { live--; g.disconnect(); };
  s.start(Math.max(when, ctx.currentTime));
}

// ---------- Transport ----------

const MIN = [0, 3, 5, 7, 10], MAJ = [0, 2, 4, 7, 9];
function pitch(deg: number): number {
  const sc = song!.minor ? MIN : MAJ;
  return song!.root + key + 12 + sc[deg % 5] + 12 * Math.floor(deg / 5);
}
let next = 0; // next sixteenth to schedule, counted from the start of the run
let offset = NaN; // audio time minus game time
let key = 0;

export function start(s: Song) {
  song = s; next = 0; offset = NaN; key = 0;
  if (!ctx) return;
  echo.delayTime.value = Math.min(0.9, (60 / s.bpm) * 0.75);
  open_();
  // Build buffers now, not in the middle of play.
  for (const b of [kick, snare, hat, open, bass, pad, swell, crash, boom]) b();
  instrument(voice);
}
export function setKey(semi: number) { key = semi; }

/** Closes the filter as if a door shut: pause, cards, the end. */
export function muffle(freq = 420) { if (ctx) { filter.frequency.cancelScheduledValues(ctx.currentTime); filter.frequency.setTargetAtTime(freq, ctx.currentTime, 0.06); } }
export function open_(t = 0.12) { if (ctx) { filter.frequency.cancelScheduledValues(ctx.currentTime); filter.frequency.setTargetAtTime(18000, ctx.currentTime, t); } }

/** Audio time of a sixteenth in the current loop. */
const timeOf = (sim: Sim, step: number) => offset + (sim.loop * sim.L + (step / STEPS) * sim.L) / 60;

/** Call once per frame while the game runs; `drums` 0..1 thins the band out. */
export function follow(sim: Sim, frac: number, full = false) {
  if (!ctx || !song || ctx.state !== "running") return;
  const now = (sim.loop * sim.L + sim.t + frac) / 60;
  const o = ctx.currentTime + 0.03 - now;
  offset = Number.isNaN(offset) || Math.abs(o - offset) > 0.04 ? o : offset + (o - offset) * 0.04;
  const stepSec = sim.L / STEPS / 60;
  const first = Math.floor(now / stepSec);
  if (next < first || next > first + STEPS) next = first;
  while (next * stepSec < now + 0.13) {
    const st = next - sim.loop * STEPS;
    if (st >= 0) band(sim, st, offset + next * stepSec, full);
    next++;
  }
}

function band(sim: Sim, st: number, when: number, full: boolean) {
  const s = song!, i = st % 16, bar = (st % STEPS) >> 4, lvl = full ? 9 : sim.loop + (st >= STEPS ? 1 : 0);
  const root = s.root + key + s.chords[bar];
  const low = root - 12 > 47 ? root - 24 : root - 12;
  if (i === 0) {
    const third = [0, 5, 7].includes(s.chords[bar]) === s.minor ? 3 : 4;
    for (const n of [0, third, 7]) hit(pad(), when, 0.055, 2 ** ((root + n - 60) / 12) * (s.bpm / 120));
  }
  const bassAt = s.beat === "four" ? [0, 3, 6, 10, 14] : s.beat === "break" ? [0, 7, 10] : s.beat === "half" ? [0, 6, 10] : [0, 5, 8, 13];
  if (bassAt.includes(i)) hit(bass(), when, i ? 0.24 : 0.34, 2 ** ((low - 36) / 12));
  const kicks = s.beat === "four" ? [0, 4, 8, 12] : s.beat === "break" ? [0, 7, 10] : s.beat === "half" ? [0, 10] : [0, 6, 8, 14];
  if (lvl >= 1 && kicks.includes(i)) hit(kick(), when, 0.5);
  if (lvl >= 3 && (s.beat === "half" ? i === 8 : i === 4 || i === 12)) hit(snare(), when, 0.2);
  if (i % 4 === 2 || (lvl >= 2 && i % 2 === 0) || (lvl >= 5 && i % 2 === 1)) hit(hat(), when, i % 4 === 2 ? 0.1 : 0.05);
  if (lvl >= 4 && i === 14) hit(open(), when, 0.07);
  sim.notesAt(st, (n, age, g) => {
    const v = 0.24 / (1 + age * 0.22);
    hit(instrument(voice), when, v, 2 ** ((pitch(n.deg) + (g.loop % 3 === 2 ? 12 : 0) - BASE) / 12), 0.7);
  });
}

// ---------- One-off sounds ----------

const rate = (m: number) => 2 ** ((m - BASE) / 12);
export const sfx = {
  note(sim: Sim, step: number, deg: number, gold: boolean) {
    if (!ctx || !song) return;
    const at = Number.isNaN(offset) ? 0 : timeOf(sim, step);
    hit(hat(), 0, 0.09, 1.5);
    hit(instrument(voice), at, 0.36, rate(pitch(deg)), 1);
    if (gold) hit(instrument(voice), at, 0.24, rate(pitch(deg) + 12), 1);
  },
  near() { hit(hat(), 0, 0.22, 0.7); },
  hit() { hit(boom(), 0, 0.8); if (ctx) { muffle(300); setTimeout(() => open_(0.35), 260); } },
  flash() { hit(crash(), 0, 0.2); if (song) [0, 2, 4, 7].forEach((d, i) => hit(instrument(voice), ctx!.currentTime + i * 0.05, 0.22, rate(pitch(d)), 1)); },
  ready() { if (song) [5, 9].forEach((d, i) => hit(instrument("bell"), ctx!.currentTime + i * 0.09, 0.12, rate(pitch(d)), 0.6)); },
  erase() { hit(swell(), 0, 0.2, 1.8); hit(kick(), 0, 0.3, 1.6); },
  loop() { hit(crash(), 0, 0.09); },
  tap() { if (ctx) hit(instrument("marimba"), 0, 0.12, 1.2); },
  /** Plays an instrument on its own, for the collection screen. */
  demo(id: string) { if (ctx) [0, 7, 12, 16].forEach((n, i) => hit(instrument(id), ctx!.currentTime + 0.02 + i * 0.12, 0.3, rate(64 + n), 0.8)); },
  win() { if (song) [0, 2, 4, 5, 7, 9].forEach((d, i) => hit(instrument(voice), ctx!.currentTime + i * 0.08, 0.26, rate(pitch(d)), 1)); },
};
