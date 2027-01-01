import { bin } from "../first-night/assets";
import type { Sound } from "../first-night/sound";
import night from "./assets/radio/night.mp3?url";
import basement from "./assets/radio/basement.mp3?url";
import rust from "./assets/radio/rust.mp3?url";
import lullaby from "./assets/radio/lullaby.mp3?url";

/** sec is the exact length of the loop in tools/build_radio.py; the last station is the game's own dark ambience. */
export const STATIONS: { fm: string; name: string; url?: string; sec: number; gain: number }[] = [
  { fm: "88.1", name: "Night Drive", url: night, sec: (32 * 4 * 60) / 92, gain: 0.85 }, { fm: "94.5", name: "Basement", url: basement, sec: (24 * 4 * 60) / 70, gain: 0.82 },
  { fm: "101.3", name: "Rust", url: rust, sec: (20 * 4 * 60) / 66, gain: 0.7 }, { fm: "121.5", name: "Lullaby", url: lullaby, sec: (32 * 3 * 60) / 76, gain: 1.05 }, { fm: "66.6", name: "Dead Air", sec: 0, gain: 0 },
];
const PAD = 0.25;

/** A car radio: one station at a time, fetched when it is first tuned in, with static in between. */
export class Radio {
  private live: { src: AudioBufferSourceNode; gain: GainNode } | null = null; private hiss: AudioBuffer | null = null; private turn = 0; private files = new Map<string, Promise<ArrayBuffer>>(); private tuned = -1;
  constructor(private sound: Sound, public at: number, public on: boolean) { if (!STATIONS[at]) this.at = 0; sound.hush = this.quiet(); }
  get label() { const s = STATIONS[this.at]!; return `${s.fm} ${s.name}`; }
  private quiet() { return this.on && !STATIONS[this.at]!.url ? 0 : 1; }
  private file(u: string) { let f = this.files.get(u); if (!f) { f = bin(u, u.split("/").pop()!.slice(0, 40)); f.catch(() => this.files.delete(u)); this.files.set(u, f); } return f; }
  tune(at: number) { this.at = (at + STATIONS.length) % STATIONS.length; this.on = true; void this.play(true); }
  power(on: boolean) { this.on = on; void this.play(on); }
  /** Call after the sound has started; before that it only remembers the choice. */
  async play(noisy = false) {
    const c = this.sound.ctx, out = this.sound.port, want = this.on ? this.at : -1; this.sound.hush = this.quiet(); if (!c || !out || (want === this.tuned && !noisy)) return; const turn = ++this.turn, t = c.currentTime; this.tuned = want;
    if (this.live) { const { src, gain } = this.live; this.live = null; gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(0, t, 0.04); src.onended = () => gain.disconnect(); src.stop(t + 0.3); }
    if (noisy) this.crackle(c, out); const s = STATIONS[this.at]!; if (want < 0 || !s.url) return;
    try {
      const b = await c.decodeAudioData((await this.file(s.url)).slice(0)); if (turn !== this.turn) return;
      const src = c.createBufferSource(), gain = c.createGain(), now = c.currentTime, gone = Date.now() / 1000; src.buffer = b; src.loop = true; src.loopStart = PAD; src.loopEnd = PAD + s.sec; gain.gain.value = 0; gain.gain.setTargetAtTime(s.gain, Math.max(now, t + (noisy ? 0.3 : 0)), noisy ? 0.12 : 0.8);
      src.connect(gain); gain.connect(out); src.start(now, PAD + (noisy ? gone % s.sec : 0)); this.live = { src, gain }; // stations keep playing while you listen to another one
    } catch (e) { console.warn("radio", e); if (turn === this.turn) this.tuned = -1; }
  }
  private crackle(c: AudioContext, out: AudioNode) {
    if (!this.hiss) { const n = (c.sampleRate * 0.6) | 0, b = (this.hiss = c.createBuffer(1, n, c.sampleRate)), d = b.getChannelData(0); let g = 1; for (let i = 0; i < n; i++) { if (i % 900 === 0) g = 0.35 + Math.random() * 0.65; const p = i / c.sampleRate; d[i] = (Math.random() * 2 - 1) * g * 0.7 + Math.sin(p * (2400 - p * 2600) * 6.28) * 0.14; } }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.hiss; f.type = "bandpass"; f.Q.value = 0.8; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.5); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4, t + 0.03); g.gain.setValueAtTime(0.4, t + 0.34); g.gain.linearRampToValueAtTime(0, t + 0.58); s.connect(f); f.connect(g); g.connect(out); s.onended = () => g.disconnect(); s.start(t);
  }
}
