import { type AABB, makeAABB, setAABB } from './collision';
import { type ChunkData, ChunkGenerator, type GroundSeg, type Row, type WallSeg } from './chunks';
import { GRAVITY, JUMP_AIRTIME, JUMP_VELOCITY, LANE_COUNT, LANE_X } from './constants';
import { tierAt } from './difficulty';
import { OBSTACLE_SHAPES, type ObstacleKind } from './obstacles';
import type { PowerKind } from './powerups';
import { Rng } from './rng';

export interface WorldObstacle {
  active: boolean;
  kind: ObstacleKind;
  lane: number;
  box: AABB;
  /**
   * Distance to impact (metres) the last time the player was on a collision course with
   * this obstacle; Infinity if never. Used for near-miss detection.
   */
  threat: number;
  /** Set once the player is past it. */
  passed: boolean;
}

export interface WorldGround {
  active: boolean;
  z0: number;
  z1: number;
  h0: number;
  h1: number;
}

export interface WorldWall extends WallSeg {
  active: boolean;
}

export interface Collectible {
  active: boolean;
  x: number;
  y: number;
  z: number;
  /** Being pulled in by the magnet. */
  pulled: boolean;
}

export interface Pickup extends Collectible {
  kind: PowerKind;
}

const OBSTACLE_POOL = 192;
const GROUND_POOL = 64;
const WALL_POOL = 8;
const PARCEL_POOL = 400;
const PICKUP_POOL = 8;
/** How far ahead of the player the track is generated. */
export const VIEW_AHEAD = 170;
/** How far behind the player things are kept before being recycled. */
export const KEEP_BEHIND = 25;
export const PARCEL_SPACING = 2.6;
/** Parcel centre height above the roof (about chest height). */
export const PARCEL_HEIGHT = 0.9;
/** Low parcels sit under signs/pipes so they are grabbed while sliding. */
export const PARCEL_LOW_HEIGHT = 0.45;

const PICKUP_WEIGHTS: readonly (readonly [PowerKind, number])[] = [
  ['magnet', 3],
  ['shield', 2],
  ['x2', 2],
  ['drone', 1.5],
];

/**
 * The live track in world space (z = metres from the run start). Uses fixed pools so
 * the game loop never allocates.
 */
export class Track {
  readonly obstacles: WorldObstacle[] = [];
  readonly ground: WorldGround[] = [];
  readonly walls: WorldWall[] = [];
  readonly parcels: Collectible[] = [];
  readonly pickups: Pickup[] = [];
  endZ = 0;
  chunksSpawned = 0;
  /** Whether pickups may spawn (off while a drone flight is active to avoid clutter). */
  pickupsEnabled = true;
  /** Master switch for power-up pickups (tests turn this off). */
  pickupsAllowed = true;
  private rng = new Rng(1);
  private gen = new ChunkGenerator(this.rng);
  private nextPickupZ = 0;

  constructor() {
    for (let i = 0; i < OBSTACLE_POOL; i++) {
      this.obstacles.push({ active: false, kind: 'aircon', lane: 0, box: makeAABB(), threat: Infinity, passed: false });
    }
    for (let i = 0; i < GROUND_POOL; i++) this.ground.push({ active: false, z0: 0, z1: 0, h0: 0, h1: 0 });
    for (let i = 0; i < WALL_POOL; i++) this.walls.push({ active: false, z0: 0, z1: 0, side: 0, h: 0 });
    for (let i = 0; i < PARCEL_POOL; i++) this.parcels.push({ active: false, x: 0, y: 0, z: 0, pulled: false });
    for (let i = 0; i < PICKUP_POOL; i++) {
      this.pickups.push({ active: false, x: 0, y: 0, z: 0, pulled: false, kind: 'magnet' });
    }
  }

  reset(seed: number): void {
    this.rng = new Rng(seed);
    this.gen = new ChunkGenerator(this.rng);
    for (const o of this.obstacles) o.active = false;
    for (const g of this.ground) g.active = false;
    for (const w of this.walls) w.active = false;
    for (const p of this.parcels) p.active = false;
    for (const p of this.pickups) p.active = false;
    this.endZ = 0;
    this.chunksSpawned = 0;
    this.pickupsEnabled = true;
    this.nextPickupZ = 120 + this.rng.range(0, 80);
    // A generous starting roof behind the player.
    this.addGround(-KEEP_BEHIND - 10, 0, 0, 0);
  }

  /** Spawns chunks ahead of `playerZ` and recycles everything far behind it. */
  update(playerZ: number, speed: number): void {
    const behind = playerZ - KEEP_BEHIND;
    for (const o of this.obstacles) if (o.active && o.box.z + o.box.hz < behind) o.active = false;
    for (const g of this.ground) if (g.active && g.z1 < behind) g.active = false;
    for (const w of this.walls) if (w.active && w.z1 < behind) w.active = false;
    for (const p of this.parcels) if (p.active && p.z < behind) p.active = false;
    for (const p of this.pickups) if (p.active && p.z < behind) p.active = false;

    let guard = 0;
    while (this.endZ < playerZ + VIEW_AHEAD && guard++ < 8) {
      // Use the distance the chunk will actually be reached at, so tiers line up.
      const chunk = this.gen.next(speed, tierAt(this.endZ));
      this.placeChunk(chunk, this.endZ, speed);
    }
  }

  private placeChunk(c: ChunkData, z: number, speed: number): void {
    for (let i = 0; i < c.groundCount; i++) {
      const g = c.ground[i] as GroundSeg;
      this.addGround(z + g.z0, z + g.z1, g.h0, g.h1);
    }
    for (let i = 0; i < c.wallCount; i++) {
      const s = c.walls[i] as WallSeg;
      const w = this.walls.find((x) => !x.active);
      if (!w) break;
      w.active = true;
      w.z0 = z + s.z0;
      w.z1 = z + s.z1;
      w.side = s.side;
      w.h = s.h;
    }
    for (let i = 0; i < c.rowCount; i++) {
      const r = c.rows[i] as Row;
      if (r.kind !== 'obstacles') continue;
      for (let l = 0; l < LANE_COUNT; l++) {
        const req = r.lanes[l];
        if (req === undefined || req === 'free') continue;
        const shape = OBSTACLE_SHAPES[req];
        const o = this.obstacles.find((x) => !x.active);
        if (!o) continue;
        o.active = true;
        const z0 = z + r.z + (r.depth - shape.depth) * 0.5;
        const roof = this.groundHeight(z0 + shape.depth * 0.5);
        const base = Number.isNaN(roof) ? 0 : roof;
        o.kind = shape.kind;
        o.lane = l;
        o.passed = false;
        o.threat = Infinity;
        setAABB(
          o.box,
          LANE_X[l] as number,
          base + (shape.y0 + shape.y1) * 0.5,
          z0 + shape.depth * 0.5,
          shape.hx,
          (shape.y1 - shape.y0) * 0.5,
          shape.depth * 0.5,
        );
      }
    }
    this.placeParcels(c, z, speed);
    this.endZ = z + c.length;
    this.chunksSpawned++;
  }

  // -------------------------------------------------------------------------
  // Parcels and pickups
  // -------------------------------------------------------------------------

  private placeParcels(c: ChunkData, z: number, speed: number): void {
    if (c.name === 'warmup') {
      this.parcelLine(c, z, 1, speed);
      return;
    }
    if (!this.rng.chance(0.8)) return;
    const lane = this.rng.int(0, 2);
    this.parcelLine(c, z, lane, speed);
  }

  /** A line of parcels in `lane` through the chunk, with arcs over jumps and gaps. */
  private parcelLine(c: ChunkData, z: number, lane: number, speed: number): void {
    const x = LANE_X[lane] as number;
    let s = 3;
    while (s < c.length - 2) {
      const r = rowAt(c, s, 1.2);
      if (r) {
        const req = r.lanes[lane];
        if (r.kind === 'gap' || (r.kind === 'obstacles' && req === 'jump')) {
          // Arc following the jump trajectory, centred on the row.
          const roof = this.groundHeight(z + r.z - 0.5);
          if (!Number.isNaN(roof)) this.parcelArc(x, z + r.z + r.depth * 0.5, roof, speed);
          s = r.z + r.depth + speed * JUMP_AIRTIME * 0.5 + PARCEL_SPACING;
          continue;
        }
        if (r.kind === 'wallrun') {
          const side = r.side;
          // Along the courier's body as they run sideways on the billboard.
          const wx = (LANE_X[side] as number) + (side === 0 ? -0.35 : 0.35);
          const roof = this.groundHeight(z + r.z - 0.5);
          for (let t = 2; t < r.depth - 1; t += PARCEL_SPACING) {
            const k = t / r.depth;
            this.addParcel(wx, (Number.isNaN(roof) ? 0 : roof) + 1.8 + Math.sin(k * Math.PI) * 0.3, z + r.z + t);
          }
          s = r.z + r.depth + PARCEL_SPACING;
          continue;
        }
        if (r.kind === 'obstacles' && req === 'block') {
          s = r.z + r.depth + 1.5;
          continue;
        }
        if (r.kind === 'obstacles' && (req === 'slide' || req === 'low')) {
          const roof = this.groundHeight(z + s);
          if (!Number.isNaN(roof)) this.addParcel(x, roof + PARCEL_LOW_HEIGHT, z + s);
          s += PARCEL_SPACING;
          continue;
        }
      }
      const roof = this.groundHeight(z + s);
      if (!Number.isNaN(roof) && !this.nearRoofEdge(z + s)) {
        if (z + s >= this.nextPickupZ && this.pickupsEnabled && this.pickupsAllowed && this.addPickup(x, roof + PARCEL_HEIGHT + 0.2, z + s)) {
          this.nextPickupZ = z + s + this.rng.range(260, 420);
        } else {
          this.addParcel(x, roof + PARCEL_HEIGHT, z + s);
        }
      }
      s += PARCEL_SPACING;
    }
  }

  /** True near a step down, where a ground parcel would float in mid-air. */
  private nearRoofEdge(z: number): boolean {
    const h = this.groundHeight(z);
    const a = this.groundHeight(z - 0.8);
    const b = this.groundHeight(z + 0.8);
    return Number.isNaN(a) || Number.isNaN(b) || Math.abs(a - h) > 0.3 || Math.abs(b - h) > 0.3;
  }

  private parcelArc(x: number, centreZ: number, roof: number, speed: number): void {
    const n = 5;
    const takeoff = centreZ - (speed * JUMP_AIRTIME) / 2;
    for (let i = 1; i <= n; i++) {
      const t = (JUMP_AIRTIME * i) / (n + 1);
      const y = roof + PARCEL_HEIGHT + JUMP_VELOCITY * t + 0.5 * GRAVITY * t * t;
      this.addParcel(x, y, takeoff + speed * t);
    }
  }

  /** Parcels strung along the sky for a drone flight. */
  spawnSkyParcels(fromZ: number, length: number, y: number, startLane: number): void {
    let lane = startLane;
    let z = fromZ;
    let run = 0;
    while (z < fromZ + length) {
      this.addParcel(LANE_X[lane] as number, y + 0.4, z);
      z += PARCEL_SPACING;
      if (++run > 6 && this.rng.chance(0.25)) {
        lane = lane === 1 ? this.rng.pick([0, 2]) : 1;
        run = 0;
      }
    }
  }

  private addParcel(x: number, y: number, z: number): boolean {
    for (const p of this.parcels) {
      if (!p.active) {
        p.active = true;
        p.pulled = false;
        p.x = x;
        p.y = y;
        p.z = z;
        return true;
      }
    }
    return false;
  }

  private addPickup(x: number, y: number, z: number): boolean {
    for (const p of this.pickups) {
      if (!p.active) {
        p.active = true;
        p.pulled = false;
        p.x = x;
        p.y = y;
        p.z = z;
        p.kind = this.pickKind();
        return true;
      }
    }
    return false;
  }

  private pickKind(): PowerKind {
    let total = 0;
    for (const [, w] of PICKUP_WEIGHTS) total += w;
    let r = this.rng.next() * total;
    for (const [k, w] of PICKUP_WEIGHTS) {
      r -= w;
      if (r <= 0) return k;
    }
    return 'magnet';
  }

  // -------------------------------------------------------------------------
  // Ground queries
  // -------------------------------------------------------------------------

  private addGround(z0: number, z1: number, h0: number, h1: number): void {
    // Merge with the previous segment when contiguous and level, to keep the pool small.
    for (const g of this.ground) {
      if (g.active && Math.abs(g.z1 - z0) < 1e-6 && g.h0 === g.h1 && g.h1 === h0 && h0 === h1) {
        g.z1 = z1;
        return;
      }
    }
    for (const g of this.ground) {
      if (!g.active) {
        g.active = true;
        g.z0 = z0;
        g.z1 = z1;
        g.h0 = h0;
        g.h1 = h1;
        return;
      }
    }
  }

  /**
   * Roof height at z, or NaN over a gap. Where two segments meet (a drop) the later,
   * lower one wins so the player steps off the edge.
   */
  groundHeight(z: number): number {
    let best = Number.NaN;
    for (const g of this.ground) {
      if (g.active && z >= g.z0 && z <= g.z1) {
        const len = g.z1 - g.z0;
        const h = len > 0 ? g.h0 + ((z - g.z0) / len) * (g.h1 - g.h0) : g.h0;
        if (Number.isNaN(best) || h < best) best = h;
      }
    }
    return best;
  }

  /** The billboard wall-run covering z, if any. */
  wallAt(z: number): WorldWall | null {
    for (const w of this.walls) if (w.active && z >= w.z0 && z < w.z1) return w;
    return null;
  }

  /** True if there is roof under every point in [z0, z1] and no obstacle in `lane`. */
  isSafeLanding(z0: number, z1: number, lane: number): boolean {
    for (let z = z0; z <= z1; z += 1) if (Number.isNaN(this.groundHeight(z))) return false;
    if (this.wallAt(z0) || this.wallAt(z1)) return false;
    for (const o of this.obstacles) {
      if (!o.active || o.lane !== lane) continue;
      if (o.box.z + o.box.hz > z0 && o.box.z - o.box.hz < z1) return false;
    }
    return true;
  }
}

function rowAt(c: ChunkData, s: number, pad: number): Row | null {
  for (let i = 0; i < c.rowCount; i++) {
    const r = c.rows[i] as Row;
    if (r.kind === 'drop') continue;
    if (s >= r.z - pad && s <= r.z + r.depth + pad) return r;
  }
  return null;
}
