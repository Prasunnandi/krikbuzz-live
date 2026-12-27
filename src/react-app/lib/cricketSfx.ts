import type { BallEvent } from "../../shared/types.ts";

type SfxKind = "hit" | "four" | "six" | "wicket";

const SFX_PATHS: Record<SfxKind, string> = {
  hit: "/sfx/hit.wav?v=real1",
  four: "/sfx/four.wav?v=real1",
  six: "/sfx/six.wav?v=real1",
  wicket: "/sfx/wicket.wav?v=real1",
};

let sharedAudioCtx: AudioContext | null = null;
const decodedBuffers = new Map<SfxKind, AudioBuffer>();
const inflightLoads = new Map<SfxKind, Promise<AudioBuffer | null>>();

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

async function loadSfxBuffer(kind: SfxKind): Promise<AudioBuffer | null> {
  const cached = decodedBuffers.get(kind);
  if (cached) return cached;

  const existing = inflightLoads.get(kind);
  if (existing) return existing;

  const ctx = getAudioContext();
  if (!ctx) return null;

  const promise = (async () => {
    try {
      const res = await fetch(SFX_PATHS[kind]);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      decodedBuffers.set(kind, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      inflightLoads.delete(kind);
    }
  })();

  inflightLoads.set(kind, promise);
  return promise;
}

function playHtmlAudioFallback(kind: SfxKind, volume: number): void {
  if (typeof Audio === "undefined") return;
  try {
    const audio = new Audio(SFX_PATHS[kind]);
    audio.volume = Math.max(0, Math.min(1, volume));
    void audio.play().catch(() => {});
  } catch {
    // Ignore autoplay blocks
  }
}

async function playAcousticSample(kind: SfxKind, volume = 0.85): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) {
    playHtmlAudioFallback(kind, volume);
    return;
  }

  const buffer = await loadSfxBuffer(kind);
  if (!buffer) {
    playHtmlAudioFallback(kind, volume);
    return;
  }

  try {
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(0);
  } catch {
    playHtmlAudioFallback(kind, volume);
  }
}

/** Preloads all acoustic stadium SFX WAV buffers so live cues trigger with 0ms lag. */
export function preloadCricketSfx(): void {
  void loadSfxBuffer("hit");
  void loadSfxBuffer("four");
  void loadSfxBuffer("six");
  void loadSfxBuffer("wicket");
}

/** Plays original acoustic cricket stadium sound effects (bat crack, stump scatter, crowd roar). */
export function playBallSfx(ball: BallEvent): void {
  if (ball.isWicket) {
    void playAcousticSample("wicket", 0.9);
    return;
  }
  if (ball.runsOffBat >= 6) {
    void playAcousticSample("six", 0.9);
    return;
  }
  if (ball.runsOffBat === 4) {
    void playAcousticSample("four", 0.82);
    return;
  }
  if (ball.totalRuns > 0 && ball.runsOffBat > 0) {
    void playAcousticSample("hit", 0.55);
  }
}

/** Plays a crisp willow bat-on-ball knock confirmation when enabling match audio. */
export function playSfxTogglePing(): void {
  preloadCricketSfx();
  void playAcousticSample("hit", 0.72);
}
