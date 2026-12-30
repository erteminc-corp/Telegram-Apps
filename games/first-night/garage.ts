// The garage over the 3D car: cars and upgrades, looks, weapons. Also the picture story and the papers found on the way.
import pic0 from "./assets/story0.webp";
import pic1 from "./assets/story1.webp";
import pic2 from "./assets/story2.webp";
import pic3 from "./assets/story3.webp";
import pic4 from "./assets/story4.webp";
import pic5 from "./assets/story5.webp";
import { t, type Key } from "./i18n";
import { CARS, GUNS, GUN_COST, LIGHTS, LOOKS, MAX, NOTES, PAINTS, PATTERNS, RIMS, SPECS, UPS, UP_COST, buyLevel, buyUp, gun, look, own, pay, saveOwn, stats, up, type CarId, type Gun, type Look } from "./own";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(n: K, cls = "", text = "") => { const e = document.createElement(n); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const css = (hex: number) => `#${hex.toString(16).padStart(6, "0")}`;
export interface GarageHooks { /** put a car on display; resolves when it is there */ show(c: CarId): Promise<void>; look(): void; fit(): void; sound(ok: boolean): void }

export class Garage {
  tab: "car" | "look" | "guns" = "car"; seen: CarId = own.car; private busy = false;
  constructor(private h: GarageHooks) {}
  open() { this.seen = own.car; this.render(); }
  private async pick(c: CarId) { if (this.busy || c === this.seen) return; this.busy = true; this.seen = c; this.render(); try { await this.h.show(c); if (own.cars.includes(c)) { own.car = c; void saveOwn(); } } catch { this.seen = own.car; } this.busy = false; this.render(); }
  private done(ok: boolean) { this.h.sound(ok); if (ok) { this.h.fit(); this.render(); } }
  /** A button with a price; when there is not enough money, it says how much is missing. */
  private price(b: HTMLButtonElement, cost: number, buy: () => boolean) { if (own.coins < cost) b.setAttribute("aria-disabled", "true"); b.onclick = () => { if (own.coins < cost) { const was = b.textContent; b.textContent = t("needMore", cost - own.coins); this.h.sound(false); setTimeout(() => { b.textContent = was; }, 1300); return; } this.done(buy()); }; return b; }
  private lift(name: string, note: string, level: number, cost: number, buy: () => boolean) { const r = el("div", "lift"), p = el("div", "pips"); r.append(el("span", "", name)); for (let i = 0; i < MAX; i++) p.append(el("i", i < level ? "on" : "")); r.append(p); if (note) r.append(el("small", "", note)); r.append(level >= MAX ? el("em", "", t("max")) : this.price(el("button", "", String(cost)), cost, buy)); return r; }
  render() {
    $("money").lastElementChild!.textContent = String(own.coins); const tabs = $("gtabs"), body = $("gbody"), y = body.scrollTop, same = body.dataset.tab === this.tab; tabs.replaceChildren(); body.replaceChildren(); body.dataset.tab = this.tab; const c = this.seen, mine = own.cars.includes(c);
    for (const [k, n] of [["car", "g_car"], ["look", "g_look"], ["guns", "g_guns"]] as const) { const b = el("button", "", t(n)); b.setAttribute("aria-pressed", String(k === this.tab)); b.onclick = () => { this.tab = k; this.render(); }; tabs.append(b); }
    if (this.tab !== "guns") { const row = el("div", "picks"); for (const k of CARS) { const b = el("button", "", t(`c_${k}`)); b.setAttribute("aria-pressed", String(k === c)); b.onclick = () => void this.pick(k); row.append(b); } body.append(row); }
    if (this.tab === "car") {
      body.append(el("p", "note", this.busy ? t("fetching") : t(`c_${c}_n`))); const s = stats(c), g = el("div", "bars"); for (const [k, v, m] of [["b_top", s.top, 36], ["b_pull", s.pull, 14.5], ["b_grip", s.grip, 13], ["b_hp", s.hp, 480]] as const) { const i = el("i"); i.style.setProperty("--w", `${Math.min(100, (v / m) * 100)}%`); g.append(el("span", "", t(k)), i); } body.append(g);
      if (!mine) { const cost = SPECS[c].price; body.append(this.price(el("button", "go", `${t("buy_car")}, ${cost}`), cost, () => { if (!pay(cost)) return false; own.cars.push(c); own.car = c; void saveOwn(); return true; })); } else for (const k of UPS) { const l = up(c, k); body.append(this.lift(t(`u_${k}`), t(`n_${k}`), l, UP_COST[l] ?? 0, () => buyUp(c, k))); }
    } else if (this.tab === "look") {
      if (!mine) body.append(el("p", "note", t(`c_${c}_n`))); const COLOURS: Record<Look, number[] | null> = { paint: PAINTS, pattern: null, rims: RIMS, lamps: LIGHTS };
      for (const k of LOOKS) { const names = t(`p_${k}`).split("|"), row = el("div", "dots"), list = COLOURS[k]; body.append(el("h3", "", t(`l_${k}`))); for (let i = 0; i < (list?.length ?? PATTERNS); i++) { const b = el("button", list ? "" : "name", list ? "" : names[i]); if (list) { b.style.background = css(list[i]!); b.setAttribute("aria-label", names[i] ?? ""); } b.setAttribute("aria-pressed", String(look(c, k) === i)); b.onclick = () => { own.look[`${c}_${k}`] = i; void saveOwn(); this.h.look(); this.render(); }; row.append(b); } body.append(row); }
    } else for (const [g, d] of Object.entries(GUNS) as [Gun, (typeof GUNS)[Gun]][]) {
      body.append(el("h3", "", t(`w_${g}`)), el("p", "note", t(`w_${g}_n`))); if (!own.guns.includes(g)) body.append(this.price(el("button", "go", `${t("buy_gun")}, ${d.price}`), d.price, () => { if (!pay(d.price)) return false; own.guns.push(g); void saveOwn(); return true; }));
      else for (const k of d.levels) { const l = gun(g, k); body.append(this.lift(t(`w_${k}` as Key), "", l, GUN_COST[l] ?? 0, () => buyLevel(g, k))); }
    }
    body.scrollTop = same ? y : 0;
  }
}

const PAGES = [pic0, pic1, pic2, pic3, pic4, pic5];
/** Six pictures with a line each. Calls back at the end or when skipped. */
export function tellStory(end: () => void) {
  const s = $("story"), img = s.querySelector("img")!, p = s.querySelector("p")!; let n = 0; const page = () => { img.src = PAGES[n]!; p.textContent = t(`story_${n}` as Key); $("snext").textContent = t(n < PAGES.length - 1 ? "next" : "play"); if (n + 1 < PAGES.length) new Image().src = PAGES[n + 1]!; }; page(); $("snext").onclick = () => { if (++n < PAGES.length) page(); else end(); }; $("sskip").onclick = end;
}
export function showPaper(n: number) { const a = $("paper").querySelector("article")!; a.querySelector("h2")!.textContent = t(`note_t${n}` as Key); a.querySelector("p")!.textContent = t(`note_${n}` as Key); a.scrollTop = 0; }
export function listPapers(open: (n: number) => void) {
  const l = $("nlist"); l.replaceChildren(el("p", "note", `${own.notes.length} / ${NOTES}. ${t("notes_sub")}`)); for (let n = 0; n < NOTES; n++) { const have = own.notes.includes(n), b = el("button", "pickl", have ? t(`note_t${n}` as Key) : t("note_none")); b.disabled = !have; b.onclick = () => open(n); l.append(b); }
}
