/** Tiny synthesized sound effects via Web Audio — no audio files. */

let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

function getCtx(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
    }
    // iOS starts the context suspended until a user gesture.
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  /** soft key click */
  tap: () => tone(520, 0, 0.045, 0.04, 'triangle'),
  /** two-note rising chime */
  correct: () => {
    tone(880, 0, 0.16, 0.08);
    tone(1318.5, 0.07, 0.22, 0.07);
  },
  /** low muted thud */
  wrong: () => {
    tone(196, 0, 0.18, 0.08, 'triangle');
    tone(147, 0.08, 0.22, 0.07, 'triangle');
  },
  /** little arpeggio at the end */
  finish: () => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.3, 0.07));
  },
};
