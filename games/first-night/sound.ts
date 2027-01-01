import meta1 from "./assets/audio/audio.json";
import meta2 from "./assets/audio/audio2.json";
import sprite from "./assets/audio/sprite.mp3?url";
import rain from "./assets/audio/rain.mp3?url";
import wind from "./assets/audio/wind.mp3?url";
import panic from "./assets/audio/panic.mp3?url";
import engine0 from "./assets/audio/engine0.mp3?url";
import engine1 from "./assets/audio/engine1.mp3?url";
import engine2 from "./assets/audio/engine2.mp3?url";
import engine3 from "./assets/audio/engine3.mp3?url";
import music from "./assets/audio/music.mp3?url";
import sprite2 from "./assets/audio/sprite2.mp3?url";
import heli from "./assets/audio/heli.mp3?url";
import saw from "./assets/audio/saw.mp3?url";
import fire from "./assets/audio/fire.mp3?url";
import chase from "./assets/audio/chase.mp3?url";
import { bin } from "./assets";
import { clamp } from "./util";

const meta = { sprite: { ...meta1.sprite, ...meta2.sprite }, loops: { ...meta1.loops, ...meta2.loops } };
export type Cat = keyof typeof meta.sprite;
const URLS: Record<string, string> = { sprite, rain, wind, panic, engine0, engine1, engine2, engine3, music };
/** Weapons and events: fetched after the first sheet, so the start is not held up. */
const LATER: Record<string, string> = { sprite2, heli, saw, fire, chase };
const RPM = [850, 1600, 2600, 3900];
/** Slow, dark recordings do not need the full sample rate: half of it saves tens of megabytes. */
const HALF = new Set(["music", "panic", "wind", "chase", "heli", "fire"]);
interface Ear extends PannerNode { side?: StereoPannerNode }
interface Loop { src: AudioBufferSourceNode; gain: GainNode; lp: BiquadFilterNode }

/** WebAudio mixer: one-shots placed in space around the car, loops, street echo. */
export class Sound {
  ctx: AudioContext | null = null; private buf: Record<string, AudioBuffer> = {}; private bus!: Record<"music" | "sfx" | "amb", GainNode>; private rev!: ConvolverNode; private loops: Record<string, Loop> = {}; private noise!: Loop; private raw: Record<string, Promise<ArrayBuffer>> = {}; private last: Record<string, number> = {};
  vol = { music: 0.7, sfx: 0.9, amb: 0.8 }; private duck!: GainNode; private tick = 0; private lx = 0; private lz = 0; private yaw = 0; private voices = 0; muffled = 0; private bed!: GainNode; private motor!: GainNode; private whine!: { osc: OscillatorNode; gain: GainNode }; private lastI: Record<string, number> = {};
  /** Where a game can plug in its own nodes. */
  get port(): AudioNode | null { return this.bus?.sfx ?? null; }
  /** True: sounds come from their real direction (headphones), loud ones keep moving with their source. */
  spatial = false; cheap = false; out: AudioNode | null = null; mix = { rain: 1, wind: 1, engine: 1 }; private live = new Set<{ pn: Ear; gn: GainNode; g: number; x: number; y: number; z: number }>(); private spots: Record<string, Ear> = {};
  /** Head model plus a little plain panning, so that loudspeakers show the direction too. */
  private panner() { const p: Ear = this.ctx!.createPanner(); p.panningModel = this.cheap ? "equalpower" : "HRTF"; p.distanceModel = "linear"; p.rolloffFactor = 0; if (!this.cheap) { p.side = this.ctx!.createStereoPanner(); p.connect(p.side); } return p; }
  /** Direction as the listener hears it: right, up, back. Very close sounds are spread to both ears. */
  private aim(p: Ear, x: number, y: number, z: number) { const dx = x - this.lx, dz = z - this.lz, s = Math.sin(this.yaw), c = Math.cos(this.yaw), r = -(dx * c - dz * s), f0 = dx * s + dz * c, f = this.cheap ? Math.abs(f0) + Math.hypot(dx, dz) * 0.5 : f0, up = y + 1.2 / (1 + Math.hypot(dx, dz)); if (p.side) p.side.pan.value = (0.5 * r) / Math.hypot(r, f, 2); if (p.positionX) { p.positionX.value = r; p.positionY.value = up; p.positionZ.value = -f; } else p.setPosition(r, up, -f); }
  /** Puts a loop at a place in the street. */
  emit(name: string, x: number, z: number, v: number, y = 0) { const l = this.loops[name]; if (!l || !this.ctx) return; let p = this.spots[name]; if (!p) { p = this.spots[name] = this.panner(); l.gain.disconnect(); l.gain.connect(p); (p.side ?? p).connect(this.bus.sfx); } this.aim(p, x, y, z); this.level(name, v, 0.25); }
  /** Built-in recordings that a game does not want; set before preload(). */
  skip = new Set<string>(); private own: Record<string, { b: AudioBuffer; list: number[][] }> = {};
  /** More one-shots for play(), cut from one sheet. Call after start(). */
  async bank(url: string, sprite: Record<string, number[][]>) { if (!this.ctx) return; const b = await this.decode("bank", await bin(url, "bank.mp3")); for (const k in sprite) this.own[k] = { b, list: sprite[k]! }; }
  /** One more loop, silent until level() is called. */
  async ambience(names: string[], url: string, a: number, e: number, bus: "sfx" | "amb" = "sfx") { if (!this.ctx) return; const b = await this.decode("bank", await bin(url, "loop.mp3")); names.forEach((n, i) => (this.loops[n] = this.loop(b, bus, 0, a, e, ((e - a) * i) / names.length))); }
  level(name: string, v: number, k = 0.6) { if (this.ctx) this.loops[name]?.gain.gain.setTargetAtTime(v, this.ctx.currentTime, k); }
  /** Distance to the nearest wall between the listener and a point, set by the game. */
  blocked: (x: number, z: number) => boolean = () => false;
  preload() { for (const [k, u] of Object.entries(URLS)) { if (this.skip.has(k)) continue; this.raw[k] = bin(u, `${k}.mp3`); this.raw[k]!.catch(() => {}); } }
  /** Must be called from a tap. */
  async start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const nav = navigator as Navigator & { audioSession?: { type: string } }; if (nav.audioSession) try { nav.audioSession.type = "playback"; } catch { /* older iOS */ }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; const c = (this.ctx = new AC()); void c.resume();
    const out = c.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.attack.value = 0.004; out.release.value = 0.22; const lim = c.createDynamicsCompressor(); lim.threshold.value = -2; lim.ratio.value = 20; lim.knee.value = 0; lim.attack.value = 0.001; lim.release.value = 0.08; out.connect(lim); lim.connect(c.destination); this.out = lim; this.duck = c.createGain(); this.duck.connect(out); this.bed = c.createGain(); this.bed.connect(this.duck);
    const g = (v: number, to: AudioNode) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; }; this.bus = { music: g(this.vol.music, this.bed), sfx: g(this.vol.sfx, this.duck), amb: g(this.vol.amb, this.bed) };
    // the engine sounds through a fixed body, so its colour does not slide with the revs
    { const eq = (type: BiquadFilterType, f: number, q: number, db: number) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = db; return n; }, chain = [eq("highpass", 38, 0.7, 0), eq("peaking", 125, 1.1, 5), eq("peaking", 460, 1.4, 4), eq("peaking", 1500, 1, 3)]; this.motor = c.createGain(); let n: AudioNode = this.motor; for (const f of chain) { n.connect(f); n = f; } n.connect(this.bus.sfx); const osc = c.createOscillator(), gain = c.createGain(); osc.type = "triangle"; gain.gain.value = 0; osc.connect(gain); gain.connect(this.motor); osc.start(); this.whine = { osc, gain }; }
    this.rev = c.createConvolver(); const n = (c.sampleRate * 1.7) | 0, ir = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate, k = 0.5 * Math.exp(-t * 1.6) + 0.06; lp += ((Math.random() * 2 - 1) * Math.exp(-t * 3.6) * Math.min(1, t * 14) - lp) * k; d[i] = lp * 0.8; } [11, 17, 26, 38, 53, 71, 94, 128].forEach((ms, k) => { const p = (((ms + (k % 2 === ch ? 0 : 4.3)) / 1000) * c.sampleRate) | 0, a = 0.75 * 0.8 ** k * (k % 2 === ch ? 1 : 0.55); for (let q = 0; q < 40; q++) d[p + q]! += a * Math.exp(-q / 9) * (q % 2 ? -0.4 : 1); }); } this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.6; this.rev.connect(rg); rg.connect(this.bus.sfx);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; this.noise = this.loop(nb, "sfx", 0, 0, 2);
    const get = (ks: string[]) => Promise.all(ks.map(async (k) => { try { this.buf[k] = await this.decode(k, (await this.raw[k]!).slice(0)); if (!k.startsWith("sprite")) { const [a, b] = meta.loops[k as keyof typeof meta.loops] as [number, number]; this.loops[k] = this.loop(this.buf[k]!, k === "music" || k === "chase" ? "music" : k === "heli" || k === "saw" || k === "fire" ? "sfx" : k.startsWith("engine") ? "motor" : "amb", 0, a, b); } } catch (e) { console.warn("audio", k, e); } })); await get(Object.keys(URLS).filter((k) => !this.skip.has(k))); const more = Object.entries(LATER).filter(([k]) => !this.skip.has(k)); for (const [k, u] of more) { this.raw[k] = bin(u, `${k}.mp3`); this.raw[k]!.catch(() => {}); } await get(more.map(([k]) => k));
  }
  private async decode(k: string, d: ArrayBuffer): Promise<AudioBuffer> { if (HALF.has(k)) try { return await new OfflineAudioContext(2, 1, 22050).decodeAudioData(d.slice(0)); } catch { /* old engine: full rate */ } return this.ctx!.decodeAudioData(d); }
  private loop(b: AudioBuffer, bus: "music" | "sfx" | "amb" | "motor", v: number, a: number, e: number, from = 0): Loop { const c = this.ctx!, src = c.createBufferSource(), gain = c.createGain(), lp = c.createBiquadFilter(); src.buffer = b; src.loop = true; src.loopStart = a; src.loopEnd = e; gain.gain.value = v; lp.type = "lowpass"; lp.frequency.value = 18000; src.connect(lp); lp.connect(gain); gain.connect(bus === "motor" ? this.motor : this.bus[bus]); src.start(0, a + from); return { src, gain, lp }; }
  set(k: "music" | "sfx" | "amb", v: number) { this.vol[k] = v; if (this.ctx && this.bus) this.bus[k].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  listener(x: number, z: number, yaw: number) { this.lx = x; this.lz = z; this.yaw = yaw; if (!this.ctx) return; for (const v of this.live) { this.aim(v.pn, v.x, v.y, v.z); v.gn.gain.setTargetAtTime(v.g / (1 + (Math.hypot(v.x - x, v.z - z) / 9) ** 1.7), this.ctx.currentTime, 0.05); } }
  /** Pulls music and weather down for a moment so that a loud event has room. */
  dip(k: number, sec = 0.5) { if (!this.ctx || !this.bed) return; const g = this.bed.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1 - k, t, 0.02); g.setTargetAtTime(1, t + sec, 0.7); }
  /** One-shot. x,z in world space; omit for sounds on the car itself. */
  play(cat: Cat | (string & {}), o: { x?: number; z?: number; gain?: number; rate?: number; delay?: number; wet?: number; gap?: number; bus?: "sfx" | "amb"; max?: number; i?: number; y?: number } = {}): void {
    const c = this.ctx, own = this.own[cat], b = own ? own.b : cat in meta2.sprite ? this.buf.sprite2 : this.buf.sprite; if (!c || !b || c.state !== "running" || !(own || cat in meta.sprite)) return; const t = c.currentTime; if (t - (this.last[cat] ?? -9) < (o.gap ?? 0.05) || this.voices > 26) return;
    let g = o.gain ?? 1, pan = 0, cut = 18000, wet = o.wet ?? 0.3; if (o.x !== undefined && o.z !== undefined) { const dx = o.x - this.lx, dz = o.z - this.lz, d = Math.hypot(dx, dz), m = o.max ?? 60; if (d > m) return; g *= 1 / (1 + (d / 9) ** 1.7); const s = -(dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)); pan = clamp(s / Math.max(6, d), -0.85, 0.85); cut = 16000 / (1 + d / 14); wet += Math.min(0.55, d / 70); if (d > 5 && this.blocked(o.x, o.z)) { cut = Math.min(cut, 1100); g *= 0.62; wet += 0.25; } } // round the corner: dull and mostly echo
    if (g < 0.012) return; this.last[cat] = t;
    const list = own ? own.list : (meta.sprite[cat as Cat] as number[][]),  pickI = o.i ?? (list.length > 1 ? ((this.lastI[cat] ?? 0) + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length : 0), [off, len] = list[pickI] as [number, number], s = c.createBufferSource(), gn = c.createGain(), lp = c.createBiquadFilter(), sp = this.spatial && o.x !== undefined && o.z !== undefined, pn = sp ? this.panner() : c.createStereoPanner(), send = c.createGain(); this.lastI[cat] = pickI; s.buffer = b; s.playbackRate.value = o.rate ?? 0.93 + Math.random() * 0.14; lp.type = "lowpass"; lp.frequency.value = cut; gn.gain.value = g; send.gain.value = wet; const at = sp ? { pn: pn as Ear, gn, g: g * (1 + (Math.hypot(o.x! - this.lx, o.z! - this.lz) / 9) ** 1.7), x: o.x!, y: o.y ?? 0, z: o.z! } : null; if (at) { this.aim(at.pn, at.x, at.y, at.z); if (len > 0.5) this.live.add(at); } else (pn as StereoPannerNode).pan.value = pan;
    s.connect(lp); lp.connect(gn); gn.connect(pn); ((pn as Ear).side ?? pn).connect(this.bus[o.bus ?? "sfx"]); gn.connect(send); send.connect(this.rev); this.voices++; s.onended = () => { this.voices--; if (at) this.live.delete(at); for (const n of [s, lp, gn, pn, send]) n.disconnect(); (pn as Ear).side?.disconnect(); }; s.start(t + (o.delay ?? 0), off, len);
  }
  frame(s: { rpm: number; gas: number; speed: number; slip: number; rain: number; wind: number; panic: number; alive: number; menu: boolean; danger: number; tone?: number; inside?: boolean; chase?: number; heli?: number; saw?: number; fire?: number }) {
    const c = this.ctx; if (!c || !this.noise) return; const t = c.currentTime; if (t - this.tick < 0.06 && t >= this.tick) return; this.tick = t; const to = (p: AudioParam | undefined, v: number, k = 0.08) => p?.setTargetAtTime(v, t, k), L = this.loops, r = s.rpm, m = s.menu ? 0 : s.alive;
    const tone = s.tone ?? 1, shut = s.inside ? 1 : 0, chase = s.chase ?? 0; const rpm = 760 + r * 3300, load = s.gas; RPM.forEach((q, i) => { // neighbouring layers cross-fade by pitch, each stays close to its own speed
      const l = L[`engine${i}`]; if (!l) return; const x = Math.log(rpm / q), lo = i ? Math.log(q / RPM[i - 1]!) : 9, hi = i < 3 ? Math.log(RPM[i + 1]! / q) : 9, w = Math.cos((Math.min(1, x < 0 ? -x / lo : x / hi) * Math.PI) / 2); to(l.gain.gain, m * w * (0.16 + 0.17 * load) * this.mix.engine, 0.05); to(l.src.playbackRate, (rpm / q) * tone, 0.04); to(l.lp.frequency, (700 + load * 4200 + r * 2600) * (shut ? 0.5 : 1), 0.1);
    });
    const sp = Math.abs(s.speed); to(this.whine.osc.frequency, 60 + sp * 46, 0.06); to(this.whine.gain.gain, m * clamp(sp / 16, 0, 1) * 0.012 * (0.5 + load));
    const roll = clamp(Math.abs(s.speed) / 20, 0, 1), skid = clamp((s.slip - 1.4) / 4, 0, 1); to(this.noise.gain.gain, m * (roll * roll * 0.13 * (0.5 + s.rain) + skid * 0.13)); to(this.noise.lp.frequency, 700 + roll * 3600 + skid * 1500);
    to(L.rain?.gain.gain, (Math.min(1, s.rain * 12) * 0.16 + s.rain * 0.85) * this.mix.rain, 0.4); to(L.rain?.lp.frequency, shut ? 1900 : 3500 + s.rain * 9000, 0.4); to(L.heli?.gain.gain, s.heli ?? 0, 0.3); to(L.saw?.gain.gain, (s.saw ?? 0) * 0.1, 0.15); if (s.fire !== undefined) to(L.fire?.gain.gain, s.fire, 0.3); to(L.chase?.gain.gain, chase * 0.8, 1.4); to(L.wind?.gain.gain, (0.16 + s.wind * 0.3 + roll * 0.18) * this.mix.wind, 0.5); to(L.panic?.gain.gain, s.panic, 1); to(L.music?.gain.gain, (0.68 + s.danger * 0.3) * (1 - chase * 0.85), 1.2); to(L.music?.lp.frequency, 1500 + s.danger ** 1.5 * 15000, 1.2); to(this.duck.gain, 1 - this.muffled * 0.6, 0.15);
  }
  /** Lets a sound start right away although the same one was just heard. */
  free(cat: string) { delete this.last[cat]; }
  suspend(v: boolean) { if (this.ctx) void (v ? this.ctx.suspend() : this.ctx.resume()); }
}
