import type { RunResult } from '../game/game';
import type { PowerKind } from '../game/powerups';
import { characterById } from './characters';
import { type MissionDef, type MissionOutcome, applyRunToMissions, localDateKey, missionsForDate, rollMissions } from './missions';
import { type Reward, type RewardKind, dress, isUnlocked, starsFor, unlocksBetween } from './rewards';
import { type SaveData, type Settings, defaultSave } from './schema';
import { type PurchaseResult, buyCharacter, buyUpgrade, selectCharacter } from './shop';
import { applyRunToStats, insertHighScore } from './stats';
import { SaveStore } from './storage';

export interface RunSummary {
  result: RunResult;
  /** 0-based rank in the high-score table, or -1. */
  rank: number;
  newBest: boolean;
  missions: MissionOutcome;
  /** Parcels added to the wallet (run parcels + mission rewards). */
  earned: number;
  /** ★ stars earned from daily deliveries this run. */
  stars: number;
  /** Cities / outfits unlocked by those stars. */
  unlocked: Reward[];
}

/**
 * Owns the save data and applies all meta-progression rules. UI reads `data` and calls
 * the action methods; every change is persisted.
 */
export class Meta {
  data: SaveData = defaultSave();
  readonly store = new SaveStore();
  private listeners: (() => void)[] = [];

  async load(): Promise<void> {
    this.data = await this.store.load();
    if (rollMissions(this.data.missions, localDateKey())) this.persist();
    this.changed();
    void this.store.requestPersistence();
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }

  private persist(immediate = false): void {
    if (immediate) void this.store.saveNow(this.data);
    else this.store.save(this.data);
  }

  get missions(): MissionDef[] {
    // Missions roll over at local midnight even if the app stays open.
    const today = localDateKey();
    if (this.data.missions.date !== today) {
      rollMissions(this.data.missions, today);
      this.persist();
    }
    return missionsForDate(today);
  }

  /** The selected courier wearing the equipped outfit. */
  get look() {
    return dress(characterById(this.data.selected).look, this.data.outfit);
  }

  /** Records a finished run: wallet, stats, high scores and missions. */
  finishRun(result: RunResult): RunSummary {
    const d = this.data;
    const prevBest = d.highScores[0]?.score ?? 0;
    const today = localDateKey();
    applyRunToStats(d, result);
    const rank = insertHighScore(d.highScores, {
      score: result.score,
      distance: result.distance,
      parcels: result.parcels,
      date: today,
      character: d.selected,
    });
    const missions = applyRunToMissions(d.missions, result, today);
    d.stats.missionsCompleted += missions.completed.length;
    if (missions.bonus) d.stats.dailyBonuses++;
    const earned = result.parcels + missions.reward;
    d.parcels += earned;
    const stars = starsFor(missions);
    const unlocked = unlocksBetween(d.stars, d.stars + stars);
    d.stars += stars;
    this.persist(true);
    this.changed();
    return { result, rank, newBest: result.score > prevBest && result.score > 0, missions, earned, stars, unlocked };
  }

  /** Equips an unlocked city or outfit. Returns false if it's still locked. */
  equip(kind: RewardKind, id: string): boolean {
    if (!isUnlocked(this.data.stars, kind, id)) return false;
    if (kind === 'city') this.data.city = id;
    else this.data.outfit = id;
    this.persist();
    this.changed();
    return true;
  }

  buyUpgrade(kind: PowerKind): PurchaseResult {
    const r = buyUpgrade(this.data, kind);
    if (r === 'ok') {
      this.persist(true);
      this.changed();
    }
    return r;
  }

  buyCharacter(id: string): PurchaseResult {
    const r = buyCharacter(this.data, id);
    if (r === 'ok') {
      this.persist(true);
      this.changed();
    }
    return r;
  }

  selectCharacter(id: string): void {
    if (selectCharacter(this.data, id)) {
      this.persist();
      this.changed();
    }
  }

  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.data.settings[key] = value;
    this.persist();
    this.changed();
  }

  /** Replaces all data (import). */
  replace(data: SaveData): void {
    this.data = data;
    rollMissions(this.data.missions, localDateKey());
    this.persist(true);
    this.changed();
  }
}
