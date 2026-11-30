import { MAX_UPGRADE_LEVEL, type PowerKind } from '../game/powerups';
import { characterById } from './characters';
import type { SaveData } from './schema';

/** Price of the next level of an upgrade, or null when maxed. */
export function upgradeCost(level: number): number | null {
  const costs = [250, 600, 1200, 2500, 5000];
  return level >= MAX_UPGRADE_LEVEL ? null : (costs[level] ?? null);
}

export type PurchaseResult = 'ok' | 'maxed' | 'poor' | 'owned' | 'unknown';

export function buyUpgrade(save: SaveData, kind: PowerKind): PurchaseResult {
  const cost = upgradeCost(save.upgrades[kind]);
  if (cost === null) return 'maxed';
  if (save.parcels < cost) return 'poor';
  save.parcels -= cost;
  save.upgrades[kind]++;
  return 'ok';
}

export function buyCharacter(save: SaveData, id: string): PurchaseResult {
  const c = characterById(id);
  if (c.id !== id) return 'unknown';
  if (save.characters.includes(id)) return 'owned';
  if (save.parcels < c.price) return 'poor';
  save.parcels -= c.price;
  save.characters.push(id);
  save.selected = id;
  return 'ok';
}

export function selectCharacter(save: SaveData, id: string): boolean {
  if (!save.characters.includes(id)) return false;
  save.selected = id;
  return true;
}
