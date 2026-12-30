// Five ways to steer on a phone (tilt, wheel, strip, buttons, one-finger swipes) plus the keyboard.
import { tg } from "../../shared/telegram";
import type { Input } from "./car";
import { conf } from "./conf";
import { clamp } from "./util";

const $ = (id: string) => document.getElementById(id)!;
type Sensor = { start(p: { refresh_rate?: number }, cb?: (ok: boolean) => void): unknown; stop(cb?: (ok: boolean) => void): unknown; beta: number | null; gamma: number | null };
type Sdk = { DeviceOrientation?: Sensor; lockOrientation?(): void; unlockOrientation?(): void };

/** Sideways lean of the screen in radians, positive when its right edge is lower. Angles as in DeviceOrientationEvent, but in radians. */
export function lean(beta: number, gamma: number, screenAngle: number): number {
  const x = Math.cos(beta) * Math.sin(gamma), y = Math.sin(beta), a = ((screenAngle % 360) + 360) % 360;
  return Math.asin(clamp(a === 90 ? y : a === 270 ? -y : a === 180 ? -x : x, -1, 1));
}
/** How upright the screen stands in radians: 0 lies flat, a quarter turn is vertical. */
export function rise(beta: number, gamma: number, screenAngle: number): number {
  const x = Math.cos(beta) * Math.sin(gamma), y = Math.sin(beta), z = Math.cos(beta) * Math.cos(gamma), a = ((screenAngle % 360) + 360) % 360; return Math.atan2(a === 90 ? -x : a === 270 ? x : a === 180 ? -y : y, z);
}
const angle = () => screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;

export class Controls {
  keys = new Set<string>(); touch = { steer: 0, gas: 0, brake: 0 };
  /** Called when tilt was asked for but no sensor answers. */
  onNoTilt: () => void = () => {};
  private fallback = false; private raw = 0; private up = 0; private up0: number | null = null; private seen = 0; private on = false; private sdk = false; private wait = 0; private drop: (() => void)[] = [];
  constructor() {
    const pad = $("steer"), knob = $("knob"); let id = -1, x0 = 0, y0 = 0;
    const range = () => 95 - conf.sens * 0.66; // finger travel for full lock, in points
    const mv = (x: number, y: number) => {
      const d = clamp((x - x0) / range(), -1, 1), v = clamp((y - y0) / 46, -1, 1); this.touch.steer = -Math.sign(d) * Math.abs(d) ** 1.35; const sw = this.mode === "swipe";
      if (sw) { this.touch.gas = v < -0.35 ? 1 : 0; this.touch.brake = v > 0.35 ? 1 : 0; } knob.style.transform = `translate(${d * (sw ? 46 : 35)}px,${sw ? v * 46 : 0}px)`;
    }, end = () => { if (id === -1) return; id = -1; if (this.mode === "tilt") { this.touch.brake = 0; pad.classList.remove("on"); return; } this.touch.steer = 0; if (this.mode === "swipe") this.touch.gas = this.touch.brake = 0; knob.style.transform = ""; pad.classList.remove("on"); };
    pad.addEventListener("pointerdown", (e) => { if (id !== -1) return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; pad.setPointerCapture(id); pad.style.setProperty("--x", `${x0}px`); pad.style.setProperty("--y", `${y0}px`); pad.classList.add("on"); if (this.mode === "tilt") this.touch.brake = 1; else mv(x0, y0); e.preventDefault(); });
    pad.addEventListener("pointermove", (e) => { if (e.pointerId === id && this.mode !== "tilt") mv(e.clientX, e.clientY); }); for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) pad.addEventListener(n, (e) => { if (e.pointerId === id) end(); }); this.drop.push(end);
    { // the wheel on the screen turns with the finger, as a real one would
      const w = $("wheel"); let p = -1, last = 0, turn = 0; const at = (e: PointerEvent) => { const b = w.getBoundingClientRect(); return Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2); }, set = (v: number) => { turn = v; w.style.setProperty("--turn", `${v}rad`); const d = clamp(v / (2.7 - conf.sens * 0.018), -1, 1); this.touch.steer = -Math.sign(d) * Math.abs(d) ** 1.2; }, stop = () => { if (p === -1) return; p = -1; w.classList.remove("on"); set(0); };
      w.addEventListener("pointerdown", (e) => { if (p !== -1) return; p = e.pointerId; w.setPointerCapture(p); last = at(e); w.classList.add("on"); e.preventDefault(); }); w.addEventListener("pointermove", (e) => { if (e.pointerId !== p) return; const a = at(e); let d = a - last; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; last = a; set(clamp(turn + d, -2.7, 2.7)); });
      for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) w.addEventListener(n, (e) => { if (e.pointerId === p) stop(); }); this.drop.push(stop);
    }
    const held = { gas: 0, brake: 0, goleft: 0, goright: 0 };
    for (const k of ["gas", "brake", "goleft", "goright"] as const) {
      const b = $(k), set = (v: number) => { held[k] = v; b.classList.toggle("on", !!v); if (k === "gas" || k === "brake") this.touch[k] = v; else this.touch.steer = (held.goleft - held.goright) * (0.55 + conf.sens * 0.009); };
      b.addEventListener("pointerdown", (e) => { b.setPointerCapture(e.pointerId); set(1); e.preventDefault(); }); for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) b.addEventListener(n, () => set(0)); this.drop.push(() => set(0));
    }
  }
  get mode() { return this.fallback && conf.ctl === "tilt" ? "strip" : conf.ctl; }
  release() { this.keys.clear(); for (const f of this.drop) f(); }
  layout() { const c = $("hud").classList; for (const m of ["strip", "buttons", "swipe", "tilt", "wheel"]) c.toggle(m, m === this.mode); $("hud").dataset.ped = this.mode === "tilt" ? conf.ped : "two"; c.toggle("swap", conf.swap); $("hud").dataset.size = conf.btn; }
  private sense(b: number, g: number) { const a = angle(); this.raw = lean(b, g, a); this.up = rise(b, g, a); this.up0 ??= this.up; this.seen++; }
  /** The way the phone is held right now becomes "neither gas nor brake". */
  rest() { this.up0 = null; }
  private event = (e: DeviceOrientationEvent) => { if (e.beta === null || e.gamma === null) return; this.sense((e.beta * Math.PI) / 180, (e.gamma * Math.PI) / 180); };
  /** Turns the sensor on or off to match the settings. Call it from a tap: iPhones show a permission question only then. */
  async sensor(want: boolean) {
    const app = tg() as (ReturnType<typeof tg> & Sdk) | undefined, D = app?.isVersionAtLeast("8.0") && app.initData ? app.DeviceOrientation : undefined; want &&= conf.ctl === "tilt";
    if (want === this.on) return; this.on = want; clearTimeout(this.wait);
    if (!want) { if (this.sdk) { this.sdk = false; D?.stop(); } removeEventListener("deviceorientation", this.event); return; }
    this.fallback = false; this.seen = 0; this.layout();
    // the page's own event first, because its permission question needs this very tap; Telegram's sensor covers the rest
    const E = window.DeviceOrientationEvent as unknown as { requestPermission?(): Promise<string> } | undefined; if (E) addEventListener("deviceorientation", this.event);
    try { if (E?.requestPermission) await E.requestPermission(); } catch { /* refused or not a tap */ }
    if (this.on && D) try { D.start({ refresh_rate: 20 }, (ok) => { this.sdk = ok; }); } catch { /* older client */ }
    if (this.on) this.wait = window.setTimeout(() => this.check(), 2500);
  }
  private check() { this.poll(); if (this.seen || !this.on) return; void this.sensor(false); this.fallback = true; this.layout(); this.onNoTilt(); }
  private poll() { if (!this.sdk) return; const D = (tg() as unknown as Sdk).DeviceOrientation; if (D && typeof D.beta === "number" && typeof D.gamma === "number") this.sense(D.beta, D.gamma); }
  /** Keeps the screen from turning over while the phone is the steering wheel. */
  lock(on: boolean) { const app = tg() as (ReturnType<typeof tg> & Sdk) | undefined; try { if (app?.isVersionAtLeast("8.0")) on && this.mode === "tilt" ? app.lockOrientation?.() : app.unlockOrientation?.(); } catch { /* */ } }
  level() { this.poll(); conf.tilt0 = this.raw; this.up0 = this.up; }
  read(): Input {
    const k = (...c: string[]) => (c.some((q) => this.keys.has(q)) ? 1 : 0), T = this.touch, brake = Math.max(T.brake, k("ArrowDown", "KeyS", "Space")); let tilt = 0, gas = conf.auto && this.mode !== "tilt" ? 0.72 : 0, stop = 0;
    if (this.on) { this.poll(); const d = this.raw - conf.tilt0, a = Math.max(0, Math.abs(d) - 0.025) / (0.62 - conf.sens * 0.0046); tilt = -Math.sign(d) * Math.min(1, a) ** 1.15; if (conf.ped === "auto") gas = 0.8; else if (conf.ped === "lean" && this.up0 !== null) { const f = this.up0 - this.up; gas = clamp((f - 0.05) / 0.22, 0, 1); stop = clamp((-f - 0.09) / 0.2, 0, 1); } }
    const b = Math.max(brake, stop); return { steer: clamp(T.steer + tilt + k("ArrowLeft", "KeyA") - k("ArrowRight", "KeyD"), -1, 1), gas: b ? 0 : Math.max(T.gas, k("ArrowUp", "KeyW"), gas), brake: b };
  }
}
