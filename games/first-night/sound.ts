import meta from "./assets/audio/audio.json";
import sprite from "./assets/audio/sprite.mp3?url";
import rain from "./assets/audio/rain.mp3?url";
import wind from "./assets/audio/wind.mp3?url";
import panic from "./assets/audio/panic.mp3?url";
import low from "./assets/audio/engineLow.mp3?url";
import high from "./assets/audio/engineHigh.mp3?url";
import music from "./assets/audio/music.mp3?url";
import { bin } from "./assets";
import { clamp } from "./util";

export type Cat = keyof typeof meta.sprite;
const URLS: Record<string, string> = { sprite, rain, wind, panic, engineLow: low, engineHigh: high, music };
interface Loop { src: AudioBufferSourceNode; gain: GainNode; lp: BiquadFilterNode }

/** WebAudio mixer: one-shots placed in space around the car, loops, street echo. */
export class Sound {
  ctx: AudioContext | null = null; private buf: Record<string, AudioBuffer> = {}; private bus!: Record<"music" | "sfx" | "amb", GainNode>; private rev!: ConvolverNode; private loops: Record<string, Loop> = {}; private noise!: Loop; private raw: Record<string, Promise<ArrayBuffer>> = {}; private last: Record<string, number> = {};
  vol = { music: 0.7, sfx: 0.9, amb: 0.8 }; private duck!: GainNode; private lx = 0; private lz = 0; private yaw = 0; private voices = 0; muffled = 0;
  preload() { for (const [k, u] of Object.entries(URLS)) { this.raw[k] = bin(u, `${k}.mp3`); this.raw[k]!.catch(() => {}); } }
  /** Must be called from a tap. */
  async start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const nav = navigator as Navigator & { audioSession?: { type: string } }; if (nav.audioSession) try { nav.audioSession.type = "playback"; } catch { /* older iOS */ }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; const c = (this.ctx = new AC()); void c.resume();
    const out = c.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.attack.value = 0.004; out.release.value = 0.22; out.connect(c.destination); this.duck = c.createGain(); this.duck.connect(out);
    const g = (v: number) => { const n = c.createGain(); n.gain.value = v; n.connect(this.duck); return n; }; this.bus = { music: g(this.vol.music), sfx: g(this.vol.sfx), amb: g(this.vol.amb) };
    this.rev = c.createConvolver(); const n = (c.sampleRate * 1.7) | 0, ir = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate, slap = Math.abs(t - 0.07 - ch * 0.013) < 0.004 || Math.abs(t - 0.15 + ch * 0.01) < 0.004 ? 2.4 : 1; lp += ((Math.random() * 2 - 1) * Math.exp(-t * 4.2) * slap - lp) * 0.35; d[i] = lp; } } this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.55; this.rev.connect(rg); rg.connect(this.bus.sfx);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; this.noise = this.loop(nb, "sfx", 0, 0, 2);
    await Promise.all(Object.keys(URLS).map(async (k) => { try { this.buf[k] = await c.decodeAudioData((await this.raw[k]!).slice(0)); if (k !== "sprite") { const [a, b] = meta.loops[k as keyof typeof meta.loops] as [number, number]; this.loops[k] = this.loop(this.buf[k]!, k === "music" ? "music" : k.startsWith("engine") ? "sfx" : "amb", 0, a, b); } } catch (e) { console.warn("audio", k, e); } }));
  }
  private loop(b: AudioBuffer, bus: "music" | "sfx" | "amb", v: number, a: number, e: number): Loop { const c = this.ctx!, src = c.createBufferSource(), gain = c.createGain(), lp = c.createBiquadFilter(); src.buffer = b; src.loop = true; src.loopStart = a; src.loopEnd = e; gain.gain.value = v; lp.type = "lowpass"; lp.frequency.value = 18000; src.connect(lp); lp.connect(gain); gain.connect(this.bus[bus]); src.start(0, a); return { src, gain, lp }; }
  set(k: "music" | "sfx" | "amb", v: number) { this.vol[k] = v; if (this.ctx && this.bus) this.bus[k].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  listener(x: number, z: number, yaw: number) { this.lx = x; this.lz = z; this.yaw = yaw; }
  /** One-shot. x,z in world space; omit for sounds on the car itself. */
  play(cat: Cat, o: { x?: number; z?: number; gain?: number; rate?: number; delay?: number; wet?: number; gap?: number; bus?: "sfx" | "amb"; max?: number; i?: number } = {}): void {
    const c = this.ctx, b = this.buf.sprite; if (!c || !b || c.state !== "running") return; const t = c.currentTime; if (t - (this.last[cat] ?? -9) < (o.gap ?? 0.05) || this.voices > 22) return;
    let g = o.gain ?? 1, pan = 0, cut = 18000; if (o.x !== undefined && o.z !== undefined) { const dx = o.x - this.lx, dz = o.z - this.lz, d = Math.hypot(dx, dz), m = o.max ?? 60; if (d > m) return; g *= 1 / (1 + (d / 9) ** 1.7); const s = -(dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)); pan = clamp(s / Math.max(6, d), -0.85, 0.85); cut = 16000 / (1 + d / 14); } if (g < 0.012) return; this.last[cat] = t;
    const list = meta.sprite[cat] as number[][], [off, len] = list[o.i ?? Math.floor(Math.random() * list.length)] as [number, number], s = c.createBufferSource(), gn = c.createGain(), lp = c.createBiquadFilter(), pn = c.createStereoPanner(), wet = c.createGain(); s.buffer = b; s.playbackRate.value = o.rate ?? 0.93 + Math.random() * 0.14; lp.type = "lowpass"; lp.frequency.value = cut; gn.gain.value = g; pn.pan.value = pan; wet.gain.value = o.wet ?? 0.35;
    s.connect(lp); lp.connect(gn); gn.connect(pn); pn.connect(this.bus[o.bus ?? "sfx"]); gn.connect(wet); wet.connect(this.rev); this.voices++; s.onended = () => { this.voices--; for (const n of [s, lp, gn, pn, wet]) n.disconnect(); }; s.start(t + (o.delay ?? 0), off, len);
  }
  frame(s: { rpm: number; gas: number; speed: number; slip: number; rain: number; wind: number; panic: number; alive: number; menu: boolean }) {
    const c = this.ctx; if (!c || !this.noise) return; const t = c.currentTime, to = (p: AudioParam | undefined, v: number, k = 0.08) => p?.setTargetAtTime(v, t, k), L = this.loops, r = s.rpm, m = s.menu ? 0 : s.alive;
    to(L.engineLow?.gain.gain, m * (0.34 * (1 - clamp((r - 0.35) * 2.2, 0, 1)) + 0.05)); to(L.engineLow?.src.playbackRate, 0.85 + r * 1.9); to(L.engineHigh?.gain.gain, m * clamp((r - 0.22) * 1.6, 0, 1) * (0.2 + 0.2 * s.gas)); to(L.engineHigh?.src.playbackRate, 0.45 + r * 0.85); to(L.engineHigh?.lp.frequency, 900 + s.gas * 3800 + r * 1500); to(L.engineLow?.lp.frequency, 1200 + s.gas * 2500);
    const roll = clamp(Math.abs(s.speed) / 20, 0, 1), skid = clamp((s.slip - 1.4) / 4, 0, 1); to(this.noise.gain.gain, m * (roll * roll * 0.13 * (0.5 + s.rain) + skid * 0.13)); to(this.noise.lp.frequency, 700 + roll * 3600 + skid * 1500);
    to(L.rain?.gain.gain, 0.16 + s.rain * 0.85, 0.4); to(L.rain?.lp.frequency, 3500 + s.rain * 9000, 0.4); to(L.wind?.gain.gain, 0.16 + s.wind * 0.3 + roll * 0.18, 0.5); to(L.panic?.gain.gain, s.panic, 1); to(L.music?.gain.gain, 0.85, 0.8); to(this.duck.gain, 1 - this.muffled * 0.6, 0.15);
  }
  suspend(v: boolean) { if (this.ctx) void (v ? this.ctx.suspend() : this.ctx.resume()); }
}
