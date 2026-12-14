/**
 * Web Audio API Deep-Space Flux Sonifier
 *
 * Maps real-time normalized photometric flux [-1.0 .. +0.2] to a soft,
 * harmonic dual-oscillator synth + resonant low-pass filter so users can hear
 * planetary U-dips, grazing binary V-cusps, and secondary eclipses.
 */

export class FluxSonifier {
  private ctx: AudioContext | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscFifth: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private active = false;

  public start(): boolean {
    if (this.active) return true;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;

      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      masterGain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.25);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(680, ctx.currentTime);
      filter.Q.setValueAtTime(2.2, ctx.currentTime);

      // Warm fundamental (D3 ~ 146.83 Hz) + fifth harmonic (A3 ~ 220 Hz)
      const oscPrimary = ctx.createOscillator();
      oscPrimary.type = 'sine';
      oscPrimary.frequency.setValueAtTime(146.83, ctx.currentTime);

      const oscFifth = ctx.createOscillator();
      oscFifth.type = 'triangle';
      oscFifth.frequency.setValueAtTime(220.0, ctx.currentTime);

      const fifthGain = ctx.createGain();
      fifthGain.gain.setValueAtTime(0.28, ctx.currentTime);

      oscPrimary.connect(filter);
      oscFifth.connect(fifthGain);
      fifthGain.connect(filter);
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      oscPrimary.start();
      oscFifth.start();

      this.ctx = ctx;
      this.oscPrimary = oscPrimary;
      this.oscFifth = oscFifth;
      this.filter = filter;
      this.masterGain = masterGain;
      this.active = true;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Update harmonic pitch and filter cutoff from normalized flux in [-1, +0.2].
   * flux = 0 (baseline starlight) -> bright warm tone; flux = -1 (deep transit) -> subdued low frequency.
   */
  public updateFlux(normalizedFlux: number): void {
    if (!this.active || !this.ctx || !this.oscPrimary || !this.oscFifth || !this.filter) {
      return;
    }
    const clamped = Math.max(-1.1, Math.min(0.3, normalizedFlux));
    const now = this.ctx.currentTime;

    // Drop pitch gently by a fifth as transit deepens
    const baseFreq = 164.81 + clamped * 56; // ~165 Hz baseline -> ~109 Hz at transit bottom
    const harmonicFreq = baseFreq * 1.498;
    const cutoff = Math.max(190, 740 + clamped * 460);

    this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.045);
    this.oscFifth.frequency.setTargetAtTime(harmonicFreq, now, 0.045);
    this.filter.frequency.setTargetAtTime(cutoff, now, 0.045);
  }

  public stop(): void {
    if (!this.active) return;
    this.active = false;
    try {
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.0001, now, 0.06);
      }
      const ctxRef = this.ctx;
      const osc1 = this.oscPrimary;
      const osc2 = this.oscFifth;
      window.setTimeout(() => {
        try {
          osc1?.stop();
          osc2?.stop();
          void ctxRef?.close();
        } catch {
          // Ignore already closed audio contexts
        }
      }, 150);
    } catch {
      // Ignore cleanup errors
    } finally {
      this.ctx = null;
      this.oscPrimary = null;
      this.oscFifth = null;
      this.filter = null;
      this.masterGain = null;
    }
  }

  public isActive(): boolean {
    return this.active;
  }
}
