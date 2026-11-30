import type { Action } from '../game/input';

export interface SwipeConfig {
  /** Distance (CSS px) that always commits a swipe. */
  commitDistance: number;
  /** Minimum distance for a fast flick to count. */
  minDistance: number;
  /** Minimum average speed (px/ms) for a flick shorter than commitDistance. */
  minVelocity: number;
  /** A gesture older than this (ms) without committing is ignored. */
  maxDuration: number;
  /** A touch that moves less than this (px) and lifts within tapTime (ms) is a tap. */
  tapDistance: number;
  tapTime: number;
}

/** What a finished touch turned out to be. */
export type Gesture = Action | 'tap';

export const DEFAULT_SWIPE: SwipeConfig = {
  commitDistance: 42,
  minDistance: 16,
  minVelocity: 0.45,
  maxDuration: 600,
  tapDistance: 12,
  tapTime: 300,
};

/**
 * Pure swipe recogniser. Fires as soon as a threshold is crossed during the move (so it
 * feels instant) and at most once per touch.
 */
export class SwipeDetector {
  private sx = 0;
  private sy = 0;
  private st = 0;
  private active = false;
  private fired = false;

  constructor(private cfg: SwipeConfig = DEFAULT_SWIPE) {}

  start(x: number, y: number, t: number): void {
    this.sx = x;
    this.sy = y;
    this.st = t;
    this.active = true;
    this.fired = false;
  }

  move(x: number, y: number, t: number): Action | null {
    if (!this.active || this.fired) return null;
    return this.evaluate(x, y, t, 1);
  }

  end(x: number, y: number, t: number): Gesture | null {
    if (!this.active) return null;
    this.active = false;
    if (this.fired) return null;
    // A short, still touch is a tap (used to fire the courier's ability).
    const dist = Math.max(Math.abs(x - this.sx), Math.abs(y - this.sy));
    if (dist < this.cfg.tapDistance && t - this.st <= this.cfg.tapTime) return 'tap';
    // Be slightly more lenient on release so short quick flicks register.
    return this.evaluate(x, y, t, 0.7);
  }

  cancel(): void {
    this.active = false;
  }

  private evaluate(x: number, y: number, t: number, velScale: number): Action | null {
    const dx = x - this.sx;
    const dy = y - this.sy;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    const dist = Math.max(ax, ay);
    const elapsed = Math.max(1, t - this.st);
    if (elapsed > this.cfg.maxDuration && dist < this.cfg.commitDistance) return null;
    const velocity = dist / elapsed;
    const ok =
      dist >= this.cfg.commitDistance ||
      (dist >= this.cfg.minDistance && velocity >= this.cfg.minVelocity * velScale);
    if (!ok) return null;
    this.fired = true;
    if (ax > ay) return dx < 0 ? 'left' : 'right';
    return dy < 0 ? 'up' : 'down';
  }
}
