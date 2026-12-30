import { storage } from "../../shared/telegram";
import type { Lang } from "./i18n";
import { VOICES } from "./tracks";

export type GoalKind = "notes" | "laps" | "erase" | "near" | "clean" | "score";
export type Goal = { k: GoalKind; n: number; p: number };
export type Save = {
  total: number; runs: number; best: number;
  tracks: Record<number, { s: number; l: number }>;
  day: { d: number; best: number };
  voice: string; goals: Goal[]; made: number; flashes: number;
  sound: boolean; haptic: boolean; eco: boolean; lang: Lang | null;
};
export const save: Save = {
  total: 0, runs: 0, best: 0, tracks: {}, day: { d: 0, best: 0 }, voice: "pluck",
  goals: [], made: 0, flashes: 0, sound: true, haptic: true, eco: false, lang: null,
};
const KEY = "refrain_progress_v1";

export async function load() {
  try {
    const raw = await Promise.race([storage.get(KEY), new Promise<null>((r) => setTimeout(() => r(null), 2500))]);
    if (raw) Object.assign(save, JSON.parse(raw));
  } catch { /* storage blocked or damaged: play on with defaults */ }
  while (save.goals.length < 3) save.goals.push(makeGoal());
}
export function store() {
  try { storage.set(KEY, JSON.stringify(save)).catch(() => {}); } catch { /* blocked */ }
}

// Goals come in a fixed order and slowly grow, so there is always one within reach.
const LADDER: [GoalKind, number, number][] = [["notes", 15, 6], ["near", 5, 4], ["laps", 4, 1], ["erase", 3, 3], ["score", 60, 45], ["clean", 3, 0.5]];
function makeGoal(): Goal {
  const i = save.made++, [k, base, up] = LADDER[i % LADDER.length], tier = Math.floor(i / LADDER.length);
  return { k, n: Math.min(Math.round(base + up * tier), k === "laps" ? 20 : k === "clean" ? 9 : 999), p: 0 };
}
export const GOAL_PRIZE = 15;
export type Result = { notes: number; laps: number; erased: number; nears: number; score: number; clean: number };

/** Applies a run to the goals. Returns the ones just completed; they are already replaced. */
export function applyGoals(r: Result): Goal[] {
  const done: Goal[] = [];
  save.goals = save.goals.map((g) => {
    if (g.k === "erase") g.p += r.erased;
    else if (g.k === "near") g.p += r.nears;
    else g.p = Math.max(g.p, { notes: r.notes, laps: r.laps, score: r.score, clean: r.clean }[g.k]);
    if (g.p < g.n) return g;
    done.push(g);
    return makeGoal();
  });
  return done;
}

export const unlocked = (at: number) => save.total >= at;
export const nextVoice = () => VOICES.find((v) => v.at > save.total);
export const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };

// Small pictures of finished tracks stay on this device only.
export const thumb = {
  get(i: number) { try { return localStorage.getItem(`refrain_art_${i}`); } catch { return null; } },
  set(i: number, url: string) { try { localStorage.setItem(`refrain_art_${i}`, url); } catch { /* full or blocked */ } },
};
