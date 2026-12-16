/**
 * Whisper-quiet Web Audio synthesizer for opt-in abelOS micro-sounds.
 * Muted by default until the user toggles it on in the MenuBar.
 */
export class SoundEngine {
  private enabled = false;
  private ctx: AudioContext | null = null;

  isEnabled() {
    return this.enabled;
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
      this.playTone(740, 960, 0.055, 0.024, "sine");
    }
    return this.enabled;
  }

  playWindowOpen() {
    if (!this.enabled) {
      return;
    }
    this.playTone(420, 660, 0.09, 0.026, "sine");
  }

  playWindowClose() {
    if (!this.enabled) {
      return;
    }
    this.playTone(540, 340, 0.08, 0.022, "triangle");
  }

  playClick() {
    if (!this.enabled) {
      return;
    }
    this.playTone(680, 520, 0.04, 0.02, "sine");
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") {
      return null;
    }

    if (!this.ctx) {
      const AudioCtx = window.AudioContext;
      if (!AudioCtx) {
        return null;
      }
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    durationSec: number,
    peakGain: number,
    type: OscillatorType
  ) {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, endFreq),
      now + durationSec
    );

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }
}
