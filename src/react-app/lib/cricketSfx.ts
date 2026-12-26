import type { BallEvent } from "../../shared/types.ts";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  delaySec: number,
  gainPeak: number,
  type: OscillatorType = "triangle"
) {
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), start + durationSec);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

function playCrowdNoiseBurst(ctx: AudioContext, durationSec: number, peakGain: number, centerHz = 950) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = centerHz;
  filter.Q.value = 1.1;

  const gain = ctx.createGain();
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now);
}

/** Synthesize crisp zero-byte stadium audio cues (no MP3/WAV assets needed). */
export function playBallSfx(ball: BallEvent): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ball.isWicket) {
    // Double stump rattle click + dramatic pitch drop + stadium roar
    playCrowdNoiseBurst(ctx, 0.22, 0.14, 1500);
    playTone(ctx, 420, 140, 0.16, 0, 0.16, "square");
    playTone(ctx, 260, 82, 0.26, 0.07, 0.18, "sawtooth");
    return;
  }

  if (ball.runsOffBat >= 6) {
    // Bat crack + uplifting stadium fanfare chord + crowd swell
    playCrowdNoiseBurst(ctx, 0.36, 0.12, 1200);
    playTone(ctx, 523.25, 523.25, 0.14, 0, 0.11, "triangle");
    playTone(ctx, 659.25, 659.25, 0.14, 0.06, 0.11, "triangle");
    playTone(ctx, 783.99, 1046.5, 0.26, 0.12, 0.13, "sine");
    return;
  }

  if (ball.runsOffBat === 4) {
    // Crisp leather-on-willow strike + dual boundary ping
    playCrowdNoiseBurst(ctx, 0.14, 0.07, 1750);
    playTone(ctx, 587.33, 659.25, 0.11, 0, 0.1, "triangle");
    playTone(ctx, 880, 880, 0.16, 0.07, 0.11, "sine");
    return;
  }

  if (ball.totalRuns > 0) {
    // Subtle wooden bat tap for singles/doubles
    playTone(ctx, 320, 180, 0.055, 0, 0.04, "triangle");
  }
}

export function playSfxTogglePing(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, 587.33, 880, 0.14, 0, 0.09, "sine");
}
