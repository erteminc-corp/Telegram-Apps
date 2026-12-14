// All sounds are synthesized with the Web Audio API: no audio files to load.
// iOS only allows audio after a user gesture, so unlock() runs on the first tap.
// Note: on iPhone the ring/silent switch mutes web audio inside Telegram.

let ctx: AudioContext | null = null;
let master: GainNode;
let wet: GainNode;
let enabled = true;

export function setEnabled(v: boolean) { enabled = v; }
export function isEnabled() { return enabled; }

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(comp);
    // A soft feedback delay gives notes a bit of air.
    const delay = ctx.createDelay();
    delay.delayTime.value = 0.18;
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    wet = ctx.createGain();
    wet.gain.value = 0.22;
    wet.connect(delay);
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    lp.connect(comp);
    // Play one silent sample so iOS fully unlocks output.
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, glideTo?: number, send = true) {
  if (!ctx || !enabled) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(master);
  if (send) g.connect(wet);
  o.start(t);
  o.stop(t + dur + 0.05);
}

// A bell: a sine plus a quiet, slightly detuned overtone.
function bell(freq: number, at: number, dur = 0.6, vol = 0.18) {
  tone(freq, at, dur, 'sine', vol);
  tone(freq * 2.01, at, dur * 0.5, 'sine', vol * 0.25);
}

const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

export const sfx = {
  flip() { tone(720, 0, 0.07, 'sine', 0.12, 980, false); },
  match(combo: number) {
    const i = Math.min(combo, PENTA.length - 2);
    bell(PENTA[i], 0, 0.5, 0.16);
    bell(PENTA[i + 1], 0.08, 0.7, 0.14);
  },
  miss() {
    tone(330, 0, 0.16, 'triangle', 0.1, 290, false);
    tone(262, 0.1, 0.22, 'triangle', 0.09, 230, false);
  },
  tick() { tone(1400, 0, 0.04, 'sine', 0.05, undefined, false); },
  shuffle() { for (let i = 0; i < 5; i++) tone(500 + i * 120, i * 0.035, 0.06, 'sine', 0.06, undefined, false); },
  win() { [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => bell(f, i * 0.09, 0.9, 0.15)); },
  lose() { [392, 329.63, 261.63].forEach((f, i) => tone(f, i * 0.14, 0.35, 'triangle', 0.1)); },
  tap() { tone(600, 0, 0.05, 'sine', 0.07, 660, false); },
};
