/**
 * Board sounds, synthesized with WebAudio (no audio files, nothing to license). A piece landing is a short
 * filtered noise burst (the wood) over a low sine (the board's body); chimes are soft sine tones.
 * Silent when muted, at volume 0, or when audio is unavailable (autoplay policy, old browser).
 */

export type Cue =
  | 'move' | 'moveOpp' | 'capture' | 'castle' | 'check' | 'promote' | 'illegal' | 'gameEnd'
  | 'tick' | 'right' | 'wrong' | 'complete';

const MUTE_KEY = 'cc:mute';
const VOLUME_KEY = 'cc:volume';
export const DEFAULT_VOLUME = 0.7;

export function isMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

export function setMuted(on: boolean): void {
  try { localStorage.setItem(MUTE_KEY, on ? '1' : '0'); } catch { /* storage unavailable */ }
}

export function parseVolume(raw: string | null): number {
  const v = raw === null ? NaN : Number(raw);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : DEFAULT_VOLUME;
}

export function getVolume(): number {
  try { return parseVolume(localStorage.getItem(VOLUME_KEY)); } catch { return DEFAULT_VOLUME; }
}

export function setVolume(v: number): void {
  try { localStorage.setItem(VOLUME_KEY, String(parseVolume(String(v)))); } catch { /* storage unavailable */ }
}

/** Which cue a move deserves. Own moves and the opponent's sound different, as on chess sites. */
export function cueFor(m: { san: string; captured?: string; flags?: string }, own = true): Cue {
  if (m.san.includes('#')) return 'gameEnd';
  if (m.san.includes('+')) return 'check';
  if (m.flags?.includes('p')) return 'promote';
  if (m.flags?.includes('k') || m.flags?.includes('q')) return 'castle';
  if (m.captured) return 'capture';
  return own ? 'move' : 'moveOpp';
}

// ---------------------------------------------------------------- synthesis

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise) return noise;
  noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.25), c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

/** A piece set down on wood: a band-passed click and a short low thump. */
function knock(c: AudioContext, out: AudioNode, at: number, o: { click: number; body: number; gain: number; decay?: number }) {
  const t = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = o.click;
  bp.Q.value = 1.4;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (o.decay ?? 0.06));
  src.connect(bp).connect(g).connect(out);
  src.start(t);
  src.stop(t + 0.12);

  const body = c.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(o.body, t);
  body.frequency.exponentialRampToValueAtTime(o.body * 0.7, t + 0.08);
  const bg = c.createGain();
  bg.gain.setValueAtTime(0.0001, t);
  bg.gain.exponentialRampToValueAtTime(o.gain * 0.8, t + 0.004);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  body.connect(bg).connect(out);
  body.start(t);
  body.stop(t + 0.1);
}

/** A soft tone for chimes and verdicts. */
function tone(c: AudioContext, out: AudioNode, at: number, f: number, dur: number, gain: number, type: OscillatorType = 'sine', glideTo?: number) {
  const t = c.currentTime + at;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const CUES: Record<Cue, (c: AudioContext, out: AudioNode) => void> = {
  move: (c, o) => knock(c, o, 0, { click: 2400, body: 190, gain: 0.55 }),
  moveOpp: (c, o) => knock(c, o, 0, { click: 1700, body: 150, gain: 0.45 }),
  capture: (c, o) => { knock(c, o, 0, { click: 2900, body: 210, gain: 0.6 }); knock(c, o, 0.035, { click: 1500, body: 140, gain: 0.5, decay: 0.08 }); },
  castle: (c, o) => { knock(c, o, 0, { click: 2200, body: 180, gain: 0.5 }); knock(c, o, 0.11, { click: 2000, body: 170, gain: 0.5 }); },
  check: (c, o) => { knock(c, o, 0, { click: 2500, body: 200, gain: 0.55 }); tone(c, o, 0.02, 1046, 0.22, 0.12); },
  promote: (c, o) => { knock(c, o, 0, { click: 2400, body: 190, gain: 0.5 }); tone(c, o, 0.04, 660, 0.25, 0.14, 'sine', 990); },
  illegal: (c, o) => { tone(c, o, 0, 150, 0.14, 0.25, 'triangle', 110); },
  gameEnd: (c, o) => { knock(c, o, 0, { click: 2400, body: 190, gain: 0.5 }); tone(c, o, 0.08, 523, 0.5, 0.14); tone(c, o, 0.2, 784, 0.6, 0.12); },
  tick: (c, o) => knock(c, o, 0, { click: 3600, body: 900, gain: 0.18, decay: 0.025 }),
  right: (c, o) => { tone(c, o, 0, 660, 0.12, 0.16); tone(c, o, 0.09, 880, 0.2, 0.16); },
  wrong: (c, o) => { tone(c, o, 0, 330, 0.16, 0.16, 'triangle'); tone(c, o, 0.12, 247, 0.24, 0.14, 'triangle'); },
  complete: (c, o) => { tone(c, o, 0, 523, 0.22, 0.14); tone(c, o, 0.11, 659, 0.22, 0.14); tone(c, o, 0.22, 784, 0.45, 0.15); },
};

export function play(cue: Cue): void {
  const vol = getVolume();
  if (isMuted() || vol <= 0) return;
  try {
    const c = audio();
    const master = c.createGain();
    master.gain.value = vol;
    master.connect(c.destination);
    CUES[cue](c, master);
  } catch {
    // audio not available: sounds are optional
  }
}

/** Short haptic on phones for a verdict. Never on desktops (no-op there anyway). */
export function buzz(ok: boolean): void {
  try {
    if (isMuted() || !matchMedia('(pointer: coarse)').matches) return;
    navigator.vibrate?.(ok ? 18 : [30, 50, 30]);
  } catch { /* not supported */ }
}
