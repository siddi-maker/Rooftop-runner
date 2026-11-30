/** Score maths kept pure for testing. */
export interface ScoreInput {
  /** Accumulated distance-points: distance × multiplier, integrated over the run. */
  distancePoints: number;
  parcels: number;
  comboBonus: number;
}

/** Each parcel is worth this many points. */
export const PARCEL_POINTS = 10;
/** Near-miss base points; multiplied by the combo count and the score multiplier. */
export const NEAR_MISS_POINTS = 25;
export const MAX_COMBO = 10;
/** Seconds before a near-miss combo expires. */
export const COMBO_WINDOW = 3;
/**
 * A near miss: the player was on a collision course with an obstacle and got off it
 * (swerved, jumped or slid) less than this many seconds before impact.
 */
export const NEAR_MISS_TIME = 0.2;

/** score = distance × multiplier + parcels + combo bonus */
export function totalScore(s: ScoreInput): number {
  return Math.floor(s.distancePoints) + s.parcels * PARCEL_POINTS + s.comboBonus;
}

/** Distance points earned for travelling `metres` with a given multiplier. */
export function distancePointsFor(metres: number, multiplier: number): number {
  return metres * multiplier;
}

/** Bonus for the n-th near miss in a combo (n starts at 1). */
export function nearMissBonus(combo: number, multiplier: number): number {
  return NEAR_MISS_POINTS * Math.min(combo, MAX_COMBO) * multiplier;
}
