// Names of the keys as they are printed on the player's own keyboard.
const FALL: Record<string, string> = { Space: "Space", Escape: "Esc", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
let print: { get(code: string): string | undefined } | null = null;
export const readLayout = async () => {
  const k = (navigator as Navigator & { keyboard?: { getLayoutMap?(): Promise<{ get(code: string): string | undefined }> } }).keyboard;
  try {
    print = (await k?.getLayoutMap?.()) ?? null;
  } catch {
    print = null; // forbidden in some frames
  }
};
export const keyName = (code: string) => FALL[code] ?? print?.get(code)?.toUpperCase() ?? code.replace(/^(Key|Digit)/, "");
