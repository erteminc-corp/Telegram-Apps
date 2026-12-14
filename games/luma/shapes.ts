// Twelve simple geometric symbols, drawn in a 100x100 box.
const S = [
  '<circle cx="50" cy="50" r="30"/>',
  '<rect x="22" y="22" width="56" height="56" rx="12"/>',
  '<path d="M50 18 L84 78 H16 Z" stroke-linejoin="round"/>',
  '<path d="M50 14 L84 50 L50 86 L16 50 Z"/>',
  '<path d="M50 14 L60 39 L87 40 L66 57 L73 84 L50 69 L27 84 L34 57 L13 40 L40 39 Z"/>',
  '<path d="M50 16 L80 33 V67 L50 84 L20 67 V33 Z"/>',
  '<path d="M50 82 C20 62 14 44 24 32 C34 20 46 26 50 36 C54 26 66 20 76 32 C86 44 80 62 50 82 Z"/>',
  '<path d="M62 16 A34 34 0 1 0 84 62 A26 26 0 1 1 62 16 Z"/>',
  '<path d="M50 14 C64 34 76 48 76 62 A26 26 0 0 1 24 62 C24 48 36 34 50 14 Z"/>',
  '<path d="M40 16 H60 V40 H84 V60 H60 V84 H40 V60 H16 V40 H40 Z"/>',
  '<circle cx="50" cy="50" r="30" fill="none" stroke-width="14"/>',
  '<g><circle cx="50" cy="30" r="16"/><circle cx="70" cy="50" r="16"/><circle cx="50" cy="70" r="16"/><circle cx="30" cy="50" r="16"/></g>',
];

export function shapeSvg(shape: number, color: string): string {
  const body = S[shape].replace('stroke-width', `stroke="${color}" stroke-width`);
  return `<svg viewBox="0 0 100 100" fill="${color}" aria-hidden="true">${body}</svg>`;
}
