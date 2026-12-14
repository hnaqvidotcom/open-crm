"use client";

// A short two-tone "ding", synthesized with the Web Audio API (no sound file needed).
let ctx: AudioContext | null = null;

function context() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  return ctx;
}

/**
 * Browsers only allow sound after the user has interacted with the page once.
 * Call this from any click/keypress to unlock audio for later notifications.
 */
export function unlockAudio() {
  const c = context();
  if (c && c.state === "suspended") void c.resume();
}

export function playDing(volume = 0.25) {
  const c = context();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
  const now = c.currentTime;
  const tone = (freq: number, start: number, length: number) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now + start);
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(volume, now + start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
    osc.connect(gain).connect(c.destination);
    osc.start(now + start);
    osc.stop(now + start + length + 0.05);
  };
  tone(1318.5, 0, 0.6); // E6
  tone(1760, 0.12, 0.8); // A6
}
