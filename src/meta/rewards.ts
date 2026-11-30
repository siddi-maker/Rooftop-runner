import type { CourierLook } from '../render/courier';
import type { MissionOutcome } from './missions';

/**
 * Daily deliveries earn ★ stars (one per completed mission, plus one for finishing all
 * three). Stars unlock new cities to run in and outfits for the courier.
 */
export type RewardKind = 'city' | 'outfit';

export interface CityInfo {
  id: string;
  name: string;
  blurb: string;
}

export interface Outfit {
  id: string;
  name: string;
  blurb: string;
  /** Colour overrides applied on top of the selected courier. */
  colors: Partial<Omit<CourierLook, 'hat'>>;
}

export interface Reward {
  stars: number;
  kind: RewardKind;
  id: string;
}

export const DEFAULT_CITY = 'dusk';
export const DEFAULT_OUTFIT = 'classic';

export const CITIES: readonly CityInfo[] = [
  { id: 'dusk', name: 'Dusk District', blurb: 'Where every shift starts.' },
  { id: 'sunrise', name: 'Sunrise Heights', blurb: 'Pastel rooftops and early deliveries.' },
  { id: 'neon', name: 'Neon Night', blurb: 'The city never sleeps. Neither do parcels.' },
  { id: 'winter', name: 'Frostline', blurb: 'Snowy roofs and slippery deadlines.' },
  { id: 'noir', name: 'Noir Quarter', blurb: 'Rain, shadows and a red moon.' },
];

export const OUTFITS: readonly Outfit[] = [
  { id: 'classic', name: 'Classic', blurb: "Your courier's own colours.", colors: {} },
  {
    id: 'trackstar',
    name: 'Track Star',
    blurb: 'Red tracksuit, fresh white kicks.',
    colors: { jacket: 0xe8322b, pants: 0xe8322b, shoes: 0xffffff, bag: 0xffffff },
  },
  {
    id: 'nightshift',
    name: 'Night Shift',
    blurb: 'Hi-vis vest for the late runs.',
    colors: { jacket: 0xd7ff3a, pants: 0x1d2440, bag: 0xff7a2f, shoes: 0x1d2440 },
  },
  {
    id: 'snowgear',
    name: 'Snow Gear',
    blurb: 'Puffer jacket and a bright bobble hat.',
    colors: { jacket: 0xf2f6ff, pants: 0x3a5a8a, cap: 0xe8322b, bag: 0x3a5a8a, shoes: 0x6b4a2a },
  },
  {
    id: 'golden',
    name: 'Golden Courier',
    blurb: 'For legends of the daily delivery.',
    colors: { jacket: 0xffc83a, pants: 0x2b1b08, cap: 0xffc83a, bag: 0xffe08a, shoes: 0xffc83a },
  },
];

/** The reward track, in order of stars needed. */
export const REWARD_TRACK: readonly Reward[] = [
  { stars: 2, kind: 'outfit', id: 'trackstar' },
  { stars: 4, kind: 'city', id: 'sunrise' },
  { stars: 8, kind: 'outfit', id: 'nightshift' },
  { stars: 12, kind: 'city', id: 'neon' },
  { stars: 16, kind: 'outfit', id: 'snowgear' },
  { stars: 22, kind: 'city', id: 'winter' },
  { stars: 28, kind: 'city', id: 'noir' },
  { stars: 36, kind: 'outfit', id: 'golden' },
];

/** Stars earned from one run's mission outcome. */
export function starsFor(o: MissionOutcome): number {
  return o.completed.length + (o.bonus ? 1 : 0);
}

/** Stars needed for an item (0 = always available, undefined = unknown item). */
export function starsNeeded(kind: RewardKind, id: string): number | undefined {
  if (kind === 'city' && id === DEFAULT_CITY) return 0;
  if (kind === 'outfit' && id === DEFAULT_OUTFIT) return 0;
  return REWARD_TRACK.find((r) => r.kind === kind && r.id === id)?.stars;
}

export function isUnlocked(stars: number, kind: RewardKind, id: string): boolean {
  const need = starsNeeded(kind, id);
  return need !== undefined && stars >= need;
}

/** The next reward still to unlock, or null when the track is complete. */
export function nextReward(stars: number): Reward | null {
  return REWARD_TRACK.find((r) => r.stars > stars) ?? null;
}

/** Rewards unlocked by going from `before` to `after` stars. */
export function unlocksBetween(before: number, after: number): Reward[] {
  return REWARD_TRACK.filter((r) => r.stars > before && r.stars <= after);
}

export function rewardName(r: { kind: RewardKind; id: string }): string {
  if (r.kind === 'city') return CITIES.find((c) => c.id === r.id)?.name ?? r.id;
  return OUTFITS.find((o) => o.id === r.id)?.name ?? r.id;
}

export function outfitById(id: string): Outfit {
  return OUTFITS.find((o) => o.id === id) ?? (OUTFITS[0] as Outfit);
}

/** A courier's look with an outfit applied. */
export function dress(look: CourierLook, outfitId: string): CourierLook {
  return { ...look, ...outfitById(outfitId).colors };
}
