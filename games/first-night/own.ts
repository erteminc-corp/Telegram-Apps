// What the player owns: nuts (the money), cars, upgrades, weapons, papers found. Kept apart from the settings.
import { storage } from "../../shared/telegram";

export type CarId = "jeep" | "saloon" | "apc";
export type Gun = "gun" | "rocket" | "blades";
export const CARS: CarId[] = ["jeep", "saloon", "apc"], UPS = ["engine", "wheels", "armour", "speed", "accel"] as const, LOOKS = ["paint", "pattern", "rims", "lamps"] as const;
export type Up = (typeof UPS)[number]; export type Look = (typeof LOOKS)[number];
/** Top speed and pull in m/s and m/s², grip and weight. */
export const SPECS: Record<CarId, { file: "car" | "saloon" | "apc"; hp: number; top: number; pull: number; grip: number; mass: number; price: number; tone: number; roll: number }> = {
  jeep: { file: "car", hp: 100, top: 21, pull: 7.2, grip: 8.4, mass: 1, price: 0, tone: 1, roll: 1.2 },
  saloon: { file: "saloon", hp: 80, top: 25.5, pull: 8.8, grip: 9.6, mass: 0.72, price: 1800, tone: 1.14, roll: 0.9 },
  apc: { file: "apc", hp: 240, top: 17.5, pull: 5.8, grip: 7.4, mass: 2.6, price: 6500, tone: 0.78, roll: 0.7 },
};
export const PAINTS = [0x65764c, 0x7a1512, 0x27415f, 0xb9b4a4, 0x17181a, 0xb0661a, 0x8a8f94, 0x3f2a4d, 0x1d4a3c, 0xc9c9c4, 0x8f3b12, 0x2b7f86], RIMS = [0xaeb2b6, 0x1b1c1e, 0xa8842c, 0x8a1814, 0xd8d8d2, 0x2c4d74], LIGHTS = [0xffe8c7, 0xf4f8ff, 0xffd24a, 0xbfe0ff], PATTERNS = 6;
export const MAX = 5, UP_COST = [150, 300, 550, 900, 1400], GUN_COST = [200, 380, 650, 1000, 1500];
export const GUNS: Record<Gun, { price: number; levels: string[] }> = { gun: { price: 0, levels: ["rate", "reload", "mag", "power"] }, rocket: { price: 2400, levels: ["reload", "blast"] }, blades: { price: 900, levels: ["sharp", "wide"] } };
/** Values by level. */
export const RATE = [3.4, 4.5, 5.8, 7.2, 8.8, 10.5], RELOAD = [6.5, 5.4, 4.4, 3.5, 2.7, 2], MAG = [100, 140, 180, 220, 260, 300], POWER = [34, 42, 51, 62, 78, 101], R_RELOAD = [16, 13.5, 11, 9, 7, 5], R_BLAST = [3.6, 4.1, 4.7, 5.4, 6.2, 7];
/** What things pay. Difficulty multiplies all of it. */
export const PAY = { ram: 5, shot: 3, blast: 3, cut: 5, runner: 2, giant: 120, stalker: 260, km: 20, human: -15, note: 40 };
export const NOTES = 8;

const SOLD: Record<CarId, Record<Look, number>> = { jeep: { paint: 0, pattern: 0, rims: 0, lamps: 0 }, saloon: { paint: 9, pattern: 0, rims: 0, lamps: 0 }, apc: { paint: 0, pattern: 0, rims: 1, lamps: 0 } };
export const own = { coins: 0, total: 0, car: "jeep" as CarId, cars: ["jeep"] as CarId[], up: {} as Record<string, number>, look: {} as Record<string, number>, guns: ["gun"] as Gun[], lv: {} as Record<string, number>, story: false, notes: [] as number[] };
const KEY = "first_night_own_v1", int = (v: unknown, top: number) => (typeof v === "number" && v > 0 ? Math.min(top, Math.floor(v)) : 0);
export async function loadOwn() {
  try {
    const s = await storage.get(KEY); if (!s) return; const o = JSON.parse(s) as Partial<typeof own>; own.coins = int(o.coins, 1e9); own.total = int(o.total, 1e9); own.story = !!o.story;
    own.cars = CARS.filter((c) => c === "jeep" || !!o.cars?.includes(c)); own.guns = (Object.keys(GUNS) as Gun[]).filter((g) => g === "gun" || !!o.guns?.includes(g)); own.car = own.cars.includes(o.car as CarId) ? (o.car as CarId) : "jeep"; own.notes = [...new Set(o.notes ?? [])].filter((n) => Number.isInteger(n) && n >= 0 && n < NOTES);
    for (const k of ["up", "lv"] as const) for (const [a, b] of Object.entries(o[k] ?? {})) own[k][a] = int(b, MAX); for (const [a, b] of Object.entries(o.look ?? {})) own.look[a] = int(b, 99);
  } catch { /* first run */ }
}
export const saveOwn = async () => { try { await storage.set(KEY, JSON.stringify(own)); } catch { /* storage may be blocked */ } };
export const up = (c: CarId, k: Up) => own.up[`${c}_${k}`] ?? 0, gun = (g: Gun, k: string) => own.lv[`${g}_${k}`] ?? 0, look = (c: CarId, k: Look) => own.look[`${c}_${k}`] ?? SOLD[c][k];
export const maxHp = (c: CarId) => SPECS[c].hp * (1 + 0.2 * up(c, "armour"));
/** Speed, pull, grip and strength with the upgrades in. */
export const stats = (c: CarId) => { const s = SPECS[c], e = up(c, "engine"); return { top: s.top * (1 + 0.065 * up(c, "speed") + 0.015 * e), pull: s.pull * (1 + 0.09 * up(c, "accel") + 0.04 * e), grip: s.grip * (1 + 0.065 * up(c, "wheels")), push: s.mass * (1 + 0.16 * e), hp: maxHp(c) }; };
export const pay = (n: number) => { if (own.coins < n) return false; own.coins -= n; return true; };
export const earn = (n: number) => { own.coins = Math.max(0, own.coins + n); if (n > 0) own.total += n; };
export function buyUp(c: CarId, k: Up): boolean { const l = up(c, k); if (l >= MAX || !pay(UP_COST[l]!)) return false; own.up[`${c}_${k}`] = l + 1; void saveOwn(); return true; }
export function buyLevel(g: Gun, k: string): boolean { const l = gun(g, k); if (l >= MAX || !pay(GUN_COST[l]!)) return false; own.lv[`${g}_${k}`] = l + 1; void saveOwn(); return true; }
