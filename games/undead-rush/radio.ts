import type { Sound } from "../first-night/sound";
import mist from "./assets/radio/mist-city.mp3?url";
import world from "./assets/radio/different-world.mp3?url";
import dead from "./assets/radio/already-dead.mp3?url";
import sopor from "./assets/radio/soporific.mp3?url";
import burn from "./assets/radio/slow-burn.mp3?url";
import anam from "./assets/radio/anamalie.mp3?url";
import roulette from "./assets/radio/roulette.mp3?url";
import dames from "./assets/radio/dames.mp3?url";
import kamo from "./assets/radio/kamogawa.mp3?url";
import dawn from "./assets/radio/lightless-dawn.mp3?url";

interface Song { url: string; title: string; by: string; lic: string; at: string }
const song = (url: string, title: string, by: string, lic: string, at: string): Song => ({ url, title, by, lic, at }), OGA = "https://opengameart.org/content/", KM = "https://incompetech.com/", BY4 = "CC BY 4.0", BY3 = "CC BY 3.0";
/** Licences ask for the author and the source: both are shown in the menu's credits. */
export const STATIONS: { fm: string; name: string; songs: Song[] }[] = [
  { fm: "88.1", name: "Night Drive", songs: [song(mist, "Mist City", "Section7", BY4, `${OGA}mist-city`), song(world, "A Different World by Night", "Nihilore", BY3, `${OGA}nihilore-ogg-loops-collection`)] },
  { fm: "94.5", name: "Basement", songs: [song(dead, "We Are Already Dead", "Nihilore", BY3, `${OGA}nihilore-ogg-loops-collection`), song(sopor, "Soporific", "Kevin MacLeod", BY4, KM)] },
  { fm: "101.3", name: "Rust", songs: [song(burn, "Slow Burn", "Kevin MacLeod", BY4, KM), song(anam, "Anamalie", "Kevin MacLeod", BY4, KM)] },
  { fm: "107.3", name: "Noir", songs: [song(roulette, "Deadly Roulette", "Kevin MacLeod", BY4, KM), song(dames, "Dances and Dames", "Kevin MacLeod", BY4, KM)] },
  { fm: "66.6", name: "Dead Air", songs: [song(dawn, "Lightless Dawn", "Kevin MacLeod", BY4, KM), song(kamo, "Kamogawa Nightbreak", "ruskerdax", "CC0", `${OGA}kamogawa-nightbreak`)] },
];
const LOUD = 0.9;

/** A car radio. Songs are streamed through <audio>, so a station costs no memory and nothing is fetched until it is tuned in. */
export class Radio {
  private el: HTMLAudioElement | null = null; private vol = 0; private goal = 0; private hiss: AudioBuffer | null = null; private spot = STATIONS.map(() => ({ n: 0, t: 0 })); private tuned = -1; private fails = 0; private held = false; private dumb = false;
  onSong: () => void = () => {};
  constructor(private sound: Sound, public at: number, public on: boolean) { if (!STATIONS[at]) this.at = 0; }
  get label() { const s = STATIONS[this.at]!; return `${s.fm} ${s.name}`; }
  get song() { const s = STATIONS[this.at]!.songs; return s[this.spot[this.at]!.n % s.length]!; }
  tune(at: number) { this.at = (at + STATIONS.length) % STATIONS.length; this.on = true; this.play(true); }
  power(on: boolean) { this.on = on; this.play(on); }
  /** Must first be called from a tap or a key press. */
  play(noisy = false) {
    const want = this.on ? this.at : -1; if (want === this.tuned) return; if (this.el && this.tuned >= 0) { this.spot[this.tuned]!.t = this.el.currentTime; this.el.pause(); } this.tuned = want; if (noisy) this.crackle(); if (want < 0) return;
    if (!this.el) { const e = (this.el = new Audio()); e.muted = this.dumb; e.preload = "auto"; e.onended = () => { const p = this.spot[this.tuned]; if (p) { p.n++; p.t = 0; this.start(0); } }; e.onplaying = () => (this.fails = 0); e.onerror = () => { const p = this.spot[this.tuned]; if (p && ++this.fails < 3) { p.n++; p.t = 0; this.start(0); } }; }
    this.start(noisy ? 0.35 : 0);
  }
  private start(wait: number) { const e = this.el!, p = this.spot[this.tuned]!, from = p.t; e.src = this.song.url; if (from > 1) e.onloadedmetadata = () => { e.currentTime = from; e.onloadedmetadata = null; }; this.vol = -wait; e.volume = 0; this.goal = LOUD; if (!this.held) e.play().catch((x: Error) => { if (x.name === "NotAllowedError") this.tuned = -1; }); this.onSong(); }
  /** Every frame: fades in, and makes room for explosions. */
  update(dt: number, calm: number) { const e = this.el; if (!e || this.tuned < 0) return; this.vol = Math.min(1, this.vol + dt * 1.6); const v = Math.max(0, this.vol) * this.goal * calm; if (Math.abs(e.volume - v) > 0.01) e.volume = v; }
  /** Silence asked for from outside: the song goes on, unheard. */
  mute(v: boolean) { this.dumb = v; if (this.el) this.el.muted = v; }
  hold(v: boolean) { this.held = v; if (!this.el || this.tuned < 0) return; if (v) this.el.pause(); else void this.el.play().catch(() => {}); }
  private crackle() {
    const c = this.sound.ctx, out = this.sound.port; if (!c || !out || this.dumb) return; if (!this.hiss) { const n = (c.sampleRate * 0.5) | 0, d = (this.hiss = c.createBuffer(1, n, c.sampleRate)).getChannelData(0); let g = 1; for (let i = 0; i < n; i++) { if (i % 900 === 0) g = 0.35 + Math.random() * 0.65; d[i] = (Math.random() * 2 - 1) * g; } }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.hiss; f.type = "bandpass"; f.Q.value = 0.7; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(1900, t + 0.4); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.04); g.gain.setValueAtTime(0.13, t + 0.28); g.gain.linearRampToValueAtTime(0, t + 0.48); s.connect(f); f.connect(g); g.connect(out); s.onended = () => g.disconnect(); s.start(t);
  }
}
