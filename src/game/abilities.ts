/**
 * Courier abilities. Each courier (except Dash) has one:
 * - triggered abilities charge up during a run when a goal is met, then fire once per run
 *   when the player taps the screen;
 * - passive abilities (Nyx's spare life) work automatically.
 * Pure data + rules, no Three.js.
 */
export type AbilityId = 'none' | 'secondWind' | 'superMagnet' | 'spareShield' | 'spareLife';

/** What the run is measured on to charge an ability. */
export type ChargeStat = 'distance' | 'parcels' | 'nearMisses';

export interface AbilityDef {
  id: AbilityId;
  name: string;
  /** One-line description for the UI. */
  text: string;
  /** Triggered abilities charge on a stat; passive ones have none. */
  charge: { stat: ChargeStat; target: number } | null;
}

/** Juno: seconds of double distance points. */
export const SECOND_WIND_TIME = 30;
/** Pixel: seconds of magnet. */
export const SUPER_MAGNET_TIME = 30;
/** Nyx: invulnerability after a revive. */
export const REVIVE_GRACE = 2;

export const ABILITIES: Record<AbilityId, AbilityDef> = {
  none: { id: 'none', name: 'All-rounder', text: 'No special ability – pure skill.', charge: null },
  secondWind: {
    id: 'secondWind',
    name: 'Second Wind',
    text: `After 1,000m: tap for ${SECOND_WIND_TIME}s of double distance.`,
    charge: { stat: 'distance', target: 1000 },
  },
  superMagnet: {
    id: 'superMagnet',
    name: 'Super Magnet',
    text: `After 400 parcels: tap for a ${SUPER_MAGNET_TIME}s magnet.`,
    charge: { stat: 'parcels', target: 400 },
  },
  spareShield: {
    id: 'spareShield',
    name: 'Spare Shield',
    text: 'After 20 near misses: tap for a shield that lasts until it takes a hit.',
    charge: { stat: 'nearMisses', target: 20 },
  },
  spareLife: {
    id: 'spareLife',
    name: 'Spare Life',
    text: 'Starts every run with a spare life – shrug off your first crash.',
    charge: null,
  },
};

/** Which courier has which ability. */
export const CHARACTER_ABILITY: Record<string, AbilityId> = {
  dash: 'none',
  juno: 'secondWind',
  pixel: 'superMagnet',
  rook: 'spareShield',
  nyx: 'spareLife',
};

export function abilityFor(characterId: string): AbilityDef {
  return ABILITIES[CHARACTER_ABILITY[characterId] ?? 'none'];
}

/** Per-run ability state. */
export class AbilityState {
  def: AbilityDef = ABILITIES.none;
  /** Charged and waiting for a tap. */
  ready = false;
  /** Already used this run. */
  used = false;
  /** Spare lives left (Nyx). */
  lives = 0;
  /** Seconds of Second Wind left. */
  boost = 0;

  reset(def: AbilityDef): void {
    this.def = def;
    this.ready = false;
    this.used = false;
    this.lives = def.id === 'spareLife' ? 1 : 0;
    this.boost = 0;
  }

  /** 0..1 charge progress for the HUD (1 when ready or used). */
  progress(stats: Record<ChargeStat, number>): number {
    const c = this.def.charge;
    if (!c) return 0;
    if (this.ready || this.used) return 1;
    return Math.min(1, stats[c.stat] / c.target);
  }

  /** Returns true the moment the ability becomes ready. */
  update(stats: Record<ChargeStat, number>): boolean {
    const c = this.def.charge;
    if (!c || this.ready || this.used) return false;
    if (stats[c.stat] >= c.target) {
      this.ready = true;
      return true;
    }
    return false;
  }
}
