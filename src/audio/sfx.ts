/** Звуки синтезуються WebAudio: без файлів. Браузер дає звук лише після першого дотику. */
let ctx: AudioContext | null = null;
let muted = false;

export function unlockAudio(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, slideTo?: number): void {
  if (!ctx || muted) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur: number, gain: number, when = 0, cutoff = 1200): void {
  if (!ctx || muted) return;
  const t = ctx.currentTime + when;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

export const sfx = {
  bell() {
    tone(1568, 0.7, 'triangle', 0.12);
    tone(1568, 0.7, 'triangle', 0.1, 0.22);
  },
  clack() {
    noise(0.06, 0.35, 0, 3500);
    tone(180, 0.06, 'square', 0.04);
  },
  tick() {
    tone(900, 0.05, 'square', 0.04);
  },
  thud() {
    tone(140, 0.3, 'sine', 0.45, 0, 45);
    noise(0.18, 0.35, 0, 900);
  },
  crash() {
    noise(0.9, 0.55, 0, 700);
    tone(90, 0.7, 'sawtooth', 0.18, 0, 30);
  },
  radio() {
    noise(0.3, 0.08, 0, 4500);
  },
  toggleMute(): boolean {
    muted = !muted;
    return muted;
  },
  get muted() {
    return muted;
  },
};
