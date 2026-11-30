import { describe, expect, it } from 'vitest';
import { ABILITIES, AbilityState, CHARACTER_ABILITY, SECOND_WIND_TIME, SUPER_MAGNET_TIME, abilityFor } from '../src/game/abilities';
import { SIM_DT } from '../src/game/constants';
import { Game } from '../src/game/game';
import { CHARACTERS } from '../src/meta/characters';
import { botThink } from './bot';

function game(character: string, seed = 3): Game {
  const g = new Game();
  g.track.pickupsAllowed = false;
  g.character = character;
  g.start(seed);
  return g;
}

/** Plays with the autopilot until `until` is true (or the run ends). */
function playUntil(g: Game, until: () => boolean, maxSeconds = 600): void {
  for (let i = 0; i < maxSeconds / SIM_DT && g.state === 'playing' && !until(); i++) {
    botThink(g);
    g.step(SIM_DT);
  }
}

describe('courier abilities', () => {
  it('maps every courier to an ability (Dash has none)', () => {
    for (const c of CHARACTERS) expect(CHARACTER_ABILITY[c.id]).toBeDefined();
    expect(abilityFor('dash').id).toBe('none');
    expect(abilityFor('juno').id).toBe('secondWind');
    expect(abilityFor('pixel').id).toBe('superMagnet');
    expect(abilityFor('rook').id).toBe('spareShield');
    expect(abilityFor('nyx').id).toBe('spareLife');
    expect(abilityFor('unknown').id).toBe('none');
  });

  it('charges on the right stat and reports progress', () => {
    const a = new AbilityState();
    a.reset(ABILITIES.superMagnet);
    const st = { distance: 5000, parcels: 300, nearMisses: 50 };
    expect(a.update(st)).toBe(false);
    expect(a.progress(st)).toBeCloseTo(300 / 400);
    st.parcels = 400;
    expect(a.update(st)).toBe(true);
    expect(a.update(st)).toBe(false); // only reports once
    expect(a.ready).toBe(true);
  });

  it('Juno: after 1000m, a tap gives 30s of double distance, once per run', () => {
    const g = game('juno');
    let readyAt = -1;
    g.on((e) => {
      if (e.type === 'abilityReady') readyAt = g.distance;
    });
    expect(g.useAbility()).toBe(false); // not charged yet
    playUntil(g, () => g.ability.ready);
    expect(g.state).toBe('playing');
    expect(readyAt).toBeGreaterThanOrEqual(1000);
    expect(readyAt).toBeLessThan(1001);

    // Compare points earned over the boost against the same stretch without it.
    const before = g.distancePoints;
    const d0 = g.distance;
    expect(g.useAbility()).toBe(true);
    playUntil(g, () => g.ability.boost <= 0, SECOND_WIND_TIME + 1);
    const travelled = g.distance - d0;
    expect(g.distancePoints - before).toBeCloseTo(travelled * 2, -1);
    expect(g.useAbility()).toBe(false); // once per run
  });

  it('Pixel: after 400 parcels, a tap gives a 30s magnet', () => {
    const g = game('pixel');
    g.parcels = 399;
    g.step(SIM_DT);
    expect(g.ability.ready).toBe(false);
    g.parcels = 400;
    g.step(SIM_DT);
    expect(g.ability.ready).toBe(true);
    expect(g.useAbility()).toBe(true);
    expect(g.power.magnet).toBeCloseTo(SUPER_MAGNET_TIME, 1);
    expect(g.useAbility()).toBe(false);
  });

  it('Rook: after 20 near misses, a tap gives a shield that lasts until it is hit', () => {
    const g = game('rook');
    g.nearMisses = 20;
    g.step(SIM_DT);
    expect(g.useAbility()).toBe(true);
    expect(g.power.shield).toBe(true);
    // Doesn't run out on its own.
    for (let i = 0; i < 120 * 60; i++) g.power.tick(SIM_DT);
    expect(g.power.shield).toBe(true);
    // ...but absorbs the next crash.
    for (let i = 0; i < 120 * 60 && g.power.shield && g.state === 'playing'; i++) g.step(SIM_DT);
    expect(g.power.shield).toBe(false);
    expect(g.state).toBe('playing');
  });

  it('Nyx: survives the first crash of every run, but not the second', () => {
    const g = game('nyx', 11);
    let revived = 0;
    g.on((e) => {
      if (e.type === 'revive') revived++;
    });
    expect(g.ability.lives).toBe(1);
    // No input at all: run into things until dead.
    for (let i = 0; i < 120 * 120 && g.state === 'playing'; i++) g.step(SIM_DT);
    expect(revived).toBe(1);
    expect(g.ability.lives).toBe(0);
    expect(g.state).toBe('dying');
    // The spare life comes back next run.
    g.start(12);
    expect(g.ability.lives).toBe(1);
  });

  it('Dash has nothing to activate', () => {
    const g = game('dash');
    g.nearMisses = 100;
    g.parcels = 10_000;
    g.step(SIM_DT);
    expect(g.ability.ready).toBe(false);
    expect(g.useAbility()).toBe(false);
  });
});
