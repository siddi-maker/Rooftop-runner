import { type AABB, makeAABB, setAABB } from './collision';
import { type ChunkData, ChunkGenerator, type GroundSeg, type Row } from './chunks';
import { LANE_COUNT, LANE_X } from './constants';
import { tierAt } from './difficulty';
import { OBSTACLE_SHAPES, type ObstacleKind } from './obstacles';
import { Rng } from './rng';

export interface WorldObstacle {
  active: boolean;
  kind: ObstacleKind;
  lane: number;
  box: AABB;
  /** Set once a near-miss has been awarded for this obstacle. */
  passed: boolean;
}

export interface WorldGround {
  active: boolean;
  z0: number;
  z1: number;
  h0: number;
  h1: number;
}

const OBSTACLE_POOL = 192;
const GROUND_POOL = 64;
/** How far ahead of the player the track is generated. */
export const VIEW_AHEAD = 170;
/** How far behind the player things are kept before being recycled. */
export const KEEP_BEHIND = 25;

/**
 * The live track in world space (z = metres from the run start). Uses fixed pools so
 * the game loop never allocates.
 */
export class Track {
  readonly obstacles: WorldObstacle[] = [];
  readonly ground: WorldGround[] = [];
  endZ = 0;
  chunksSpawned = 0;
  private rng = new Rng(1);
  private gen = new ChunkGenerator(this.rng);

  constructor() {
    for (let i = 0; i < OBSTACLE_POOL; i++) {
      this.obstacles.push({ active: false, kind: 'aircon', lane: 0, box: makeAABB(), passed: false });
    }
    for (let i = 0; i < GROUND_POOL; i++) this.ground.push({ active: false, z0: 0, z1: 0, h0: 0, h1: 0 });
  }

  reset(seed: number): void {
    this.rng = new Rng(seed);
    this.gen = new ChunkGenerator(this.rng);
    for (const o of this.obstacles) o.active = false;
    for (const g of this.ground) g.active = false;
    this.endZ = 0;
    this.chunksSpawned = 0;
    // A generous starting roof behind the player.
    this.addGround(-KEEP_BEHIND - 10, 0, 0, 0);
  }

  /** Spawns chunks ahead of `playerZ` and recycles everything far behind it. */
  update(playerZ: number, speed: number): void {
    const behind = playerZ - KEEP_BEHIND;
    for (const o of this.obstacles) if (o.active && o.box.z + o.box.hz < behind) o.active = false;
    for (const g of this.ground) if (g.active && g.z1 < behind) g.active = false;

    let guard = 0;
    while (this.endZ < playerZ + VIEW_AHEAD && guard++ < 8) {
      // Use the distance the chunk will actually be reached at, so tiers line up.
      const chunk = this.gen.next(speed, tierAt(this.endZ));
      this.placeChunk(chunk, this.endZ);
    }
  }

  private placeChunk(c: ChunkData, z: number): void {
    for (let i = 0; i < c.groundCount; i++) {
      const g = c.ground[i] as GroundSeg;
      this.addGround(z + g.z0, z + g.z1, g.h0, g.h1);
    }
    for (let i = 0; i < c.rowCount; i++) {
      const r = c.rows[i] as Row;
      if (r.gap) continue;
      for (let l = 0; l < LANE_COUNT; l++) {
        const req = r.lanes[l];
        if (req === undefined || req === 'free') continue;
        const shape = OBSTACLE_SHAPES[req];
        const o = this.allocObstacle();
        if (!o) continue;
        const z0 = z + r.z + (r.depth - shape.depth) * 0.5;
        const roof = this.groundHeight(z0 + shape.depth * 0.5);
        const base = Number.isNaN(roof) ? 0 : roof;
        o.kind = shape.kind;
        o.lane = l;
        o.passed = false;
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
    this.endZ = z + c.length;
    this.chunksSpawned++;
  }

  private addGround(z0: number, z1: number, h0: number, h1: number): void {
    // Merge with the previous segment when contiguous and level, to keep the pool small.
    for (const g of this.ground) {
      if (g.active && Math.abs(g.z1 - z0) < 1e-6 && g.h1 === h0 && g.h0 === g.h1 && h0 === h1) {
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

  private allocObstacle(): WorldObstacle | null {
    for (const o of this.obstacles) if (!o.active) return (o.active = true), o;
    return null;
  }

  /** Roof height at z, or NaN over a gap. */
  groundHeight(z: number): number {
    for (const g of this.ground) {
      if (g.active && z >= g.z0 && z <= g.z1) {
        const len = g.z1 - g.z0;
        return len > 0 ? g.h0 + ((z - g.z0) / len) * (g.h1 - g.h0) : g.h0;
      }
    }
    return Number.NaN;
  }
}
