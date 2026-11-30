import { describe, expect, it } from 'vitest';
import type { RunResult } from '../src/game/game';
import { CHARACTERS, DEFAULT_CHARACTER } from '../src/meta/characters';
import { Meta } from '../src/meta/meta';
import {
  DAILY_BONUS,
  applyRunToMissions,
  localDateKey,
  missionsForDate,
  rollMissions,
} from '../src/meta/missions';
import { SAVE_VERSION, defaultSave, fromExport, migrate, toExport } from '../src/meta/schema';
import { buyCharacter, buyUpgrade, selectCharacter, upgradeCost } from '../src/meta/shop';
import { insertHighScore } from '../src/meta/stats';

function run(over: Partial<RunResult> = {}): RunResult {
  return {
    score: 1000,
    distance: 500,
    parcels: 50,
    jumps: 10,
    slides: 5,
    laneChanges: 20,
    nearMisses: 2,
    bestCombo: 2,
    powerups: 1,
    wallruns: 1,
    time: 60,
    ...over,
  };
}

describe('save migrations', () => {
  it('upgrades a v1 save to the current version', () => {
    const v1 = { version: 1, coins: 1234, best: 5678, sound: false, music: true };
    const s = migrate(v1);
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.parcels).toBe(1234);
    expect(s.highScores[0]?.score).toBe(5678);
    expect(s.stats.bestScore).toBe(5678);
    expect(s.settings.sound).toBe(false);
    expect(s.settings.music).toBe(true);
    expect(s.settings.haptics).toBe(true);
    expect(s.upgrades).toEqual({ magnet: 0, shield: 0, drone: 0, x2: 0 });
    expect(s.characters).toEqual([DEFAULT_CHARACTER]);
  });

  it('treats a save without a version as v1', () => {
    expect(migrate({ coins: 7 }).parcels).toBe(7);
  });

  it('returns defaults for garbage', () => {
    for (const g of [null, undefined, 42, 'hello', [], [1, 2]]) expect(migrate(g)).toEqual(defaultSave());
  });

  it('keeps a current save intact (round trip)', () => {
    const s = defaultSave();
    s.parcels = 999;
    s.upgrades.magnet = 3;
    s.characters.push('juno');
    s.selected = 'juno';
    s.highScores.push({ score: 50, distance: 10, parcels: 1, date: '2026-01-02', character: 'juno' });
    s.missions = { date: '2026-01-02', progress: [1, 2, 3], done: [true, false, false], bonusClaimed: false };
    s.settings.quality = 'low';
    expect(migrate(JSON.parse(JSON.stringify(s)))).toEqual({ ...s, stats: { ...s.stats, bestScore: 50 } });
  });

  it('sanitises corrupt fields', () => {
    const s = migrate({
      version: SAVE_VERSION,
      parcels: -50,
      upgrades: { magnet: 99, shield: -1, drone: 'x', x2: 2.7 },
      characters: ['juno', 'not-a-courier', 7],
      selected: 'not-a-courier',
      highScores: Array.from({ length: 15 }, (_, i) => ({ score: i * 10, distance: 1, parcels: 1, date: 'bad' })),
      settings: { quality: 'ultra', sound: 'yes' },
      stats: { runs: Number.NaN },
    });
    expect(s.parcels).toBe(0);
    expect(s.upgrades).toEqual({ magnet: 5, shield: 0, drone: 0, x2: 2 });
    expect(s.characters).toEqual([DEFAULT_CHARACTER, 'juno']);
    expect(s.selected).toBe(DEFAULT_CHARACTER);
    expect(s.highScores).toHaveLength(10);
    expect(s.highScores[0]?.score).toBe(140);
    expect(s.highScores.every((h) => h.score > 0 && h.date === '')).toBe(true);
    expect(s.settings.quality).toBe('high');
    expect(s.settings.sound).toBe(true);
    expect(s.stats.runs).toBe(0);
  });

  it('reads saves from a newer version best-effort', () => {
    const s = migrate({ version: SAVE_VERSION + 5, parcels: 77, futureField: { x: 1 } });
    expect(s.parcels).toBe(77);
    expect(s.version).toBe(SAVE_VERSION);
    expect('futureField' in s).toBe(false);
  });

  it('export and import round-trip; rejects foreign files', () => {
    const s = defaultSave();
    s.parcels = 4321;
    const text = JSON.stringify(toExport(s));
    expect(fromExport(text).parcels).toBe(4321);
    // A bare (older) save object is also accepted.
    expect(fromExport(JSON.stringify({ version: 1, coins: 5 })).parcels).toBe(5);
    expect(() => fromExport('not json')).toThrow(/JSON/);
    expect(() => fromExport('{"hello":"world"}')).toThrow(/not a Rooftop Runner save/);
  });
});

describe('daily missions', () => {
  it('uses the local calendar date', () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDateKey(new Date(2026, 0, 6, 0, 1))).toBe('2026-01-06');
    expect(localDateKey(new Date(2026, 11, 31, 12))).toBe('2026-12-31');
  });

  it('gives three distinct, deterministic missions per day', () => {
    const a = missionsForDate('2026-03-14');
    expect(a).toHaveLength(3);
    expect(new Set(a.map((m) => m.kind)).size).toBe(3);
    expect(missionsForDate('2026-03-14')).toEqual(a);
    // Rewards and targets rise across the three slots.
    expect(a[0]!.reward).toBeLessThan(a[2]!.reward);
  });

  it('rotates across dates', () => {
    const seen = new Set<string>();
    for (let d = 1; d <= 28; d++) seen.add(missionsForDate(`2026-02-${String(d).padStart(2, '0')}`).map((m) => m.text).join('|'));
    expect(seen.size).toBeGreaterThan(20);
  });

  it('accumulates progress, completes missions and pays a bonus for all three', () => {
    const day = '2026-03-14';
    const st = defaultSave().missions;
    const defs = missionsForDate(day);
    let earned = 0;
    let bonus = false;
    for (let i = 0; i < 200 && !st.bonusClaimed; i++) {
      const o = applyRunToMissions(
        st,
        run({ parcels: 120, slides: 12, jumps: 30, distance: 2000, nearMisses: 8, powerups: 4, wallruns: 3, score: 12000, laneChanges: 80 }),
        day,
      );
      earned += o.reward;
      bonus ||= o.bonus;
    }
    expect(st.done).toEqual([true, true, true]);
    expect(bonus).toBe(true);
    expect(earned).toBe(defs.reduce((a, m) => a + m.reward, 0) + DAILY_BONUS);
    // Further runs pay nothing more today.
    expect(applyRunToMissions(st, run(), day).reward).toBe(0);
  });

  it('single-run missions need it all in one run', () => {
    // Find a day whose first mission is single-run.
    for (let d = 1; d < 400; d++) {
      const day = `2027-${String(1 + (d % 12)).padStart(2, '0')}-${String(1 + (d % 28)).padStart(2, '0')}`;
      const defs = missionsForDate(day);
      const i = defs.findIndex((m) => m.single);
      if (i < 0) continue;
      const m = defs[i]!;
      const st = defaultSave().missions;
      const half = { distance: Math.ceil(m.target / 2), score: Math.ceil(m.target / 2) };
      applyRunToMissions(st, run(half), day);
      applyRunToMissions(st, run(half), day);
      expect(st.done[i]).toBe(false);
      applyRunToMissions(st, run({ distance: m.target, score: m.target }), day);
      expect(st.done[i]).toBe(true);
      return;
    }
    throw new Error('no single-run mission found');
  });

  it('resets when the day changes', () => {
    const st = defaultSave().missions;
    applyRunToMissions(st, run({ parcels: 10_000 }), '2026-03-14');
    expect(rollMissions(st, '2026-03-15')).toBe(true);
    expect(st.progress).toEqual([0, 0, 0]);
    expect(st.done).toEqual([false, false, false]);
    expect(rollMissions(st, '2026-03-15')).toBe(false);
  });
});

describe('shop', () => {
  it('buys upgrades up to the max level', () => {
    const s = defaultSave();
    s.parcels = 1_000_000;
    let spent = 0;
    for (let i = 0; i < 5; i++) {
      spent += upgradeCost(s.upgrades.magnet) as number;
      expect(buyUpgrade(s, 'magnet')).toBe('ok');
    }
    expect(s.upgrades.magnet).toBe(5);
    expect(buyUpgrade(s, 'magnet')).toBe('maxed');
    expect(s.parcels).toBe(1_000_000 - spent);
  });

  it('refuses purchases you cannot afford', () => {
    const s = defaultSave();
    s.parcels = 10;
    expect(buyUpgrade(s, 'x2')).toBe('poor');
    expect(buyCharacter(s, 'juno')).toBe('poor');
    expect(s.parcels).toBe(10);
  });

  it('unlocks and selects couriers', () => {
    const s = defaultSave();
    const nyx = CHARACTERS.find((c) => c.id === 'nyx')!;
    s.parcels = nyx.price;
    expect(buyCharacter(s, 'nyx')).toBe('ok');
    expect(s.parcels).toBe(0);
    expect(s.selected).toBe('nyx');
    expect(buyCharacter(s, 'nyx')).toBe('owned');
    expect(selectCharacter(s, DEFAULT_CHARACTER)).toBe(true);
    expect(selectCharacter(s, 'juno')).toBe(false);
    expect(buyCharacter(s, 'ghost')).toBe('unknown');
  });

  it('has 4–5 distinct couriers', () => {
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(4);
    expect(CHARACTERS.length).toBeLessThanOrEqual(5);
    expect(new Set(CHARACTERS.map((c) => c.look.jacket)).size).toBe(CHARACTERS.length);
    expect(new Set(CHARACTERS.map((c) => c.look.hat)).size).toBe(CHARACTERS.length);
  });
});

describe('high scores and runs', () => {
  it('keeps a sorted top 10', () => {
    const t: { score: number; distance: number; parcels: number; date: string; character: string }[] = [];
    const e = (score: number) => ({ score, distance: 0, parcels: 0, date: '', character: 'dash' });
    for (const s of [50, 10, 30, 70, 20, 90, 60, 40, 80, 100]) insertHighScore(t, e(s));
    expect(t.map((x) => x.score)).toEqual([100, 90, 80, 70, 60, 50, 40, 30, 20, 10]);
    expect(insertHighScore(t, e(5))).toBe(-1);
    expect(insertHighScore(t, e(85))).toBe(2);
    expect(t).toHaveLength(10);
    expect(t.at(-1)?.score).toBe(20);
  });

  it('finishing a run updates wallet, stats, scores and missions', async () => {
    const meta = new Meta();
    await meta.load();
    const before = meta.data.parcels;
    const s = meta.finishRun(run({ score: 5000, parcels: 80 }));
    expect(s.rank).toBe(0);
    expect(s.newBest).toBe(true);
    expect(meta.data.parcels).toBe(before + s.earned);
    expect(s.earned).toBeGreaterThanOrEqual(80);
    expect(meta.data.stats.runs).toBe(1);
    expect(meta.data.stats.bestScore).toBe(5000);
    const s2 = meta.finishRun(run({ score: 100 }));
    expect(s2.newBest).toBe(false);
    expect(s2.rank).toBe(1);
  });
});

describe('daily-delivery rewards', () => {
  it('stars unlock cities and outfits along the track', async () => {
    const { REWARD_TRACK, isUnlocked, nextReward, unlocksBetween, starsFor } = await import('../src/meta/rewards');
    // Defaults are always available; everything else is locked at 0 stars.
    expect(isUnlocked(0, 'city', 'dusk')).toBe(true);
    expect(isUnlocked(0, 'outfit', 'classic')).toBe(true);
    for (const r of REWARD_TRACK) {
      expect(isUnlocked(r.stars - 1, r.kind, r.id)).toBe(false);
      expect(isUnlocked(r.stars, r.kind, r.id)).toBe(true);
    }
    expect(isUnlocked(999, 'city', 'atlantis')).toBe(false);
    // Thresholds rise and the track mixes cities and outfits.
    for (let i = 1; i < REWARD_TRACK.length; i++) expect(REWARD_TRACK[i]!.stars).toBeGreaterThan(REWARD_TRACK[i - 1]!.stars);
    expect(new Set(REWARD_TRACK.map((r) => r.kind))).toEqual(new Set(['city', 'outfit']));
    expect(nextReward(0)).toEqual(REWARD_TRACK[0]);
    expect(nextReward(10_000)).toBeNull();
    expect(unlocksBetween(3, 9).map((r) => r.id)).toEqual(['sunrise', 'nightshift']);
    expect(starsFor({ completed: [0, 2], reward: 0, bonus: false })).toBe(2);
    expect(starsFor({ completed: [1], reward: 0, bonus: true })).toBe(2);
  });

  it('a full day of deliveries earns 4 stars and reports unlocks', async () => {
    const meta = new Meta();
    await meta.load();
    meta.data.stars = 0;
    let stars = 0;
    const unlocked: string[] = [];
    for (let i = 0; i < 50 && !meta.data.missions.bonusClaimed; i++) {
      const s = meta.finishRun(
        run({ parcels: 300, slides: 30, jumps: 60, distance: 5000, nearMisses: 20, powerups: 8, wallruns: 6, score: 20000, laneChanges: 150 }),
      );
      stars += s.stars;
      unlocked.push(...s.unlocked.map((r) => r.id));
    }
    expect(stars).toBe(4);
    expect(meta.data.stars).toBe(4);
    expect(unlocked).toEqual(['trackstar', 'sunrise']);
  });

  it('equips only unlocked items and dresses the courier', async () => {
    const meta = new Meta();
    await meta.load();
    meta.data.stars = 2;
    expect(meta.equip('city', 'neon')).toBe(false);
    expect(meta.equip('outfit', 'trackstar')).toBe(true);
    expect(meta.data.outfit).toBe('trackstar');
    expect(meta.look.jacket).toBe(0xe8322b);
    // The courier's own headwear and skin stay.
    const dash = CHARACTERS.find((c) => c.id === 'dash')!;
    expect(meta.look.hat).toBe(dash.look.hat);
    expect(meta.look.skin).toBe(dash.look.skin);
  });

  it('v2 saves migrate with stars for missions already completed', () => {
    const s = migrate({ version: 2, parcels: 10, stats: { missionsCompleted: 7, dailyBonuses: 2 } });
    expect(s.stars).toBe(9);
    expect(s.city).toBe('dusk');
    expect(s.outfit).toBe('classic');
  });

  it('falls back to defaults if an equipped item is locked or unknown', () => {
    const s = migrate({ version: SAVE_VERSION, stars: 3, city: 'neon', outfit: 'disco' });
    expect(s.city).toBe('dusk');
    expect(s.outfit).toBe('classic');
    const ok = migrate({ version: SAVE_VERSION, stars: 12, city: 'neon', outfit: 'nightshift' });
    expect(ok.city).toBe('neon');
    expect(ok.outfit).toBe('nightshift');
  });
});
