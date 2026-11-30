import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../src/game/constants';
import { Game } from '../src/game/game';
import { type WallInfo, Player } from '../src/game/player';
import { BASE_DURATION, DRONE_HEIGHT, PowerState, durationFor } from '../src/game/powerups';
import { NEAR_MISS_POINTS, PARCEL_POINTS, distancePointsFor, nearMissBonus, totalScore } from '../src/game/scoring';
import { botThink } from './bot';

const levels = { magnet: 0, shield: 0, drone: 0, x2: 0 };

function run(game: Game, seconds: number, bot = true): void {
  for (let i = 0; i < seconds / SIM_DT && game.state === 'playing'; i++) {
    if (bot) botThink(game);
    game.step(SIM_DT);
  }
}

describe('power-up state', () => {
  it('upgrades lengthen durations', () => {
    expect(durationFor('magnet', 0)).toBe(BASE_DURATION.magnet);
    expect(durationFor('magnet', 5)).toBeCloseTo(BASE_DURATION.magnet * 2);
    expect(durationFor('x2', 99)).toBe(durationFor('x2', 5));
  });

  it('timers count down and 2x sets the multiplier', () => {
    const s = new PowerState();
    s.activate('x2', levels);
    expect(s.multiplier).toBe(2);
    s.tick(BASE_DURATION.x2 + 0.01);
    expect(s.multiplier).toBe(1);
    s.activate('shield', levels);
    s.tick(BASE_DURATION.shield - 1);
    expect(s.shield).toBe(true);
    s.tick(1.01);
    expect(s.shield).toBe(false);
  });
});

describe('scoring', () => {
  it('score = distance × multiplier + parcels + combo', () => {
    const d = distancePointsFor(100, 1) + distancePointsFor(50, 2);
    expect(d).toBe(200);
    expect(totalScore({ distancePoints: d, parcels: 7, comboBonus: 75 })).toBe(200 + 7 * PARCEL_POINTS + 75);
  });

  it('near-miss bonus grows with the combo, is multiplied and capped', () => {
    expect(nearMissBonus(1, 1)).toBe(NEAR_MISS_POINTS);
    expect(nearMissBonus(3, 2)).toBe(NEAR_MISS_POINTS * 3 * 2);
    expect(nearMissBonus(50, 1)).toBe(nearMissBonus(10, 1));
  });

  it('2x doubles distance points earned while active', () => {
    const a = new Game();
    a.track.pickupsAllowed = false;
    a.start(5);
    const b = new Game();
    b.track.pickupsAllowed = false;
    b.start(5);
    b.upgrades = { ...levels, x2: 5 };
    b.activate('x2');
    run(a, 3);
    run(b, 3);
    expect(b.distancePoints).toBeCloseTo(a.distancePoints * 2, 0);
  });
});

describe('power-ups in play', () => {
  it('shield absorbs one hit then breaks', () => {
    const g = new Game();
    g.track.pickupsAllowed = false;
    g.start(11);
    g.activate('shield');
    const events: string[] = [];
    g.on((e) => events.push(e.type));
    // No bot: run straight into whatever comes first.
    run(g, 30, false);
    expect(events).toContain('shield');
    expect(g.power.shield).toBe(false);
    // ...and the next hit is fatal.
    expect(g.state).toBe('dying');
  });

  it('shield rescues a fall into a gap', () => {
    const g = new Game();
    g.track.pickupsAllowed = false;
    g.start(1);
    g.activate('shield');
    let rescued = false;
    g.on((e) => {
      if (e.type === 'shield') rescued = true;
    });
    // Never jump; only dodge tanks/signs, so gaps are what kills us.
    for (let i = 0; i < 120 * 60 && g.state === 'playing' && !rescued; i++) {
      botThink(g, { jumpGaps: false });
      g.step(SIM_DT);
    }
    expect(rescued).toBe(true);
    expect(g.state).toBe('playing');
  });

  it('magnet pulls nearby parcels in', () => {
    const g = new Game();
    g.track.pickupsAllowed = false;
    g.start(3);
    const p = g.player;
    // Put a parcel in another lane just ahead.
    const c = g.track.parcels.find((x) => !x.active);
    if (!c) throw new Error('pool empty');
    Object.assign(c, { active: true, pulled: false, x: 2.4, y: 3, z: p.z + 6 });
    g.activate('magnet');
    const before = g.parcels;
    run(g, 0.6, false);
    expect(c.active).toBe(false);
    expect(g.parcels).toBeGreaterThan(before);
  });

  it('drone lifts above the rooftops, ignores obstacles and lands safely', () => {
    const g = new Game();
    g.track.pickupsAllowed = false;
    g.start(7);
    run(g, 2);
    g.activate('drone');
    let maxY = 0;
    for (let i = 0; i < 120 * 3; i++) {
      g.step(SIM_DT); // no bot: obstacles must not matter while flying
      maxY = Math.max(maxY, g.player.y);
    }
    expect(g.state).toBe('playing');
    expect(maxY).toBeGreaterThan(DRONE_HEIGHT - 1);
    // Let it run out and land, then keep playing with the bot.
    run(g, 10);
    expect(g.player.drone).toBe(false);
    expect(g.state).toBe('playing');
  });

  it('collects parcels while running', () => {
    const g = new Game();
    g.track.pickupsAllowed = false;
    g.start(21);
    run(g, 40);
    expect(g.state).toBe('playing');
    expect(g.parcels).toBeGreaterThan(20);
  });
});

describe('track content', () => {
  it('parcels never sit inside obstacles', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = new Game();
      g.start(seed);
      for (let z = 0; z < 4000; z += 50) {
        g.track.update(z, 20);
        for (const c of g.track.parcels) {
          if (!c.active) continue;
          for (const o of g.track.obstacles) {
            if (!o.active) continue;
            const b = o.box;
            const inside =
              Math.abs(c.x - b.x) < b.hx + 0.2 && Math.abs(c.y - b.y) < b.hy + 0.2 && Math.abs(c.z - b.z) < b.hz + 0.2;
            expect(inside, `seed ${seed} parcel at ${c.z.toFixed(1)} in ${o.kind}`).toBe(false);
          }
        }
      }
    }
  });

  it('spawns every kind of power-up', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed < 20; seed++) {
      const g = new Game();
      g.start(seed);
      for (let z = 0; z < 5000; z += 50) {
        g.track.update(z, 20);
        for (const k of g.track.pickups) if (k.active) kinds.add(k.kind);
      }
    }
    expect([...kinds].sort()).toEqual(['drone', 'magnet', 'shield', 'x2']);
  });
});

describe('wall-runs, ramps and drops', () => {
  const noWall = (): WallInfo | null => null;

  it('auto-runs along a billboard and lands in its lane', () => {
    const p = new Player();
    p.reset();
    const wall: WallInfo = { z1: 30, side: 0, h: 0 };
    const ground = {
      groundHeight: (z: number) => (z > 10 && z < 30 ? Number.NaN : 0),
      wallAt: (z: number) => (z >= 10 && z < 30 ? wall : null),
    };
    let ran = false;
    let landed = false;
    for (let i = 0; i < 120 * 4; i++) {
      p.step(SIM_DT, 12, ground);
      if (p.wallrun) {
        ran = true;
        expect(p.falling).toBe(false);
      }
      if (ran && !p.wallrun && p.events.includes('land')) landed = true;
    }
    expect(ran).toBe(true);
    expect(landed).toBe(true);
    expect(p.lane).toBe(0);
    expect(p.falling).toBe(false);
  });

  it('follows a ramp up and survives a drop down', () => {
    const p = new Player();
    p.reset();
    const ground = {
      groundHeight: (z: number) => {
        if (z < 10) return 0;
        if (z < 20) return ((z - 10) / 10) * 2.5;
        if (z < 40) return 2.5;
        return 0.5;
      },
      wallAt: noWall,
    };
    let maxY = 0;
    for (let i = 0; i < 120 * 5; i++) {
      p.step(SIM_DT, 12, ground);
      maxY = Math.max(maxY, p.y);
      expect(p.events).not.toContain('fall');
      expect(p.events).not.toContain('wall');
    }
    expect(maxY).toBeCloseTo(2.5, 1);
    expect(p.grounded).toBe(true);
    expect(p.y).toBeCloseTo(0.5);
  });

  it('a roof that rises without a ramp is a wall', () => {
    const p = new Player();
    p.reset();
    const ground = { groundHeight: (z: number) => (z < 5 ? 0 : 2), wallAt: noWall };
    let hit = false;
    for (let i = 0; i < 120; i++) {
      p.step(SIM_DT, 12, ground);
      if (p.events.includes('wall')) hit = true;
    }
    expect(hit).toBe(true);
  });
});

describe('near misses', () => {
  function tankAhead(): Game {
    const g = new Game();
    g.track.pickupsAllowed = false;
    g.start(1);
    for (const o of g.track.obstacles) o.active = false;
    const o = g.track.obstacles[0];
    if (!o) throw new Error();
    Object.assign(o, { active: true, kind: 'tank', lane: 1, passed: false, threat: Infinity });
    Object.assign(o.box, { x: 0, y: 2.2, z: 30, hx: 1, hy: 2.2, hz: 1.5 });
    return g;
  }

  it('an early swerve is not a near miss', () => {
    const g = tankAhead();
    let n = 0;
    g.on((e) => {
      if (e.type === 'nearMiss') n++;
    });
    while (g.player.z < 10) g.step(SIM_DT);
    g.input('left');
    for (let i = 0; i < 360; i++) g.step(SIM_DT);
    expect(g.state).toBe('playing');
    expect(n).toBe(0);
  });

  it('a last-moment lane change past a tank scores a near miss', () => {
    const g = new Game();
    g.track.pickupsAllowed = false;
    g.start(1);
    // Clear the track and place a single tank in the middle lane.
    for (const o of g.track.obstacles) o.active = false;
    const o = g.track.obstacles[0];
    if (!o) throw new Error();
    Object.assign(o, { active: true, kind: 'tank', lane: 1, passed: false, threat: Infinity });
    Object.assign(o.box, { x: 0, y: 2.2, z: 12, hx: 1, hy: 2.2, hz: 1.5 });
    let combo = 0;
    g.on((e) => {
      if (e.type === 'nearMiss') combo = e.combo;
    });
    // Swerve just as the tank arrives so we brush past it.
    while (g.player.z < 12 - 1.5 - 0.3 - 11 * 0.1) g.step(SIM_DT);
    g.input('left');
    for (let i = 0; i < 120; i++) g.step(SIM_DT);
    expect(g.state).toBe('playing');
    expect(combo).toBe(1);
    expect(g.comboBonus).toBe(NEAR_MISS_POINTS);
  });
});
