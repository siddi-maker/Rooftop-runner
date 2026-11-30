import { describe, expect, it } from 'vitest';
import { DEFAULT_SWIPE, SwipeDetector } from '../src/input/swipe';

describe('swipe detection', () => {
  it('commits on distance during the move', () => {
    const d = new SwipeDetector();
    d.start(100, 100, 0);
    expect(d.move(110, 100, 100)).toBeNull();
    expect(d.move(100 + DEFAULT_SWIPE.commitDistance, 100, 300)).toBe('right');
    // Only one action per touch.
    expect(d.move(0, 100, 320)).toBeNull();
    expect(d.end(0, 100, 330)).toBeNull();
  });

  it('accepts a short fast flick', () => {
    const d = new SwipeDetector();
    d.start(100, 100, 0);
    expect(d.move(100, 80, 20)).toBe('up');
  });

  it('rejects a short slow drag', () => {
    const d = new SwipeDetector();
    d.start(100, 100, 0);
    expect(d.move(100, 120, 200)).toBeNull();
    expect(d.end(100, 120, 220)).toBeNull();
  });

  it('recognises a short still touch as a tap', () => {
    const d = new SwipeDetector();
    d.start(100, 100, 0);
    expect(d.move(103, 102, 40)).toBeNull();
    expect(d.end(103, 102, 60)).toBe('tap');
  });

  it('a long press or a wobbly touch is not a tap', () => {
    const d = new SwipeDetector();
    d.start(100, 100, 0);
    expect(d.end(102, 101, DEFAULT_SWIPE.tapTime + 200)).toBeNull();
    d.start(100, 100, 0);
    // 14px in 200ms: too far for a tap, too slow for a swipe.
    expect(d.end(114, 100, 200)).toBeNull();
  });

  it('picks the dominant axis', () => {
    const d = new SwipeDetector();
    d.start(0, 0, 0);
    expect(d.move(-20, 50, 50)).toBe('down');
    d.start(0, 0, 0);
    expect(d.move(-50, 20, 50)).toBe('left');
  });

  it('is slightly more lenient on release', () => {
    const d = new SwipeDetector();
    d.start(0, 0, 0);
    // 20px in 60ms = 0.33px/ms: below move threshold, above release threshold.
    expect(d.move(20, 0, 60)).toBeNull();
    expect(d.end(20, 0, 60)).toBe('right');
  });

  it('ignores very slow gestures under the commit distance', () => {
    const d = new SwipeDetector();
    d.start(0, 0, 0);
    expect(d.end(30, 0, DEFAULT_SWIPE.maxDuration + 100)).toBeNull();
  });
});
