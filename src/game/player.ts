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

export interface WallInfo {
  z1: number;
  side: number;
  h: number;
}

/** What the player needs to know about the world. */
export interface Ground {
  /** Roof height at z, or NaN over a gap. */
  groundHeight(z: number): number;
  /** Wall-run billboard covering z, if any. */
  wallAt(z: number): WallInfo | null;
}

export type PlayerEvent = 'jump' | 'slide' | 'land' | 'lane' | 'bump' | 'fall' | 'wall' | 'wallrun';

/** Offset from the outer lane centre to the billboard surface during a wall-run. */
export const WALLRUN_X_OFFSET = 0.95;
/** Height above the roof the courier runs at on a billboard. */
export const WALLRUN_HEIGHT = 1.3;

/** easeOutCubic — quick start, soft settle. */
function ease(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

/**
 * Pure player simulation: lanes, jump arc, slide, falls, wall-runs and drone flight.
 * No Three.js here so it can be unit tested.
 */
export class Player {
  lane = 1;
  /** x at the start of the current lane change. */
  fromX = LANE_X[1] as number;
  /** 0..1 progress of the current lane change (1 = settled). */
  laneT = 1;
  x = LANE_X[1] as number;
  /** Feet height. */
  y = 0;
  vy = 0;
  z = 0;
  grounded = true;
  /** Time since leaving the ground (for coyote jumps). */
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
  /** Signed lane-change hint (-1..1) used for camera/body tilt. */
  lean = 0;

  /** Wall-run state. */
  wallrun = false;
  wallSide = 0;
  wallZ0 = 0;
  wallZ1 = 0;
  wallH = 0;

  /** Drone flight: target cruising height (feet) while active. */
  drone = false;
  droneY = 0;

  readonly box: AABB = makeAABB();
  /** Events raised during the last step (cleared at the start of each step). */
  readonly events: PlayerEvent[] = [];

  /** Counters for missions/stats. */
  jumps = 0;
  slides = 0;
  laneChanges = 0;

  reset(): void {
    this.lane = 1;
    this.fromX = this.x = LANE_X[1] as number;
    this.laneT = 1;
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
    this.wallrun = false;
    this.drone = false;
    this.jumps = 0;
    this.slides = 0;
    this.laneChanges = 0;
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
    if (this.falling || this.drone || this.wallrun) return false;
    return this.grounded || (!this.jumped && this.airTime < COYOTE_TIME);
  }

  private startLaneChange(target: number): void {
    this.fromX = this.x;
    this.lane = target;
    this.laneT = 0;
  }

  private tryAction(a: Action): boolean {
    if (this.falling) return true; // swallow input
    if (this.wallrun) return false; // keep it buffered for when the wall-run ends
    switch (a) {
      case 'left':
      case 'right': {
        if (this.laneT < 1) return false;
        const target = this.lane + (a === 'left' ? -1 : 1);
        if (target < 0 || target >= LANE_COUNT) {
          this.events.push('bump');
          return true;
        }
        this.startLaneChange(target);
        this.laneChanges++;
        this.events.push('lane');
        return true;
      }
      case 'up': {
        if (this.drone) return true;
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
        if (this.drone) return true;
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

  /** Lift off for a drone flight to the given feet height. */
  startDrone(cruiseY: number): void {
    this.drone = true;
    this.droneY = cruiseY;
    this.wallrun = false;
    this.falling = false;
    this.grounded = false;
    this.slideTimer = 0;
    this.slideOnLand = false;
    this.vy = 0;
  }

  /** Drop out of a drone flight; the caller makes sure there is roof below. */
  endDrone(roof: number): void {
    this.drone = false;
    this.grounded = false;
    this.jumped = true;
    this.vy = 0;
    this.lastRoof = roof;
  }

  /** Shield rescue from a fall: bounce back up above the roof. */
  rescue(roof: number): void {
    this.falling = false;
    this.y = Math.max(this.y, roof);
    this.lastRoof = roof;
    this.vy = JUMP_VELOCITY * 1.25;
    this.grounded = false;
    this.jumped = true;
  }

  step(dt: number, speed: number, ground: Ground): void {
    this.events.length = 0;
    this.z += speed * dt;

    // Buffered input.
    if (this.buffered) {
      this.bufferTimer -= dt;
      if (this.bufferTimer <= 0 && !this.wallrun) this.buffered = null;
      else if (this.tryAction(this.buffered)) this.buffered = null;
    }

    if (this.slideTimer > 0) this.slideTimer = Math.max(0, this.slideTimer - dt);

    if (this.drone) {
      this.stepLane(dt);
      this.y += (this.droneY - this.y) * Math.min(1, dt * 3);
      this.vy = 0;
      this.updateBox();
      return;
    }

    // Wall-run start: auto-attach when reaching a billboard section.
    if (!this.wallrun && !this.falling) {
      const w = ground.wallAt(this.z);
      if (w) {
        this.wallrun = true;
        this.wallSide = w.side;
        this.wallZ0 = this.z;
        this.wallZ1 = w.z1;
        this.wallH = w.h;
        this.slideTimer = 0;
        this.slideOnLand = false;
        this.grounded = false;
        this.events.push('wallrun');
      }
    }
    if (this.wallrun) {
      this.stepWallrun(dt);
      this.updateBox();
      return;
    }

    this.stepLane(dt);

    // Vertical.
    const roof = ground.groundHeight(this.z);
    if (this.grounded) {
      if (Number.isNaN(roof) || roof < this.y - 0.25) {
        // Ran off an edge (gap or step down).
        this.grounded = false;
        this.airTime = 0;
        this.jumped = false;
      } else if (roof > this.y + 0.5) {
        this.events.push('wall');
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
      // Falling below the roof we left (and below any roof under us) is fatal.
      const floor = Number.isNaN(roof) ? this.lastRoof : Math.min(this.lastRoof, roof);
      if (!this.grounded && !this.falling && this.y < floor - 1.0) {
        this.falling = true;
        this.events.push('fall');
      }
    }
    this.updateBox();
  }

  private stepLane(dt: number): void {
    if (this.laneT < 1) {
      this.laneT = Math.min(1, this.laneT + dt / LANE_CHANGE_TIME);
      const b = LANE_X[this.lane] as number;
      this.x = this.fromX + (b - this.fromX) * ease(this.laneT);
      this.lean = Math.sign(b - this.fromX) * (1 - this.laneT);
    } else {
      this.x = LANE_X[this.lane] as number;
      this.lean = 0;
    }
  }

  private stepWallrun(dt: number): void {
    const sign = this.wallSide === 0 ? -1 : 1;
    const targetX = (LANE_X[this.wallSide] as number) + sign * WALLRUN_X_OFFSET;
    this.x += (targetX - this.x) * Math.min(1, dt * 14);
    const k = Math.min(1, (this.z - this.wallZ0) / Math.max(0.001, this.wallZ1 - this.wallZ0));
    const targetY = this.wallH + WALLRUN_HEIGHT + Math.sin(k * Math.PI) * 0.5;
    this.y += (targetY - this.y) * Math.min(1, dt * 12);
    this.vy = 0;
    this.lean = sign * 0.9;
    if (this.z >= this.wallZ1) {
      // Hop off onto the roof in the side lane.
      this.wallrun = false;
      this.lane = this.wallSide;
      this.fromX = this.x;
      this.laneT = 0;
      this.vy = 3;
      this.lastRoof = this.wallH;
      this.jumped = true;
    }
  }

  updateBox(): void {
    const h = this.height;
    setAABB(this.box, this.x, this.y + h * 0.5, this.z, PLAYER_WIDTH * 0.5, h * 0.5, PLAYER_DEPTH * 0.5);
  }
}
