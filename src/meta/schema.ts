import { MAX_UPGRADE_LEVEL, type PowerKind, type UpgradeLevels } from '../game/powerups';
import { CHARACTERS, DEFAULT_CHARACTER } from './characters';
import { CITIES, DEFAULT_CITY, DEFAULT_OUTFIT, OUTFITS, isUnlocked } from './rewards';

/**
 * Save data schema. Bump SAVE_VERSION when the shape changes and add a migration step in
 * `migrate`. Old saves are upgraded one version at a time; everything is then sanitised
 * so a hand-edited or partially corrupt file can never crash the game.
 */
export const SAVE_VERSION = 3;
export const MAX_HIGH_SCORES = 10;

export interface HighScore {
  score: number;
  distance: number;
  parcels: number;
  /** Local date (YYYY-MM-DD) of the run. */
  date: string;
  character: string;
}

export interface Stats {
  runs: number;
  totalDistance: number;
  totalParcels: number;
  totalJumps: number;
  totalSlides: number;
  nearMisses: number;
  bestCombo: number;
  powerups: number;
  wallruns: number;
  playTime: number;
  bestScore: number;
  bestDistance: number;
  missionsCompleted: number;
  dailyBonuses: number;
}

export interface MissionState {
  /** Local date key the missions belong to. */
  date: string;
  progress: number[];
  done: boolean[];
  bonusClaimed: boolean;
}

export type Quality = 'low' | 'high';

export interface Settings {
  sound: boolean;
  music: boolean;
  haptics: boolean;
  quality: Quality;
  leftHanded: boolean;
  /** Install new versions automatically when not in a run. */
  autoUpdate: boolean;
}

export interface SaveData {
  version: number;
  /** Parcel wallet (currency). */
  parcels: number;
  upgrades: UpgradeLevels;
  characters: string[];
  selected: string;
  highScores: HighScore[];
  stats: Stats;
  missions: MissionState;
  /** ★ stars from daily deliveries; they unlock cities and outfits. */
  stars: number;
  /** Equipped outfit and city (must be unlocked). */
  outfit: string;
  city: string;
  settings: Settings;
}

export function defaultStats(): Stats {
  return {
    runs: 0,
    totalDistance: 0,
    totalParcels: 0,
    totalJumps: 0,
    totalSlides: 0,
    nearMisses: 0,
    bestCombo: 0,
    powerups: 0,
    wallruns: 0,
    playTime: 0,
    bestScore: 0,
    bestDistance: 0,
    missionsCompleted: 0,
    dailyBonuses: 0,
  };
}

export function defaultSettings(): Settings {
  return { sound: true, music: true, haptics: true, quality: 'high', leftHanded: false, autoUpdate: true };
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    parcels: 0,
    upgrades: { magnet: 0, shield: 0, drone: 0, x2: 0 },
    characters: [DEFAULT_CHARACTER],
    selected: DEFAULT_CHARACTER,
    highScores: [],
    stats: defaultStats(),
    missions: { date: '', progress: [0, 0, 0], done: [false, false, false], bonusClaimed: false },
    stars: 0,
    outfit: DEFAULT_OUTFIT,
    city: DEFAULT_CITY,
    settings: defaultSettings(),
  };
}

// ---------------------------------------------------------------------------
// Migrations
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

function isObj(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * v1 (the first prototype format): `{ version: 1, coins, best, sound, music }`.
 * v2 renames coins → parcels, turns `best` into a high-score table, moves audio flags
 * into `settings`, and adds upgrades, characters, stats and missions.
 */
function v1to2(d: Json): Json {
  const best = typeof d.best === 'number' && d.best > 0 ? d.best : 0;
  return {
    version: 2,
    parcels: d.coins,
    highScores: best ? [{ score: best, distance: 0, parcels: 0, date: '', character: DEFAULT_CHARACTER }] : [],
    stats: { bestScore: best },
    settings: { sound: d.sound, music: d.music },
  };
}

/**
 * v3 adds the daily-delivery reward track. Players keep credit for missions they had
 * already finished: one star per mission and one per daily bonus.
 */
function v2to3(d: Json): Json {
  const st = isObj(d.stats) ? d.stats : {};
  const done = num(st.missionsCompleted, 0) + num(st.dailyBonuses, 0);
  return { ...d, version: 3, stars: Math.floor(done), outfit: DEFAULT_OUTFIT, city: DEFAULT_CITY };
}

const MIGRATIONS: Record<number, (d: Json) => Json> = {
  1: v1to2,
  2: v2to3,
};

/**
 * Upgrades any stored value to the current schema. Returns defaults for anything that is
 * not a recognisable save. Saves from a *newer* version are read best-effort.
 */
export function migrate(raw: unknown): SaveData {
  if (!isObj(raw)) return defaultSave();
  let d: Json = { ...raw };
  let v = typeof d.version === 'number' && Number.isInteger(d.version) ? d.version : 1;
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) break;
    d = step(d);
    v++;
  }
  return sanitize(d);
}

// ---------------------------------------------------------------------------
// Sanitising
// ---------------------------------------------------------------------------

function num(v: unknown, def: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return def;
  return Math.min(max, Math.max(min, v));
}

function int(v: unknown, def: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  return Math.floor(num(v, def, min, max));
}

function bool(v: unknown, def: boolean): boolean {
  return typeof v === 'boolean' ? v : def;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function sanitize(d: Json): SaveData {
  const def = defaultSave();
  const up = isObj(d.upgrades) ? d.upgrades : {};
  const upgrades = { ...def.upgrades };
  for (const k of Object.keys(upgrades) as PowerKind[]) upgrades[k] = int(up[k], 0, 0, MAX_UPGRADE_LEVEL);

  const known = new Set(CHARACTERS.map((c) => c.id));
  const owned = Array.isArray(d.characters) ? d.characters.filter((c): c is string => typeof c === 'string' && known.has(c)) : [];
  const characters = [DEFAULT_CHARACTER, ...owned.filter((c) => c !== DEFAULT_CHARACTER)];
  const unique = [...new Set(characters)];
  const selected = typeof d.selected === 'string' && unique.includes(d.selected) ? d.selected : DEFAULT_CHARACTER;

  const hs = Array.isArray(d.highScores) ? d.highScores : [];
  const highScores: HighScore[] = hs
    .filter(isObj)
    .map((h) => ({
      score: int(h.score, 0),
      distance: int(h.distance, 0),
      parcels: int(h.parcels, 0),
      date: typeof h.date === 'string' && DATE_RE.test(h.date) ? h.date : '',
      character: typeof h.character === 'string' && known.has(h.character) ? h.character : DEFAULT_CHARACTER,
    }))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_HIGH_SCORES);

  const st = isObj(d.stats) ? d.stats : {};
  const stats = defaultStats();
  for (const k of Object.keys(stats) as (keyof Stats)[]) stats[k] = num(st[k], 0);
  stats.bestScore = Math.max(stats.bestScore, highScores[0]?.score ?? 0);

  const ms = isObj(d.missions) ? d.missions : {};
  const progress = Array.isArray(ms.progress) ? ms.progress : [];
  const done = Array.isArray(ms.done) ? ms.done : [];
  const missions: MissionState = {
    date: typeof ms.date === 'string' && DATE_RE.test(ms.date) ? ms.date : '',
    progress: [0, 1, 2].map((i) => num(progress[i], 0)),
    done: [0, 1, 2].map((i) => bool(done[i], false)),
    bonusClaimed: bool(ms.bonusClaimed, false),
  };

  const se = isObj(d.settings) ? d.settings : {};
  const settings: Settings = {
    sound: bool(se.sound, def.settings.sound),
    music: bool(se.music, def.settings.music),
    haptics: bool(se.haptics, def.settings.haptics),
    quality: se.quality === 'low' || se.quality === 'high' ? se.quality : def.settings.quality,
    leftHanded: bool(se.leftHanded, def.settings.leftHanded),
    autoUpdate: bool(se.autoUpdate, def.settings.autoUpdate),
  };

  const stars = int(d.stars, 0);
  const outfitOk = typeof d.outfit === 'string' && OUTFITS.some((o) => o.id === d.outfit) && isUnlocked(stars, 'outfit', d.outfit);
  const cityOk = typeof d.city === 'string' && CITIES.some((c) => c.id === d.city) && isUnlocked(stars, 'city', d.city);

  return {
    version: SAVE_VERSION,
    parcels: int(d.parcels, 0),
    upgrades,
    characters: unique,
    selected,
    highScores,
    stats,
    missions,
    stars,
    outfit: outfitOk ? (d.outfit as string) : DEFAULT_OUTFIT,
    city: cityOk ? (d.city as string) : DEFAULT_CITY,
    settings,
  };
}

/** Wraps save data for export so imports can be recognised. */
export interface ExportFile {
  app: 'rooftop-runner';
  exportedAt: string;
  save: SaveData;
}

export function toExport(save: SaveData, now = new Date()): ExportFile {
  return { app: 'rooftop-runner', exportedAt: now.toISOString(), save };
}

/** Parses an exported file (or a bare save object). Throws on anything unrecognisable. */
export function fromExport(text: string): SaveData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (isObj(parsed) && parsed.app === 'rooftop-runner' && isObj(parsed.save)) return migrate(parsed.save);
  if (isObj(parsed) && typeof parsed.version === 'number' && ('parcels' in parsed || 'coins' in parsed)) return migrate(parsed);
  throw new Error('That file is not a Rooftop Runner save.');
}

/** Ensures values that are not part of the schema never leak in. */
export function cloneSave(s: SaveData): SaveData {
  return sanitize(JSON.parse(JSON.stringify(s)) as Json);
}
