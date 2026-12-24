let audioCtx = null;
let masterGain = 1;

export const VOLUME_LEVELS = [
  { label: 'Low', gain: 0.45 },
  { label: 'Med', gain: 1 },
  { label: 'High', gain: 1.55 }
];

export function setMasterVolume(levelIndex) {
  const idx = Math.max(0, Math.min(VOLUME_LEVELS.length - 1, Math.floor(Number(levelIndex) || 0)));
  masterGain = VOLUME_LEVELS[idx].gain;
}

function getContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration, { type = 'sine', gain = 0.08, delay = 0, slideTo = null } = {}) {
  try {
    const ctx = getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.001, gain * masterGain), now + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // Ignore audio errors when autoplay/audio hardware is unavailable
  }
}

export function playCollectSound(enabled) {
  if (!enabled) return;
  playTone(523.25, 0.14, { type: 'sine', gain: 0.07, slideTo: 659.25 });
  playTone(783.99, 0.18, { type: 'triangle', gain: 0.05, delay: 0.06 });
}

export function playPearlSound(enabled) {
  if (!enabled) return;
  playTone(659.25, 0.16, { type: 'sine', gain: 0.07 });
  playTone(880, 0.2, { type: 'sine', gain: 0.06, delay: 0.06 });
  playTone(1174.66, 0.26, { type: 'triangle', gain: 0.05, delay: 0.12 });
}

export function playRestoreSound(enabled) {
  if (!enabled) return;
  playTone(392.0, 0.25, { type: 'triangle', gain: 0.07 });
  playTone(493.88, 0.28, { type: 'sine', gain: 0.06, delay: 0.05 });
  playTone(587.33, 0.34, { type: 'sine', gain: 0.06, delay: 0.1 });
  playTone(783.99, 0.42, { type: 'sine', gain: 0.05, delay: 0.16 });
}

export function playBlockedSound(enabled) {
  if (!enabled) return;
  playTone(196, 0.14, { type: 'triangle', gain: 0.06, slideTo: 146.83 });
}

export function playCompleteSound(enabled) {
  if (!enabled) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    playTone(n, 0.36, { type: 'sine', gain: 0.07, delay: idx * 0.08 });
  });
}

export function playBoostSound(enabled) {
  if (!enabled) return;
  playTone(220, 0.14, { type: 'sine', gain: 0.035, slideTo: 340 });
}

export function playMilestoneSound(enabled) {
  if (!enabled) return;
  playTone(587.33, 0.16, { type: 'sine', gain: 0.055 });
  playTone(880, 0.22, { type: 'triangle', gain: 0.045, delay: 0.07 });
}
