// Canvas 2D only. The trick that keeps it cheap: finished paths are painted once
// into the "plate" canvas, like a long-exposure photo, and then copied as one image.
// Glows are pre-made sprites; there is no shadowBlur and no filter anywhere.
import { BAR_IN, BAR_OUT, RING_GAP, STEPS, W, ghostAt, type Ghost, type Sim } from "./sim";
import type { Voice } from "./tracks";

const TAU = Math.PI * 2;
const P = { x: 0, y: 0 };
export const col = (h: number, l = 65, a = 1) => `hsl(${h} 95% ${l}% / ${a})`;

const glows = new Map<number, HTMLCanvasElement>();
/** hue -1 is white. */
function glow(h: number): HTMLCanvasElement {
  let c = glows.get(h);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  const k = (l: number, a: number) => (h < 0 ? `rgb(170 205 255 / ${a})` : col(h, l, a));
  r.addColorStop(0, k(80, 0.7)); r.addColorStop(0.2, k(64, 0.26)); r.addColorStop(0.5, k(56, 0.07)); r.addColorStop(1, k(50, 0));
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  glows.set(h, c);
  return c;
}

type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; hue: number };
type Pop = { x: number; y: number; r: number; to: number; life: number; hue: number };
type Word = { x: number; y: number; s: string; life: number; hue: number };

/** Strokes a recorded path; `from`/`to` are ticks. Breaks where the path wraps round an edge. */
export function trace(g: CanvasRenderingContext2D, p: Float32Array, from: number, to: number, stride = 2) {
  g.beginPath();
  let px = p[from * 2], py = p[from * 2 + 1];
  g.moveTo(px, py);
  for (let i = from + stride; i < to; i += stride) {
    const x = p[i * 2], y = p[i * 2 + 1];
    if (Math.abs(x - px) > 60 || Math.abs(y - py) > 60) g.moveTo(x, y); else g.lineTo(x, y);
    px = x; py = y;
  }
  g.stroke();
}

export class Painter {
  readonly g: CanvasRenderingContext2D;
  readonly plate = document.createElement("canvas");
  private pg: CanvasRenderingContext2D;
  scale = 1; ox = 0; oy = 0; H = 620;
  cw = 0; ch = 0;
  ratio = 2;
  hues: number[] = [190];
  voice!: Voice;
  sparks: Spark[] = [];
  pops: Pop[] = [];
  words: Word[] = [];
  shake = 0;
  hurtGlow = 0;
  calm = false;
  readonly cv: HTMLCanvasElement;

  constructor(cv: HTMLCanvasElement) {
    this.cv = cv;
    this.g = cv.getContext("2d", { alpha: false })!;
    this.pg = this.plate.getContext("2d")!;
  }

  hue(loop: number) { return this.hues[loop % this.hues.length]; }

  /** Fits a W x H arena under the HUD. `H` stays put during a run. */
  fit(cw: number, ch: number, top: number, bottom: number, H: number) {
    this.cw = cw; this.ch = ch; this.H = H;
    const r = Math.min(this.ratio, window.devicePixelRatio || 1);
    this.cv.width = Math.round(cw * r); this.cv.height = Math.round(ch * r);
    this.scale = Math.min((cw - 16) / W, (ch - top - bottom) / H);
    this.ox = (cw - W * this.scale) / 2;
    this.oy = top + (ch - top - bottom - H * this.scale) / 2;
    this.g.setTransform(r, 0, 0, r, 0, 0);
  }

  wipe() {
    this.plate.width = Math.round(W * 1.5); this.plate.height = Math.round(this.H * 1.5);
    this.pg.scale(1.5, 1.5);
    this.pg.lineCap = "round"; this.pg.lineJoin = "round";
    this.pg.globalCompositeOperation = "lighter";
    this.sparks = []; this.pops = []; this.words = []; this.shake = 0; this.hurtGlow = 0;
  }

  /** Adds the newest bit of a path to the plate. */
  expose(gh: Ghost, from: number, to: number) {
    if (to - from < 2) return;
    this.ink(this.pg, gh, from, to, 1);
  }

  private ink(g: CanvasRenderingContext2D, gh: Ghost, from: number, to: number, k: number) {
    const h = this.hue(gh.loop);
    g.strokeStyle = col(h, 55, 0.1 * k); g.lineWidth = 9; trace(g, gh.path, from, to, 1);
    g.strokeStyle = col(h, 66, 0.5 * k); g.lineWidth = 1.4; trace(g, gh.path, from, to, 1);
  }

  repaint(all: Ghost[]) { this.wipe(); for (const gh of all) this.ink(this.pg, gh, 0, gh.len, 1); }

  burst(x: number, y: number, hue: number, n: number, v = 130) {
    for (let i = 0; i < n && this.sparks.length < 140; i++) {
      const a = Math.random() * TAU, s = v * (0.3 + Math.random() * 0.8), m = 0.35 + Math.random() * 0.4;
      this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: m, max: m, hue });
    }
  }
  pop(x: number, y: number, hue: number, to: number, life = 0.45) { this.pops.push({ x, y, r: 6, to, life, hue }); }
  word(x: number, y: number, s: string, hue: number) { if (this.words.length < 8) this.words.push({ x, y, s, life: 0.8, hue }); }

  frame(sim: Sim, dt: number, beat: number, mode: "play" | "replay" | "wait" | "home") {
    const { g, H } = this;
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.fillStyle = "#000"; g.fillRect(0, 0, this.cw, this.ch);
    this.shake = Math.max(0, this.shake - dt * 3);
    const q = this.calm ? 0 : this.shake * 7;
    g.save();
    g.translate(this.ox + (Math.random() - 0.5) * q, this.oy + (Math.random() - 0.5) * q);
    g.scale(this.scale, this.scale);

    const replay = mode === "replay" || mode === "home", h0 = this.hue(sim.loop);
    g.globalAlpha = replay ? 0.95 : sim.has("dark") ? 0.12 : 0.3;
    g.drawImage(this.plate, 0, 0, W, H);
    g.globalAlpha = 1;
    if (mode !== "home") this.frameLine(sim, h0, beat);

    g.save();
    g.beginPath(); g.rect(-1, -1, W + 2, H + 2); g.clip();
    g.lineCap = "round"; g.lineJoin = "round";
    if (!replay) this.hazards(sim, beat);
    g.globalCompositeOperation = "lighter";
    if (!replay) this.lights(sim, beat);
    this.ghosts(sim, beat, replay);
    if (!replay) this.player(sim, beat);
    this.effects(dt);
    g.restore();
    g.globalCompositeOperation = "source-over";
    if (mode !== "home") this.sequencer(sim, h0, replay);
    g.restore();

    if (this.hurtGlow > 0) {
      this.hurtGlow = Math.max(0, this.hurtGlow - dt * 1.8);
      g.fillStyle = col(350, 50, this.hurtGlow * 0.28); g.fillRect(0, 0, this.cw, this.ch);
    }
  }

  private frameLine(sim: Sim, h: number, beat: number) {
    const { g, H } = this;
    g.strokeStyle = sim.flash > 0 ? `rgb(255 255 255 / ${0.4 + beat * 0.3})` : col(h, 60, 0.2 + beat * 0.25);
    g.lineWidth = 1.2;
    if (sim.has("wrap")) g.setLineDash([3, 9]);
    g.beginPath(); g.roundRect(0, 0, W, H, sim.has("wrap") ? 2 : 10); g.stroke();
    g.setLineDash([]);
  }

  /** The strip above the arena: the loop as a row of notes with a moving playhead. */
  private sequencer(sim: Sim, h: number, replay: boolean) {
    const { g } = this, y = -9, k = W / STEPS, rev = sim.reversed;
    g.fillStyle = "rgb(255 255 255 / 0.12)";
    for (let i = 0; i < STEPS; i += 4) g.fillRect(i * k, y, i % 16 ? 1 : 2, i % 16 ? 3 : 5);
    const row = (gh: Ghost, now: boolean) => {
      g.fillStyle = col(this.hue(gh.loop), now ? 80 : 62, now ? 1 : 0.75);
      for (const n of gh.notes) g.fillRect((rev && !now ? STEPS - 1 - n.step : n.step) * k, y - 3 - n.deg * 1.1, 3, 3);
    };
    for (const gh of sim.ghosts) row(gh, false);
    if (!replay) row(sim.rec, true);
    g.fillStyle = col(h, 75); g.fillRect((sim.t / sim.L) * W - 1, y - 14, 2, 19);
  }

  private hazards(sim: Sim, beat: number) {
    const { g, H } = this, cx = W / 2, cy = H / 2;
    if (sim.has("pillars")) for (const p of sim.pillars) {
      g.fillStyle = "#0b0e16"; g.strokeStyle = "rgb(190 205 235 / 0.55)"; g.lineWidth = 1.5;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill(); g.stroke();
      g.strokeStyle = "rgb(190 205 235 / 0.16)"; g.beginPath(); g.arc(p.x, p.y, p.r * (0.45 + beat * 0.2), 0, TAU); g.stroke();
    }
    if (sim.has("well")) {
      const s = sim.t / sim.L;
      for (let i = 0; i < 4; i++) {
        const f = 1 - ((s * 8 + i / 4) % 1);
        g.strokeStyle = `rgb(190 160 255 / ${(1 - f) * 0.4})`; g.lineWidth = 1;
        g.beginPath(); g.arc(cx, cy, 16 + f * 90, 0, TAU); g.stroke();
      }
      g.fillStyle = "#000"; g.strokeStyle = "#ff5a7a"; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, 14, 0, TAU); g.fill(); g.stroke();
    }
    if (sim.has("bar")) {
      const a = sim.barAngle();
      g.save(); g.translate(cx, cy); g.rotate(a);
      for (const s of [1, -1]) {
        g.strokeStyle = "rgb(255 70 105 / 0.25)"; g.lineWidth = 12; g.beginPath(); g.moveTo(s * BAR_IN, 0); g.lineTo(s * BAR_OUT, 0); g.stroke();
        g.strokeStyle = "#ff8aa2"; g.lineWidth = 2.5; g.stroke();
        // Shows which way it turns.
        g.strokeStyle = "rgb(255 90 122 / 0.22)"; g.lineWidth = 1; g.beginPath();
        g.arc(0, 0, BAR_OUT, s > 0 ? 0 : Math.PI, (s > 0 ? 0 : Math.PI) + 0.5); g.stroke();
      }
      g.restore();
    }
    if (sim.has("rings")) {
      const k = sim.ring(), fade = Math.min(1, (360 - k.r) / 50) * (k.live ? 1 : 0.35);
      for (const s of [0, Math.PI]) {
        g.beginPath(); g.arc(cx, cy, k.r, k.gap + s + RING_GAP, k.gap + s + Math.PI - RING_GAP);
        g.strokeStyle = `rgb(255 70 105 / ${0.25 * fade})`; g.lineWidth = 11; g.stroke();
        g.strokeStyle = `rgb(255 138 162 / ${fade})`; g.lineWidth = 2.5; g.stroke();
      }
      // The next ring's openings, shown early in the middle.
      const nx = sim.ring((sim.t + sim.L / 2) % sim.L);
      g.strokeStyle = "rgb(255 90 122 / 0.45)"; g.lineWidth = 2;
      for (const s of [0, Math.PI]) { g.beginPath(); g.arc(cx, cy, 13, nx.gap + s + RING_GAP, nx.gap + s + Math.PI - RING_GAP); g.stroke(); }
    }
  }

  private lights(sim: Sim, beat: number) {
    const { g } = this;
    for (const l of sim.lights) {
      const k = Math.min(1, l.age / 14), h = l.gold ? 48 : -1, r = (l.gold ? 8 : 6) * k * (1 + beat * 0.25);
      const s = (34 + beat * 14) * k * (l.gold ? 1.4 : 1);
      g.drawImage(glow(h), l.x - s, l.y - s, s * 2, s * 2);
      g.fillStyle = l.gold ? "#ffe08a" : "#fff";
      g.beginPath(); g.moveTo(l.x, l.y - r * 1.4); g.lineTo(l.x + r, l.y); g.lineTo(l.x, l.y + r * 1.4); g.lineTo(l.x - r, l.y); g.fill();
    }
  }

  private ghosts(sim: Sim, beat: number, replay: boolean) {
    const { g } = this, L = sim.L, t = sim.t, rev = sim.reversed;
    const twins = sim.has("mirror") && !replay ? 2 : 1;
    const soft = replay ? 1 : Math.min(1, (t + 8) / Math.max(20, sim.grace));
    const scared = sim.flash > 0 && (sim.flash > 50 || sim.flash % 12 < 6);
    for (const gh of replay ? sim.all : sim.ghosts) {
      const h = this.hue(gh.loop), i = rev ? L - 1 - t : t;
      for (let m = 0; m < twins; m++) {
        if (m) { g.save(); g.translate(W, 0); g.scale(-1, 1); }
        if (ghostAt(gh, t, L, rev, P)) {
          const { x, y } = P;
          let a = soft;
          if (sim.has("dark") && !replay) {
            const d = Math.hypot((m ? W - x : x) - sim.x, y - sim.y);
            a *= Math.max(0.1 + beat * 0.45, Math.min(1, (150 - d) / 60));
          }
          const lo = Math.max(0, rev ? i : i - 34), hi = Math.min(gh.len, rev ? i + 34 : i + 1), mid = (lo + hi) >> 1;
          g.lineWidth = 5; g.strokeStyle = col(h, 60, 0.16 * a); trace(g, gh.path, lo, hi, 3);
          g.lineWidth = 2; g.strokeStyle = col(h, 68, 0.75 * a); if (rev) trace(g, gh.path, lo, mid, 3); else trace(g, gh.path, mid, hi, 3);
          if (!replay) {
            // Where it is about to go: this is what makes dodging fair.
            g.fillStyle = col(h, 75, 0.6 * a);
            for (let q = 8; q <= 32; q += 8) if (ghostAt(gh, t + q, L, rev, P)) g.fillRect(P.x - 1, P.y - 1, 2, 2);
          }
          g.globalAlpha = a; g.drawImage(glow(scared ? -1 : h), x - 24, y - 24, 48, 48); g.globalAlpha = 1;
          g.lineWidth = 2.4; g.strokeStyle = scared ? `rgb(255 255 255 / ${a})` : col(h, 72, a);
          g.beginPath(); g.arc(x, y, scared ? 6 : 8, 0, TAU); g.stroke();
        }
        // Just before the loop closes, show where every phantom will appear.
        if (!replay && L - t < 55) {
          const f = (L - t) / 55, nextRev = sim.has("reverse") && (sim.loop + 1) % 2 === 1;
          if (ghostAt(gh, 0, L, nextRev, P)) { g.lineWidth = 1.5; g.strokeStyle = col(h, 70, 1 - f); g.beginPath(); g.arc(P.x, P.y, 9 + f * 26, 0, TAU); g.stroke(); }
        }
        if (m) g.restore();
      }
    }
    if (!replay && L - t < 55) {
      const f = (L - t) / 55, p = sim.rec.path, rv = sim.has("reverse") && (sim.loop + 1) % 2 === 1;
      if (!rv) { g.lineWidth = 1.5; g.strokeStyle = `rgb(255 255 255 / ${1 - f})`; g.beginPath(); g.arc(p[0], p[1], 9 + f * 26, 0, TAU); g.stroke(); }
    }
  }

  private player(sim: Sim, beat: number) {
    const { g } = this, { x, y } = sim, v = this.voice;
    if (sim.safe > 0 && sim.safe % 14 < 6) return;
    const n = sim.t, p = sim.rec.path, lo = Math.max(0, n - 44), h = v.hue;
    if (n > 3) {
      if (v.trail === "ribbon") { g.lineWidth = 11; g.strokeStyle = col(h, 55, 0.28); trace(g, p, lo, n, 2); }
      if (v.trail === "dash") g.setLineDash([5, 6]);
      if (v.trail === "beads") {
        for (let i = n - 5; i > lo; i -= 6) { const f = (i - lo) / 44; g.fillStyle = col(h, 70, f); g.beginPath(); g.arc(p[i * 2], p[i * 2 + 1], 1 + 2.6 * f, 0, TAU); g.fill(); }
      } else if (v.trail === "twin") {
        for (const s of [3.5, -3.5]) { g.save(); g.translate(-Math.sin(sim.dir) * s, Math.cos(sim.dir) * s); g.lineWidth = 1.6; g.strokeStyle = col(h, 72, 0.7); trace(g, p, lo, n, 2); g.restore(); }
      } else {
        g.lineWidth = 5; g.strokeStyle = col(h, 62, 0.35); trace(g, p, lo, n, 2);
        g.lineWidth = 2.6; g.strokeStyle = col(h, 82, 0.9); trace(g, p, Math.max(lo, n - 22), n, 2);
      }
      g.setLineDash([]);
    }
    const s = sim.flash > 0 ? 54 + beat * 12 : 34;
    g.drawImage(glow(-1), x - s, y - s, s * 2, s * 2);
    g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 6.2, 0, TAU); g.fill();
    const c = sim.flash > 0 ? sim.flash / sim.flashTicks : sim.charge;
    if (c > 0) {
      const full = sim.charge >= 1 || sim.flash > 0;
      g.lineWidth = full ? 2.6 : 1.8; g.strokeStyle = full ? "#ffe08a" : "rgb(255 224 138 / 0.6)";
      g.beginPath(); g.arc(x, y, 14 + (full ? beat * 3 : 0), -Math.PI / 2, -Math.PI / 2 + c * TAU); g.stroke();
    }
  }

  private effects(dt: number) {
    const { g } = this;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      if ((s.life -= dt) <= 0) { this.sparks[i] = this.sparks[this.sparks.length - 1]; this.sparks.pop(); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.96; s.vy *= 0.96;
      g.fillStyle = col(s.hue, 72, s.life / s.max); g.fillRect(s.x - 1.2, s.y - 1.2, 2.4, 2.4);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      if ((p.life -= dt) <= 0) { this.pops.splice(i, 1); continue; }
      p.r += (p.to - p.r) * Math.min(1, dt * 9);
      g.strokeStyle = col(p.hue, 72, Math.min(1, p.life * 3)); g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.stroke();
    }
    g.textAlign = "center"; g.font = "700 13px 'Unbounded Variable', sans-serif";
    for (let i = this.words.length - 1; i >= 0; i--) {
      const w = this.words[i];
      if ((w.life -= dt) <= 0) { this.words.splice(i, 1); continue; }
      g.fillStyle = col(w.hue, 80, Math.min(1, w.life * 2.5));
      g.fillText(w.s, Math.max(20, Math.min(W - 20, w.x)), Math.max(16, w.y - 16 - (0.8 - w.life) * 26));
    }
  }

  /** The run as a 1080x1920 poster. */
  poster(all: Ghost[], title: string, line: string, brand: string): string {
    const c = document.createElement("canvas"); c.width = 1080; c.height = 1920;
    const g = c.getContext("2d")!;
    g.fillStyle = "#000"; g.fillRect(0, 0, 1080, 1920);
    const k = Math.min(960 / W, 1440 / this.H);
    g.save(); g.translate((1080 - W * k) / 2, 90 + (1440 - this.H * k) / 2); g.scale(k, k);
    g.lineCap = "round"; g.lineJoin = "round"; g.globalCompositeOperation = "lighter";
    for (const gh of all) {
      this.ink(g, gh, 0, gh.len, 1.7);
      for (const n of gh.notes) { const i = Math.min(gh.len - 1, Math.floor((n.step / STEPS) * gh.path.length / 2)); if (i > 0) g.drawImage(glow(this.hue(gh.loop)), gh.path[i * 2] - 14, gh.path[i * 2 + 1] - 14, 28, 28); }
    }
    g.restore();
    g.fillStyle = "#fff"; g.font = "800 76px 'Unbounded Variable', sans-serif"; g.fillText(title, 64, 1690, 950);
    g.fillStyle = "rgb(255 255 255 / 0.65)"; g.font = "400 34px 'Unbounded Variable', sans-serif"; g.fillText(line, 64, 1752, 950);
    g.fillStyle = "#ffe08a"; g.font = "700 34px 'Unbounded Variable', sans-serif"; g.fillText(brand, 64, 1840);
    return c.toDataURL("image/jpeg", 0.9);
  }
}
