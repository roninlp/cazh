/**
 * Tiny WebAudio synth for Blocks. No audio files: every sound is generated on the fly,
 * so the game stays self-contained and loads instantly.
 */

type ToneOptions = {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  start?: number;
  duration?: number;
  gain?: number;
  pan?: number;
  attack?: number;
};

const PENTATONIC = [0, 3, 7, 10, 12, 15, 19, 22, 24, 27];

export class BlocksSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled: boolean;
  private noiseBuffer: AudioBuffer | null = null;

  constructor(enabled = true) {
    this.enabled = enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(enabled ? 0.72 : 0, this.ctx.currentTime, 0.02);
    }
    if (enabled) this.unlock();
  }

  /** Call from a user gesture so browsers allow audio. Safe to call repeatedly. */
  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
    }
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (this.ctx) return this.ctx;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.enabled ? 0.72 : 0;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 20;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;
      master.connect(compressor).connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      const length = Math.floor(ctx.sampleRate * 0.7);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
      return ctx;
    } catch {
      return null;
    }
  }

  private tone({ freq, endFreq, type = 'sine', start = 0, duration = 0.2, gain = 0.08, pan = 0, attack = 0.008 }: ToneOptions): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration * 0.9);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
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

  private noise({ start = 0, duration = 0.3, gain = 0.05, highpass = 2500 }: { start?: number; duration?: number; gain?: number; highpass?: number }): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master || !this.noiseBuffer) return;
    const t0 = ctx.currentTime + start;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpass;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
    src.stop(t0 + duration + 0.04);
  }

  rack(): void {
    this.tone({ freq: 587.33, type: 'sine', duration: 0.16, gain: 0.035, start: 0.0 });
    this.tone({ freq: 880, type: 'sine', duration: 0.2, gain: 0.03, start: 0.06 });
  }

  select(): void {
    this.tone({ freq: 560, endFreq: 760, type: 'sine', duration: 0.075, gain: 0.055 });
  }

  deselect(): void {
    this.tone({ freq: 420, endFreq: 320, type: 'sine', duration: 0.07, gain: 0.035 });
  }

  place(): void {
    this.tone({ freq: 172, endFreq: 86, type: 'triangle', duration: 0.14, gain: 0.11, attack: 0.004 });
    this.tone({ freq: 900, endFreq: 520, type: 'sine', duration: 0.045, gain: 0.035, attack: 0.002 });
    this.noise({ duration: 0.06, gain: 0.018, highpass: 3200 });
  }

  invalid(): void {
    this.tone({ freq: 150, endFreq: 110, type: 'square', duration: 0.11, gain: 0.032, attack: 0.005 });
    this.tone({ freq: 116, endFreq: 92, type: 'triangle', duration: 0.13, gain: 0.05, attack: 0.005, start: 0.02 });
  }

  clear(units: number, streak: number, comboBonus: number, streakBonus: number): void {
    const notes = Math.min(9, 3 + Math.min(units, 3) + Math.min(streak, 3));
    const root = 392 * (units >= 2 ? 1 : 1);
    this.tone({ freq: 196, endFreq: 73, type: 'triangle', duration: 0.24, gain: 0.14, attack: 0.004 });
    this.noise({ duration: 0.38, gain: 0.04 + Math.min(0.035, units * 0.01), highpass: 1900 + units * 120 });
    for (let i = 0; i < notes; i += 1) {
      const semitone = PENTATONIC[i % PENTATONIC.length] + (Math.floor(i / PENTATONIC.length) * 12);
      const freq = root * Math.pow(2, semitone / 12);
      this.tone({
        freq,
        type: i % 3 === 2 ? 'sine' : 'triangle',
        start: i * 0.052,
        duration: 0.34,
        gain: 0.07 - i * 0.005,
        pan: ((i % 3) - 1) * 0.22,
      });
    }
    if (comboBonus > 0) {
      this.tone({ freq: 523.25, type: 'sine', start: 0.06, duration: 0.4, gain: 0.05, pan: -0.25 });
      this.tone({ freq: 659.25, type: 'sine', start: 0.06, duration: 0.4, gain: 0.045, pan: 0.25 });
    }
    if (streakBonus > 0) {
      this.tone({ freq: 1046.5, type: 'sine', start: 0.2, duration: 0.28, gain: 0.032, pan: 0.15 });
      this.tone({ freq: 1318.5, type: 'sine', start: 0.27, duration: 0.3, gain: 0.028, pan: -0.15 });
    }
  }

  gameOver(): void {
    const notes = [392, 329.63, 261.63, 196];
    notes.forEach((freq, index) => {
      this.tone({ freq, type: 'triangle', start: index * 0.16, duration: 0.42, gain: 0.075 - index * 0.008 });
      this.tone({ freq: freq / 2, type: 'sine', start: index * 0.16, duration: 0.46, gain: 0.045 });
    });
    this.noise({ start: 0.62, duration: 0.5, gain: 0.018, highpass: 1200 });
  }

  newBest(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      this.tone({ freq, type: 'triangle', start: index * 0.075, duration: 0.3, gain: 0.055 });
      this.tone({ freq: freq * 2, type: 'sine', start: index * 0.075, duration: 0.22, gain: 0.022 });
    });
  }
}
