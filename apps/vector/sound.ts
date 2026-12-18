// Small synthesized sounds (Web Audio), no audio files.
// iOS needs a user gesture first, so unlock() runs on the first tap.
let ctx: AudioContext | null = null;
let out: GainNode;
let enabled = true;

export function setSound(v: boolean) { enabled = v; }

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 0.4;
    out.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
}

function note(freq: number, at: number, dur: number, type: OscillatorType = "sine", vol = 0.5) {
  if (!ctx || !enabled) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const sfx = {
  tap() { note(880, 0, 0.06, "triangle", 0.18); },
  point() { note(1320, 0, 0.08, "sine", 0.25); },
  good() { note(784, 0, 0.18, "triangle", 0.4); note(1175, 0.08, 0.28, "triangle", 0.35); },
  bad() { note(220, 0, 0.22, "sawtooth", 0.12); note(196, 0.07, 0.25, "sine", 0.3); },
  done() { [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.09, 0.5, "triangle", 0.32)); },
};
