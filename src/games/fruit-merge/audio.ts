/** Tiny procedural WebAudio synth for Fruit Merge — no audio files needed. */
export class FruitSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled: boolean;

  constructor(enabled = true) {
    this.enabled = enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(enabled ? 0.7 : 0, this.ctx.currentTime, 0.02);
    }
    if (enabled) this.unlock();
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  }

  dispose(): void {
    if (this.ctx) void this.ctx.close().catch(() => undefined);
    this.ctx = null;
    this.master = null;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (this.ctx) return this.ctx;
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.enabled ? 0.7 : 0;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 20;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;
      master.connect(compressor).connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      return ctx;
    } catch {
      return null;
    }
  }

  private tone(
    freq: number,
    options: {
      endFreq?: number;
      type?: OscillatorType;
      start?: number;
      duration?: number;
      gain?: number;
      pan?: number;
    } = {},
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const { endFreq, type = 'sine', start = 0, duration = 0.2, gain = 0.07, pan = 0 } = options;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + duration * 0.9);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      osc.connect(env).connect(panner).connect(this.master);
    } else {
      osc.connect(env).connect(this.master);
    }
    osc.start(t0);
    osc.stop(t0 + duration + 0.04);
  }

  drop(): void {
    this.tone(310, { endFreq: 160, type: 'sine', duration: 0.12, gain: 0.07 });
    this.tone(120, { endFreq: 70, type: 'triangle', duration: 0.09, gain: 0.06, start: 0.07 });
  }

  /** Bubble-pop pitched up with the resulting fruit tier. */
  merge(tier: number): void {
    const base = 260 * Math.pow(2, Math.min(7, Math.max(0, tier)) / 7);
    this.tone(base, { endFreq: base * 1.55, type: 'sine', duration: 0.16, gain: 0.085 });
    this.tone(base * 2, { endFreq: base * 2.5, type: 'triangle', duration: 0.2, gain: 0.04, start: 0.035 });
    this.tone(base * 0.5, { type: 'sine', duration: 0.14, gain: 0.04, start: 0.02 });
  }

  /** Bigger fanfare when two max-tier fruits pop. */
  pop(): void {
    [392, 493.88, 587.33, 783.99, 987.77].forEach((freq, index) => {
      this.tone(freq, { type: 'triangle', start: index * 0.06, duration: 0.32, gain: 0.07 });
      this.tone(freq * 2, { type: 'sine', start: index * 0.06, duration: 0.2, gain: 0.025 });
    });
  }

  gameOver(): void {
    [392, 329.63, 261.63, 196].forEach((freq, index) => {
      this.tone(freq, { type: 'triangle', start: index * 0.16, duration: 0.42, gain: 0.07 - index * 0.008 });
      this.tone(freq / 2, { type: 'sine', start: index * 0.16, duration: 0.46, gain: 0.04 });
    });
  }

  newBest(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      this.tone(freq, { type: 'triangle', start: index * 0.075, duration: 0.3, gain: 0.055 });
      this.tone(freq * 2, { type: 'sine', start: index * 0.075, duration: 0.22, gain: 0.02 });
    });
  }
}
