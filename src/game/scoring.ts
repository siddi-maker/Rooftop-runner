/** Score maths kept pure for testing. */
export interface ScoreInput {
  distance: number;
  /** Accumulated distance-points (distance × multiplier, integrated over the run). */
  distancePoints: number;
  parcels: number;
  comboBonus: number;
}

export const PARCEL_POINTS = 10;

export function totalScore(s: ScoreInput): number {
  return Math.floor(s.distancePoints) + s.parcels * PARCEL_POINTS + s.comboBonus;
}
