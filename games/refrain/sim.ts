// The whole rule set, with no DOM and no audio, so tools/bot.ts can play
// thousands of runs in Node. One step() is 1/60 s. World width is always 360.

export const W = 360;
export const TPS = 60;
export const STEPS = 64; // sixteenth notes in one loop (4 bars)
export const SPEED = 152;
export const MAX_GHOSTS = 12;

export type Rule = "pillars" | "wrap" | "bar" | "mirror" | "well" | "rings" | "dark" | "reverse";
export const RULES: Rule[] = ["pillars", "bar", "mirror", "rings", "well", "dark", "wrap", "reverse"];
export type Card = "heart" | "forget" | "magnet" | "small" | "swift" | "charge" | "long" | "extra" | "gold" | "soft";
export const CARDS: Card[] = ["heart", "forget", "magnet", "small", "swift", "charge", "long", "extra", "gold", "soft"];

export type Note = { step: number; deg: number };
export type Ghost = { path: Float32Array; len: number; notes: Note[]; loop: number; dead: boolean; near: number };
export type Light = { x: number; y: number; age: number; gold: boolean };
export type Pillar = { x: number; y: number; r: number };
export type Event =
  | { e: "note"; x: number; y: number; deg: number; step: number; gold: boolean; gain: number }
  | { e: "near"; x: number; y: number }
  | { e: "hit"; x: number; y: number }
  | { e: "flash"; x: number; y: number }
  | { e: "ready" }
  | { e: "erase"; x: number; y: number; loop: number; gain: number }
  | { e: "loop"; loop: number }
  | { e: "cards"; cards: Card[]; rule: Rule }
  | { e: "win" }
  | { e: "over" };

export type Setup = {
  height: number;
  loopTicks: number;
  rules: Rule[];
  /** Notes to collect to win; 0 means an endless run with cards. */
  target: number;
  seed: number;
};

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where a ghost is at tick t, or null past the end of an unfinished recording. */
export function ghostAt(g: Ghost, t: number, L: number, reverse: boolean, out: { x: number; y: number }): boolean {
  const i = reverse ? L - 1 - t : t;
  if (i < 0 || i >= g.len) return false;
  out.x = g.path[i * 2];
  out.y = g.path[i * 2 + 1];
  return true;
}

const P = { x: 0, y: 0 };
const TAU = Math.PI * 2;
export const RING_GAP = 0.82; // half-width of each of the two opposite gaps, radians
/** Angle from the nearest gap of a ring. */
export function gapOff(angle: number, gap: number): number {
  const a = ((((angle - gap) % Math.PI) + Math.PI) % Math.PI);
  return Math.min(a, Math.PI - a);
}
export const BAR_IN = 46;
export const BAR_OUT = 158;

export class Sim {
  readonly H: number;
  readonly L: number;
  readonly endless: boolean;
  readonly setup: Setup;
  rules: Rule[];
  t = 0;
  loop = 0;
  x: number;
  y: number;
  dir = -Math.PI / 2;
  want: number | null = null;
  hearts = 3;
  notes = 0;
  score = 0;
  erased = 0;
  nears = 0;
  hits = 0;
  charge = 0;
  flash = 0;
  safe = 0;
  state: "play" | "cards" | "over" | "win" = "play";
  ghosts: Ghost[] = [];
  /** Every recording of the run, erased ones too: the picture and the tune. */
  all: Ghost[] = [];
  rec: Ghost;
  lights: Light[] = [];
  pillars: Pillar[] = [];
  events: Event[] = [];
  offer: Card[] = [];
  nextRule: Rule = "pillars";
  // Things the cards change.
  reach = 24; hitR = 12.5; speed = SPEED; perNote = 1 / 9; flashTicks = 200; lightCount = 3; grace = 42; goldEvery = 0;
  private rnd: () => number;
  private bag: Rule[] = [];

  constructor(setup: Setup) {
    this.setup = setup;
    this.H = setup.height;
    this.L = setup.loopTicks;
    this.endless = setup.target === 0;
    this.rules = [...setup.rules];
    this.rnd = rng(setup.seed);
    this.x = W / 2;
    this.y = this.H * 0.72;
    this.rec = this.fresh();
    this.pillars = this.makePillars();
    while (this.lights.length < this.lightCount) this.addLight();
  }

  has(r: Rule) { return this.rules.includes(r); }
  /** With the "reverse" rule every second loop plays the past backwards. */
  get reversed() { return this.has("reverse") && this.loop % 2 === 1; }

  private fresh(): Ghost {
    return { path: new Float32Array(this.L * 2), len: 0, notes: [], loop: this.loop, dead: false, near: 0 };
  }

  private makePillars(): Pillar[] {
    const { H } = this;
    const flip = this.rnd() < 0.5 ? 1 : -1;
    const at = (dx: number, dy: number, r: number) => ({ x: W / 2 + dx * flip, y: H / 2 + dy * H, r });
    return [at(-85, -0.24, 26), at(85, -0.08, 20), at(-85, 0.1, 20), at(85, 0.26, 26)];
  }

  private addLight() {
    const { rnd, H } = this;
    for (let i = 0; i < 40; i++) {
      const x = 26 + rnd() * (W - 52), y = 26 + rnd() * (H - 52);
      const lax = i > 30;
      if (Math.hypot(x - this.x, y - this.y) < 90 && !lax) continue;
      if (this.lights.some((l) => Math.hypot(l.x - x, l.y - y) < 80) && !lax) continue;
      if (this.has("pillars") && this.pillars.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + 20)) continue;
      const mid = Math.hypot(x - W / 2, y - H / 2);
      if ((this.has("well") || this.has("rings")) && mid < 75) continue;
      const n = this.notes + this.lights.length + 1;
      this.lights.push({ x, y, age: 0, gold: this.goldEvery > 0 && n % this.goldEvery === 0 });
      return;
    }
  }

  /** The Flash: phantoms can be touched and erased while it lasts. */
  useFlash(): boolean {
    if (this.state !== "play" || this.charge < 1 || this.flash > 0) return false;
    this.charge = 0;
    this.flash = this.flashTicks;
    this.events.push({ e: "flash", x: this.x, y: this.y });
    return true;
  }

  private addCharge(v: number) {
    if (this.flash > 0 || this.charge >= 1) return;
    this.charge = Math.min(1, this.charge + v);
    if (this.charge > 0.999) { this.charge = 1; this.events.push({ e: "ready" }); }
  }

  barAngle(t = this.t) { return (t / this.L) * TAU; }

  /** Rings start every two bars and live for two bars. */
  ring(t = this.t): { r: number; gap: number; live: boolean } {
    const half = this.L / 2, k = Math.floor(t / half), f = (t % half) / half;
    const gap = ((k * 0.37 + this.loop * 0.21) % 1) * TAU;
    return { r: 30 + f * 330, gap, live: f > 0.12 };
  }

  step() {
    if (this.state !== "play") return;
    const { H, L } = this, dt = 1 / TPS;

    if (this.want !== null) {
      let d = (this.want - this.dir) % TAU;
      if (d > Math.PI) d -= TAU;
      if (d < -Math.PI) d += TAU;
      const m = 10.5 * dt;
      this.dir += Math.max(-m, Math.min(m, d));
    }
    this.x += Math.cos(this.dir) * this.speed * dt;
    this.y += Math.sin(this.dir) * this.speed * dt;

    const cx = W / 2, cy = H / 2;
    if (this.has("well")) {
      const dx = cx - this.x, dy = cy - this.y, d = Math.hypot(dx, dy) || 1;
      const pull = Math.min(70, 7000 / d) * dt;
      this.x += (dx / d) * pull;
      this.y += (dy / d) * pull;
    }
    if (this.has("pillars")) for (const p of this.pillars) {
      const dx = this.x - p.x, dy = this.y - p.y, d = Math.hypot(dx, dy) || 1, r = p.r + 8;
      if (d < r) { this.x = p.x + (dx / d) * r; this.y = p.y + (dy / d) * r; }
    }
    if (this.has("wrap")) {
      this.x = (this.x + W) % W;
      this.y = (this.y + H) % H;
    } else {
      this.x = Math.max(8, Math.min(W - 8, this.x));
      this.y = Math.max(8, Math.min(H - 8, this.y));
    }
    this.rec.path[this.t * 2] = this.x;
    this.rec.path[this.t * 2 + 1] = this.y;
    this.rec.len = this.t + 1;

    if (this.flash > 0) this.flash--;
    if (this.safe > 0) this.safe--;

    for (let i = this.lights.length - 1; i >= 0; i--) {
      const l = this.lights[i];
      l.age++;
      if (Math.hypot(l.x - this.x, l.y - this.y) < this.reach) { this.lights.splice(i, 1); this.collect(l); }
    }
    while (this.lights.length < this.lightCount) this.addLight();
    if ((this.state as string) !== "play") return;

    this.touchGhosts();
    if ((this.state as string) === "play") this.touchHazards(cx, cy);
    if ((this.state as string) !== "play") return;

    if (++this.t >= L) this.endLoop();
  }

  private collect(l: Light) {
    const step = Math.min(STEPS - 1, Math.ceil((this.t / this.L) * STEPS + 0.1));
    const deg = Math.max(0, Math.min(9, Math.floor((1 - l.y / this.H) * 10)));
    const gain = (1 + this.ghosts.length) * (l.gold ? 3 : 1);
    this.rec.notes.push({ step, deg });
    this.notes++;
    this.score += gain;
    this.addCharge(this.perNote);
    this.events.push({ e: "note", x: l.x, y: l.y, deg, step, gold: l.gold, gain });
    if (this.setup.target && this.notes >= this.setup.target) this.finish("win");
  }

  private touchGhosts() {
    const twins = this.has("mirror") ? 2 : 1;
    const rev = this.reversed;
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i];
      if (g.near > 0) g.near--;
      if (this.t < this.grace || !ghostAt(g, this.t, this.L, rev, P)) continue;
      for (let m = 0; m < twins; m++) {
        const gx = m ? W - P.x : P.x;
        const d = Math.hypot(gx - this.x, P.y - this.y);
        if (this.flash > 0) {
          if (d < 25) {
            g.dead = true;
            this.ghosts.splice(i, 1);
            this.erased++;
            const gain = 5 + this.ghosts.length;
            this.score += gain;
            this.events.push({ e: "erase", x: gx, y: P.y, loop: g.loop, gain });
            break;
          }
        } else if (this.safe === 0) {
          if (d < this.hitR) { this.hurt(); return; }
          if (d < 27 && g.near === 0) {
            g.near = 50;
            this.nears++;
            this.score++;
            this.addCharge(this.perNote * 0.6);
            this.events.push({ e: "near", x: (gx + this.x) / 2, y: (P.y + this.y) / 2 });
          }
        }
      }
    }
  }

  private touchHazards(cx: number, cy: number) {
    if (this.safe > 0 || this.flash > 0) return;
    const dx = this.x - cx, dy = this.y - cy, d = Math.hypot(dx, dy);
    if (this.has("well") && d < 20) return this.hurt();
    if (this.has("bar") && !(this.loop === 0 && this.t < 60)) {
      const a = this.barAngle(), along = Math.abs(dx * Math.cos(a) + dy * Math.sin(a)), off = Math.abs(dy * Math.cos(a) - dx * Math.sin(a));
      if (off < 8 && along > BAR_IN && along < BAR_OUT) return this.hurt();
    }
    if (this.has("rings")) {
      const k = this.ring();
      if (k.live && Math.abs(d - k.r) < 7) {
        if (gapOff(Math.atan2(dy, dx), k.gap) > RING_GAP) this.hurt();
      }
    }
  }

  private hurt() {
    this.hearts--;
    this.hits++;
    this.safe = 95;
    this.events.push({ e: "hit", x: this.x, y: this.y });
    if (this.hearts <= 0) this.finish("over");
  }

  private finish(s: "win" | "over") {
    this.state = s;
    this.all.push(this.rec);
    this.events.push({ e: s });
  }

  private endLoop() {
    this.ghosts.push(this.rec);
    this.all.push(this.rec);
    if (this.ghosts.length > MAX_GHOSTS) this.ghosts.shift();
    for (const g of this.ghosts) g.near = 0;
    this.t = 0;
    this.loop++;
    this.rec = this.fresh();
    this.events.push({ e: "loop", loop: this.loop });
    if (this.endless && this.loop % 3 === 0) this.offerCards();
  }

  private offerCards() {
    const pool = CARDS.filter((c) => !(c === "heart" && this.hearts >= 4) && !(c === "gold" && this.goldEvery === 3) && !(c === "extra" && this.lightCount >= 5) && !(c === "small" && this.hitR < 9));
    this.offer = [];
    while (this.offer.length < 3) this.offer.push(pool.splice(Math.floor(this.rnd() * pool.length), 1)[0]);
    // A hurt player always gets a way back.
    if (this.hearts === 1 && !this.offer.includes("heart")) this.offer[0] = "heart";
    if (!this.bag.length) {
      this.bag = [...RULES];
      for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; }
    }
    this.nextRule = this.bag.pop()!;
    this.state = "cards";
    this.events.push({ e: "cards", cards: this.offer, rule: this.nextRule });
  }

  take(c: Card) {
    if (this.state !== "cards") return;
    if (c === "heart") this.hearts = Math.min(4, this.hearts + 1);
    if (c === "forget") for (const g of this.ghosts.splice(0, 3)) g.dead = true;
    if (c === "magnet") this.reach += 14;
    if (c === "small") this.hitR *= 0.82;
    if (c === "swift") this.speed *= 1.12;
    if (c === "charge") this.perNote *= 1.4;
    if (c === "long") this.flashTicks += 90;
    if (c === "extra") this.lightCount++;
    if (c === "gold") this.goldEvery = this.goldEvery ? 3 : 5;
    if (c === "soft") this.grace += 50;
    // From the seventh change on, two rules act at once.
    this.rules = this.loop >= 18 && this.rules.length ? [this.rules[this.rules.length - 1], this.nextRule] : [this.nextRule];
    if (this.has("pillars")) {
      this.pillars = this.makePillars();
      this.lights = this.lights.filter((l) => !this.pillars.some((p) => Math.hypot(p.x - l.x, p.y - l.y) < p.r + 20));
    }
    if (this.has("well") || this.has("rings")) this.lights = this.lights.filter((l) => Math.hypot(l.x - W / 2, l.y - this.H / 2) > 75);
    this.safe = 60;
    this.state = "play";
  }

  /** Notes that sound on a sixteenth. Past the loop's end, the current take counts too. */
  notesAt(step: number, each: (n: Note, age: number, g: Ghost) => void) {
    const next = step >= STEPS;
    const rev = this.has("reverse") && (this.loop + (next ? 1 : 0)) % 2 === 1;
    const s = rev ? STEPS - 1 - (step % STEPS) : step % STEPS;
    const n = this.ghosts.length;
    for (let i = 0; i < n; i++) for (const k of this.ghosts[i].notes) if (k.step === s) each(k, n - i, this.ghosts[i]);
    if (next) for (const k of this.rec.notes) if (k.step === s) each(k, 0, this.rec);
  }
}
