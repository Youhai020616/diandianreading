function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/**
 * Synthesizes a seamless 3-second stereo vinyl surface-noise & delicate dust-crackle buffer.
 * Filtered warm and kept subtle so it adds nostalgic analog warmth without ever fatiguing ears.
 */
function createVinylCrackleBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * seconds;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let lp = 0;
    let crackleEnv = 0;
    for (let i = 0; i < length; i++) {
      // Soft continuous warm vinyl surface floor
      const white = Math.random() * 2 - 1;
      lp = lp * 0.86 + white * 0.14;
      let sample = lp * 0.11;

      // Sparse microscopic dust pops & clicks
      const roll = Math.random();
      if (roll < 0.00022) {
        crackleEnv = (Math.random() * 0.55 + 0.35) * (Math.random() < 0.5 ? 1 : -1);
      } else if (roll < 0.0014) {
        crackleEnv += (Math.random() * 0.16 + 0.04) * (Math.random() < 0.5 ? 1 : -1);
      }
      sample += crackleEnv;
      crackleEnv *= 0.82;

      out[i] = Math.max(-0.9, Math.min(0.9, sample));
    }

    // Seamless crossfade at loop seam
    const fade = Math.min(1024, Math.floor(length / 8));
    for (let i = 0; i < fade; i++) {
      const w = i / fade;
      out[i] = out[i]! * w + out[length - fade + i]! * (1 - w);
    }
  }

  return buffer;
}

/**
 * Zero-asset Web Audio engine for subtle optional vinyl surface crackle.
 * Smoothly fades in when enabled & playing, fades out cleanly when paused/disabled.
 */
export class VinylCrackleEngine {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private active = false;

  private ensureGraph(): boolean {
    if (this.ctx && this.gainNode && this.sourceNode) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
      return true;
    }

    const Ctor = getAudioContextCtor();
    if (!Ctor) return false;
    try {
      const ctx = new Ctor();
      const buffer = createVinylCrackleBuffer(ctx, 3);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 520;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 4600;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.ctx = ctx;
      this.gainNode = gain;
      this.sourceNode = src;
      return true;
    } catch {
      return false;
    }
  }

  public setActive(next: boolean, volumeScale = 1): void {
    if (next) {
      if (!this.ensureGraph() || !this.ctx || !this.gainNode) return;
      this.active = true;
      const now = this.ctx.currentTime;
      const target = Math.max(0.012, Math.min(0.11, 0.085 * Math.max(0.25, volumeScale)));
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setValueAtTime(Math.max(0.0001, this.gainNode.gain.value), now);
      this.gainNode.gain.linearRampToValueAtTime(target, now + 0.32);
    } else if (this.active && this.ctx && this.gainNode) {
      this.active = false;
      const now = this.ctx.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setValueAtTime(Math.max(0.0001, this.gainNode.gain.value), now);
      this.gainNode.gain.linearRampToValueAtTime(0.0001, now + 0.24);
    }
  }

  public dispose(): void {
    this.active = false;
    try {
      this.sourceNode?.stop();
    } catch {
      // Ignore already stopped
    }
    this.sourceNode = null;
    this.gainNode = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) {
      void ctx.close().catch(() => undefined);
    }
  }
}

/** Delicate mechanical stylus drop / lift micro-sound when tapping the platter. */
export function playTonearmNeedleSfx(engaged: boolean): void {
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    const ctx = new Ctor();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(engaged ? 150 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(engaged ? 68 : 120, now + 0.055);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 140);
  } catch {
    // Optional subtle SFX
  }
}
