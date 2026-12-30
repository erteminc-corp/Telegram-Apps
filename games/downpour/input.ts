// Left thumb walks, right thumb aims and fires. Keyboard and mouse work too.
export interface Pad { mx: number; mz: number; aim: number | null; fire: boolean; mouse: { x: number; y: number } | null }
export const pad: Pad = { mx: 0, mz: 0, aim: null, fire: false, mouse: null };
export type Action = "dash" | "nade" | "reload" | "swap" | "trade" | "pause";
const R = 52, keys = new Set<string>(); let left: { id: number; x: number; y: number } | null = null, right: { id: number; x: number; y: number } | null = null, mouse = false, down = false;
export let touched = false;

export function bind(zone: HTMLElement, stickL: HTMLElement, stickR: HTMLElement, act: (a: Action) => void, active: () => boolean): void {
  const show = (el: HTMLElement, x: number, y: number, dx: number, dy: number, on: boolean) => { el.classList.toggle("on", on); if (on) { el.style.transform = `translate(${x}px,${y}px)`; (el.firstElementChild as HTMLElement).style.transform = `translate(${dx}px,${dy}px)`; } else { el.style.transform = ""; (el.firstElementChild as HTMLElement).style.transform = ""; } };
  const move = (e: PointerEvent) => {
    if (e.pointerType === "mouse") { pad.mouse = { x: e.clientX, y: e.clientY }; return; }
    for (const [s, el, isL] of [[left, stickL, true], [right, stickR, false]] as const) {
      if (!s || s.id !== e.pointerId) continue; let dx = e.clientX - s.x, dy = e.clientY - s.y; const d = Math.hypot(dx, dy);
      if (d > R) { // the base follows a thumb that slides away
        const k = (d - R) / d; if (d > R * 1.5) { s.x += dx * k * 0.5; s.y += dy * k * 0.5; } dx *= R / d; dy *= R / d; }
      show(el, s.x, s.y, dx, dy, true); const m = Math.min(1, d / R);
      if (isL) { const k = m < 0.16 ? 0 : Math.min(1, (m - 0.1) / 0.6) / (d || 1); pad.mx = (e.clientX - s.x) * k * (d > R ? 1 : 1); pad.mz = (e.clientY - s.y) * k; const q = Math.hypot(pad.mx, pad.mz); if (q > 1) { pad.mx /= q; pad.mz /= q; } }
      else if (m > 0.22) { pad.aim = Math.atan2(dx, dy); pad.fire = m > 0.55; } else pad.fire = false;
    }
  };
  zone.addEventListener("pointerdown", (e) => {
    if (!active()) return; e.preventDefault();
    if (e.pointerType === "mouse") { mouse = true; pad.mouse = { x: e.clientX, y: e.clientY }; if (e.button === 2) act("nade"); else down = true; return; }
    touched = true; mouse = false; const s = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { zone.setPointerCapture(e.pointerId); } catch { /* old browser */ }
    if (e.clientX < innerWidth / 2) { if (!left) { left = s; show(stickL, s.x, s.y, 0, 0, true); } } else if (!right) { right = s; show(stickR, s.x, s.y, 0, 0, true); }
  });
  addEventListener("pointermove", move);
  const up = (e: PointerEvent) => { if (e.pointerType === "mouse") { down = false; return; } if (left?.id === e.pointerId) { left = null; pad.mx = pad.mz = 0; show(stickL, 0, 0, 0, 0, false); } if (right?.id === e.pointerId) { right = null; pad.aim = null; pad.fire = false; show(stickR, 0, 0, 0, 0, false); } };
  addEventListener("pointerup", up); addEventListener("pointercancel", up); addEventListener("contextmenu", (e) => e.preventDefault());
  addEventListener("keydown", (e) => {
    if (e.repeat || !active()) return; keys.add(e.code); mouse = true; const a = ({ Space: "dash", KeyG: "nade", KeyR: "reload", KeyQ: "swap", KeyE: "trade", Escape: "pause" } as Record<string, Action>)[e.code]; if (a) { e.preventDefault(); act(a); }
  });
  addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", release);
  function release() { keys.clear(); down = false; left = right = null; pad.mx = pad.mz = 0; pad.aim = null; pad.fire = false; show(stickL, 0, 0, 0, 0, false); show(stickR, 0, 0, 0, 0, false); }
  reset = release;
}
export let reset: () => void = () => {};
/** Turns keys and the mouse into the same numbers the sticks give. */
export function poll(toGround: (x: number, y: number) => { x: number; z: number }, me: { x: number; z: number }): void {
  if (!mouse) return; const k = (a: string, b: string) => (keys.has(a) || keys.has(b) ? 1 : 0);
  pad.mx = k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"); pad.mz = k("KeyS", "ArrowDown") - k("KeyW", "ArrowUp"); if (pad.mouse) { const p = toGround(pad.mouse.x, pad.mouse.y); pad.aim = Math.atan2(p.x - me.x, p.z - me.z); } pad.fire = down;
}
