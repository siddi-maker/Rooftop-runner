import { SPEED_MAX, SPEED_START } from '../game/constants';
import type { AudioEngine } from './engine';

export const BPM_MIN = 100;
export const BPM_MAX = 148;

/** Music tempo rises with run speed. */
export function tempoForSpeed(speed: number): number {
  const t = Math.max(0, Math.min(1, (speed - SPEED_START) / (SPEED_MAX - SPEED_START)));
  return BPM_MIN + (BPM_MAX - BPM_MIN) * t;
}

const midi = (n: number): number => 440 * 2 ** ((n - 69) / 12);

// An original 4-bar loop in D minor: i – VI – III – VII.
const ROOTS = [38, 34, 41, 36]; // D2, Bb1, F2, C2
const CHORDS = [
  [62, 65, 69],
  [58, 62, 65],
  [65, 69, 72],
  [60, 64, 67],
];
// 16th-note step patterns (1 = hit).
const KICK = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0];
const CLAP = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
const HAT = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0];
const BASS = [1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0];
const BASS_OCT = [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0];
const STAB = [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];
const LEAD = [0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2, 1, 0, 2, 1];

/** Step-sequenced chiptune-ish loop scheduled ahead of time on the audio clock. */
export class Music {
  private timer = 0;
  private nextTime = 0;
  private step = 0;
  private playing = false;
  bpm = BPM_MIN;
  /** 0..1 — more layers come in as the run intensifies. */
  intensity = 0;

  constructor(private a: AudioEngine) {}

  start(): void {
    if (!this.a.ctx) return;
    if (this.playing) return;
    this.playing = true;
    this.nextTime = this.a.now + 0.06;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop(): void {
    this.playing = false;
    window.clearInterval(this.timer);
  }

  restart(): void {
    this.stop();
    this.step = 0;
    this.start();
  }

  setSpeed(speed: number): void {
    this.bpm = tempoForSpeed(speed);
    this.intensity = Math.max(0, Math.min(1, (speed - SPEED_START) / (SPEED_MAX - SPEED_START)));
  }

  private schedule(): void {
    const ctx = this.a.ctx;
    if (!ctx || !this.playing) return;
    // If the tab was throttled, don't try to catch up a pile of notes.
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += 60 / this.bpm / 4;
      this.step = (this.step + 1) % 64;
    }
  }

  private playStep(step: number, t: number): void {
    const a = this.a;
    const bus = a.musicBus;
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const root = ROOTS[bar] as number;
    const chord = CHORDS[bar] as number[];
    const sixteenth = 60 / this.bpm / 4;

    if (KICK[s]) a.tone(bus, 'sine', 150, 45, t, 0.22, 0.7, 0.002);
    if (CLAP[s]) a.noiseHit(bus, t, 0.14, 0.32, 'bandpass', 1500, 1200, 0.8);
    if (HAT[s]) a.noiseHit(bus, t, 0.04, 0.12, 'highpass', 8000);
    if (this.intensity > 0.35 && s % 2 === 1) a.noiseHit(bus, t, 0.025, 0.05, 'highpass', 10000);
    if (BASS[s]) {
      const n = root + (BASS_OCT[s] ? 12 : 0);
      a.tone(bus, 'sawtooth', midi(n), midi(n), t, sixteenth * 1.6, 0.16, 0.004);
      a.tone(bus, 'square', midi(n - 12), midi(n - 12), t, sixteenth * 1.4, 0.1, 0.004);
    }
    if (STAB[s]) for (const n of chord) a.tone(bus, 'triangle', midi(n), midi(n), t, sixteenth * 1.8, 0.06, 0.004);
    if (this.intensity > 0.15 && s % 2 === 0) {
      const n = (chord[LEAD[s] as number] as number) + 12;
      a.tone(bus, 'square', midi(n), midi(n), t, sixteenth * 0.9, 0.035 + this.intensity * 0.02, 0.003);
    }
  }
}
