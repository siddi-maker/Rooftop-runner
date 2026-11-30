import { describe, expect, it } from 'vitest';
import { BPM_MAX, BPM_MIN, tempoForSpeed } from '../src/audio/music';
import { SPEED_MAX, SPEED_START } from '../src/game/constants';

describe('music tempo', () => {
  it('rises with speed between the min and max BPM', () => {
    expect(tempoForSpeed(SPEED_START)).toBe(BPM_MIN);
    expect(tempoForSpeed(SPEED_MAX)).toBe(BPM_MAX);
    expect(tempoForSpeed(0)).toBe(BPM_MIN);
    expect(tempoForSpeed(1000)).toBe(BPM_MAX);
    let prev = 0;
    for (let s = SPEED_START; s <= SPEED_MAX; s += 0.5) {
      expect(tempoForSpeed(s)).toBeGreaterThanOrEqual(prev);
      prev = tempoForSpeed(s);
    }
  });
});
