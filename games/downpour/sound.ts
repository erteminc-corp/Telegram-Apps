// One sound file, many short pieces. Louder when near, darker behind walls.
import soundUrl from "./assets/sound.mp3?url";
import index from "./assets/sound.json";
import { sees } from "./world";

const IDX = index as unknown as Record<string, [number, number]>;
const many: Record<string, number> = {}; for (const k of Object.keys(IDX)) { const m = /^(.*?)(\d)$/.exec(k); if (m) many[m[1]] = Math.max(many[m[1]] ?? 0, +m[2] + 1); }
let ctx: AudioContext | null = null, buf: AudioBuffer | null = null, shift = 0, fxBus: GainNode, musicBus: GainNode, rainBus: GainNode, raw: ArrayBuffer | null = null;
let tune: { src: AudioBufferSourceNode; g: GainNode; name: string } | null = null, want = "", live = 0;
export const vol = { fx: 0.9, music: 0.5 };
export const ear = { x: 0, z: 0 };

export async function fetchSound(): Promise<void> { raw = await (await fetch(soundUrl)).arrayBuffer(); if (ctx) await decode(); }
async function decode(): Promise<void> {
  if (!ctx || !raw || buf) return; const r = raw; raw = null; buf = await ctx.decodeAudioData(r);
  // some decoders keep the silence the encoder puts in front: find where the first shot really starts
  const d = buf.getChannelData(0); let i = 0; while (i < 6000 && Math.abs(d[i]) < 0.03) i++; shift = Math.max(0, i / buf.sampleRate - 0.0015);
  if (want) music(want);
  const s = ctx.createBufferSource(), [a, n] = IDX.rain; s.buffer = buf; s.loop = true; s.loopStart = a + shift; s.loopEnd = a + shift + n; s.connect(rainBus); s.start(0, a + shift);
}
/** Must be called from a touch: phones keep sound locked until then. */
export function unlock(): void {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: "interactive" }); const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 6; lim.attack.value = 0.002; lim.release.value = 0.16; lim.connect(ctx.destination);
    fxBus = ctx.createGain(); musicBus = ctx.createGain(); rainBus = ctx.createGain(); fxBus.connect(lim); musicBus.connect(lim); rainBus.connect(lim); setVolume(); void decode();
  }
  if (ctx.state !== "running") void ctx.resume();
}
export function setVolume(): void { if (!ctx) return; const t = ctx.currentTime; fxBus.gain.setTargetAtTime(vol.fx, t, 0.03); musicBus.gain.setTargetAtTime(vol.music * 0.5, t, 0.03); rainBus.gain.setTargetAtTime(vol.fx * 0.17, t, 0.1); }
export function sleep(on: boolean): void { if (ctx) void (on ? ctx.suspend() : ctx.resume()); }

export function play(name: string, gain = 1, rate = 1, at?: { x: number; z: number }, reach = 26): void {
  if (!ctx || !buf || ctx.state !== "running" || live > 40) return;
  const key = many[name] ? name + Math.floor(Math.random() * many[name]) : name, p = IDX[key]; if (!p) return;
  let g = gain, pan = 0, cut = 20000;
  if (at) { const dx = at.x - ear.x, d = Math.hypot(dx, at.z - ear.z); if (d > reach) return; g *= Math.pow(1 - d / reach, 1.6); pan = Math.max(-0.8, Math.min(0.8, dx / 11)); cut = 20000 / (1 + d * 0.16); if (d > 1.5 && !sees(ear.x, ear.z, at.x, at.z, 1.5)) { cut = Math.min(cut, 1500); g *= 0.75; } }
  if (g < 0.012) return;
  const s = ctx.createBufferSource(), v = ctx.createGain(); s.buffer = buf; s.playbackRate.value = rate * (0.97 + Math.random() * 0.06); v.gain.value = g; let tail: AudioNode = s;
  if (cut < 15000) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = cut; tail.connect(f); tail = f; }
  tail.connect(v); if (pan) { const q = ctx.createStereoPanner(); q.pan.value = pan; v.connect(q); q.connect(fxBus); } else v.connect(fxBus);
  live++; s.onended = () => { live--; s.disconnect(); v.disconnect(); }; s.start(0, p[0] + shift, p[1]);
}
export function music(name: string): void {
  want = name; if (!ctx || !buf || tune?.name === name) return; const t = ctx.currentTime;
  if (tune) { const o = tune; o.g.gain.setTargetAtTime(0, t, 0.35); o.src.stop(t + 2); tune = null; }
  if (!name) return; const [a, n] = IDX[name], src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; src.loop = true; src.loopStart = a + shift; src.loopEnd = a + shift + n; g.gain.value = 0; g.gain.setTargetAtTime(1, t, 0.5); src.connect(g); g.connect(musicBus); src.start(0, a + shift); tune = { src, g, name };
}
