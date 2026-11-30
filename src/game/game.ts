import { intersects } from './collision';
import { DEATH_SLOWMO_TIME, DEATH_TIME_SCALE } from './constants';
import { speedAt, tierAt } from './difficulty';
import type { Action } from './input';
import { Player } from './player';
import { totalScore } from './scoring';
import { Track, type WorldObstacle } from './track';

export type GameState = 'menu' | 'playing' | 'paused' | 'dying' | 'gameover';

export type GameEvent =
  | { type: 'state'; state: GameState }
  | { type: 'jump' }
  | { type: 'slide' }
  | { type: 'land' }
  | { type: 'lane' }
  | { type: 'bump' }
  | { type: 'hit'; cause: 'obstacle' | 'fall' | 'wall' };

export interface RunResult {
  score: number;
  distance: number;
  parcels: number;
  jumps: number;
  slides: number;
  time: number;
}

/**
 * Game simulation and state machine. Rendering-agnostic: the renderer reads `player`
 * and `track` each frame; UI and audio subscribe to events.
 */
export class Game {
  state: GameState = 'menu';
  readonly player = new Player();
  readonly track = new Track();
  speed = 0;
  distance = 0;
  distancePoints = 0;
  multiplier = 1;
  parcels = 0;
  comboBonus = 0;
  runTime = 0;
  /** Real-time remaining in the death slow-motion. */
  deathTimer = 0;
  timeScale = 1;
  seed = 1;
  hitObstacle: WorldObstacle | null = null;

  private listeners: ((e: GameEvent) => void)[] = [];

  on(fn: (e: GameEvent) => void): void {
    this.listeners.push(fn);
  }

  private emit(e: GameEvent): void {
    for (const l of this.listeners) l(e);
  }

  private setState(s: GameState): void {
    if (this.state === s) return;
    this.state = s;
    this.emit({ type: 'state', state: s });
  }

  get score(): number {
    return totalScore(this);
  }

  get tier(): number {
    return tierAt(this.distance).index;
  }

  start(seed = (Math.random() * 2 ** 31) | 0): void {
    this.seed = seed;
    this.player.reset();
    this.track.reset(seed);
    this.distance = 0;
    this.distancePoints = 0;
    this.multiplier = 1;
    this.parcels = 0;
    this.comboBonus = 0;
    this.runTime = 0;
    this.deathTimer = 0;
    this.timeScale = 1;
    this.hitObstacle = null;
    this.speed = speedAt(0);
    this.track.update(0, this.speed);
    this.setState('playing');
  }

  pause(): void {
    if (this.state === 'playing') this.setState('paused');
  }

  resume(): void {
    if (this.state === 'paused') this.setState('playing');
  }

  toMenu(): void {
    this.setState('menu');
  }

  input(a: Action): void {
    if (this.state === 'playing') this.player.input(a);
  }

  /** Advances the simulation by one fixed step of `dt` real seconds. */
  step(dt: number): void {
    if (this.state === 'dying') {
      this.deathTimer -= dt;
      this.timeScale = DEATH_TIME_SCALE;
      this.simulate(dt * this.timeScale, false);
      if (this.deathTimer <= 0) this.setState('gameover');
      return;
    }
    if (this.state !== 'playing') return;
    this.runTime += dt;
    this.simulate(dt, true);
  }

  private simulate(dt: number, alive: boolean): void {
    const p = this.player;
    this.speed = alive ? speedAt(this.distance) : this.speed;
    const runSpeed = alive || p.falling ? this.speed : this.speed * 0.15;
    p.step(dt, runSpeed, this.track);
    if (alive) {
      this.distance = p.z;
      this.distancePoints += runSpeed * dt * this.multiplier;
    }
    this.track.update(p.z, this.speed);

    if (!alive) return;
    for (const e of p.events) {
      switch (e) {
        case 'jump':
        case 'slide':
        case 'land':
        case 'lane':
        case 'bump':
          this.emit({ type: e });
          break;
        case 'fall':
          this.die('fall');
          return;
        case 'wall':
          this.die('wall');
          return;
      }
    }
    for (const o of this.track.obstacles) {
      if (o.active && intersects(p.box, o.box)) {
        this.hitObstacle = o;
        this.die('obstacle');
        return;
      }
    }
  }

  private die(cause: 'obstacle' | 'fall' | 'wall'): void {
    this.emit({ type: 'hit', cause });
    this.deathTimer = DEATH_SLOWMO_TIME;
    this.setState('dying');
  }

  result(): RunResult {
    return {
      score: this.score,
      distance: Math.floor(this.distance),
      parcels: this.parcels,
      jumps: this.player.jumps,
      slides: this.player.slides,
      time: this.runTime,
    };
  }
}
