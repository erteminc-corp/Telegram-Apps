// The match. Every phone runs its own fighter and reports what it did; there is no server.
// A bullet belongs to the phone that fired it: that phone decides if it hit, the target's phone takes the damage.
// The host also runs the bots, the loot and the clock.
import { BARREL, DASH, GOAL, LOOT_TABLE, MATCH, NADE, PROTECT, RADIUS, RESPAWN, SPEED, WEAPONS, WEAPON_IDS, LOOT_KINDS, type LootKind, type WeaponId } from "./conf";
import { MAP, barrelUp, collide, ray, sees } from "./world";
import { think, type Brain } from "./bots";

export interface Fighter {
  id: number; name: string; bot: boolean; x: number; z: number; vx: number; vz: number; a: number;
  hp: number; ar: number; alive: boolean; dead: number; prot: number; kills: number; deaths: number; streak: number;
  gun: WeaponId; mag: number; pistolMag: number; main: WeaponId | null; mainMag: number; mainRest: number;
  cool: number; reload: number; dash: number; dashCool: number; dx: number; dz: number; nades: number;
  aiming: boolean; brain?: Brain; hurt: number; fired: number; here: boolean;
  net: { t: number; x: number; z: number; a: number; vx: number; vz: number }[];
}
export interface Bullet { x: number; z: number; dx: number; dz: number; left: number; w: WeaponId; by: number; born: number; ox: number; oz: number; dead: boolean }
export interface Nade { x: number; z: number; y: number; vx: number; vz: number; vy: number; fuse: number; by: number; shell: boolean; spin: number }
export interface Loot { id: number; kind: LootKind; x: number; z: number; mag: number; rest: number; ttl: number }
export interface Input { mx: number; mz: number; aim: number | null; fire: boolean }
export type Ev = [string, ...(number | string | null)[]];

/** What the picture and the sound need to know. */
export interface Fx {
  shot(f: Fighter, w: WeaponId, x: number, z: number, a: number): void;
  wall(x: number, z: number, nx: number, nz: number, w: WeaponId): void;
  hit(f: Fighter, dmg: number, by: number, dx: number, dz: number): void;
  kill(f: Fighter, by: number, w: string): void;
  boom(x: number, z: number, big: boolean): void;
  pick(f: Fighter, kind: LootKind): void;
  empty(f: Fighter): void; reload(f: Fighter): void; dash(f: Fighter): void; spawn(f: Fighter): void; throwNade(f: Fighter): void; bounce(x: number, z: number): void;
  over(): void; swap(f: Fighter): void;
}

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const wi = (w: WeaponId) => WEAPON_IDS.indexOf(w);
const r2 = (v: number) => Math.round(v * 100) / 100;

export class Game {
  all: Fighter[] = []; bullets: Bullet[] = []; nades: Nade[] = []; loot = new Map<number, Loot>();
  time = 0; left = MATCH; over = false; running = false; goal = GOAL;
  private spots = MAP.loot.map(() => 0); private barrelBack = MAP.barrels.map(() => 0); private nextDrop = 100;
  /** me: my fighter's id. host: this phone runs the bots, the loot and the clock. */
  constructor(public me: number, public host: boolean, private send: (e: Ev) => void, public fx: Fx) {}

  get my(): Fighter { return this.all.find((f) => f.id === this.me)!; }
  get(id: number): Fighter | undefined { return this.all.find((f) => f.id === id); }
  mine(id: number): boolean { return id === this.me || (this.host && id >= 2); }

  add(id: number, name: string, bot: boolean, skill = 1): Fighter {
    const f: Fighter = {
      id, name, bot, x: 0, z: 0, vx: 0, vz: 0, a: 0, hp: 100, ar: 0, alive: false, dead: 0, prot: 0, kills: 0, deaths: 0, streak: 0, gun: "pistol", mag: 12, pistolMag: 12, main: null, mainMag: 0, mainRest: 0,
      cool: 0, reload: 0, dash: 0, dashCool: 0, dx: 0, dz: 0, nades: 1, aiming: false, hurt: 0, fired: -9, here: true, net: [],
    };
    if (bot) f.brain = { skill, way: [], goal: null, look: 0, target: -1, seen: 0, react: 0, side: 1, sideT: 0, repath: Math.random(), burst: 0, last: null };
    this.all.push(f); this.all.sort((a, b) => a.id - b.id); return f;
  }

  start(): void {
    this.running = true; this.over = false; this.left = MATCH; this.bullets = []; this.nades = []; this.loot.clear(); this.spots.fill(0); this.barrelBack.fill(0); barrelUp.fill(true);
    for (const f of this.all) { f.kills = f.deaths = f.streak = 0; f.alive = false; f.net = []; f.dead = 0; }
    if (this.host) MAP.loot.forEach((_, i) => this.putLoot(i, i > 14 && Math.random() < 0.4));
    // far corners at the start; the two phones do not see each other's choice yet
    for (const [i, f] of this.all.entries()) if (this.mine(f.id)) this.respawn(f, MAP.spawn[i]);
  }

  // ---------- events ----------
  /** Does it here and tells the other phone. */
  private emit(e: Ev): void { this.send(e); this.apply(e, true); }

  apply(e: Ev, own = false): void {
    const n = e as number[];
    switch (e[0]) {
      case "f": { const f = this.get(n[1]); if (!f) return; this.shoot(f, WEAPON_IDS[n[2]], n[3], n[4], n[5], n[6]); break; }
      case "h": { // target, damage, by, weapon, direction
        const f = this.get(n[1]); if (!f || !f.alive) return;
        this.fx.hit(f, n[2], n[3], n[5], n[6]); f.hurt = this.time;
        if (this.mine(f.id)) this.damage(f, n[2], n[3], String(e[4]));
        break;
      }
      case "k": {
        const f = this.get(n[1]), by = this.get(n[2]); if (!f) return;
        if (!own) { f.alive = false; f.hp = 0; f.dead = RESPAWN; }
        f.deaths++; f.streak = 0; if (by && by !== f) { by.kills++; by.streak++; } else f.kills = Math.max(0, f.kills - 1);
        this.fx.kill(f, n[2], String(e[3]));
        if (this.host && !this.over && this.all.some((q) => q.kills >= this.goal)) this.emit(["e"]);
        break;
      }
      case "r": { const f = this.get(n[1]); if (!f) return; f.x = n[2]; f.z = n[3]; f.a = n[4]; f.alive = true; f.hp = 100; f.ar = 0; f.prot = PROTECT; f.vx = f.vz = 0; f.net = []; this.fx.spawn(f); break; }
      case "g": { const f = this.get(n[1]); if (!f) return; this.nades.push({ x: n[2], z: n[3], y: 1.3, vx: n[4], vz: n[5], vy: 4.6, fuse: NADE.fuse, by: n[1], shell: false, spin: 0 }); this.fx.throwNade(f); break; }
      case "b": { if (!barrelUp[n[1]]) return; barrelUp[n[1]] = false; this.barrelBack[n[1]] = BARREL.back; const [x, z] = MAP.barrels[n[1]]; this.fx.boom(x, z, true); if (own) this.blast(x, z, BARREL.radius, BARREL.dmg, n[2], "barrel"); break; }
      case "B": barrelUp[n[1]] = true; break;
      case "l": this.loot.set(n[1], { id: n[1], kind: LOOT_KINDS[n[2]], x: n[3], z: n[4], mag: n[5], rest: n[6], ttl: n[1] >= 100 ? 25 : 1e9 }); break;
      case "x": this.loot.delete(n[1]); break;
      case "q": if (this.host) this.grant(n[1], n[2]); break;
      case "p": { const l = this.loot.get(n[1]), f = this.get(n[2]); if (!l) return; this.loot.delete(n[1]); if (f) { if (this.mine(f.id)) this.take(f, l); else this.fx.pick(f, l.kind); } break; }
      case "d": if (this.host) this.drop(LOOT_KINDS[n[1]], n[2], n[3], n[4], n[5]); break;
      case "D": { const f = this.get(n[1]); if (f && !own) this.fx.dash(f); break; }
      case "R": { const f = this.get(n[1]); if (f && !own) this.fx.reload(f); break; }
      case "e": if (!this.over) { this.over = true; this.fx.over(); } break;
    }
  }

  // ---------- every frame ----------
  step(dt: number, inp: Input): void {
    if (!this.running) return;
    this.time += dt;
    if (this.host && !this.over) {
      this.left -= dt; if (this.left <= 0) { this.left = 0; this.emit(["e"]); }
      this.spots.forEach((t, i) => { if (t > 0 && (this.spots[i] = t - dt) <= 0) this.putLoot(i, false); });
      this.barrelBack.forEach((t, i) => { if (t > 0 && (this.barrelBack[i] = t - dt) <= 0) { const [x, z] = MAP.barrels[i]; if (this.all.some((f) => f.alive && Math.hypot(f.x - x, f.z - z) < 1.2)) this.barrelBack[i] = 1; else this.emit(["B", i]); } });
    }
    for (const l of [...this.loot.values()]) if ((l.ttl -= dt) < 0) this.loot.delete(l.id);
    for (const f of this.all) {
      f.prot = Math.max(0, f.prot - dt);
      if (!this.mine(f.id)) { if (!f.alive) f.dead -= dt; continue; }
      if (!f.alive) { f.dead -= dt; if (f.dead <= 0 && !this.over) this.respawn(f); continue; }
      if (this.over) { f.vx = f.vz = 0; f.aiming = false; continue; }
      const i = f.brain ? think(this, f, f.brain, dt) : inp;
      this.drive(f, i, dt);
    }
    this.fly(dt); this.toss(dt);
  }

  private drive(f: Fighter, i: Input, dt: number): void {
    const m = Math.hypot(i.mx, i.mz), k = m > 1 ? 1 / m : 1, slow = i.fire ? 0.74 : 1, sp = SPEED * slow * (f.gun === "sniper" || f.gun === "launcher" ? 0.92 : 1);
    f.cool -= dt; f.dashCool -= dt;
    if (f.dash > 0) { f.dash -= dt; f.vx = f.dx * DASH.speed; f.vz = f.dz * DASH.speed; if (f.dash <= 0) { f.vx *= 0.35; f.vz *= 0.35; } }
    else { const q = 1 - Math.exp(-dt * 14); f.vx += (i.mx * k * sp - f.vx) * q; f.vz += (i.mz * k * sp - f.vz) * q; }
    const ox = f.x, oz = f.z, n = Math.ceil(Math.hypot(f.vx, f.vz) * dt / 0.2) || 1;
    for (let s = 0; s < n; s++) { f.x += f.vx * dt / n; f.z += f.vz * dt / n; collide(f); }
    if (dt > 0) { const ax = (f.x - ox) / dt, az = (f.z - oz) / dt; if (Math.hypot(ax, az) < Math.hypot(f.vx, f.vz)) { f.vx = ax; f.vz = az; } }
    const want = i.aim ?? (m > 0.15 ? Math.atan2(i.mx, i.mz) : f.a); let d = want - f.a; d = Math.atan2(Math.sin(d), Math.cos(d));
    f.a += d * (1 - Math.exp(-dt * (i.aim === null ? 12 : 26))); f.aiming = i.aim !== null;
    if (f.reload > 0 && (f.reload -= dt) <= 0) {
      const w = WEAPONS[f.gun]; if (f.gun === "pistol") f.mag = w.mag; else { const got = Math.min(w.mag - f.mag, f.mainRest); f.mag += got; f.mainRest -= got; }
    }
    if (i.fire && f.cool <= 0 && f.reload <= 0) {
      if (f.mag <= 0) this.refill(f);
      else {
        const w = WEAPONS[f.gun]; f.mag--; f.cool = w.gap; f.prot = 0; f.fired = this.time;
        const a = i.aim ?? f.a; f.a = a;
        this.emit(["f", f.id, wi(f.gun), r2(f.x), r2(f.z), Math.round(a * 1000) / 1000, Math.floor(Math.random() * 9999)]);
        if (f.mag <= 0) this.refill(f);
      }
    }
    for (const l of this.loot.values()) {
      if (Math.hypot(l.x - f.x, l.z - f.z) > 0.95 || !this.wants(f, l)) continue;
      if (this.host) this.grant(l.id, f.id); else if (this.asked !== l.id || this.time - this.askedAt > 0.5) { this.asked = l.id; this.askedAt = this.time; this.send(["q", l.id, f.id]); }
      break;
    }
  }
  private asked = -1; private askedAt = 0;

  /** Useful without giving anything up, so it is taken by walking over it. */
  private wants(f: Fighter, l: Loot): boolean {
    if (l.kind === "medkit") return f.hp < 100;
    if (l.kind === "armour") return f.ar < 50;
    if (l.kind === "grenades") return f.nades < NADE.max;
    return !f.main || (f.main === l.kind && this.rest(f) < WEAPONS[l.kind].total);
  }
  /** Rounds left for the main gun, the magazine included. */
  rest(f: Fighter): number { return (f.gun === "pistol" ? f.mainMag : f.mag) + f.mainRest; }
  /** A gun on the ground that would replace the one in hand. */
  offer(f: Fighter): Loot | null {
    if (!f.alive || !f.main) return null; let best: Loot | null = null, bd = 1.3;
    for (const l of this.loot.values()) { if (l.kind === "medkit" || l.kind === "armour" || l.kind === "grenades" || l.kind === f.main) continue; const d = Math.hypot(l.x - f.x, l.z - f.z); if (d < bd) { bd = d; best = l; } }
    return best;
  }
  trade(f: Fighter): void {
    const l = this.offer(f); if (!l || !f.main) return;
    if (this.host) this.grant(l.id, f.id); else this.send(["q", l.id, f.id]);
  }
  private grant(id: number, who: number): void {
    const l = this.loot.get(id), f = this.get(who); if (!l || !f || !f.alive) return;
    this.emit(["p", id, who]); if (id < 100) this.spots[id] = 12 + Math.random() * 9;
  }
  private take(f: Fighter, l: Loot): void {
    this.fx.pick(f, l.kind);
    if (l.kind === "medkit") { f.hp = Math.min(100, f.hp + 50); return; }
    if (l.kind === "armour") { f.ar = 50; return; }
    if (l.kind === "grenades") { f.nades = Math.min(NADE.max, f.nades + 2); return; }
    const w = WEAPONS[l.kind];
    if (f.main === l.kind) { f.mainRest = Math.min(w.total - (f.gun === "pistol" ? f.mainMag : f.mag), f.mainRest + l.mag + l.rest); return; }
    if (f.main) this.dropMain(f);
    if (f.gun === "pistol") f.pistolMag = f.mag;
    f.main = l.kind; f.gun = l.kind; f.mag = f.mainMag = l.mag; f.mainRest = l.rest; f.reload = 0; f.cool = 0.25;
    if (f.mag <= 0) this.refill(f);
  }
  private dropMain(f: Fighter): void {
    if (!f.main) return; const mag = f.gun === "pistol" ? f.mainMag : f.mag; const e: Ev = ["d", LOOT_KINDS.indexOf(f.main as LootKind), r2(f.x), r2(f.z), mag, f.mainRest];
    f.main = null; if (mag + f.mainRest <= 0) return; if (this.host) this.apply(e); else this.send(e);
  }
  private drop(kind: LootKind, x: number, z: number, mag: number, rest: number): void { this.emit(["l", this.nextDrop++, LOOT_KINDS.indexOf(kind), x, z, mag, rest]); }
  private putLoot(i: number, skip: boolean): void {
    if (skip) { this.spots[i] = 6 + Math.random() * 10; return; }
    const [x, z, tier] = MAP.loot[i], kind = pick(LOOT_TABLE[tier]), w = WEAPONS[kind as WeaponId] as (typeof WEAPONS)["smg"] | undefined;
    this.emit(["l", i, LOOT_KINDS.indexOf(kind), x, z, w ? w.mag : 0, w ? Math.floor((w.total - w.mag) * 0.6) : 0]);
  }

  refill(f: Fighter): void {
    if (f.reload > 0 || !f.alive) return; const w = WEAPONS[f.gun]; if (f.mag >= w.mag) return;
    if (f.gun !== "pistol" && f.mainRest <= 0) { if (f.mag <= 0) { f.main = null; f.gun = "pistol"; f.mag = f.pistolMag || 12; f.cool = 0.3; this.fx.empty(f); } return; }
    f.reload = w.reload; this.fx.reload(f); this.send(["R", f.id]);
  }
  toggle(f: Fighter): void {
    if (!f.main || !f.alive) return; f.reload = 0; f.cool = 0.22;
    if (f.gun === "pistol") { f.pistolMag = f.mag; f.gun = f.main; f.mag = f.mainMag; } else { f.mainMag = f.mag; f.gun = "pistol"; f.mag = f.pistolMag; }
    this.fx.swap(f); if (f.mag <= 0) this.refill(f);
  }
  dashTo(f: Fighter, mx: number, mz: number): boolean {
    if (!f.alive || f.dashCool > 0 || this.over) return false; let m = Math.hypot(mx, mz); if (m < 0.1) { mx = Math.sin(f.a); mz = Math.cos(f.a); m = 1; }
    f.dx = mx / m; f.dz = mz / m; f.dash = DASH.time; f.dashCool = DASH.cool; this.fx.dash(f); this.send(["D", f.id]); return true;
  }
  /** Throws towards the aim; reach is 0..1. */
  lob(f: Fighter, a: number, reach = 0.8): boolean {
    if (!f.alive || f.nades <= 0 || this.over) return false; f.nades--; f.prot = 0; const v = NADE.speed * (0.35 + 0.65 * reach);
    this.emit(["g", f.id, r2(f.x + Math.sin(a) * 0.4), r2(f.z + Math.cos(a) * 0.4), r2(Math.sin(a) * v), r2(Math.cos(a) * v)]); return true;
  }

  private respawn(f: Fighter, fixed?: number[]): void {
    let best = fixed ?? MAP.spawn[0], bs = -Infinity;
    if (!fixed) for (const s of MAP.spawn) {
      let sc = Math.random() * 4; for (const q of this.all) if (q !== f && q.alive) { const d = Math.hypot(q.x - s[0], q.z - s[1]); sc += Math.min(d, 18) / 2 - (d < 13 && sees(q.x, q.z, s[0], s[1]) ? 12 : 0); }
      if (sc > bs) { bs = sc; best = s; }
    }
    f.gun = "pistol"; f.mag = f.pistolMag = 12; f.main = null; f.mainMag = f.mainRest = 0; f.nades = 1; f.reload = f.cool = f.dash = f.dashCool = 0; if (f.brain) { f.brain.way = []; f.brain.goal = null; f.brain.target = -1; }
    this.emit(["r", f.id, best[0], best[1], r2(Math.atan2(-best[0], -best[1]))]);
  }

  // ---------- bullets ----------
  private shoot(f: Fighter, id: WeaponId, x: number, z: number, a: number, seed: number): void {
    const w = WEAPONS[id]; f.fired = this.time; f.a = this.mine(f.id) ? f.a : a;
    let s = seed; const rnd = () => (s = (s * 16807 + 11) % 2147483647) / 2147483647; rnd(); rnd();
    // a barrel pressed into a wall must not shoot through it
    const sx = Math.sin(a), sz = Math.cos(a), wall = ray(x, z, sx, sz, w.muzzle + 0.25), m = wall ? Math.max(0, wall.t - 0.1) : w.muzzle + 0.25;
    this.fx.shot(f, id, x, z, a);
    if (id === "launcher") { this.nades.push({ x: x + sx * m, z: z + sz * m, y: 1.35, vx: sx * w.speed, vz: sz * w.speed, vy: 2.6, fuse: 1.6, by: f.id, shell: true, spin: 0 }); return; }
    for (let i = 0; i < w.pellets; i++) {
      const b = a + (rnd() + rnd() - 1) * w.spread, dx = Math.sin(b), dz = Math.cos(b);
      this.bullets.push({ x: x + sx * m * 0.6, z: z + sz * m * 0.6, dx, dz, left: w.range * (0.9 + 0.2 * rnd()), w: id, by: f.id, born: this.time, ox: x + sx * m, oz: z + sz * m, dead: false });
    }
  }
  private fly(dt: number): void {
    for (const b of this.bullets) {
      const w = WEAPONS[b.w], step = Math.min(w.speed * dt, b.left); let t = step, who: Fighter | null = null, wall = false, nx = 0, nz = 0, bar = -1;
      const h = ray(b.x, b.z, b.dx, b.dz, step); if (h) { t = h.t; wall = true; nx = h.nx; nz = h.nz; bar = h.barrel; }
      for (const f of this.all) {
        if (!f.alive || f.id === b.by) continue; const px = f.x - b.x, pz = f.z - b.z, along = px * b.dx + pz * b.dz, off = px * b.dz - pz * b.dx, r = RADIUS + 0.06;
        if (Math.abs(off) > r) continue; const q = along - Math.sqrt(r * r - off * off); if (q < t && along > -0.1) { t = Math.max(0, q); who = f; }
      }
      b.x += b.dx * t; b.z += b.dz * t; b.left -= t;
      if (who) {
        b.dead = true;
        if (this.mine(b.by) && who.prot <= 0) { const d = w.dmg * (b.w === "shotgun" ? Math.min(1, 0.45 + b.left / w.range) : 1); this.emit(["h", who.id, Math.round(d), b.by, b.w, r2(b.dx), r2(b.dz)]); }
      } else if (wall) { b.dead = true; this.fx.wall(b.x, b.z, nx, nz, b.w); if (bar >= 0 && this.mine(b.by)) this.emit(["b", bar, b.by]); }
      else if (b.left <= 0.001) b.dead = true;
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
  }
  private toss(dt: number): void {
    for (const g of this.nades) {
      g.fuse -= dt; g.vy -= 12 * dt; g.y += g.vy * dt; g.spin += dt * 9; let boom = g.fuse <= 0; const sp = Math.hypot(g.vx, g.vz);
      if (sp > 0.01) {
        const dx = g.vx / sp, dz = g.vz / sp, h = ray(g.x, g.z, dx, dz, sp * dt + 0.08, true, Math.max(0, g.y - 0.1));
        if (h) { if (g.shell) boom = true; else { const d = g.vx * h.nx + g.vz * h.nz; g.vx = (g.vx - 2 * d * h.nx) * 0.45; g.vz = (g.vz - 2 * d * h.nz) * 0.45; this.fx.bounce(g.x, g.z); } }
        else { g.x += g.vx * dt; g.z += g.vz * dt; }
        if (g.shell) for (const f of this.all) if (f.alive && f.id !== g.by && Math.hypot(f.x - g.x, f.z - g.z) < 0.6 && g.y < 2) boom = true;
      }
      if (g.y < 0.07) { g.y = 0.07; if (g.shell) boom = true; else { if (g.vy < -1.5) this.fx.bounce(g.x, g.z); g.vy *= -0.35; g.vx *= 0.6; g.vz *= 0.6; } }
      if (boom) { g.fuse = -1; this.fx.boom(g.x, g.z, false); if (this.mine(g.by)) this.blast(g.x, g.z, NADE.radius, g.shell ? WEAPONS.launcher.dmg : NADE.dmg, g.by, g.shell ? "launcher" : "grenade"); }
    }
    this.nades = this.nades.filter((g) => g.fuse > 0);
  }
  private blast(x: number, z: number, r: number, dmg: number, by: number, what: string): void {
    for (const f of [...this.all]) {
      if (!f.alive || f.prot > 0) continue; const d = Math.hypot(f.x - x, f.z - z); if (d > r + RADIUS || !sees(x, z, f.x, f.z, 1)) continue;
      const q = dmg * Math.min(1, 1.25 - d / (r + RADIUS)) * (f.id === by ? 0.6 : 1), k = d || 1; if (q > 1) this.emit(["h", f.id, Math.round(q), by, what, r2((f.x - x) / k), r2((f.z - z) / k)]);
    }
    MAP.barrels.forEach(([bx, bz], i) => { if (barrelUp[i] && Math.hypot(bx - x, bz - z) < r * 0.8) setTimeout(() => { if (this.running && barrelUp[i]) this.emit(["b", i, by]); }, 130); });
  }
  private damage(f: Fighter, d: number, by: number, w: string): void {
    if (f.prot > 0 || this.over) return; const s = Math.min(f.ar, d * 0.6); f.ar -= s; f.hp -= d - s;
    if (f.brain && by !== f.id) { f.brain.target = by; f.brain.react = Math.min(f.brain.react, 0.15); }
    if (f.hp > 0) return;
    f.hp = 0; f.alive = false; f.dead = RESPAWN; f.reload = 0; this.dropMain(f); this.emit(["k", f.id, by, w]);
  }

  // ---------- the other phone ----------
  /** Where my people are, a few times a second. */
  pack(): number[][] {
    return this.all.filter((f) => this.mine(f.id)).map((f) => [f.id, r2(f.x), r2(f.z), r2(f.a), r2(f.vx), r2(f.vz), Math.round(f.hp), Math.round(f.ar), wi(f.gun), (f.alive ? 1 : 0) | (f.reload > 0 ? 2 : 0) | (f.aiming ? 4 : 0) | (f.prot > 0 ? 8 : 0)]);
  }
  unpack(rows: number[][], at: number): void {
    for (const [id, x, z, a, vx, vz, hp, ar, g, bits] of rows) {
      const f = this.get(id); if (!f || this.mine(id)) continue;
      f.hp = hp; f.ar = ar; f.gun = WEAPON_IDS[g]; f.reload = bits & 2 ? 1 : 0; f.aiming = !!(bits & 4); if (bits & 8) f.prot = Math.max(f.prot, 0.2);
      if (f.alive && bits & 1) { f.net.push({ t: at, x, z, a, vx, vz }); if (f.net.length > 40) f.net.shift(); }
    }
  }
  /** Shows the other phone's people slightly in the past, so that they move smoothly between reports. */
  glide(at: number): void {
    for (const f of this.all) {
      if (this.mine(f.id) || !f.net.length || !f.alive) continue; const q = f.net; let i = q.length - 1; while (i > 0 && q[i].t > at) i--;
      const a = q[i], b = q[i + 1];
      if (b && at >= a.t) { const k = (at - a.t) / (b.t - a.t || 1); let d = b.a - a.a; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.hypot(b.x - a.x, b.z - a.z) > 4) { f.x = b.x; f.z = b.z; } else { f.x = a.x + (b.x - a.x) * k; f.z = a.z + (b.z - a.z) * k; } f.a = a.a + d * k; f.vx = a.vx + (b.vx - a.vx) * k; f.vz = a.vz + (b.vz - a.vz) * k; }
      else { const k = Math.max(0, Math.min(0.18, at - a.t)); f.x = a.x + a.vx * k; f.z = a.z + a.vz * k; collide(f); f.a = a.a; f.vx = a.vx; f.vz = a.vz; }
    }
  }
  /** Everything a phone needs to join or come back in the middle of a match. */
  snapshot(): unknown {
    return { left: this.left, over: this.over, loot: [...this.loot.values()], up: barrelUp.map(Number), all: this.all.map((f) => [f.id, f.name, f.bot ? 1 : 0, f.kills, f.deaths, f.alive ? 1 : 0, r2(f.x), r2(f.z)]) };
  }
  restore(s: unknown): void {
    const q = s as { left: number; over: boolean; loot: Loot[]; up: number[]; all: (number | string)[][] };
    this.left = q.left; this.over = q.over; this.loot = new Map(q.loot.map((l) => [l.id, l])); q.up.forEach((v, i) => barrelUp[i] = !!v);
    for (const [id, name, bot, k, d, al, x, z] of q.all) {
      const f = this.get(id as number) ?? this.add(id as number, name as string, !!bot); f.brain = undefined; f.kills = k as number; f.deaths = d as number;
      if (!this.mine(f.id)) { f.alive = !!al; f.x = x as number; f.z = z as number; f.hp = 100; }
    }
    if (!this.running) { this.running = true; for (const f of this.all) if (this.mine(f.id) && !f.alive) this.respawn(f); }
  }
}
