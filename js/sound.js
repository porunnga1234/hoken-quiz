/**
 * Web Audio API による軽量シンセ効果音モジュール（外部音声ファイル不要）
 */

let soundEnabled = true;
let audioCtx = null;

function getAudioContext() {
  if (!soundEnabled) return null;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(ctx, { freq, type = "sine", startOffset = 0, duration = 0.12, gainValue = 0.12 }) {
  const startTime = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(gainValue, startTime + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

export function isSoundEnabled() {
  return soundEnabled;
}

export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
}

export function toggleSound() {
  soundEnabled = !soundEnabled;
  if (soundEnabled) {
    playTap();
  }
  return soundEnabled;
}

export function playTap() {
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, { freq: 520, type: "triangle", startOffset: 0, duration: 0.045, gainValue: 0.05 });
}

export function playCorrect() {
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, { freq: 659.25, type: "sine", startOffset: 0, duration: 0.11, gainValue: 0.13 });
  playTone(ctx, { freq: 880.0, type: "sine", startOffset: 0.09, duration: 0.19, gainValue: 0.14 });
}

export function playWrong() {
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, { freq: 293.66, type: "triangle", startOffset: 0, duration: 0.13, gainValue: 0.13 });
  playTone(ctx, { freq: 220.0, type: "triangle", startOffset: 0.11, duration: 0.2, gainValue: 0.13 });
}

export function playComplete() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    playTone(ctx, {
      freq,
      type: "sine",
      startOffset: idx * 0.08,
      duration: idx === notes.length - 1 ? 0.28 : 0.12,
      gainValue: 0.12,
    });
  });
}
