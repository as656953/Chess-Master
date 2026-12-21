/** Small synthesized board sounds (WebAudio, no audio files). Off when muted or when audio is unavailable. */

export type Cue = 'move' | 'capture' | 'check' | 'right' | 'wrong';

const KEY = 'cc:mute';
let ctx: AudioContext | null = null;

export function isMuted(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function setMuted(on: boolean) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage unavailable */ }
}

/** [frequency Hz, start s, duration s, wave, gain] per note */
type Note = [number, number, number, OscillatorType, number];
const CUES: Record<Cue, Note[]> = {
  move: [[180, 0, 0.06, 'triangle', 0.35]],
  capture: [[140, 0, 0.05, 'square', 0.18], [220, 0.03, 0.07, 'triangle', 0.3]],
  check: [[520, 0, 0.09, 'sine', 0.22], [700, 0.07, 0.1, 'sine', 0.18]],
  right: [[660, 0, 0.09, 'sine', 0.2], [880, 0.08, 0.14, 'sine', 0.2]],
  wrong: [[300, 0, 0.12, 'sawtooth', 0.12], [220, 0.1, 0.18, 'sawtooth', 0.1]],
};

export function play(cue: Cue) {
  if (isMuted()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime;
    for (const [f, at, dur, type, g] of CUES[cue]) {
      const o = ctx.createOscillator();
      const gain = ctx.createGain();
      o.type = type;
      o.frequency.value = f;
      gain.gain.setValueAtTime(g, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + at + dur);
      o.connect(gain).connect(ctx.destination);
      o.start(t0 + at);
      o.stop(t0 + at + dur + 0.02);
    }
  } catch {
    // audio not available (autoplay policy, old browser): sounds are optional
  }
}

/** Which cue a move deserves, from chess.js's SAN and capture flag. */
export function cueFor(m: { san: string; captured?: string }): Cue {
  if (m.san.includes('+') || m.san.includes('#')) return 'check';
  return m.captured ? 'capture' : 'move';
}
