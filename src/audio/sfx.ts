import type { PowerKind } from '../game/powerups';
import type { AudioEngine } from './engine';

/** Sound-effect definitions, all synthesised. */
export class Sfx {
  private coinStreak = 0;
  private lastCoin = 0;

  constructor(private a: AudioEngine) {}

  private get bus(): AudioNode | null {
    return this.a.sfxBus;
  }

  jump(): void {
    const t = this.a.now;
    this.a.tone(this.bus, 'square', 260, 620, t, 0.14, 0.12);
    this.a.noiseHit(this.bus, t, 0.08, 0.08, 'highpass', 3000);
  }

  slide(): void {
    const t = this.a.now;
    this.a.noiseHit(this.bus, t, 0.32, 0.22, 'bandpass', 2400, 500, 1.4);
  }

  land(): void {
    const t = this.a.now;
    this.a.tone(this.bus, 'sine', 140, 60, t, 0.1, 0.18);
  }

  lane(): void {
    const t = this.a.now;
    this.a.noiseHit(this.bus, t, 0.12, 0.09, 'bandpass', 1200, 3200, 2);
  }

  bump(): void {
    const t = this.a.now;
    this.a.tone(this.bus, 'triangle', 110, 80, t, 0.08, 0.15);
  }

  /** Parcel pickup: bright blip whose pitch climbs with a quick streak. */
  coin(): void {
    const t = this.a.now;
    this.coinStreak = t - this.lastCoin < 0.6 ? Math.min(this.coinStreak + 1, 12) : 0;
    this.lastCoin = t;
    const base = 880 * 2 ** (this.coinStreak / 24);
    this.a.tone(this.bus, 'square', base, base, t, 0.06, 0.07);
    this.a.tone(this.bus, 'square', base * 1.5, base * 1.5, t + 0.05, 0.09, 0.06);
  }

  powerup(kind: PowerKind): void {
    const t = this.a.now;
    const roots: Record<PowerKind, number> = { magnet: 392, shield: 440, drone: 330, x2: 523 };
    const r = roots[kind];
    [1, 1.25, 1.5, 2].forEach((m, i) => this.a.tone(this.bus, 'sawtooth', r * m, r * m, t + i * 0.06, 0.16, 0.08));
    this.a.tone(this.bus, 'sine', r * 4, r * 4, t + 0.24, 0.3, 0.06);
  }

  powerdown(): void {
    const t = this.a.now;
    this.a.tone(this.bus, 'triangle', 660, 330, t, 0.25, 0.08);
  }

  shield(): void {
    const t = this.a.now;
    this.a.noiseHit(this.bus, t, 0.4, 0.3, 'highpass', 4000, 2000);
    this.a.tone(this.bus, 'sine', 1800, 900, t, 0.3, 0.1);
  }

  nearMiss(combo: number): void {
    const t = this.a.now;
    this.a.noiseHit(this.bus, t, 0.22, 0.16, 'bandpass', 800, 4000, 3);
    const f = 660 * 2 ** (Math.min(combo, 10) / 12);
    this.a.tone(this.bus, 'triangle', f, f, t + 0.04, 0.12, 0.08);
  }

  wallrun(): void {
    const t = this.a.now;
    this.a.noiseHit(this.bus, t, 0.6, 0.18, 'bandpass', 600, 2600, 1.5);
  }

  hit(): void {
    const t = this.a.now;
    this.a.noiseHit(this.bus, t, 0.5, 0.5, 'lowpass', 3000, 200);
    this.a.tone(this.bus, 'sine', 160, 40, t, 0.45, 0.5);
    this.a.tone(this.bus, 'square', 220, 55, t, 0.3, 0.08);
  }

  click(): void {
    const t = this.a.now;
    this.a.tone(this.bus, 'square', 1200, 900, t, 0.04, 0.06);
  }
}
