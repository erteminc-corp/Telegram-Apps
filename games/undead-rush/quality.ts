// What this machine can do and what each picture level switches on.
import type { Looks } from "./mats";
import type { Extras } from "./post";

const probe = (() => {
  const g = document.createElement("canvas").getContext("webgl2");
  if (!g) return "";
  const e = g.getExtension("WEBGL_debug_renderer_info"),
    s = String(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER));
  g.getExtension("WEBGL_lose_context")?.loseContext();
  return s;
})();
const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8,
  cores = navigator.hardwareConcurrency || 4;
/** no graphics card at all: the processor draws */
export const soft = /swiftshader|llvmpipe|basic render/i.test(probe);
export const phone = matchMedia("(pointer: coarse)").matches;
/** little memory: half-size pictures */
export const tight = mem <= 4;
const strong = /nvidia|geforce|rtx|radeon rx|apple m\d/i.test(probe) && !phone,
  // measured on an RTX 5070 Ti at 1080p: ultra takes 1.0 ms of the card, low 0.4 ms; these cards are at most eight times slower
  mighty = /rtx (a?\d{4})|radeon rx [6-9]\d{3}|apple m\d (pro|max|ultra)/i.test(probe) && !phone;
export const weak = soft || tight || cores <= 4 || /intel.*\bu?hd graphics/i.test(probe) || /mali-[gt]?[4567]\d\b|adreno \(tm\) [3456]\d\d/i.test(probe);

export const LEVELS = ["low", "mid", "high", "ultra"] as const;
export type Level = (typeof LEVELS)[number];
export const firstLevel: Level = mighty ? "ultra" : strong ? "high" : weak ? "low" : "mid";

export interface Preset {
  /** how many dead at once, how far the town is drawn, from where the dead are drawn plainly */
  max: number;
  far: number;
  lod: number;
  /** particles, sharpness limit, distance of detailed cars, raindrops, sharpness of slanted pictures */
  parts: number;
  dpr: number;
  full: number;
  drops: number;
  aniso: number;
  looks: Looks;
  post: Extras;
}
export const PRESET: Record<Level, Preset> = {
  low: {
    max: 50,
    far: 125,
    lod: 0,
    parts: 200,
    dpr: 0.9,
    full: 12,
    drops: 600,
    aniso: 2,
    looks: { moon: false, shade: 0, soft: false, bump: false, mirror: false },
    post: { bloom: 0, ao: false, beams: 0, mirror: false, samples: 0 },
  },
  mid: {
    max: 85,
    far: 165,
    lod: 20,
    parts: 420,
    dpr: phone ? 1.5 : 1.25,
    full: 26,
    drops: 1400,
    aniso: 4,
    looks: { moon: true, shade: 0, soft: false, bump: false, mirror: false },
    post: { bloom: 4, ao: false, beams: 0, mirror: false, samples: 2 },
  },
  high: {
    max: 120,
    far: 215,
    lod: 36,
    parts: 600,
    dpr: 2,
    full: 42,
    drops: 2600,
    aniso: 8,
    looks: { moon: true, shade: 1024, soft: false, bump: true, mirror: false },
    post: { bloom: 5, ao: true, beams: 0, mirror: false, samples: 4 },
  },
  ultra: {
    max: 150,
    far: 250,
    lod: 52,
    parts: 900,
    dpr: 2,
    full: 64,
    drops: 4000,
    aniso: 16,
    looks: { moon: true, shade: 2048, soft: true, bump: true, mirror: true },
    post: { bloom: 6, ao: true, beams: 14, mirror: true, samples: 4 },
  },
};
