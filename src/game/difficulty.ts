import { SPEED_MAX, SPEED_RAMP_DISTANCE, SPEED_START } from './constants';

/** Run speed (m/s) at a given distance: eases from start speed up to the cap. */
export function speedAt(distance: number): number {
  const t = Math.min(1, Math.max(0, distance / SPEED_RAMP_DISTANCE));
  const eased = 1 - (1 - t) * (1 - t);
  return SPEED_START + (SPEED_MAX - SPEED_START) * eased;
}

export interface Tier {
  /** Tier index, 0 = easiest. */
  index: number;
  /** Distance at which this tier starts. */
  from: number;
  /** Seconds of running between consecutive obstacle rows. */
  rowTime: number;
  /** Probability that an obstacle lane is filled (vs free) in random rows. */
  density: number;
}

export const TIERS: readonly Tier[] = [
  { index: 0, from: 0, rowTime: 1.3, density: 0.35 },
  { index: 1, from: 350, rowTime: 1.15, density: 0.5 },
  { index: 2, from: 1000, rowTime: 1.0, density: 0.6 },
  { index: 3, from: 2000, rowTime: 0.92, density: 0.7 },
  { index: 4, from: 3500, rowTime: 0.85, density: 0.78 },
];

export function tierAt(distance: number): Tier {
  let tier = TIERS[0] as Tier;
  for (const t of TIERS) if (distance >= t.from) tier = t;
  return tier;
}
