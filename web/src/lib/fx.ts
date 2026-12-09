import confetti from 'canvas-confetti';

/** Feedback tátil no Android/Seeker (navigator.vibrate). No iPhone é ignorado sem erro. */
export const haptic = {
  tap: () => navigator.vibrate?.(12),
  goal: () => navigator.vibrate?.([60, 40, 60, 40, 180]),
  bad: () => navigator.vibrate?.([30, 60, 30]),
  chain: () => navigator.vibrate?.([20, 30, 20, 30, 120]),
};

let ctx: AudioContext | null = null;
let muted = localStorage.getItem('antibet:muted') === '1';
export const sound = {
  get muted() {
    return muted;
  },
  toggle() {
    muted = !muted;
    localStorage.setItem('antibet:muted', muted ? '1' : '0');
    return muted;
  },
};

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Apito: dois trinados curtos. */
export function whistle(long = false) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime;
  const bursts = long ? [0, 0.28, 0.56] : [0, 0.22];
  for (const d of bursts) {
    const o = a.createOscillator();
    const lfo = a.createOscillator();
    const lg = a.createGain();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = 2900;
    lfo.frequency.value = 38;
    lg.gain.value = 180;
    lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0, t0 + d);
    g.gain.linearRampToValueAtTime(0.12, t0 + d + 0.02);
    g.gain.setValueAtTime(0.12, t0 + d + (long && d === bursts.at(-1) ? 0.5 : 0.16));
    g.gain.linearRampToValueAtTime(0, t0 + d + (long && d === bursts.at(-1) ? 0.6 : 0.2));
    o.connect(g).connect(a.destination);
    o.start(t0 + d);
    lfo.start(t0 + d);
    o.stop(t0 + d + 0.7);
    lfo.stop(t0 + d + 0.7);
  }
}

/** Torcida: ruído filtrado que sobe e desce. */
export function crowd(intensity = 1) {
  const a = audio();
  if (!a) return;
  const dur = 1.8;
  const buf = a.createBuffer(1, a.sampleRate * dur, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 900;
  bp.Q.value = 0.6;
  const g = a.createGain();
  const t0 = a.currentTime;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(0.18 * intensity, t0 + 0.25);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(bp).connect(g).connect(a.destination);
  src.start();
}

/** "Plim" curto para confirmações. */
export function ping(freq = 880) {
  const a = audio();
  if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = 'triangle';
  o.frequency.value = freq;
  const t0 = a.currentTime;
  g.gain.setValueAtTime(0.1, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
  o.connect(g).connect(a.destination);
  o.start();
  o.stop(t0 + 0.4);
}

const LIME = '#c8ff3d';
const GOLD = '#ffd166';

export function goalBurst(x = 0.5, y = 0.35) {
  void confetti({ particleCount: 70, spread: 75, startVelocity: 38, origin: { x, y }, colors: [LIME, '#ffffff', GOLD], scalar: 0.9, ticks: 140 });
}

export function championship() {
  const end = Date.now() + 1600;
  const frame = () => {
    void confetti({ particleCount: 6, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors: [GOLD, LIME, '#fff'] });
    void confetti({ particleCount: 6, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors: [GOLD, LIME, '#fff'] });
    if (Date.now() < end) requestAnimationFrame(frame);
  };
  frame();
}
