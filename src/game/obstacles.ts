/**
 * What a lane demands of the player as they pass a row.
 * - free:  nothing in the way
 * - jump:  aircon unit — jump over (or change lane)
 * - low:   low pipe — slide under or jump over
 * - slide: hanging sign — slide only
 * - block: water tank — must change lane
 */
export type LaneReq = 'free' | 'jump' | 'low' | 'slide' | 'block';

export type ObstacleKind = 'aircon' | 'pipe' | 'sign' | 'tank';

export interface ObstacleShape {
  kind: ObstacleKind;
  /** Half width across x. */
  hx: number;
  /** Bottom and top above the roof surface. */
  y0: number;
  y1: number;
  /** Length along the run direction. */
  depth: number;
}

export const OBSTACLE_SHAPES: Record<Exclude<LaneReq, 'free'>, ObstacleShape> = {
  jump: { kind: 'aircon', hx: 0.95, y0: 0, y1: 1.1, depth: 1.6 },
  low: { kind: 'pipe', hx: 1.2, y0: 1.15, y1: 1.5, depth: 0.4 },
  slide: { kind: 'sign', hx: 1.1, y0: 1.15, y1: 4.2, depth: 0.35 },
  block: { kind: 'tank', hx: 1.0, y0: 0, y1: 4.4, depth: 3.0 },
};

export function reqDepth(req: LaneReq): number {
  return req === 'free' ? 0 : OBSTACLE_SHAPES[req].depth;
}
