// Tiny Web Audio tones for the front-desk scanner (no audio files needed).
let ctx = null;

export function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = ctx || new AC();
  if (ctx.state === "suspended") ctx.resume();
}

function tone(freq, start, dur, type = "sine", vol = 0.25) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  gain.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + dur + 0.05);
}

const PATTERNS = {
  success: () => { tone(880, 0, 0.12); tone(1320, 0.14, 0.18); },
  warning: () => { tone(660, 0, 0.16, "triangle", 0.3); tone(660, 0.24, 0.16, "triangle", 0.3); },
  error: () => { tone(220, 0, 0.22, "sawtooth", 0.2); tone(165, 0.26, 0.38, "sawtooth", 0.2); },
};

export function playScanSound(kind) {
  if (!ctx) unlockAudio();
  if (!ctx) return;
  PATTERNS[kind]?.();
}
