import { load, save } from './utils';

type SoundName = 'join' | 'tick' | 'go' | 'lock' | 'correct' | 'wrong' | 'victory' | 'click' | 'reaction';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = load<boolean>('aile-oyun:muted') ?? false;
  private listeners = new Set<() => void>();

  isMuted = () => this.muted;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };

  unlock = () => {
    try {
      if (!this.ctx) {
        const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!C) return;
        this.ctx = new C();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      // Audio is optional.
    }
  };

  toggle = () => {
    this.unlock();
    this.muted = !this.muted;
    save('aile-oyun:muted', this.muted);
    this.listeners.forEach(fn => fn());
    if (!this.muted) this.play('click');
  };

  private tone(freq: number, start: number, duration: number, type: OscillatorType = 'sine', volume = 0.12, endFreq?: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  play(name: SoundName) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    try {
      switch (name) {
        case 'join':
          this.tone(420, 0, 0.16, 'sine', 0.16, 880);
          this.tone(880, 0.1, 0.22, 'triangle', 0.08, 1175);
          break;
        case 'tick':
          this.tone(520, 0, 0.16, 'triangle', 0.13);
          break;
        case 'go':
          this.tone(784, 0, 0.35, 'triangle', 0.13);
          this.tone(1046, 0.04, 0.35, 'sine', 0.08);
          break;
        case 'lock':
          this.tone(600, 0, 0.09, 'sine', 0.1);
          this.tone(900, 0.07, 0.14, 'sine', 0.1);
          break;
        case 'correct':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, i * 0.08, 0.32, 'triangle', 0.1));
          break;
        case 'wrong':
          this.tone(330, 0, 0.22, 'triangle', 0.12, 260);
          this.tone(240, 0.18, 0.35, 'triangle', 0.12, 160);
          break;
        case 'victory': {
          const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
          notes.forEach((f, i) => this.tone(f, i * 0.13, 0.3, 'triangle', 0.11));
          [523.25, 659.25, 783.99, 1046.5].forEach(f => this.tone(f, 0.85, 1.1, 'sine', 0.08));
          break;
        }
        case 'click':
          this.tone(480, 0, 0.07, 'sine', 0.06, 620);
          break;
        case 'reaction':
          this.tone(700, 0, 0.12, 'sine', 0.04, 1000);
          break;
      }
    } catch {
      // Ignore audio errors.
    }
  }
}

export const sound = new SoundEngine();
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', sound.unlock, { passive: true });
  window.addEventListener('keydown', sound.unlock);
}
