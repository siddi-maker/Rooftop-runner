import { AbilityState, REVIVE_GRACE, SECOND_WIND_TIME, SUPER_MAGNET_TIME, abilityFor, type AbilityId } from './abilities';
import { intersects } from './collision';
import { MAX_ROOF_HEIGHT } from './chunks';
import { DEATH_SLOWMO_TIME, DEATH_TIME_SCALE, GRAVITY, PLAYER_DEPTH } from './constants';
import { speedAt, tierAt } from './difficulty';
import type { Action } from './input';
import { Player } from './player';
import {
  DRONE_HEIGHT,
  GRACE_TIME,
  MAGNET_RADIUS,
  type PowerKind,
  PowerState,
  type UpgradeLevels,
} from './powerups';
import { COMBO_WINDOW, NEAR_MISS_TIME, nearMissBonus, totalScore } from './scoring';
import { type Collectible, Track, type WorldObstacle } from './track';

export type GameState = 'menu' | 'playing' | 'paused' | 'dying' | 'gameover';
export type DeathCause = 'obstacle' | 'fall' | 'wall';

export type GameEvent =
  | { type: 'state'; state: GameState }
  | { type: 'jump' }
  | { type: 'slide' }
  | { type: 'land' }
  | { type: 'lane' }
  | { type: 'bump' }
  | { type: 'wallrun' }
  | { type: 'parcel' }
  | { type: 'powerup'; kind: PowerKind }
  | { type: 'powerdown'; kind: PowerKind }
  | { type: 'shield' }
  | { type: 'nearMiss'; combo: number; points: number }
  | { type: 'hit'; cause: DeathCause }
  | { type: 'abilityReady'; id: AbilityId }
  | { type: 'ability'; id: AbilityId }
  | { type: 'revive' };

export interface RunResult {
  score: number;
  distance: number;
  parcels: number;
  jumps: number;
  slides: number;
  laneChanges: number;
  nearMisses: number;
  bestCombo: number;
  powerups: number;
  wallruns: number;
  time: number;
}

/** Shared payload-free events, so the hot path never allocates event objects. */
const SIMPLE_EVENTS = {
  jump: { type: 'jump' },
  slide: { type: 'slide' },
  land: { type: 'land' },
  lane: { type: 'lane' },
  bump: { type: 'bump' },
  wallrun: { type: 'wallrun' },
  parcel: { type: 'parcel' },
  shield: { type: 'shield' },
} as const satisfies Record<string, GameEvent>;

/** Parcel/pickup pickup reach around the player centre. */
const COLLECT_X = 0.9;
const COLLECT_Z = 1.0;

/**
 * Game simulation and state machine. Rendering-agnostic: the renderer reads `player`
 * and `track` each frame; UI and audio subscribe to events.
 */
export class Game {
  state: GameState = 'menu';
  readonly player = new Player();
  readonly track = new Track();
  readonly power = new PowerState();
  readonly ability = new AbilityState();
  /** Courier for the next run (decides the ability). */
  character = 'dash';
  private stats = { distance: 0, parcels: 0, nearMisses: 0 };
  upgrades: UpgradeLevels = { magnet: 0, shield: 0, drone: 0, x2: 0 };
  speed = 0;
  distance = 0;
  distancePoints = 0;
  parcels = 0;
  comboBonus = 0;
  combo = 0;
  comboTimer = 0;
  bestCombo = 0;
  nearMisses = 0;
  powerupsCollected = 0;
  wallruns = 0;
  runTime = 0;
  /** Invulnerability after the shield breaks or the drone lands. */
  grace = 0;
  /** Real-time remaining in the death slow-motion. */
  deathTimer = 0;
  timeScale = 1;
  seed = 1;
  hitObstacle: WorldObstacle | null = null;
  deathCause: DeathCause | null = null;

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

  get multiplier(): number {
    return this.power.multiplier;
  }

  /** Distance points are doubled during Juno's Second Wind (on top of 2x). */
  get distanceMultiplier(): number {
    return this.multiplier * (this.ability.boost > 0 ? 2 : 1);
  }

  get tier(): number {
    return tierAt(this.distance).index;
  }

  /** Invulnerable right now (drone flight or post-shield grace). */
  get invulnerable(): boolean {
    return this.player.drone || this.grace > 0;
  }

  start(seed = (Math.random() * 2 ** 31) | 0): void {
    this.seed = seed;
    this.player.reset();
    this.track.reset(seed);
    this.power.reset();
    this.distance = 0;
    this.distancePoints = 0;
    this.parcels = 0;
    this.comboBonus = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.nearMisses = 0;
    this.powerupsCollected = 0;
    this.wallruns = 0;
    this.runTime = 0;
    this.grace = 0;
    this.deathTimer = 0;
    this.timeScale = 1;
    this.hitObstacle = null;
    this.deathCause = null;
    this.ability.reset(abilityFor(this.character));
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

  /**
   * Fires the courier's charged ability (the player taps the screen). Once per run.
   * Returns true if something happened.
   */
  useAbility(): boolean {
    const a = this.ability;
    if (this.state !== 'playing' || !a.ready || a.used) return false;
    a.ready = false;
    a.used = true;
    switch (a.def.id) {
      case 'secondWind':
        a.boost = SECOND_WIND_TIME;
        break;
      case 'superMagnet':
        this.power.magnet = SUPER_MAGNET_TIME;
        this.power.total.magnet = SUPER_MAGNET_TIME;
        break;
      case 'spareShield':
        // Lasts until it absorbs a hit.
        this.power.shield = true;
        this.power.total.shield = this.power.shieldTime;
        break;
      default:
        return false;
    }
    this.emit({ type: 'ability', id: a.def.id });
    return true;
  }

  /** Grants a power-up directly (pickups, tests, debug). */
  activate(kind: PowerKind): void {
    this.power.activate(kind, this.upgrades);
    this.powerupsCollected++;
    if (kind === 'drone') {
      const p = this.player;
      p.startDrone(DRONE_HEIGHT);
      this.track.pickupsEnabled = false;
      this.track.spawnSkyParcels(p.z + 8, this.speed * this.power.drone, DRONE_HEIGHT + 0.5, p.lane);
    }
    this.emit({ type: 'powerup', kind });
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
    if (alive) this.speed = speedAt(this.distance);
    const runSpeed = alive || p.falling ? this.speed : this.speed * 0.15;
    const wasWallrun = p.wallrun;
    p.step(dt, runSpeed, this.track);
    if (alive) {
      this.distancePoints += runSpeed * dt * this.distanceMultiplier;
      this.distance = p.z;
    }
    this.track.update(p.z, this.speed);
    if (!alive) return;

    this.tickPowerups(dt);
    this.tickAbility(dt);
    if (!wasWallrun && p.wallrun) this.wallruns++;

    for (const e of p.events) {
      switch (e) {
        case 'jump':
        case 'slide':
        case 'land':
        case 'lane':
        case 'bump':
        case 'wallrun':
          this.emit(SIMPLE_EVENTS[e]);
          break;
        case 'fall':
        case 'wall':
          if (this.power.shield) {
            this.breakShield();
            p.rescue(p.lastRoof);
          } else if (this.grace <= 0) {
            this.die(e);
            return;
          } else {
            p.rescue(p.lastRoof);
          }
          break;
      }
    }

    this.collect(dt);
    this.checkObstacles();
  }

  private tickPowerups(dt: number): void {
    const pw = this.power;
    const hadMagnet = pw.magnet > 0;
    const hadX2 = pw.x2 > 0;
    const hadShield = pw.shield;
    pw.tick(dt);
    if (hadMagnet && pw.magnet <= 0) this.emit({ type: 'powerdown', kind: 'magnet' });
    if (hadX2 && pw.x2 <= 0) this.emit({ type: 'powerdown', kind: 'x2' });
    if (hadShield && !pw.shield) this.emit({ type: 'powerdown', kind: 'shield' });
    if (this.grace > 0) this.grace = Math.max(0, this.grace - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    const p = this.player;
    if (p.drone) {
      pw.drone = Math.max(0, pw.drone - dt);
      if (pw.drone <= 0) {
        // Only come down where the landing zone is clear roof.
        const fall = Math.sqrt((2 * (DRONE_HEIGHT + 1)) / -GRAVITY) * this.speed;
        if (this.track.isSafeLanding(p.z, p.z + fall + this.speed * 0.6, p.lane)) {
          const roof = this.track.groundHeight(p.z + fall);
          p.endDrone(Number.isNaN(roof) ? 0 : Math.min(roof, MAX_ROOF_HEIGHT));
          this.grace = GRACE_TIME;
          this.track.pickupsEnabled = true;
          this.emit({ type: 'powerdown', kind: 'drone' });
        }
      }
    }
  }

  private collect(dt: number): void {
    const p = this.player;
    const cx = p.x;
    const cy = p.y + p.height * 0.5;
    const cz = p.z;
    const magnet = this.power.magnet > 0 || p.drone;
    const pull = (this.speed + 25) * dt;
    const reachY = p.height * 0.5 + 0.45;
    for (const c of this.track.parcels) {
      if (!c.active) continue;
      if (magnet && !c.pulled) {
        const dz = c.z - cz;
        if (dz < MAGNET_RADIUS && dz > -2 && Math.abs(c.y - cy) < (p.drone ? 3 : 6)) c.pulled = true;
      }
      if (c.pulled) moveToward(c, cx, cy, cz, pull);
      if (Math.abs(c.x - cx) < COLLECT_X && Math.abs(c.y - cy) < reachY && Math.abs(c.z - cz) < COLLECT_Z) {
        c.active = false;
        this.parcels++;
        this.emit(SIMPLE_EVENTS.parcel);
      }
    }
    for (const k of this.track.pickups) {
      if (!k.active) continue;
      if (Math.abs(k.x - cx) < COLLECT_X && Math.abs(k.y - cy) < reachY + 0.2 && Math.abs(k.z - cz) < COLLECT_Z) {
        k.active = false;
        this.activate(k.kind);
      }
    }
  }

  private checkObstacles(): void {
    const p = this.player;
    const pb = p.box;
    for (const o of this.track.obstacles) {
      if (!o.active || o.passed) continue;
      const dz = o.box.z - pb.z;
      if (dz > o.box.hz + 4) continue;
      if (dz < -(o.box.hz + PLAYER_DEPTH)) {
        // Fully behind us: settle near-miss.
        o.passed = true;
        if (o.threat < this.speed * NEAR_MISS_TIME && !p.drone) this.nearMiss();
        continue;
      }
      if (p.drone) continue;
      if (intersects(pb, o.box)) {
        if (this.grace > 0) {
          o.passed = true;
          continue;
        }
        if (this.power.shield) {
          o.active = false;
          this.breakShield();
          continue;
        }
        this.hitObstacle = o;
        this.die('obstacle');
        return;
      }
      // On a collision course: overlapping in x and y, obstacle still ahead.
      const toImpact = o.box.z - o.box.hz - (pb.z + pb.hz);
      if (
        toImpact > 0 &&
        Math.abs(pb.x - o.box.x) < pb.hx + o.box.hx &&
        Math.abs(pb.y - o.box.y) < pb.hy + o.box.hy
      ) {
        o.threat = toImpact;
      }
    }
  }

  private tickAbility(dt: number): void {
    const a = this.ability;
    if (a.boost > 0) a.boost = Math.max(0, a.boost - dt);
    const st = this.stats;
    st.distance = this.distance;
    st.parcels = this.parcels;
    st.nearMisses = this.nearMisses;
    if (a.update(st)) this.emit({ type: 'abilityReady', id: a.def.id });
  }

  /** 0..1 charge of the courier's ability, for the HUD. */
  get abilityProgress(): number {
    const st = this.stats;
    st.distance = this.distance;
    st.parcels = this.parcels;
    st.nearMisses = this.nearMisses;
    return this.ability.progress(st);
  }

  private nearMiss(): void {
    this.combo++;
    this.comboTimer = COMBO_WINDOW;
    this.nearMisses++;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    const points = nearMissBonus(this.combo, this.multiplier);
    this.comboBonus += points;
    this.emit({ type: 'nearMiss', combo: this.combo, points });
  }

  private breakShield(): void {
    this.power.shield = false;
    this.grace = GRACE_TIME;
    this.emit(SIMPLE_EVENTS.shield);
  }

  private die(cause: DeathCause): void {
    // Nyx's spare life: shrug off the crash once per run.
    if (this.ability.lives > 0) {
      this.ability.lives--;
      if (this.hitObstacle) this.hitObstacle.active = false;
      this.hitObstacle = null;
      if (cause !== 'obstacle') this.player.rescue(this.player.lastRoof);
      this.grace = REVIVE_GRACE;
      this.emit({ type: 'revive' });
      return;
    }
    this.deathCause = cause;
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
      laneChanges: this.player.laneChanges,
      nearMisses: this.nearMisses,
      bestCombo: this.bestCombo,
      powerups: this.powerupsCollected,
      wallruns: this.wallruns,
      time: this.runTime,
    };
  }
}

function moveToward(c: Collectible, x: number, y: number, z: number, step: number): void {
  const dx = x - c.x;
  const dy = y - c.y;
  const dz = z - c.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d <= step || d === 0) {
    c.x = x;
    c.y = y;
    c.z = z;
  } else {
    const k = step / d;
    c.x += dx * k;
    c.y += dy * k;
    c.z += dz * k;
  }
}

