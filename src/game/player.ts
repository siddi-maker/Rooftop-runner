import { type AABB, makeAABB, setAABB } from './collision';
import {
  COYOTE_TIME,
  FAST_DROP_VELOCITY,
  GRAVITY,
  INPUT_BUFFER_TIME,
  JUMP_VELOCITY,
  LANE_CHANGE_TIME,
  LANE_COUNT,
  LANE_X,
  PLAYER_DEPTH,
  PLAYER_HEIGHT,
  PLAYER_SLIDE_HEIGHT,
  PLAYER_WIDTH,
  SLIDE_TIME,
} from './constants';
import type { Action } from './input';

/** Ground query: roof height at z, or NaN over a gap. */
export interface Ground {
  groundHeight(z: number): number;
}

export type PlayerEvent = 'jump' | 'slide' | 'land' | 'lane' | 'bump' | 'fall' | 'wall';

/** easeOutCubic — quick start, soft settle. */
function ease(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

/**
 * Pure player simulation: lanes, jump arc, slide, falling into gaps.
 * No Three.js here so it can be unit tested.
 */
export class Player {
  lane = 1;
  fromLane = 1;
  /** 0..1 progress of the current lane change (1 = settled). */
  laneT = 1;
  x = LANE_X[1] as number;
  /** Feet height. */
  y = 0;
  vy = 0;
  z = 0;
  grounded = true;
  /** Time since leaving the ground without jumping (for coyote jumps). */
  airTime = 0;
  jumped = false;
  slideTimer = 0;
  /** True once the player has dropped too far into a gap to recover. */
  falling = false;
  /** Roof height last stood on. */
  lastRoof = 0;
  buffered: Action | null = null;
  bufferTimer = 0;
  /** Slide automatically on landing (after a fast-drop). */
  slideOnLand = false;
  /** Signed lane-change velocity hint (-1..1) used for camera/body tilt. */
  lean = 0;

  readonly box: AABB = makeAABB();
  /** Events raised during the last step (cleared at the start of each step). */
  readonly events: PlayerEvent[] = [];

  /** Counters for missions/stats. */
  jumps = 0;
  slides = 0;

  reset(): void {
    this.lane = this.fromLane = 1;
    this.laneT = 1;
    this.x = LANE_X[1] as number;
    this.y = 0;
    this.vy = 0;
    this.z = 0;
    this.grounded = true;
    this.airTime = 0;
    this.jumped = false;
    this.slideTimer = 0;
    this.falling = false;
    this.lastRoof = 0;
    this.buffered = null;
    this.bufferTimer = 0;
    this.slideOnLand = false;
    this.lean = 0;
    this.jumps = 0;
    this.slides = 0;
    this.events.length = 0;
    this.updateBox();
  }

  get sliding(): boolean {
    return this.slideTimer > 0;
  }

  get height(): number {
    return this.sliding ? PLAYER_SLIDE_HEIGHT : PLAYER_HEIGHT;
  }

  /** Applies an input now if possible, otherwise buffers it. */
  input(a: Action): void {
    if (!this.tryAction(a)) {
      this.buffered = a;
      this.bufferTimer = INPUT_BUFFER_TIME;
    }
  }

  private canJump(): boolean {
    if (this.falling) return false;
    return this.grounded || (!this.jumped && this.airTime < COYOTE_TIME);
  }

  private tryAction(a: Action): boolean {
    if (this.falling) return true; // swallow input
    switch (a) {
      case 'left':
      case 'right': {
        if (this.laneT < 1) return false;
        const target = this.lane + (a === 'left' ? -1 : 1);
        if (target < 0 || target >= LANE_COUNT) {
          this.events.push('bump');
          return true;
        }
        this.fromLane = this.lane;
        this.lane = target;
        this.laneT = 0;
        this.events.push('lane');
        return true;
      }
      case 'up': {
        if (!this.canJump()) return false;
        this.vy = JUMP_VELOCITY;
        this.grounded = false;
        this.jumped = true;
        this.slideTimer = 0;
        this.slideOnLand = false;
        this.jumps++;
        this.events.push('jump');
        return true;
      }
      case 'down': {
        if (this.grounded) {
          if (this.slideTimer <= 0) this.slides++;
          this.slideTimer = SLIDE_TIME;
          this.events.push('slide');
        } else {
          // Fast-drop, then slide on landing.
          this.vy = Math.min(this.vy, FAST_DROP_VELOCITY);
          this.slideOnLand = true;
        }
        return true;
      }
    }
  }

  step(dt: number, speed: number, ground: Ground): void {
    this.events.length = 0;
    this.z += speed * dt;

    // Buffered input.
    if (this.buffered) {
      this.bufferTimer -= dt;
      if (this.bufferTimer <= 0) this.buffered = null;
      else if (this.tryAction(this.buffered)) this.buffered = null;
    }

    // Lane change.
    if (this.laneT < 1) {
      this.laneT = Math.min(1, this.laneT + dt / LANE_CHANGE_TIME);
      const a = LANE_X[this.fromLane] as number;
      const b = LANE_X[this.lane] as number;
      this.x = a + (b - a) * ease(this.laneT);
      this.lean = Math.sign(b - a) * (1 - this.laneT);
    } else {
      this.x = LANE_X[this.lane] as number;
      this.lean = 0;
    }

    if (this.slideTimer > 0) this.slideTimer = Math.max(0, this.slideTimer - dt);

    // Vertical.
    const roof = ground.groundHeight(this.z);
    if (this.grounded) {
      if (Number.isNaN(roof)) {
        this.grounded = false;
        this.airTime = 0;
        this.jumped = false;
      } else {
        this.y = roof;
        this.lastRoof = roof;
      }
    }
    if (!this.grounded) {
      this.airTime += dt;
      const prevY = this.y;
      this.vy += GRAVITY * dt;
      this.y += this.vy * dt;
      if (!this.falling && !Number.isNaN(roof) && this.y <= roof && this.vy <= 0) {
        // Landing tolerance: we must have been above (or just at) the roof last step.
        if (prevY >= roof - 0.35) {
          this.y = roof;
          this.vy = 0;
          this.grounded = true;
          this.lastRoof = roof;
          this.events.push('land');
          if (this.slideOnLand) {
            this.slideOnLand = false;
            this.slides++;
            this.slideTimer = SLIDE_TIME;
            this.events.push('slide');
          }
        } else {
          this.events.push('wall');
        }
      }
      if (!this.grounded && !this.falling && this.y < this.lastRoof - 1.0) {
        this.falling = true;
        this.events.push('fall');
      }
    }
    this.updateBox();
  }

  updateBox(): void {
    const h = this.height;
    setAABB(this.box, this.x, this.y + h * 0.5, this.z, PLAYER_WIDTH * 0.5, h * 0.5, PLAYER_DEPTH * 0.5);
  }
}
