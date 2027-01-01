// Everything drawn over the game that is not the dashboard: menu, pause, results and the two side panels.
// Arrow keys and a gamepad walk over the buttons, so the whole game works without a mouse.
import { keyName } from "./keys";
import type { Word } from "./words";

const $ = <T extends HTMLElement>(q: string) => document.querySelector(q) as T;
export type Panel = "garage" | "settings";
export type Screen = "menu" | "pause" | "end" | null;
export interface Result {
  score: number;
  best: boolean;
  saved: number;
  kills: number;
  jobs: number;
  combo: number;
  parts: number;
}
const show = (e: HTMLElement, v: boolean) => (e.hidden = !v);

export class Screens {
  at: Screen = null;
  panel: Panel | null = null;
  onPanel: () => void = () => {};
  constructor(
    private T: (k: Word) => string,
    private lang: () => string,
  ) {
    for (const b of document.querySelectorAll<HTMLElement>("[data-open]")) b.onclick = () => this.side(this.panel === b.dataset.open ? null : (b.dataset.open as Panel));
    for (const b of document.querySelectorAll<HTMLElement>("[data-close]")) b.onclick = () => this.side(null);
  }
  go(s: Screen, panel: Panel | null = null) {
    this.at = s;
    for (const k of ["menu", "pause", "end"] as const) show($(`#${k}`), s === k);
    show($("#hud"), s === null);
    document.body.classList.toggle("playing", s === null);
    this.side(panel);
    if (s === null) (document.activeElement as HTMLElement | null)?.blur();
  }
  side(p: Panel | null) {
    const was = this.panel;
    this.panel = p;
    document.body.classList.toggle("side", !!p);
    for (const k of ["garage", "settings"] as const) show($(`#${k}`), p === k);
    for (const b of document.querySelectorAll<HTMLElement>("[data-open]")) b.setAttribute("aria-expanded", String(p === b.dataset.open));
    // the garage draws its buttons again here, so the focus comes after
    this.onPanel();
    if (p)
      ($(`#${p} [aria-pressed="true"]`) ?? ($(`#${p}`).querySelector("button:not(:disabled):not([data-close])") as HTMLElement | null))?.focus({ preventScroll: true });
    else if (was && this.at) ($(`#${this.at} [data-open="${was}"]`) ?? $(`#${this.at} .main`))?.focus({ preventScroll: true });
  }
  result(r: Result) {
    const T = this.T,
      n = (v: number) => v.toLocaleString(this.lang());
    $("#final").textContent = n(r.score);
    show($("#record"), r.best);
    $("#tally").innerHTML = (
      [
        ["saved", n(r.saved)],
        ["kills", n(r.kills)],
        ["jobs", n(r.jobs)],
        ["combo", `×${n(r.combo)}`],
      ] as const
    )
      .map(([k, v]) => `<dt>${T(k)}</dt><dd>${v}</dd>`)
      .join("");
    $("#paid").textContent = `+${n(r.parts)}`;
  }
  /** Keys as they are printed on this keyboard. */
  controls() {
    const T = this.T,
      cap = (...c: string[]) => c.map((k) => `<kbd>${keyName(k)}</kbd>`).join("");
    $("#keys").innerHTML = (
      [
        [cap("KeyW", "KeyA", "KeyS", "KeyD"), "k_drive"],
        [cap("Space"), "k_hand"],
        [cap("KeyQ"), "k_swap"],
        [cap("KeyE"), "k_hook"],
        [cap("KeyM"), "k_map"],
        [cap("KeyC"), "k_cam"],
        [cap("KeyT"), "k_radio"],
        [cap("KeyR"), "k_right"],
        [cap("KeyH"), "k_horn"],
        [cap("KeyP"), "k_pause"],
      ] as [string, Word][]
    )
      .map(([k, w]) => `<dt>${k}</dt><dd>${T(w)}</dd>`)
      .join("");
  }
  private list(): HTMLElement[] {
    if (!this.at) return [];
    const box = $(this.panel ? `#${this.panel}` : `#${this.at}`);
    return [...box.querySelectorAll<HTMLElement>("button:not(:disabled), summary, a[href]")].filter((e) => e.offsetParent !== null && e.getClientRects().length > 0);
  }
  /** Moves the focus to the next button that way. */
  move(dx: number, dy: number): boolean {
    const all = this.list(),
      now = document.activeElement as HTMLElement | null;
    if (!all.length) return false;
    if (!now || !all.includes(now)) {
      ((this.panel ? null : all.find((e) => e.classList.contains("main"))) ?? all[0]!).focus();
      return true;
    }
    const c = (e: HTMLElement) => {
        const r = e.getBoundingClientRect();
        return [(r.left + r.right) / 2, (r.top + r.bottom) / 2, r.width / 2] as const;
      },
      [x, y] = c(now);
    let best: HTMLElement | null = null,
      score = 1e9;
    for (const e of all) {
      if (e === now) continue;
      const [a, b, w] = c(e),
        along = (a - x) * dx + (b - y) * dy,
        off = dx ? Math.abs(b - y) : Math.max(0, Math.abs(a - x) - w);
      if (along < 4) continue;
      const s = along + off * (dx ? 6 : 1.5);
      if (s < score) {
        score = s;
        best = e;
      }
    }
    if (best && (!dx || Math.abs(c(best)[1] - y) < 40)) {
      best.focus();
      return true;
    }
    // past the last one: round to the other end
    const end = dy && !best ? all.filter((e) => e !== now).sort((a, b) => (c(a)[1] - c(b)[1]) * dy)[0] : null;
    end?.focus();
    return !!end;
  }
  press(main = false) {
    const e = document.activeElement as HTMLElement | null;
    if (!main && e && this.list().includes(e)) e.click();
    else $(`#${this.at} .main`)?.click();
  }
}
