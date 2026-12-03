import type { ResolvedStudyWeather } from "./studyWeather";

export type StudySoundMode = "auto" | "rain" | "storm" | "breeze" | "night" | "fireplace";
export type ResolvedSoundKind = Exclude<StudySoundMode, "auto">;

export const SOUND_MODE_OPTIONS: ReadonlyArray<{
  id: StudySoundMode;
  label: string;
  glyph: string;
}> = [
  { id: "auto", label: "随天气", glyph: "✦" },
  { id: "rain", label: "细雨", glyph: "🌧" },
  { id: "storm", label: "雷雨", glyph: "⛈" },
  { id: "breeze", label: "微风", glyph: "🍃" },
  { id: "night", label: "夜风", glyph: "☽" },
  { id: "fireplace", label: "暖炉", glyph: "🔥" },
];

export const SOUND_KIND_LABELS: Record<ResolvedSoundKind, string> = {
  rain: "细雨声",
  storm: "雷雨声",
  breeze: "林间微风",
  night: "宁静夜风",
  fireplace: "壁炉暖火",
};

export function resolveSoundKind(
  mode: StudySoundMode,
  weather: ResolvedStudyWeather,
): ResolvedSoundKind {
  if (mode !== "auto") return mode;
  if (weather.condition === "storm") return "storm";
  if (weather.condition === "rain") return "rain";
  if (weather.condition === "snow") return "fireplace";
  if (weather.solarPhase === "night") return "night";
  return "breeze";
}

function getAudioContextCtor(): typeof AudioContext | null {
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/** Generate a seamless 4-second looping pink-ish noise AudioBuffer (warm, zero harshness). */
function createPinkNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * seconds;
  const buffer = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.18;
      out[i] = Math.tanh(sample);
      b6 = white * 0.115926;
    }
    // Crossfade last 2048 samples into start for seamless loop click-free playback
    const fade = Math.min(2048, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const w = i / fade;
      out[i] = out[i]! * w + out[length - fade + i]! * (1 - w);
    }
  }
  return buffer;
}

/** Soft wooden window slide / latch sound when opening or closing the study window. */
export function playWindowToggleSfx(opening: boolean): void {
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    const ctx = new Ctor();
    const now = ctx.currentTime;

    // Gentle wooden latch thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(opening ? 220 : 175, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 340 : 95, now + 0.095);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);

    // Clear soft wooden sash slide + outdoor air whoosh
    const noiseBuf = createPinkNoiseBuffer(ctx, 1);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(opening ? 580 : 420, now);
    filter.frequency.exponentialRampToValueAtTime(opening ? 1250 : 210, now + 0.26);
    filter.Q.value = 0.95;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.32, now + 0.07);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.26);

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 360);
  } catch {
    // Optional audio
  }
}

/** Soft warm brass latch click + gentle oak door swing when stepping between Study Room and 3D Library. */
export function playLibraryDoorSfx(): void {
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    const ctx = new Ctor();
    const now = ctx.currentTime;

    // 1. Tactile brass latch release click
    const latch = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latch.type = "triangle";
    latch.frequency.setValueAtTime(520, now);
    latch.frequency.exponentialRampToValueAtTime(190, now + 0.055);
    latchGain.gain.setValueAtTime(0.11, now);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    latch.connect(latchGain);
    latchGain.connect(ctx.destination);
    latch.start(now);
    latch.stop(now + 0.08);

    // 2. Warm wooden panel swoosh as door swings open
    const noiseBuf = createPinkNoiseBuffer(ctx, 1);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(280, now + 0.04);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.38);
    filter.Q.value = 1.4;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now + 0.03);
    nGain.gain.linearRampToValueAtTime(0.1, now + 0.14);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.44);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    src.start(now + 0.03);
    src.stop(now + 0.46);

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 620);
  } catch {
    // Optional audio
  }
}

interface ActiveVoice {
  stop: () => void;
}

/**
 * Procedural zero-asset Web Audio ambient soundscape engine for the Study Window:
 * smooth crossfading, organic modulation, zero external network/MP3 dependencies.
 */
export class StudyAmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeVoice: ActiveVoice | null = null;
  private activeKind: ResolvedSoundKind | null = null;
  private volume = 0.45;
  private playing = false;

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = master;
      this.noiseBuffer = createPinkNoiseBuffer(ctx, 4);
      return ctx;
    } catch {
      return null;
    }
  }

  public setVolume(next: number): void {
    this.volume = Math.max(0, Math.min(1, next));
    if (this.ctx && this.masterGain && this.playing) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume * 0.95, now, 0.08);
    }
  }

  public start(kind: ResolvedSoundKind, volume?: number): void {
    if (typeof volume === "number") this.volume = Math.max(0, Math.min(1, volume));
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    if (this.playing && this.activeKind === kind) {
      this.setVolume(this.volume);
      return;
    }

    this.stopVoiceOnly();
    this.activeKind = kind;
    this.playing = true;
    this.activeVoice = this.buildVoice(ctx, this.masterGain, this.noiseBuffer, kind);

    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(this.volume * 0.95, now + 0.5);
  }

  public stop(): void {
    if (!this.playing) return;
    this.playing = false;
    this.activeKind = null;
    const ctx = this.ctx;
    const master = this.masterGain;
    const oldVoice = this.activeVoice;
    this.activeVoice = null;

    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0.0001, now + 0.42);
      window.setTimeout(() => {
        oldVoice?.stop();
      }, 460);
    } else {
      oldVoice?.stop();
    }
  }

  public dispose(): void {
    this.playing = false;
    this.activeKind = null;
    this.stopVoiceOnly();
    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    if (ctx) {
      void ctx.close().catch(() => undefined);
    }
  }

  private stopVoiceOnly(): void {
    if (this.activeVoice) {
      this.activeVoice.stop();
      this.activeVoice = null;
    }
  }

  private buildVoice(
    ctx: AudioContext,
    dest: AudioNode,
    noiseBuf: AudioBuffer,
    kind: ResolvedSoundKind,
  ): ActiveVoice {
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 1;
    voiceGain.connect(dest);

    const nodesToStop: Array<{ stop: () => void }> = [];
    const timers: number[] = [];

    const spawnLoopNoise = (
      filterType: BiquadFilterType,
      freq: number,
      q: number,
      level: number,
      lfoRate?: number,
      lfoDepth?: number,
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = level;

      if (lfoRate && lfoDepth) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = lfoRate;
        lfoGain.gain.value = lfoDepth;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        nodesToStop.push(lfo);
      }

      src.connect(filter);
      filter.connect(gain);
      gain.connect(voiceGain);
      src.start();
      nodesToStop.push(src);
    };

    if (kind === "rain" || kind === "storm") {
      // Steady silky rain bed outside glass
      spawnLoopNoise("lowpass", kind === "storm" ? 1350 : 1650, 0.7, kind === "storm" ? 0.95 : 0.72, 0.12, 260);
      spawnLoopNoise("bandpass", 2400, 0.9, kind === "storm" ? 0.28 : 0.2, 0.08, 350);

      // Organic soft raindrop taps on windowsill
      const scheduleDrop = () => {
        if (!this.playing) return;
        const now = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 1800 + Math.random() * 2400;
        bp.Q.value = 3.2;
        const g = ctx.createGain();
        const peak = (0.04 + Math.random() * 0.06) * (kind === "storm" ? 1.3 : 1);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
        src.connect(bp);
        bp.connect(g);
        g.connect(voiceGain);
        src.start(now, Math.random() * 2.5, 0.07);
        timers.push(window.setTimeout(scheduleDrop, 140 + Math.random() * 320));
      };
      timers.push(window.setTimeout(scheduleDrop, 260));

      if (kind === "storm") {
        // Cozy distant muffled thunder rumble every 10-16s
        const scheduleThunder = () => {
          if (!this.playing) return;
          const now = ctx.currentTime;
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          src.loop = true;
          const lp = ctx.createBiquadFilter();
          lp.type = "lowpass";
          lp.frequency.setValueAtTime(95, now);
          lp.frequency.exponentialRampToValueAtTime(48, now + 3.4);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.75, now + 0.85);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 3.8);
          src.connect(lp);
          lp.connect(g);
          g.connect(voiceGain);
          src.start(now);
          src.stop(now + 4);
          timers.push(window.setTimeout(scheduleThunder, 9500 + Math.random() * 6500));
        };
        timers.push(window.setTimeout(scheduleThunder, 3200));
      }
    } else if (kind === "breeze") {
      // Gentle swaying sunlit breeze through foliage
      spawnLoopNoise("bandpass", 420, 1.3, 0.72, 0.09, 170);
      spawnLoopNoise("bandpass", 1120, 1.8, 0.22, 0.14, 280);
    } else if (kind === "night") {
      // Hushed tranquil midnight breeze + gentle distant cricket pulse
      spawnLoopNoise("lowpass", 420, 0.75, 0.58, 0.08, 120);
      const scheduleChirp = () => {
        if (!this.playing) return;
        const now = ctx.currentTime;
        const pulses = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < pulses; i++) {
          const t0 = now + i * 0.12;
          const osc = ctx.createOscillator();
          osc.type = "sine";
          osc.frequency.value = 3950 + Math.random() * 180;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.028, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.085);
          osc.connect(g);
          g.connect(voiceGain);
          osc.start(t0);
          osc.stop(t0 + 0.095);
        }
        timers.push(window.setTimeout(scheduleChirp, 1500 + Math.random() * 2000));
      };
      timers.push(window.setTimeout(scheduleChirp, 900));
    } else {
      // Fireplace: warm deep hearth rumble + sparse cozy wooden crackles
      spawnLoopNoise("lowpass", 190, 0.8, 1.05, 0.22, 55);
      spawnLoopNoise("bandpass", 540, 1.2, 0.26, 0.31, 140);
      const scheduleCrackle = () => {
        if (!this.playing) return;
        const now = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = "bandpass";
        hp.frequency.value = 2600 + Math.random() * 2600;
        hp.Q.value = 2.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.08 + Math.random() * 0.09, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
        src.connect(hp);
        hp.connect(g);
        g.connect(voiceGain);
        src.start(now, Math.random() * 2.5, 0.04);
        timers.push(window.setTimeout(scheduleCrackle, 240 + Math.random() * 680));
      };
      timers.push(window.setTimeout(scheduleCrackle, 300));
    }

    return {
      stop: () => {
        for (const t of timers) window.clearTimeout(t);
        for (const n of nodesToStop) {
          try {
            n.stop();
          } catch {
            // Already stopped
          }
        }
        try {
          voiceGain.disconnect();
        } catch {
          // Ignore
        }
      },
    };
  }
}
