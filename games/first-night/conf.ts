// The player's settings. Kept in Telegram's cloud, except for the measured speed level, which belongs to one phone.
import { storage } from "../../shared/telegram";
import type { Tier } from "./render";

export type Steer = "strip" | "buttons" | "swipe" | "tilt" | "wheel";
/** Gas and brake while the phone itself is the steering wheel. */
export type Pedals = "one" | "two" | "auto" | "lean";
export const conf = {
  lang: "", diff: "normal", cam: "mid", weather: "auto", unit: "km", shake: true, vib: true, blood: true,
  ctl: "tilt" as Steer, ped: "one" as Pedals, assist: true, inside: false, sens: 50, auto: false, swap: false, btn: "md", tilt0: 0,
  // graphics overrides: an empty string means "as the level says"
  q: "auto" as "auto" | Tier, res: "", shadow: "", refl: "", ao: "", aa: "", view: "", crowd: "", fpsCap: "60", film: true, fps: false,
  music: 70, sfx: 90, amb: 80, best: 0, v: 0,
};
export type Conf = typeof conf;
export const CAPS = ["30", "40", "50", "60"];
export const GFX = ["res", "shadow", "refl", "ao", "aa", "view", "crowd"] as const;
const KEY = "first_night_v1", LEVEL = "first_night_level_v2"; // the keys keep the first working title so that records survive
export async function load() {
  try { const s = await storage.get(KEY); if (!s) return; const o = JSON.parse(s) as Record<string, unknown>; for (const k of Object.keys(conf)) if (typeof o[k] === typeof conf[k as keyof Conf]) (conf as Record<string, unknown>)[k] = o[k]; } catch { /* first run */ } finally {
    // the second version steers by tilting; whoever comes from the first one gets it once and may switch back
    if (conf.v < 2) { conf.v = 2; conf.ctl = "tilt"; } if (!CAPS.includes(conf.fpsCap)) conf.fpsCap = "60";
  }
}
export const save = async () => { try { await storage.set(KEY, JSON.stringify(conf)); } catch { /* storage may be blocked */ } };
export const loadLevel = (): number => { try { const v = localStorage.getItem(LEVEL); return v === null ? -1 : +v; } catch { return -1; } };
export const saveLevel = (l: number) => { try { localStorage.setItem(LEVEL, String(l)); } catch { /* */ } };
