import { LANE_COUNT } from './constants';
import { type LaneReq, reqDepth } from './obstacles';
import type { Rng } from './rng';
import type { Tier } from './difficulty';

/**
 * A rooftop chunk is described as a sequence of "rows" (lines across all three lanes
 * where something must be dodged) plus the roof ground segments. Everything is in
 * chunk-local z (metres from the chunk start). The builder is reused so generating a
 * chunk does not allocate.
 */
export interface Row {
  z: number;
  depth: number;
  /** A gap in the roof: every lane must be jumped. */
  gap: boolean;
  lanes: LaneReq[];
}

export interface GroundSeg {
  z0: number;
  z1: number;
  /** Roof height at z0 and z1 (differ on ramps). */
  h0: number;
  h1: number;
}

export interface ChunkData {
  name: string;
  length: number;
  rows: Row[];
  rowCount: number;
  ground: GroundSeg[];
  groundCount: number;
}

const MAX_ROWS = 24;
const MAX_GROUND = 12;

export class ChunkBuilder implements ChunkData {
  name = '';
  length = 0;
  rows: Row[] = [];
  rowCount = 0;
  ground: GroundSeg[] = [];
  groundCount = 0;
  private cursor = 0;
  private segStart = 0;
  private height = 0;

  constructor() {
    for (let i = 0; i < MAX_ROWS; i++) this.rows.push({ z: 0, depth: 0, gap: false, lanes: ['free', 'free', 'free'] });
    for (let i = 0; i < MAX_GROUND; i++) this.ground.push({ z0: 0, z1: 0, h0: 0, h1: 0 });
  }

  reset(name: string, startHeight: number): this {
    this.name = name;
    this.length = 0;
    this.rowCount = 0;
    this.groundCount = 0;
    this.cursor = 0;
    this.segStart = 0;
    this.height = startHeight;
    return this;
  }

  get z(): number {
    return this.cursor;
  }

  get roofHeight(): number {
    return this.height;
  }

  space(d: number): this {
    this.cursor += d;
    return this;
  }

  row(l0: LaneReq, l1: LaneReq, l2: LaneReq): this {
    if (this.rowCount >= MAX_ROWS) return this;
    const r = this.rows[this.rowCount++] as Row;
    r.z = this.cursor;
    r.gap = false;
    r.lanes[0] = l0;
    r.lanes[1] = l1;
    r.lanes[2] = l2;
    r.depth = Math.max(reqDepth(l0), reqDepth(l1), reqDepth(l2));
    this.cursor += r.depth;
    return this;
  }

  /** A gap in the roof. Closes the current roof segment and starts a new one after it. */
  gap(length: number): this {
    if (this.rowCount >= MAX_ROWS) return this;
    this.closeSegment();
    const r = this.rows[this.rowCount++] as Row;
    r.z = this.cursor;
    r.gap = true;
    r.depth = length;
    r.lanes[0] = r.lanes[1] = r.lanes[2] = 'jump';
    this.cursor += length;
    this.segStart = this.cursor;
    return this;
  }

  finish(): this {
    this.closeSegment();
    this.length = this.cursor;
    return this;
  }

  private closeSegment(): void {
    if (this.cursor - this.segStart > 0.01 && this.groundCount < MAX_GROUND) {
      const g = this.ground[this.groundCount++] as GroundSeg;
      g.z0 = this.segStart;
      g.z1 = this.cursor;
      g.h0 = this.height;
      g.h1 = this.height;
    }
    this.segStart = this.cursor;
  }
}

// ---------------------------------------------------------------------------
// Passability validation
// ---------------------------------------------------------------------------

/** Human reaction time assumed when judging whether a sequence is fair. */
export const REACTION_TIME = 0.3;
/** Time budget per lane change (animation is 0.12s; extra is slack for the swipe itself). */
export const LANE_CHANGE_BUDGET = 0.18;
/** Rows must be at least this many seconds apart so one action finishes before the next. */
export const MIN_ROW_TIME = 0.8;
/** The longest gap, in seconds of travel, that may be generated (a full jump lasts ~0.68s). */
export const MAX_GAP_TIME = 0.42;

export const ALL_LANES = (1 << LANE_COUNT) - 1;

export function maxLaneDelta(seconds: number): number {
  if (seconds <= REACTION_TIME) return 0;
  return Math.min(LANE_COUNT - 1, Math.floor((seconds - REACTION_TIME) / LANE_CHANGE_BUDGET));
}

function expandMask(mask: number, delta: number): number {
  let m = mask;
  for (let i = 0; i < delta; i++) m = (m | (m << 1) | (m >> 1)) & ALL_LANES;
  return m;
}

function passableMask(r: Row): number {
  let m = 0;
  for (let l = 0; l < LANE_COUNT; l++) if (r.lanes[l] !== 'block') m |= 1 << l;
  return m;
}

/**
 * Walks the rows of a chunk and returns the set (bitmask) of lanes the player could be in
 * after the last row, or 0 if the chunk cannot be passed fairly.
 * @param entryMask lanes the player may be in when entering
 * @param entryDistance metres between the previous obstacle and the chunk start
 */
export function passThrough(c: ChunkData, speed: number, entryMask: number, entryDistance: number): number {
  let mask = entryMask & ALL_LANES;
  let prevEnd = -entryDistance;
  for (let i = 0; i < c.rowCount; i++) {
    const r = c.rows[i] as Row;
    const d = r.z - prevEnd;
    if (d < speed * MIN_ROW_TIME - 1e-6) return 0;
    if (r.gap && r.depth > speed * MAX_GAP_TIME + 1e-6) return 0;
    mask = expandMask(mask, maxLaneDelta(d / speed)) & passableMask(r);
    if (mask === 0) return 0;
    prevEnd = r.z + r.depth;
  }
  return mask;
}

/** Distance from the last row (or chunk start) to the chunk end. */
export function trailingSpace(c: ChunkData, prevTrail: number): number {
  if (c.rowCount === 0) return prevTrail + c.length;
  const r = c.rows[c.rowCount - 1] as Row;
  return c.length - (r.z + r.depth);
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export interface GenContext {
  speed: number;
  tier: Tier;
  /** Metres between rows at the current speed and tier. */
  rowGap: number;
}

type Template = (b: ChunkBuilder, rng: Rng, ctx: GenContext) => void;

const OBSTACLE_REQS: readonly LaneReq[] = ['jump', 'low', 'slide', 'block'];

function randomRow(b: ChunkBuilder, rng: Rng, density: number): void {
  const l: LaneReq[] = scratchLanes;
  for (let i = 0; i < LANE_COUNT; i++) l[i] = rng.chance(density) ? rng.pick(OBSTACLE_REQS) : 'free';
  // Never block every lane.
  if (l[0] === 'block' && l[1] === 'block' && l[2] === 'block') l[rng.int(0, 2)] = 'free';
  b.row(l[0] as LaneReq, l[1] as LaneReq, l[2] as LaneReq);
}
const scratchLanes: LaneReq[] = ['free', 'free', 'free'];

function fullRow(b: ChunkBuilder, req: LaneReq): void {
  b.row(req, req, req);
}

export const TEMPLATES: Record<string, Template> = {
  warmup: (b, _rng, ctx) => {
    b.space(ctx.rowGap * 3);
  },
  flat: (b, _rng, ctx) => {
    b.space(ctx.rowGap * 1.5);
  },
  gap: (b, rng, ctx) => {
    const len = Math.min(ctx.speed * MAX_GAP_TIME, Math.max(3, ctx.speed * rng.range(0.25, 0.4)));
    b.space(ctx.rowGap * 0.5).gap(len);
  },
  aircons: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    const free = rng.int(0, 2);
    b.row(free === 0 ? 'free' : 'jump', free === 1 ? 'free' : 'jump', free === 2 ? 'free' : 'jump');
    if (rng.chance(0.5)) {
      b.space(ctx.rowGap);
      fullRow(b, 'jump');
    }
  },
  signs: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    fullRow(b, rng.chance(0.5) ? 'slide' : 'low');
    if (ctx.tier.index >= 1 && rng.chance(0.5)) {
      b.space(ctx.rowGap);
      fullRow(b, 'slide');
    }
  },
  tanks: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    const open = rng.int(0, 2);
    b.row(open === 0 ? 'free' : 'block', open === 1 ? 'free' : 'block', open === 2 ? 'free' : 'block');
  },
  zigzag: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    let open = rng.int(0, 2);
    const n = 2 + Math.min(2, ctx.tier.index);
    for (let i = 0; i < n; i++) {
      if (i > 0) b.space(ctx.rowGap);
      b.row(open === 0 ? 'free' : 'block', open === 1 ? 'free' : 'block', open === 2 ? 'free' : 'block');
      open = open === 1 ? rng.pick([0, 2]) : 1;
    }
  },
  mixed: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    const n = 2 + rng.int(0, Math.min(3, ctx.tier.index + 1));
    for (let i = 0; i < n; i++) {
      if (i > 0) b.space(ctx.rowGap);
      randomRow(b, rng, ctx.tier.density);
    }
  },
  gapThenRow: (b, rng, ctx) => {
    const len = Math.min(ctx.speed * MAX_GAP_TIME, Math.max(3, ctx.speed * rng.range(0.25, 0.38)));
    b.space(ctx.rowGap * 0.5).gap(len).space(ctx.rowGap);
    randomRow(b, rng, ctx.tier.density);
  },
};

export type TemplateName = keyof typeof TEMPLATES;

/** Template weights per tier index. */
const WEIGHTS: readonly (readonly [string, number])[][] = [
  [['flat', 3], ['gap', 2], ['aircons', 3], ['signs', 3], ['tanks', 3], ['mixed', 1]],
  [['flat', 2], ['gap', 2], ['aircons', 2], ['signs', 2], ['tanks', 2], ['mixed', 3], ['zigzag', 1], ['gapThenRow', 1]],
  [['flat', 1], ['gap', 2], ['aircons', 2], ['signs', 2], ['tanks', 1], ['mixed', 4], ['zigzag', 2], ['gapThenRow', 2]],
  [['flat', 1], ['gap', 2], ['aircons', 1], ['signs', 1], ['tanks', 1], ['mixed', 5], ['zigzag', 3], ['gapThenRow', 3]],
  [['gap', 2], ['aircons', 1], ['signs', 1], ['mixed', 6], ['zigzag', 3], ['gapThenRow', 3]],
];

function pickTemplate(rng: Rng, tier: number): string {
  const table = WEIGHTS[Math.min(tier, WEIGHTS.length - 1)] as (readonly [string, number])[];
  let total = 0;
  for (const [, w] of table) total += w;
  let r = rng.next() * total;
  for (const [name, w] of table) {
    r -= w;
    if (r <= 0) return name;
  }
  return (table[0] as readonly [string, number])[0];
}

/**
 * Produces an endless stream of chunks that are guaranteed passable. Each candidate is
 * validated against the lanes reachable at the end of the previous chunk; if a template
 * produces something unfair it is re-rolled, falling back to a flat roof.
 */
export class ChunkGenerator {
  readonly builder = new ChunkBuilder();
  private exitMask = ALL_LANES;
  private trail = 1000;
  private count = 0;

  constructor(private rng: Rng) {}

  reset(): void {
    this.exitMask = ALL_LANES;
    this.trail = 1000;
    this.count = 0;
  }

  next(speed: number, tier: Tier): ChunkData {
    const ctx: GenContext = scratchCtx;
    ctx.speed = speed;
    ctx.tier = tier;
    ctx.rowGap = speed * Math.max(MIN_ROW_TIME, tier.rowTime);
    const b = this.builder;
    // The first chunk of a run is always a flat warm-up.
    const forced = this.count === 0 ? 'warmup' : null;
    this.count++;
    for (let attempt = 0; attempt < 10; attempt++) {
      const name = forced ?? pickTemplate(this.rng, tier.index);
      b.reset(name, 0);
      (TEMPLATES[name] as Template)(b, this.rng, ctx);
      b.space(ctx.rowGap * 0.5).finish();
      const mask = passThrough(b, speed, this.exitMask, this.trail);
      if (mask !== 0) {
        this.exitMask = mask;
        this.trail = trailingSpace(b, this.trail);
        return b;
      }
    }
    b.reset('flat', 0);
    TEMPLATES.flat?.(b, this.rng, ctx);
    b.finish();
    this.exitMask = ALL_LANES;
    this.trail = trailingSpace(b, this.trail);
    return b;
  }
}

const scratchCtx: GenContext = { speed: 0, tier: { index: 0, from: 0, rowTime: 1, density: 0 }, rowGap: 0 };
