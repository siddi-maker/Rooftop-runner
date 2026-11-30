/** Axis-aligned bounding box, stored as centre + half extents. z is world distance along the run. */
export interface AABB {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
}

export function makeAABB(): AABB {
  return { x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 0 };
}

export function setAABB(b: AABB, x: number, y: number, z: number, hx: number, hy: number, hz: number): AABB {
  b.x = x;
  b.y = y;
  b.z = z;
  b.hx = hx;
  b.hy = hy;
  b.hz = hz;
  return b;
}

export function intersects(a: AABB, b: AABB): boolean {
  return (
    Math.abs(a.x - b.x) < a.hx + b.hx &&
    Math.abs(a.y - b.y) < a.hy + b.hy &&
    Math.abs(a.z - b.z) < a.hz + b.hz
  );
}

/**
 * Smallest gap between two boxes across all axes (0 if touching/overlapping).
 * Used for near-miss detection.
 */
export function separation(a: AABB, b: AABB): number {
  const dx = Math.max(0, Math.abs(a.x - b.x) - (a.hx + b.hx));
  const dy = Math.max(0, Math.abs(a.y - b.y) - (a.hy + b.hy));
  const dz = Math.max(0, Math.abs(a.z - b.z) - (a.hz + b.hz));
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
