import { describe, expect, it } from 'vitest';
import {
  ALL_LANES,
  ChunkBuilder,
  ChunkGenerator,
  groundIsSound,
  MAX_GAP_TIME,
  MIN_ROW_TIME,
  type Row,
  maxLaneDelta,
  passThrough,
  trailingSpace,
} from '../src/game/chunks';
import { JUMP_AIRTIME, SIM_DT } from '../src/game/constants';
import { TIERS, speedAt, tierAt } from '../src/game/difficulty';
import { Game } from '../src/game/game';
import { Rng } from '../src/game/rng';
import { botThink } from './bot';

describe('passability validator', () => {
  it('rejects a row that blocks every lane', () => {
    const b = new ChunkBuilder().reset('t', 0);
    b.space(20).row('block', 'block', 'block').finish();
    expect(passThrough(b, 12, ALL_LANES, 100)).toBe(0);
  });

  it('rejects rows too close together', () => {
    const b = new ChunkBuilder().reset('t', 0);
    b.space(20).row('jump', 'jump', 'jump').space(2).row('slide', 'slide', 'slide').finish();
    expect(passThrough(b, 12, ALL_LANES, 100)).toBe(0);
  });

  it('rejects gaps longer than a jump allows', () => {
    const b = new ChunkBuilder().reset('t', 0);
    b.space(20).gap(12 * MAX_GAP_TIME + 1).finish();
    expect(passThrough(b, 12, ALL_LANES, 100)).toBe(0);
  });

  it('requires time to reach the open lane', () => {
    const b = new ChunkBuilder().reset('t', 0);
    // Open lane is 2, player is in lane 0, and there is too little time to move two lanes.
    b.space(0.5).row('block', 'block', 'free').finish();
    expect(passThrough(b, 12, 0b001, 0.5)).toBe(0);
    expect(passThrough(b, 12, 0b001, 20)).toBe(0b100);
  });

  it('allows a tank zig-zag with enough spacing', () => {
    const b = new ChunkBuilder().reset('t', 0);
    b.space(10).row('free', 'block', 'block').space(14).row('block', 'free', 'block').finish();
    expect(passThrough(b, 12, ALL_LANES, 100)).toBe(0b010);
  });

  it('a wall-run deposits the player in the billboard lane', () => {
    const b = new ChunkBuilder().reset('t', 0);
    b.space(10).wallrun(12 * 1.2, 2).finish();
    expect(passThrough(b, 12, 0b001, 100)).toBe(0b100);
  });

  it('rejects wall-runs that are too short or too long', () => {
    const b = new ChunkBuilder().reset('t', 0);
    b.space(10).wallrun(12 * 0.3, 0).finish();
    expect(passThrough(b, 12, ALL_LANES, 100)).toBe(0);
    b.reset('t', 0).space(10).wallrun(12 * 3, 0).finish();
    expect(passThrough(b, 12, ALL_LANES, 100)).toBe(0);
  });

  it('ground checks reject step-ups, steep ramps and rows on ramps', () => {
    const b = new ChunkBuilder().reset('t', 0);
    b.space(5).ramp(10, 2).space(5).finish();
    expect(groundIsSound(b, 0)).toBe(true);
    b.reset('t', 2).space(5).finish();
    expect(groundIsSound(b, 0)).toBe(false); // a roof higher than where we are, with no ramp
    b.reset('t', 0).space(5).ramp(2, 2).space(5).finish();
    expect(groundIsSound(b, 0)).toBe(false);
    b.reset('t', 3).space(5).drop(2).space(5).finish();
    expect(groundIsSound(b, 3)).toBe(true);
    expect(b.endHeight).toBe(1);
  });

  it('lane delta grows with available time', () => {
    expect(maxLaneDelta(0.1)).toBe(0);
    expect(maxLaneDelta(0.5)).toBe(1);
    expect(maxLaneDelta(2)).toBe(2);
  });
});

describe('chunk generator', () => {
  it('keeps the gap length jumpable with margin', () => {
    expect(MAX_GAP_TIME).toBeLessThan(JUMP_AIRTIME * 0.7);
    expect(MIN_ROW_TIME).toBeGreaterThan(JUMP_AIRTIME);
  });

  it('produces an endless stream that is always passable (all tiers, many seeds)', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const gen = new ChunkGenerator(new Rng(seed));
      let mask = ALL_LANES;
      let trail = 1000;
      let height = 0;
      let z = 0;
      for (let i = 0; i < 150; i++) {
        const speed = speedAt(z);
        const c = gen.next(speed, tierAt(z));
        const out = passThrough(c, speed, mask, trail);
        expect(out, `seed ${seed} chunk ${i} (${c.name})`).not.toBe(0);
        // Every row keeps at least one lane open, every gap row is jumpable.
        for (let r = 0; r < c.rowCount; r++) {
          const row = c.rows[r] as Row;
          expect(row.lanes.some((l) => l !== 'block')).toBe(true);
          if (row.kind === 'gap') expect(row.depth).toBeLessThanOrEqual(speed * MAX_GAP_TIME + 1e-6);
        }
        expect(groundIsSound(c, height), `seed ${seed} chunk ${i} (${c.name}) ground`).toBe(true);
        height = c.endHeight;
        mask = out;
        trail = trailingSpace(c, trail);
        z += c.length;
      }
    }
  });

  it('uses every template across tiers', () => {
    const seen = new Set<string>();
    for (const tier of TIERS) {
      const gen = new ChunkGenerator(new Rng(tier.index + 99));
      for (let i = 0; i < 200; i++) seen.add(gen.next(speedAt(tier.from), tier).name);
    }
    for (const n of [
      'flat', 'gap', 'aircons', 'signs', 'tanks', 'zigzag', 'mixed', 'gapThenRow',
      'funnel', 'rampUp', 'dropDown', 'gapDrop', 'wallrun',
    ]) {
      expect(seen.has(n), n).toBe(true);
    }
  });
});

describe('autopilot survives the real simulation', () => {
  it('runs 5km on 24 seeds without dying', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const game = new Game();
      game.track.pickupsAllowed = false;
      game.start(seed);
      let steps = 0;
      while (game.state === 'playing' && game.distance < 5000 && steps < 120 * 60 * 8) {
        botThink(game);
        game.step(SIM_DT);
        steps++;
      }
      const o = game.hitObstacle;
      expect(
        game.state,
        `seed ${seed} died at ${game.distance.toFixed(1)}m lane ${game.player.lane} ${o ? `${o.kind}@${o.lane}` : 'fall'}`,
      ).toBe('playing');
    }
  });
});
