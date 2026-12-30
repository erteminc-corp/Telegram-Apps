import type { Rule } from "./sim.ts";
import type { Lang } from "./i18n.ts";

export type Beat = "four" | "break" | "half" | "shuffle";
export type Song = {
  bpm: number; root: number; minor: boolean; chords: number[]; beat: Beat; hues: number[];
};
export type Track = Song & { name: Record<Lang, string>; rules: Rule[]; target: number; par: number };

// loopTicks = 57600 / bpm must be whole: 80, 90, 96, 100, 120, 128, 144, 150.
export const loopTicks = (bpm: number) => Math.round(57600 / bpm);

// Chords are semitones above the root, one per bar; quality comes from the scale.
const T = (uk: string, en: string, rules: Rule[], target: number, par: number, bpm: number, root: number, minor: boolean, chords: number[], beat: Beat, hues: number[]): Track =>
  ({ name: { uk, en }, rules, target, par, bpm, root, minor, chords, beat, hues });

export const TRACKS: Track[] = [
  T("Перше коло", "First lap", [], 18, 4, 100, 57, true, [0, 8, 3, 10], "half", [190, 210, 165, 230]),
  T("Чотири стовпи", "Four pillars", ["pillars"], 22, 5, 100, 55, true, [0, 3, 8, 10], "four", [28, 45, 12, 340]),
  T("Маятник", "Pendulum", ["bar"], 24, 5, 96, 52, true, [0, 5, 8, 7], "break", [330, 300, 350, 280]),
  T("Близнюки", "Twins", ["mirror"], 24, 5, 120, 57, false, [0, 7, 9, 5], "four", [150, 130, 170, 95]),
  T("Без стін", "No walls", ["wrap"], 28, 6, 128, 57, true, [0, 8, 3, 10], "four", [175, 195, 320, 300]),
  T("Тяжіння", "Gravity", ["well"], 26, 5, 100, 50, true, [0, 10, 8, 10], "break", [265, 285, 245, 310]),
  T("Темна кімната", "Dark room", ["dark"], 26, 5, 80, 55, true, [0, 8, 5, 7], "half", [40, 52, 25, 60]),
  T("Кола на воді", "Ripples", ["rings"], 24, 5, 90, 53, false, [0, 9, 5, 7], "half", [200, 220, 185, 250]),
  T("Навпаки", "Backwards", ["reverse"], 28, 6, 96, 54, true, [0, 3, 10, 5], "shuffle", [350, 15, 330, 35]),
  T("Вир", "Undertow", ["pillars", "well"], 28, 6, 100, 52, false, [0, 5, 9, 7], "break", [100, 80, 125, 60]),
  T("Годинникар", "Watchmaker", ["bar", "dark"], 28, 6, 120, 53, true, [0, 8, 10, 7], "four", [45, 200, 30, 215]),
  T("Останній приспів", "Last chorus", ["mirror", "reverse"], 32, 6, 128, 57, true, [0, 8, 3, 10], "four", [330, 190, 45, 270]),
];

export const RUN_SONGS: Song[] = [
  { bpm: 100, root: 57, minor: true, chords: [0, 8, 3, 10], beat: "half", hues: [190, 320, 45, 265, 150, 15] },
  { bpm: 120, root: 55, minor: true, chords: [0, 3, 8, 10], beat: "four", hues: [330, 200, 50, 280, 165, 20] },
  { bpm: 96, root: 52, minor: true, chords: [0, 5, 8, 7], beat: "break", hues: [45, 190, 345, 140, 275, 215] },
  { bpm: 120, root: 57, minor: false, chords: [0, 7, 9, 5], beat: "shuffle", hues: [150, 45, 210, 325, 95, 265] },
];

// The instrument you collect. `at` is the number of notes gathered in total.
export type Voice = { id: string; name: Record<Lang, string>; at: number; hue: number; trail: "line" | "beads" | "ribbon" | "dash" | "twin" };
export const VOICES: Voice[] = [
  { id: "pluck", name: { uk: "Струна", en: "String" }, at: 0, hue: 190, trail: "line" },
  { id: "marimba", name: { uk: "Маримба", en: "Marimba" }, at: 40, hue: 30, trail: "beads" },
  { id: "glass", name: { uk: "Скло", en: "Glass" }, at: 110, hue: 170, trail: "twin" },
  { id: "saw", name: { uk: "Неон", en: "Neon" }, at: 220, hue: 315, trail: "ribbon" },
  { id: "bell", name: { uk: "Дзвін", en: "Bell" }, at: 380, hue: 50, trail: "line" },
  { id: "chip", name: { uk: "Вісім біт", en: "Eight bit" }, at: 600, hue: 120, trail: "dash" },
  { id: "flute", name: { uk: "Сопілка", en: "Flute" }, at: 900, hue: 90, trail: "ribbon" },
  { id: "organ", name: { uk: "Орган", en: "Organ" }, at: 1300, hue: 270, trail: "twin" },
  { id: "choir", name: { uk: "Хор", en: "Choir" }, at: 1800, hue: 220, trail: "beads" },
  { id: "star", name: { uk: "Зоря", en: "Star" }, at: 2500, hue: 0, trail: "ribbon" },
];
