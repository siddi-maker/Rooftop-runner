import { describe, expect, it } from 'vitest';
import { PARCEL_POINTS, totalScore } from '../src/game/scoring';
import { SPEED_MAX, SPEED_START, SIM_DT } from '../src/game/constants';
import { speedAt } from '../src/game/difficulty';
import { FixedLoop } from '../src/game/loop';

describe('score', () => {
  it('adds distance points, parcels and combo bonus', () => {
    expect(totalScore({ distance: 100, distancePoints: 100.7, parcels: 3, comboBonus: 50 })).toBe(100 + 3 * PARCEL_POINTS + 50);
  });
});

describe('speed ramp', () => {
  it('starts moderate, rises monotonically and caps', () => {
    expect(speedAt(0)).toBe(SPEED_START);
    let prev = 0;
    for (let d = 0; d < 10000; d += 50) {
      const s = speedAt(d);
      expect(s).toBeGreaterThanOrEqual(prev);
      expect(s).toBeLessThanOrEqual(SPEED_MAX);
      prev = s;
    }
    expect(speedAt(1e6)).toBe(SPEED_MAX);
  });
});

describe('fixed timestep loop', () => {
  it('steps at a fixed rate independent of frame time', () => {
    let steps = 0;
    const loop = new FixedLoop(() => steps++, () => {});
    for (let i = 0; i < 60; i++) loop.advance(1 / 60);
    expect(steps).toBeGreaterThanOrEqual(119);
    expect(steps).toBeLessThanOrEqual(120);
    void SIM_DT;
  });

  it('clamps huge frame gaps', () => {
    let steps = 0;
    const loop = new FixedLoop(() => steps++, () => {});
    loop.advance(10);
    expect(steps).toBeLessThanOrEqual(31);
  });
});
