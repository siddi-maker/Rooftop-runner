import { describe, expect, it } from 'vitest';
import { makeAABB, intersects, separation, setAABB } from '../src/game/collision';
import { Player } from '../src/game/player';
import { OBSTACLE_SHAPES } from '../src/game/obstacles';
import { JUMP_AIRTIME, LANE_CHANGE_TIME, LANE_X, PLAYER_SLIDE_HEIGHT, SIM_DT, SLIDE_TIME } from '../src/game/constants';

const flat = { groundHeight: () => 0, wallAt: () => null };

describe('AABB', () => {
  it('detects overlap and separation', () => {
    const a = setAABB(makeAABB(), 0, 0, 0, 1, 1, 1);
    const b = setAABB(makeAABB(), 1.5, 0, 0, 1, 1, 1);
    expect(intersects(a, b)).toBe(true);
    setAABB(b, 2.5, 0, 0, 1, 1, 1);
    expect(intersects(a, b)).toBe(false);
    expect(separation(a, b)).toBeCloseTo(0.5);
  });

  it('touching edges do not count as a hit', () => {
    const a = setAABB(makeAABB(), 0, 0, 0, 1, 1, 1);
    const b = setAABB(makeAABB(), 2, 0, 0, 1, 1, 1);
    expect(intersects(a, b)).toBe(false);
  });

  it('a sliding player fits under a sign but a standing one does not', () => {
    const sign = OBSTACLE_SHAPES.slide;
    expect(PLAYER_SLIDE_HEIGHT).toBeLessThan(sign.y0);
    const signBox = setAABB(makeAABB(), 0, (sign.y0 + sign.y1) / 2, 0, sign.hx, (sign.y1 - sign.y0) / 2, sign.depth / 2);
    const p = new Player();
    p.reset();
    p.updateBox();
    expect(intersects(p.box, signBox)).toBe(true);
    p.input('down');
    p.updateBox();
    expect(intersects(p.box, signBox)).toBe(false);
  });

  it('adjacent lanes never collide', () => {
    const aircon = OBSTACLE_SHAPES.block;
    const p = new Player();
    p.reset();
    const box = setAABB(makeAABB(), LANE_X[0] as number, 2, 0, aircon.hx, 2, aircon.depth / 2);
    expect(intersects(p.box, box)).toBe(false);
  });
});

describe('player movement', () => {
  it('jump clears an aircon unit and lands after the full airtime', () => {
    const p = new Player();
    p.reset();
    p.input('up');
    let maxY = 0;
    let t = 0;
    let landed = false;
    while (t < 2) {
      p.step(SIM_DT, 10, flat);
      t += SIM_DT;
      maxY = Math.max(maxY, p.y);
      if (p.events.includes('land')) {
        landed = true;
        break;
      }
    }
    expect(landed).toBe(true);
    expect(t).toBeCloseTo(JUMP_AIRTIME, 1);
    expect(maxY).toBeGreaterThan(OBSTACLE_SHAPES.jump.y1 + 0.5);
  });

  it('slide lasts about 0.6s', () => {
    const p = new Player();
    p.reset();
    p.input('down');
    let t = 0;
    while (p.sliding && t < 2) {
      p.step(SIM_DT, 10, flat);
      t += SIM_DT;
    }
    expect(t).toBeCloseTo(SLIDE_TIME, 1);
  });

  it('lane change takes about 120ms and buffers the next swipe', () => {
    const p = new Player();
    p.reset();
    p.input('left');
    p.input('right'); // buffered while the first change animates
    let t = 0;
    while (p.laneT < 1) {
      p.step(SIM_DT, 10, flat);
      t += SIM_DT;
    }
    expect(t).toBeCloseTo(LANE_CHANGE_TIME, 1);
    expect(p.lane).toBe(0);
    p.step(SIM_DT, 10, flat);
    expect(p.lane).toBe(1);
  });

  it('jump pressed just before landing is buffered and fires on landing', () => {
    const p = new Player();
    p.reset();
    p.input('up');
    for (let i = 0; i < 70; i++) p.step(SIM_DT, 10, flat);
    expect(p.grounded).toBe(false);
    p.input('up');
    let jumped = false;
    for (let i = 0; i < 40; i++) {
      p.step(SIM_DT, 10, flat);
      if (p.events.includes('jump')) jumped = true;
    }
    expect(jumped).toBe(true);
  });

  it('falls into a gap when not jumping', () => {
    const p = new Player();
    p.reset();
    const gap = { groundHeight: (z: number) => (z > 5 && z < 10 ? Number.NaN : 0), wallAt: () => null };
    let fell = false;
    for (let i = 0; i < 240 && !fell; i++) {
      p.step(SIM_DT, 10, gap);
      if (p.events.includes('fall')) fell = true;
    }
    expect(fell).toBe(true);
  });

  it('cannot leave the outer lanes', () => {
    const p = new Player();
    p.reset();
    p.input('left');
    for (let i = 0; i < 30; i++) p.step(SIM_DT, 10, flat);
    p.input('left');
    for (let i = 0; i < 30; i++) p.step(SIM_DT, 10, flat);
    expect(p.lane).toBe(0);
  });
});
