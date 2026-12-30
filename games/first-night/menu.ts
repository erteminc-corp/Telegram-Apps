// Settings screen: tabs with rows described as data, rebuilt whenever the tab or the language changes.
import { CAPS, conf, GFX, save, type Conf } from "./conf";
import { LANGS, LANG_NAMES, LANG_SHORT, setLang, lang, t, type Key } from "./i18n";

export interface Hooks { graphics(): void; controls(): void; volume(k: "music" | "sfx" | "amb"): void; level(): void; credits(): void; changed(k: keyof Conf): void; size(): [string, string] }
type Opt = [value: string, label: string];
const TABS: [string, Key][] = [["game", "tGame"], ["control", "tControl"], ["gfx", "tGfx"], ["sound", "tSound"], ["lang", "tLang"]];
const el = <K extends keyof HTMLElementTagNameMap>(n: K, cls = "", text = "") => { const e = document.createElement(n); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export class Settings {
  private tab = "game"; private uid = 0;
  constructor(private tabs: HTMLElement, private body: HTMLElement, private quick: HTMLElement, private h: Hooks) { this.render(); }
  private put(k: keyof Conf, v: string | number | boolean) { (conf as Record<string, unknown>)[k] = v; void save(); this.h.changed(k); }
  private seg(k: keyof Conf, name: string, opts: Opt[], after?: () => void, cls = "") {
    const f = el("fieldset", `seg ${cls}`), l = el("legend", "", name), row = el("div"), n = `r${this.uid++}`; f.append(l, row);
    for (const [v, text] of opts) { const lab = el("label"), i = el("input"); i.type = "radio"; i.name = n; i.checked = conf[k] === v; i.onchange = () => { this.put(k, v); after?.(); }; lab.append(i, el("span", "", text)); row.append(lab); }
    this.body.append(f);
  }
  private sel(k: keyof Conf, name: string, opts: Opt[], after: () => void) { const l = el("label", "row", name), s = el("select"); for (const [v, text] of opts) s.add(new Option(text, v)); s.value = String(conf[k]); if (s.selectedIndex < 0) s.selectedIndex = 0; s.onchange = () => { this.put(k, s.value); after(); }; l.append(s); this.body.append(l); }
  private sw(k: keyof Conf, name: string, after?: () => void) { const l = el("label", "sw"), i = el("input"); i.type = "checkbox"; i.setAttribute("role", "switch"); i.checked = conf[k] as boolean; i.onchange = () => { this.put(k, i.checked); after?.(); }; l.append(el("span", "", name), i); this.body.append(l); }
  private range(k: "music" | "sfx" | "amb" | "sens", name: string) {
    const l = el("label", "range"), i = el("input"), o = el("output", "", String(conf[k])), top = el("span", "", name); top.append(o); i.type = "range"; i.min = "0"; i.max = "100"; i.value = String(conf[k]);
    const fill = () => i.style.setProperty("--v", `${i.value}%`); fill(); i.oninput = () => { conf[k] = +i.value; o.textContent = i.value; fill(); if (k !== "sens") this.h.volume(k); }; i.onchange = () => this.put(k, +i.value); l.append(top, i); this.body.append(l);
  }
  private note(text: string) { this.body.append(el("p", "note", text)); }
  render(tab = this.tab) {
    const same = tab === this.tab, y = this.body.scrollTop; this.tab = tab; this.uid = 0; this.tabs.replaceChildren(); this.body.replaceChildren(); this.quick.replaceChildren();
    for (const [id, k] of TABS) { const b = el("button", "", t(k)); b.setAttribute("aria-pressed", String(id === tab)); b.onclick = () => this.render(id); this.tabs.append(b); if (id === tab) requestAnimationFrame(() => { this.tabs.scrollLeft = b.offsetLeft - (this.tabs.clientWidth - b.offsetWidth) / 2; }); }
    for (const l of LANGS) { const b = el("button", "", LANG_SHORT[l]); b.lang = l; b.setAttribute("aria-label", LANG_NAMES[l]); b.setAttribute("aria-pressed", String(l === lang())); b.onclick = () => this.language(l); this.quick.append(b); }
    const again = () => this.render(), G = this.h.graphics;
    if (tab === "game") {
      this.seg("diff", t("diff"), [["easy", t("easy")], ["normal", t("normal")], ["hard", t("hard")]]); this.note(t("diffNote")); this.seg("cam", t("cam"), [["near", t("near")], ["mid", t("mid")], ["far", t("far")]]); this.seg("weather", t("weather"), [["auto", t("wAuto")], ["dry", t("wDry")], ["storm", t("wStorm")]]); this.seg("unit", t("unit"), [["km", t("kmh")], ["mi", t("mph")]]);
      this.sw("inside", t("inside"), () => this.h.changed("inside")); this.sw("shake", t("shake")); this.sw("vib", t("vib")); this.sw("blood", t("blood")); const c = el("button", "link", t("credits")); c.onclick = () => this.h.credits(); this.body.append(c);
    } else if (tab === "control") {
      const done = () => { this.h.controls(); again(); }; this.seg("ctl", t("ctl"), [["tilt", t("cTilt")], ["wheel", t("cWheel")], ["strip", t("cStrip")], ["buttons", t("cButtons")], ["swipe", t("cSwipe")]], done); this.note(t(({ strip: "nStrip", buttons: "nButtons", swipe: "nSwipe", tilt: "nTilt", wheel: "nWheel" } as const)[conf.ctl]));
      if (conf.ctl === "tilt") { this.seg("ped", t("ped"), [["one", t("pOne")], ["two", t("pTwo")], ["auto", t("pAuto")], ["lean", t("pLean")]], done, "two"); this.note(t(({ one: "nOne", two: "nTwo", auto: "nAuto", lean: "nLean" } as const)[conf.ped])); } this.range("sens", t("sens"));
      if (conf.ctl === "tilt") { const b = el("button", "plain", t("level")); b.onclick = () => { this.h.level(); void save(); b.textContent = t("tiltSet"); }; this.body.append(b); }
      if (conf.ctl !== "tilt") this.sw("auto", t("auto")); this.sw("assist", t("assist")); if (conf.ctl !== "swipe") { this.sw("swap", t("swap"), this.h.controls); this.seg("btn", t("btn"), [["s", t("s")], ["md", t("md")], ["l", t("l")]], this.h.controls); }
    } else if (tab === "gfx") {
      const L: Opt = ["", t("asLevel")]; this.sel("q", t("q"), [["auto", t("qAuto")], ["min", t("qMin")], ["low", t("qLow")], ["medium", t("qMed")], ["high", t("qHigh")], ["ultra", t("qUltra")]], () => { for (const k of GFX) conf[k] = ""; void save(); G(); again(); });
      this.sel("res", t("res"), [L, ...["25", "33", "40", "50", "60", "75", "100"].map((v): Opt => [v, v + t("ofScreen")])], G); const n = el("p", "note"); n.id = "resnow"; this.body.append(n); this.size();
      this.seg("fpsCap", t("cap"), CAPS.map((v): Opt => [v, v])); this.note(t("capNote"));
      this.sel("shadow", t("shadow"), [L, ["0", t("shNo")], ["256", t("shSky")], ["512", t("shSimple")], ["1024", t("shNormal")], ["2048", t("shSharp")]], G); this.sel("refl", t("refl"), [L, ["0", t("rSimple")], ["9", t("rLight")], ["14", t("rNormal")], ["28", t("rFull")]], G); this.sel("ao", t("ao"), [L, ["0", t("off")], ["5", t("aoLight")], ["10", t("aoFull")]], G); this.sel("aa", t("aa"), [L, ["0", t("aaFast")], ["2", t("aa2")], ["4", t("aa4")]], G);
      this.sel("view", t("view"), [L, ["45", t("vNear")], ["66", t("vMid")], ["85", t("vFar")]], G); this.sel("crowd", t("crowd"), [L, ["12", t("few")], ["26", t("some")], ["44", t("many")]], G); this.sw("film", t("film"), G); this.sw("fps", t("showFps"));
    } else if (tab === "sound") { this.range("music", t("music")); this.range("sfx", t("sfx")); this.range("amb", t("amb")); }
    else for (const l of LANGS) { const b = el("button", "pickl", LANG_NAMES[l]); b.lang = l; b.setAttribute("aria-pressed", String(l === lang())); b.onclick = () => this.language(l); this.body.append(b); }
    this.body.scrollTop = same ? y : 0;
  }
  /** Shows the resolution the scene is drawn at right now. */
  size() { const e = document.getElementById("resnow"); if (e) e.textContent = t("resNow", ...this.h.size()); }
  private language(l: string) { conf.lang = l; void save(); setLang(l); this.h.changed("lang"); this.render(); }
}
