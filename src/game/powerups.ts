export type PowerKind = 'magnet' | 'shield' | 'drone' | 'x2';
export const POWER_KINDS: readonly PowerKind[] = ['magnet', 'shield', 'drone', 'x2'];

/** Base durations in seconds (shield lasts until it absorbs a hit). */
export const BASE_DURATION: Record<Exclude<PowerKind, 'shield'>, number> = {
  magnet: 8,
  drone: 4,
  x2: 10,
};
export const MAX_UPGRADE_LEVEL = 5;
/** Each upgrade level adds this fraction of the base duration. */
export const UPGRADE_STEP = 0.2;

export type UpgradeLevels = Record<PowerKind, number>;

export function durationFor(kind: Exclude<PowerKind, 'shield'>, level: number): number {
  const l = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, level));
  return BASE_DURATION[kind] * (1 + UPGRADE_STEP * l);
}

/** Magnet pull radius (metres). */
export const MAGNET_RADIUS = 9;
/** Grace period (s) after the shield breaks or the drone lands. */
export const GRACE_TIME = 1.0;
/** Drone cruising height above the base roof level. */
export const DRONE_HEIGHT = 8.5;

/** Active power-up timers. Pure state, ticked by the game. */
export class PowerState {
  magnet = 0;
  x2 = 0;
  drone = 0;
  shield = false;
  /** Total duration of the current activation, for HUD progress bars. */
  readonly total: Record<Exclude<PowerKind, 'shield'>, number> = { magnet: 1, x2: 1, drone: 1 };

  reset(): void {
    this.magnet = this.x2 = this.drone = 0;
    this.shield = false;
  }

  activate(kind: PowerKind, levels: UpgradeLevels): void {
    if (kind === 'shield') {
      this.shield = true;
      return;
    }
    const d = durationFor(kind, levels[kind]);
    this[kind] = d;
    this.total[kind] = d;
  }

  /** Counts timers down. The drone timer is handled by the game (it may need to extend). */
  tick(dt: number): void {
    if (this.magnet > 0) this.magnet = Math.max(0, this.magnet - dt);
    if (this.x2 > 0) this.x2 = Math.max(0, this.x2 - dt);
  }

  get multiplier(): number {
    return this.x2 > 0 ? 2 : 1;
  }
}
