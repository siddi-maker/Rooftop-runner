import type { RunResult } from '../game/game';
import { type HighScore, MAX_HIGH_SCORES, type SaveData } from './schema';

/** Inserts a score into a top-N table. Returns its 0-based rank, or -1 if it didn't place. */
export function insertHighScore(table: HighScore[], entry: HighScore, max = MAX_HIGH_SCORES): number {
  if (entry.score <= 0) return -1;
  let i = 0;
  while (i < table.length && (table[i] as HighScore).score >= entry.score) i++;
  if (i >= max) return -1;
  table.splice(i, 0, entry);
  if (table.length > max) table.length = max;
  return i;
}

/** Folds a run into lifetime stats (mutates `save`). */
export function applyRunToStats(save: SaveData, r: RunResult): void {
  const s = save.stats;
  s.runs++;
  s.totalDistance += r.distance;
  s.totalParcels += r.parcels;
  s.totalJumps += r.jumps;
  s.totalSlides += r.slides;
  s.nearMisses += r.nearMisses;
  s.bestCombo = Math.max(s.bestCombo, r.bestCombo);
  s.powerups += r.powerups;
  s.wallruns += r.wallruns;
  s.playTime += r.time;
  s.bestScore = Math.max(s.bestScore, r.score);
  s.bestDistance = Math.max(s.bestDistance, r.distance);
}
