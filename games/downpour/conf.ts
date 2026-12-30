// Weapons and rules. Distances in metres, time in seconds.
export type WeaponId = "pistol" | "smg" | "shotgun" | "rifle" | "sniper" | "launcher";
export type LootKind = Exclude<WeaponId, "pistol"> | "medkit" | "armour" | "grenades";

export interface Weapon {
  dmg: number; gap: number; mag: number; total: number; reload: number; speed: number; spread: number; range: number;
  pellets: number; kick: number; muzzle: number; width: number; tint: [number, number, number];
}
const w = (dmg: number, gap: number, mag: number, total: number, reload: number, speed: number, spread: number, range: number, kick: number, muzzle: number, tint: [number, number, number], pellets = 1, width = 0.05): Weapon =>
  ({ dmg, gap, mag, total, reload, speed, spread, range, kick, muzzle, tint, pellets, width });

export const WEAPONS: Record<WeaponId, Weapon> = {
  pistol: w(15, 0.24, 12, Infinity, 1.1, 34, 0.03, 18, 0.35, 0.2, [1, 0.8, 0.45]),
  smg: w(10, 0.075, 30, 90, 1.5, 34, 0.085, 15, 0.22, 0.42, [1, 0.78, 0.4]),
  shotgun: w(10, 0.78, 6, 24, 1.9, 32, 0.17, 10, 1, 0.68, [1, 0.62, 0.28], 9),
  rifle: w(17, 0.115, 25, 75, 1.8, 42, 0.035, 24, 0.35, 0.74, [1, 0.72, 0.35]),
  sniper: w(78, 1.15, 4, 12, 2.2, 78, 0.002, 36, 1.2, 1.05, [0.45, 0.85, 1], 1, 0.09),
  launcher: w(90, 0.85, 4, 8, 2.4, 17, 0.02, 16, 1, 0.58, [1, 0.5, 0.2]),
};
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
export const LOOT_KINDS: LootKind[] = ["smg", "shotgun", "rifle", "sniper", "launcher", "medkit", "armour", "grenades"];
/** What can appear on a spot, by its tier: 0 ordinary, 1 good, 2 the middle of the yard. */
export const LOOT_TABLE: LootKind[][] = [
  ["smg", "smg", "shotgun", "shotgun", "medkit", "medkit", "armour", "grenades"],
  ["rifle", "rifle", "sniper", "smg", "armour", "medkit"],
  ["launcher", "sniper", "rifle"],
];

export const RADIUS = 0.42;
export const SPEED = 4.7;
export const DASH = { time: 0.2, speed: 14, cool: 2.4 };
export const NADE = { fuse: 1.35, speed: 11.5, dmg: 95, radius: 3.1, max: 3 };
export const BARREL = { dmg: 80, radius: 3, back: 24, r: 0.29 };
export const RESPAWN = 3;
export const PROTECT = 1.6;
export const GOAL = 15;
export const MATCH = 6 * 60;

export const TEAM: [number, number, number][] = [[0.1, 0.75, 1], [1, 0.24, 0.12], [1, 0.72, 0.08], [0.62, 0.3, 1], [0.25, 0.95, 0.4], [1, 0.3, 0.7]];
export const TEAM_CSS = ["#38cfff", "#ff5a3d", "#ffc02e", "#a56bff", "#4ff07a", "#ff6fb8"];
