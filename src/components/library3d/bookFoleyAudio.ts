/**
 * Subtle procedural Web Audio API foley synthesizer for physical book interactions:
 * - Soft cloth-on-walnut hover brush
 * - Warm hardcover pick-up & shelf rest thud
 * - Crisp paper leaf turn swish
 * Zero external audio files; lazily initializes AudioContext only after user gesture.
 */
export class BookFoleyAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
      if (!this.noiseBuffer && this.ctx) {
        const len = Math.floor(this.ctx.sampleRate * 0.6);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        // Gentle pink-tinted noise for organic cloth & paper texture
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.95 * b2 + white * 0.048;
          data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.4));
        }
        this.noiseBuffer = buf;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** Whisper-soft cloth slide when hovering a hardcover on the walnut shelf. */
  public playHoverSlide(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1150, now);
    filter.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.032, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now, Math.random() * 0.2, 0.1);
  }

  /** Warm muted wooden thud + cloth lift when picking up or returning a hardcover. */
  public playBookPickup(puttingBack = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Low warm wood resonance body
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(puttingBack ? 128 : 156, now);
    osc.frequency.exponentialRampToValueAtTime(puttingBack ? 64 : 88, now + 0.11);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.exponentialRampToValueAtTime(puttingBack ? 0.075 : 0.048, now + 0.012);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);

    // Subtle cloth rustle envelope
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(puttingBack ? 620 : 920, now);
    bp.Q.value = 1.1;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.exponentialRampToValueAtTime(0.04, now + 0.025);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

    src.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    src.start(now, Math.random() * 0.25, 0.16);
  }

  /** Crisp organic paper swish when cracking open a cover or turning a 3D curved page leaf. */
  public playPageTurn(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.setValueAtTime(1400, now);
    hp.frequency.exponentialRampToValueAtTime(2850, now + 0.11);
    hp.frequency.exponentialRampToValueAtTime(980, now + 0.24);
    hp.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.068, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.028, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now, Math.random() * 0.18, 0.26);
  }

  /** Cozy, whisper-soft leather-on-oak-floor footstep synchronized to avatar heel strikes. */
  public playFootstep(intensity = 0.55): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const level = Math.max(0.2, Math.min(1, intensity));
    const jitter = 0.92 + Math.random() * 0.16;

    // Soft hollow oak floor resonance thud
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(112 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(52 * jitter, now + 0.065);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.exponentialRampToValueAtTime(0.032 * level, now + 0.009);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);

    // Subtle soft shoe-sole contact tap
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = "bandpass";
    lp.frequency.setValueAtTime(520 * jitter, now);
    lp.Q.value = 1.4;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.exponentialRampToValueAtTime(0.018 * level, now + 0.008);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    src.connect(lp);
    lp.connect(nGain);
    nGain.connect(ctx.destination);
    src.start(now, Math.random() * 0.35, 0.065);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.noiseBuffer = null;
  }
}
