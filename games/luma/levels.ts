// Generative levels: every level number maps to a fixed seed, so a level
// is the same each time it is played, but no two levels look alike.

export type Modifier = 'peek' | 'timer' | 'shuffle' | 'twins' | 'spin';

export interface Level {
  n: number;
  pairs: number;
  cols: number;
  rows: number;
  holes: Set<number>; // empty grid cells that give the board its shape
  modifiers: Modifier[];
  theme: number; // index into THEMES
  cards: { shape: number; color: number }[]; // one entry per pair
  seconds: number; // time limit when 'timer' is on
}

export const SHAPE_COUNT = 12;
export const COLORS = [
  '#FF7A85', // coral
  '#FFB067', // peach
  '#F7CF4F', // sun
  '#5FD3A0', // mint
  '#45C4C0', // teal
  '#5AA9F5', // sky
  '#7C8CF8', // indigo
  '#B08AF2', // lavender
  '#F28BC4', // pink
  '#A2D25F', // lime
  '#D9A57B', // sand
  '#8FA6BF', // slate
];

// Card-back gradients. Calm, widely liked hues: blues, teals, violets.
export const THEMES = [
  { name: 'Лагуна', a: '#4F8EF7', b: '#45C4C0' },
  { name: 'Сутінки', a: '#7C6CF2', b: '#E07AC0' },
  { name: 'М’ята', a: '#36B39A', b: '#8BD36A' },
  { name: 'Світанок', a: '#FF8A7A', b: '#FFC36A' },
  { name: 'Глибина', a: '#3D5AFE', b: '#7C8CF8' },
  { name: 'Лаванда', a: '#9C7BF0', b: '#6EA8FF' },
];

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rng = () => number;
export const pick = <T>(r: Rng, a: T[]): T => a[Math.floor(r() * a.length)];
export function shuffle<T>(r: Rng, a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function makeRng(seed: number): Rng {
  return mulberry32(seed);
}

function layout(r: Rng, pairs: number) {
  const cells = pairs * 2;
  const options: { cols: number; rows: number; holes: number }[] = [];
  for (const cols of [3, 4, 5]) {
    const rows = Math.ceil(cells / cols);
    if (rows > 7 || rows < 2) continue;
    for (const extraRow of [0, 1]) {
      const rr = rows + extraRow;
      if (rr > 7) continue;
      const holes = cols * rr - cells;
      if (holes > Math.max(2, cells / 3)) continue;
      // Symmetric holes need an even count, or an odd count with a centre column.
      if (holes % 2 === 1 && cols % 2 === 0) continue;
      options.push({ cols, rows: rr, holes });
    }
  }
  const o = options.length ? pick(r, options) : { cols: 4, rows: Math.ceil(cells / 4), holes: Math.ceil(cells / 4) * 4 - cells };
  const holes = new Set<number>();
  const half = Math.floor(o.cols / 2);
  let left = o.holes;
  const centre = o.cols % 2 === 1 ? half : -1;
  let guard = 0;
  while (left > 0 && guard++ < 500) {
    const row = Math.floor(r() * o.rows);
    if (left % 2 === 1 && centre >= 0) {
      const idx = row * o.cols + centre;
      if (!holes.has(idx)) { holes.add(idx); left--; }
      continue;
    }
    const col = Math.floor(r() * half);
    const a = row * o.cols + col;
    const b = row * o.cols + (o.cols - 1 - col);
    if (!holes.has(a) && !holes.has(b)) { holes.add(a); holes.add(b); left -= 2; }
  }
  return { cols: o.cols, rows: o.rows, holes };
}

export function generateLevel(n: number): Level {
  const r = mulberry32(n * 7919 + 1013);
  // Levels never run out: after the ramp-up, size varies so each level feels different.
  const pairs = n <= 16 ? 3 + Math.ceil(n * 0.75) : 9 + Math.floor(r() * 7);
  const { cols, rows, holes } = layout(r, pairs);

  const modifiers: Modifier[] = [];
  if (n <= 2) modifiers.push('peek');
  else {
    const pool: Modifier[] = ['peek', 'timer', 'shuffle', 'twins', 'spin'];
    const count = n < 5 ? 1 : n < 12 ? pick(r, [1, 1, 2]) : n < 25 ? pick(r, [1, 2, 2]) : pick(r, [2, 2, 3]);
    shuffle(r, pool);
    // Peek makes a level easier, so pair it only with harder rules.
    for (const m of pool) {
      if (modifiers.length >= count) break;
      if (m === 'peek' && count === 1 && n > 6) continue;
      modifiers.push(m);
    }
  }

  // Pick visually distinct (shape, colour) combos, or near-twins on 'twins' levels.
  const cards: { shape: number; color: number }[] = [];
  const shapes = shuffle(r, [...Array(SHAPE_COUNT).keys()]);
  const colors = shuffle(r, [...Array(COLORS.length).keys()]);
  if (modifiers.includes('twins')) {
    const fewShapes = shapes.slice(0, Math.max(2, Math.ceil(pairs / 4)));
    const seen = new Set<string>();
    let i = 0;
    while (cards.length < pairs && i < 1000) {
      const c = { shape: fewShapes[i % fewShapes.length], color: colors[Math.floor(i / fewShapes.length) % colors.length] };
      const k = `${c.shape}:${c.color}`;
      if (!seen.has(k)) { seen.add(k); cards.push(c); }
      i++;
    }
  } else {
    for (let i = 0; i < pairs; i++) cards.push({ shape: shapes[i % SHAPE_COUNT], color: colors[(i + Math.floor(i / SHAPE_COUNT)) % colors.length] });
  }

  return {
    n,
    pairs,
    cols,
    rows,
    holes,
    modifiers,
    theme: Math.floor(r() * THEMES.length),
    cards,
    seconds: pairs * Math.max(3, 5 - Math.floor(n / 20)) + 15,
  };
}

export function starsFor(pairs: number, moves: number): number {
  if (moves <= Math.ceil(pairs * 1.5)) return 3;
  if (moves <= pairs * 2 + 1) return 2;
  return 1;
}
