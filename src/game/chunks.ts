import { LANE_COUNT } from './constants';
import { type LaneReq, reqDepth } from './obstacles';
import type { Rng } from './rng';
import type { Tier } from './difficulty';

/**
 * A rooftop chunk is described as a sequence of "rows" (places where the player must do
 * something) plus the roof ground segments and wall-run billboards. Everything is in
 * chunk-local z (metres from the chunk start). The builder is reused so generating a
 * chunk does not allocate.
 *
 * Row kinds:
 * - obstacles: per-lane requirements (aircon / pipe / sign / tank)
 * - gap:       a gap in the roof, every lane must jump
 * - drop:      the roof steps down to a lower building (no action needed, brief fall)
 * - wallrun:   a long gap bridged by a billboard; the courier auto-runs along it and
 *              lands in the lane on the billboard side
 */
export type RowKind = 'obstacles' | 'gap' | 'drop' | 'wallrun';

export interface Row {
  kind: RowKind;
  z: number;
  depth: number;
  lanes: LaneReq[];
  /** Wall-run only: the outer lane on the billboard side (0 = left, 2 = right). */
  side: number;
}

export interface GroundSeg {
  z0: number;
  z1: number;
  /** Roof height at z0 and z1 (differ on ramps). */
  h0: number;
  h1: number;
}

export interface WallSeg {
  z0: number;
  z1: number;
  side: number;
  /** Roof height the wall-run starts from. */
  h: number;
}

export interface ChunkData {
  name: string;
  length: number;
  rows: Row[];
  rowCount: number;
  ground: GroundSeg[];
  groundCount: number;
  walls: WallSeg[];
  wallCount: number;
  /** Roof height at the end of the chunk. */
  endHeight: number;
}

const MAX_ROWS = 24;
const MAX_GROUND = 12;
const MAX_WALLS = 4;
/** Roofs never rise above this height. */
export const MAX_ROOF_HEIGHT = 5;

export class ChunkBuilder implements ChunkData {
  name = '';
  length = 0;
  rows: Row[] = [];
  rowCount = 0;
  ground: GroundSeg[] = [];
  groundCount = 0;
  walls: WallSeg[] = [];
  wallCount = 0;
  endHeight = 0;
  private cursor = 0;
  private segStart = 0;
  private height = 0;

  constructor() {
    for (let i = 0; i < MAX_ROWS; i++) {
      this.rows.push({ kind: 'obstacles', z: 0, depth: 0, lanes: ['free', 'free', 'free'], side: -1 });
    }
    for (let i = 0; i < MAX_GROUND; i++) this.ground.push({ z0: 0, z1: 0, h0: 0, h1: 0 });
    for (let i = 0; i < MAX_WALLS; i++) this.walls.push({ z0: 0, z1: 0, side: 0, h: 0 });
  }

  reset(name: string, startHeight: number): this {
    this.name = name;
    this.length = 0;
    this.rowCount = 0;
    this.groundCount = 0;
    this.wallCount = 0;
    this.cursor = 0;
    this.segStart = 0;
    this.height = startHeight;
    this.endHeight = startHeight;
    return this;
  }

  get z(): number {
    return this.cursor;
  }

  get roofHeight(): number {
    return this.height;
  }

  get full(): boolean {
    return this.rowCount >= MAX_ROWS - 1 || this.groundCount >= MAX_GROUND - 2;
  }

  space(d: number): this {
    this.cursor += d;
    return this;
  }

  private nextRow(kind: RowKind): Row | null {
    if (this.rowCount >= MAX_ROWS) return null;
    const r = this.rows[this.rowCount++] as Row;
    r.kind = kind;
    r.z = this.cursor;
    r.side = -1;
    return r;
  }

  row(l0: LaneReq, l1: LaneReq, l2: LaneReq): this {
    const r = this.nextRow('obstacles');
    if (!r) return this;
    r.lanes[0] = l0;
    r.lanes[1] = l1;
    r.lanes[2] = l2;
    r.depth = Math.max(reqDepth(l0), reqDepth(l1), reqDepth(l2));
    this.cursor += r.depth;
    return this;
  }

  /** A gap in the roof, optionally landing on a lower roof. */
  gap(length: number, dropBy = 0): this {
    const r = this.nextRow('gap');
    if (!r) return this;
    this.closeSegment();
    r.depth = length;
    r.lanes[0] = r.lanes[1] = r.lanes[2] = 'jump';
    this.cursor += length;
    this.height = Math.max(0, this.height - dropBy);
    this.segStart = this.cursor;
    return this;
  }

  /** A ramp up (positive dh) or down to a new roof height. No rows may sit on it. */
  ramp(length: number, dh: number): this {
    this.closeSegment();
    if (this.groundCount < MAX_GROUND) {
      const g = this.ground[this.groundCount++] as GroundSeg;
      g.z0 = this.cursor;
      g.z1 = this.cursor + length;
      g.h0 = this.height;
      g.h1 = this.height + dh;
    }
    this.cursor += length;
    this.height += dh;
    this.segStart = this.cursor;
    return this;
  }

  /** The roof steps straight down onto a lower building. */
  drop(dh: number): this {
    const r = this.nextRow('drop');
    if (!r) return this;
    this.closeSegment();
    r.depth = 0;
    r.lanes[0] = r.lanes[1] = r.lanes[2] = 'free';
    this.height = Math.max(0, this.height - dh);
    return this;
  }

  /** A billboard wall-run across a long gap on `side` (0 = left lane, 2 = right lane). */
  wallrun(length: number, side: number): this {
    const r = this.nextRow('wallrun');
    if (!r) return this;
    this.closeSegment();
    r.depth = length;
    r.side = side;
    r.lanes[0] = r.lanes[1] = r.lanes[2] = 'free';
    if (this.wallCount < MAX_WALLS) {
      const w = this.walls[this.wallCount++] as WallSeg;
      w.z0 = this.cursor;
      w.z1 = this.cursor + length;
      w.side = side;
      w.h = this.height;
    }
    this.cursor += length;
    this.segStart = this.cursor;
    return this;
  }

  finish(): this {
    this.closeSegment();
    this.length = this.cursor;
    this.endHeight = this.height;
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
/** Wall-runs last between these many seconds. */
export const WALLRUN_MIN_TIME = 0.9;
export const WALLRUN_MAX_TIME = 1.6;
/** Ramps are at most this steep (rise over run). */
export const MAX_RAMP_SLOPE = 0.25;
/** Highest step a roof may rise across a gap (must be well under the jump apex). */
export const MAX_STEP_UP = 0;
/** Largest drop between roofs. */
export const MAX_DROP = 3;

export const ALL_LANES = (1 << LANE_COUNT) - 1;

export function maxLaneDelta(seconds: number): number {
  if (seconds <= REACTION_TIME) return 0;
  return Math.min(LANE_COUNT - 1, Math.floor((seconds - REACTION_TIME) / LANE_CHANGE_BUDGET));
}

export function expandMask(mask: number, delta: number): number {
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
 * @param entryDistance metres between the previous row and the chunk start
 */
export function passThrough(c: ChunkData, speed: number, entryMask: number, entryDistance: number): number {
  let mask = entryMask & ALL_LANES;
  let prevEnd = -entryDistance;
  for (let i = 0; i < c.rowCount; i++) {
    const r = c.rows[i] as Row;
    const d = r.z - prevEnd;
    if (d < speed * MIN_ROW_TIME - 1e-6) return 0;
    if (r.kind === 'gap' && r.depth > speed * MAX_GAP_TIME + 1e-6) return 0;
    if (r.kind === 'wallrun') {
      if (r.depth < speed * WALLRUN_MIN_TIME - 1e-6 || r.depth > speed * WALLRUN_MAX_TIME + 1e-6) return 0;
      // Any lane can enter; the wall-run deposits the player in the side lane.
      mask = mask !== 0 ? 1 << r.side : 0;
    } else {
      mask = expandMask(mask, maxLaneDelta(d / speed)) & passableMask(r);
    }
    if (mask === 0) return 0;
    prevEnd = r.z + r.depth;
  }
  return mask;
}

/** Structural checks for ground: ramps not too steep, no step-ups, rows not on ramps. */
export function groundIsSound(c: ChunkData, startHeight: number): boolean {
  let h = startHeight;
  let prevEnd = 0;
  for (let i = 0; i < c.groundCount; i++) {
    const g = c.ground[i] as GroundSeg;
    if (g.z0 < prevEnd - 1e-6) return false;
    // Entering a segment: may be at the same height or lower (drop), never higher.
    if (g.h0 > h + 1e-6) return false;
    if (h - g.h0 > MAX_DROP + 1e-6) return false;
    const len = g.z1 - g.z0;
    if (len <= 0) return false;
    if (Math.abs(g.h1 - g.h0) / len > MAX_RAMP_SLOPE + 1e-6) return false;
    if (g.h1 > MAX_ROOF_HEIGHT + 1e-6 || g.h1 < -1e-6) return false;
    if (g.h0 !== g.h1) {
      for (let r = 0; r < c.rowCount; r++) {
        const row = c.rows[r] as Row;
        if (row.z + row.depth > g.z0 && row.z < g.z1) return false;
      }
    }
    h = g.h1;
    prevEnd = g.z1;
  }
  return true;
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

/** A template fills the builder; returns false if it does not apply right now. */
type Template = (b: ChunkBuilder, rng: Rng, ctx: GenContext) => boolean;

const OBSTACLE_REQS: readonly LaneReq[] = ['jump', 'low', 'slide', 'block'];
const scratchLanes: LaneReq[] = ['free', 'free', 'free'];

function randomRow(b: ChunkBuilder, rng: Rng, density: number): void {
  const l = scratchLanes;
  for (let i = 0; i < LANE_COUNT; i++) l[i] = rng.chance(density) ? rng.pick(OBSTACLE_REQS) : 'free';
  // Never block every lane.
  if (l[0] === 'block' && l[1] === 'block' && l[2] === 'block') l[rng.int(0, 2)] = 'free';
  b.row(l[0] as LaneReq, l[1] as LaneReq, l[2] as LaneReq);
}

function fullRow(b: ChunkBuilder, req: LaneReq): void {
  b.row(req, req, req);
}

function openRow(b: ChunkBuilder, open: number, other: LaneReq): void {
  b.row(open === 0 ? 'free' : other, open === 1 ? 'free' : other, open === 2 ? 'free' : other);
}

function gapLength(rng: Rng, ctx: GenContext): number {
  return Math.min(ctx.speed * MAX_GAP_TIME, Math.max(3, ctx.speed * rng.range(0.24, 0.4)));
}

export const TEMPLATES: Record<string, Template> = {
  warmup: (b, _rng, ctx) => {
    b.space(ctx.rowGap * 3);
    return true;
  },
  flat: (b, _rng, ctx) => {
    b.space(ctx.rowGap * 1.5);
    return true;
  },
  gap: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5).gap(gapLength(rng, ctx));
    return true;
  },
  gapDrop: (b, rng, ctx) => {
    if (b.roofHeight < 1.5) return false;
    b.space(ctx.rowGap * 0.5).gap(gapLength(rng, ctx), Math.min(b.roofHeight, rng.range(1.5, MAX_DROP)));
    return true;
  },
  aircons: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    openRow(b, rng.int(0, 2), 'jump');
    if (rng.chance(0.5)) b.space(ctx.rowGap).row('jump', 'jump', 'jump');
    return true;
  },
  signs: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    fullRow(b, rng.chance(0.5) ? 'slide' : 'low');
    if (ctx.tier.index >= 1 && rng.chance(0.5)) b.space(ctx.rowGap).row('slide', 'slide', 'slide');
    return true;
  },
  tanks: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    openRow(b, rng.int(0, 2), 'block');
    return true;
  },
  zigzag: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    let open = rng.int(0, 2);
    const n = 2 + Math.min(2, ctx.tier.index);
    for (let i = 0; i < n; i++) {
      if (i > 0) b.space(ctx.rowGap);
      openRow(b, open, 'block');
      open = open === 1 ? rng.pick([0, 2]) : 1;
    }
    return true;
  },
  mixed: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    const n = 2 + rng.int(0, Math.min(3, ctx.tier.index + 1));
    for (let i = 0; i < n; i++) {
      if (i > 0) b.space(ctx.rowGap);
      randomRow(b, rng, ctx.tier.density);
    }
    return true;
  },
  gapThenRow: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5).gap(gapLength(rng, ctx)).space(ctx.rowGap);
    randomRow(b, rng, ctx.tier.density);
    return true;
  },
  /** Tanks funnel you into one lane where you must also jump or slide. */
  funnel: (b, rng, ctx) => {
    b.space(ctx.rowGap * 0.5);
    const open = rng.int(0, 2);
    const act: LaneReq = rng.pick(['jump', 'slide', 'low']);
    b.row(open === 0 ? act : 'block', open === 1 ? act : 'block', open === 2 ? act : 'block');
    return true;
  },
  rampUp: (b, rng, ctx) => {
    if (b.roofHeight > MAX_ROOF_HEIGHT - 2) return false;
    const dh = rng.range(1.5, Math.min(2.5, MAX_ROOF_HEIGHT - b.roofHeight));
    const len = Math.max(dh / MAX_RAMP_SLOPE, ctx.speed * 0.5);
    b.space(ctx.rowGap * 0.5).ramp(len, dh).space(ctx.rowGap * 0.6);
    if (ctx.tier.index >= 1 && rng.chance(0.6)) randomRow(b, rng, ctx.tier.density);
    return true;
  },
  dropDown: (b, rng, ctx) => {
    if (b.roofHeight < 1) return false;
    b.space(ctx.rowGap * 0.5).drop(Math.min(b.roofHeight, rng.range(1.5, MAX_DROP)));
    if (rng.chance(0.5)) {
      b.space(ctx.rowGap);
      randomRow(b, rng, ctx.tier.density);
    }
    return true;
  },
  wallrun: (b, rng, ctx) => {
    const t = rng.range(WALLRUN_MIN_TIME + 0.05, Math.min(WALLRUN_MAX_TIME, 1.1 + ctx.tier.index * 0.1));
    b.space(ctx.rowGap * 0.5).wallrun(ctx.speed * t, rng.chance(0.5) ? 0 : 2);
    return true;
  },
};

export type TemplateName = keyof typeof TEMPLATES;

/** Template weights per tier index. Later tiers unlock harder combinations. */
const WEIGHTS: readonly (readonly [string, number])[][] = [
  [['flat', 3], ['gap', 2], ['aircons', 3], ['signs', 3], ['tanks', 3], ['mixed', 1], ['rampUp', 1], ['dropDown', 2]],
  [
    ['flat', 2], ['gap', 2], ['aircons', 2], ['signs', 2], ['tanks', 2], ['mixed', 3], ['zigzag', 1],
    ['gapThenRow', 1], ['rampUp', 2], ['dropDown', 2], ['gapDrop', 1], ['wallrun', 1],
  ],
  [
    ['flat', 1], ['gap', 2], ['aircons', 2], ['signs', 2], ['tanks', 1], ['mixed', 4], ['zigzag', 2],
    ['gapThenRow', 2], ['funnel', 2], ['rampUp', 2], ['dropDown', 2], ['gapDrop', 2], ['wallrun', 2],
  ],
  [
    ['flat', 1], ['gap', 2], ['aircons', 1], ['signs', 1], ['tanks', 1], ['mixed', 5], ['zigzag', 3],
    ['gapThenRow', 3], ['funnel', 3], ['rampUp', 2], ['dropDown', 2], ['gapDrop', 2], ['wallrun', 2],
  ],
  [
    ['gap', 2], ['aircons', 1], ['signs', 1], ['mixed', 6], ['zigzag', 3], ['gapThenRow', 3],
    ['funnel', 4], ['rampUp', 2], ['dropDown', 2], ['gapDrop', 2], ['wallrun', 2],
  ],
];

export function templatesForTier(tier: number): string[] {
  return (WEIGHTS[Math.min(tier, WEIGHTS.length - 1)] as (readonly [string, number])[]).map(([n]) => n);
}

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
  /** Lanes the player can be in after the last generated chunk. */
  exitMask = ALL_LANES;
  /** Metres since the last row at the end of the last generated chunk. */
  trail = 1000;
  /** Roof height at the end of the last generated chunk. */
  height = 0;
  private count = 0;

  constructor(private rng: Rng) {}

  next(speed: number, tier: Tier): ChunkData {
    const ctx: GenContext = scratchCtx;
    ctx.speed = speed;
    ctx.tier = tier;
    ctx.rowGap = speed * Math.max(MIN_ROW_TIME, tier.rowTime);
    const b = this.builder;
    // The first chunk of a run is always a flat warm-up.
    const forced = this.count === 0 ? 'warmup' : null;
    this.count++;
    for (let attempt = 0; attempt < 12; attempt++) {
      const name = forced ?? pickTemplate(this.rng, tier.index);
      b.reset(name, this.height);
      if (!(TEMPLATES[name] as Template)(b, this.rng, ctx)) continue;
      b.space(ctx.rowGap * 0.5).finish();
      if (!groundIsSound(b, this.height)) continue;
      const mask = passThrough(b, speed, this.exitMask, this.trail);
      if (mask !== 0) return this.accept(b, mask);
    }
    b.reset('flat', this.height);
    (TEMPLATES.flat as Template)(b, this.rng, ctx);
    b.finish();
    return this.accept(b, expandMask(this.exitMask, maxLaneDelta((this.trail + b.length) / speed)));
  }

  private accept(b: ChunkBuilder, mask: number): ChunkData {
    this.exitMask = mask;
    this.trail = trailingSpace(b, this.trail);
    this.height = b.endHeight;
    return b;
  }
}

const scratchCtx: GenContext = { speed: 0, tier: { index: 0, from: 0, rowTime: 1, density: 0 }, rowGap: 0 };
