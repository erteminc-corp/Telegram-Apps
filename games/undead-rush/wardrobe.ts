// The second page of the garage: a free colour for every car, and skins that parts unlock once for all four cars.
// A locked skin can be tried on: the car in the menu wears it at once, and it comes off unless it is unlocked.
import type { CarId } from "./cars";
import { COLOURS, SKINS, inkOf, type Colour, type SkinId } from "./skins";
import { keep, load } from "./store";
import type { Word } from "./words";

interface Look {
  colour: Colour;
  skin: SkinId;
}
interface Shop {
  T: (k: Word) => string;
  lang: () => string;
  /** the car on show, and the colour it was made in */
  car: () => { id: CarId; paint: number };
  parts: () => number;
  pay: (n: number) => void;
  /** the look changed: paint the car */
  onLook: () => void;
}
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
const read = <T>(k: string, or: T): T => {
  try {
    return (JSON.parse(load(k) ?? "null") as T | null) ?? or;
  } catch {
    return or;
  }
};

export class Wardrobe {
  private looks: Partial<Record<CarId, Look>> = {};
  private own = new Set<SkinId>(["none"]);
  /** a locked skin that is only being tried on */
  private trying: SkinId | null = null;
  constructor(
    private box: HTMLElement,
    private s: Shop,
  ) {
    const known = (v: unknown): v is SkinId => SKINS.some((k) => k.id === v);
    const owned = read<unknown>("ur_skins", []);
    if (Array.isArray(owned)) for (const k of owned) if (known(k)) this.own.add(k);
    for (const [id, v] of Object.entries(read<Record<string, Partial<Look>>>("ur_look", {}))) {
      if (!v || typeof v !== "object") continue;
      this.looks[id as CarId] = { colour: v.colour && v.colour in COLOURS ? v.colour : "own", skin: known(v.skin) && this.own.has(v.skin) ? v.skin : "none" };
    }
  }
  private look(): Look {
    return (this.looks[this.s.car().id] ??= { colour: "own", skin: "none" });
  }
  /** What the car wears now. */
  get worn(): { paint: number; skin: number } {
    const l = this.look(),
      id = this.trying ?? l.skin;
    return { paint: l.colour === "own" ? this.s.car().paint : COLOURS[l.colour], skin: SKINS.findIndex((k) => k.id === id) };
  }
  /** Takes off what was not unlocked. */
  settle() {
    if (!this.trying) return;
    this.trying = null;
    this.s.onLook();
  }
  private save() {
    keep("ur_look", JSON.stringify(this.looks));
    keep("ur_skins", JSON.stringify([...this.own].filter((k) => k !== "none")));
  }
  draw(focus?: string) {
    const { T } = this.s,
      l = this.look(),
      at = this.trying ?? l.skin,
      n = this.s.lang() === "uk" ? 1 : 0,
      spec = SKINS.find((k) => k.id === at)!,
      short = spec.price - this.s.parts(),
      paint = this.worn.paint,
      all: [Colour, number][] = [["own", this.s.car().paint], ...(Object.entries(COLOURS) as [Colour, number][])];
    this.box.style.setProperty("--c", hex(paint));
    this.box.style.setProperty("--g", `rgb(${inkOf((paint >> 16) / 255, ((paint >> 8) & 255) / 255, (paint & 255) / 255).map((v) => Math.round(v * 255))})`);
    this.box.innerHTML =
      `<h3>${T("colours")} <small>${T("free")}</small></h3><div id="hues">` +
      all
        .map(
          ([k, c]) => `<button data-c="${k}" style="background:${hex(c)}" aria-pressed="${k === l.colour}" aria-label="${T(`c_${k}`)}" title="${T(`c_${k}`)}"></button>`,
        )
        .join("") +
      `</div><h3>${T("skins")}</h3><div id="skins">` +
      SKINS.map((k) => {
        const mine = this.own.has(k.id);
        return `<button data-s="${k.id}" class="${mine ? "" : "shut"}" aria-pressed="${k.id === at}"><svg viewBox="0 0 72 36" preserveAspectRatio="none" aria-hidden="true">${k.art}</svg><span>${k.name[n]}</span>${mine ? "" : `<b>${k.price}</b>`}</button>`;
      }).join("") +
      `</div>` +
      (this.trying ? `<button id="unlock" ${short > 0 ? "disabled" : ""}>${short > 0 ? `${T("short")} ${short}` : `${T("unlock")} ${spec.price}`}</button>` : "");
    for (const b of this.box.querySelectorAll<HTMLButtonElement>("button")) b.onclick = () => this.tap(b);
    if (focus) this.box.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
    if (this.trying) this.box.querySelector(`[data-s="${this.trying}"]`)?.scrollIntoView({ block: "nearest" });
  }
  private tap(b: HTMLButtonElement) {
    const l = this.look(),
      { c, s } = b.dataset as { c?: Colour; s?: SkinId };
    if (c) l.colour = c;
    else if (s) {
      if (this.own.has(s)) {
        l.skin = s;
        this.trying = null;
      } else this.trying = s;
    } else if (this.trying) {
      const k = SKINS.find((q) => q.id === this.trying)!;
      if (k.price > this.s.parts()) return;
      this.own.add(k.id);
      l.skin = k.id;
      this.trying = null;
      this.save();
      this.s.pay(k.price);
    }
    this.save();
    this.s.onLook();
    this.draw(c ? `[data-c="${c}"]` : `[data-s="${this.trying ?? l.skin}"]`);
  }
}
