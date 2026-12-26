type FxKind = 'select' | 'reveal' | 'tick' | 'winCell' | 'noAnswer' | 'undo' | 'victory';

class ZamoLettersSoundEngine {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  play(kind: FxKind, enabled: boolean): void {
    if (!enabled) return;
    try {
      const ctx = this.getContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const beep = (freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.08) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(vol, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      };

      switch (kind) {
        case 'select':
          beep(523.25, now, 0.09, 'triangle', 0.07);
          break;
        case 'reveal':
          beep(523.25, now, 0.1, 'sine', 0.08);
          beep(659.25, now + 0.08, 0.14, 'sine', 0.09);
          break;
        case 'tick':
          beep(880, now, 0.045, 'square', 0.025);
          break;
        case 'winCell':
          beep(587.33, now, 0.11, 'triangle', 0.09);
          beep(783.99, now + 0.09, 0.18, 'triangle', 0.1);
          break;
        case 'noAnswer':
          beep(330, now, 0.14, 'sawtooth', 0.04);
          beep(261.63, now + 0.12, 0.18, 'sawtooth', 0.04);
          break;
        case 'undo':
          beep(440, now, 0.08, 'sine', 0.06);
          beep(349.23, now + 0.07, 0.11, 'sine', 0.06);
          break;
        case 'victory':
          beep(523.25, now, 0.12, 'triangle', 0.1);
          beep(659.25, now + 0.11, 0.12, 'triangle', 0.1);
          beep(783.99, now + 0.22, 0.14, 'triangle', 0.1);
          beep(1046.5, now + 0.35, 0.32, 'triangle', 0.11);
          break;
      }
    } catch {
      // Ignore browser autoplay restrictions
    }
  }
}

export const lettersFx = new ZamoLettersSoundEngine();
