import type { RunResult } from '../game/game';
import { Rng } from '../game/rng';
import type { MissionState } from './schema';

export type MissionKind =
  | 'parcels'
  | 'slides'
  | 'jumps'
  | 'distance'
  | 'nearMisses'
  | 'powerups'
  | 'wallruns'
  | 'score'
  | 'runs'
  | 'laneChanges';

export interface MissionDef {
  kind: MissionKind;
  target: number;
  /** Must be achieved within a single run (otherwise accumulates over the day). */
  single: boolean;
  reward: number;
  text: string;
}

interface Template {
  kind: MissionKind;
  targets: readonly number[];
  single?: boolean;
  text: (n: number) => string;
}

const TEMPLATES: readonly Template[] = [
  { kind: 'parcels', targets: [150, 300, 500], text: (n) => `Collect ${n} parcels` },
  { kind: 'slides', targets: [15, 20, 30], text: (n) => `Slide ${n} times` },
  { kind: 'jumps', targets: [25, 40, 60], text: (n) => `Jump ${n} times` },
  { kind: 'distance', targets: [2000, 3000, 5000], text: (n) => `Run ${n / 1000}km in total` },
  { kind: 'distance', targets: [600, 1000, 1500], single: true, text: (n) => `Run ${n}m in one run` },
  { kind: 'nearMisses', targets: [5, 10, 20], text: (n) => `Pull off ${n} near misses` },
  { kind: 'powerups', targets: [3, 5, 8], text: (n) => `Grab ${n} power-ups` },
  { kind: 'wallruns', targets: [2, 4, 6], text: (n) => `Wall-run ${n} billboards` },
  { kind: 'score', targets: [3000, 6000, 10000], single: true, text: (n) => `Score ${n.toLocaleString('en')} in one run` },
  { kind: 'runs', targets: [3, 5, 8], text: (n) => `Finish ${n} runs` },
  { kind: 'laneChanges', targets: [60, 100, 150], text: (n) => `Switch lanes ${n} times` },
];

export const MISSION_REWARDS = [150, 250, 400] as const;
/** Bonus parcels for completing all three of the day's missions. */
export const DAILY_BONUS = 1000;

/** Local calendar date as YYYY-MM-DD (missions roll over at local midnight). */
export function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function seedFor(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The three missions for a date: deterministic, distinct kinds, rising difficulty. */
export function missionsForDate(key: string): MissionDef[] {
  const rng = new Rng(seedFor(key));
  const pool = [...TEMPLATES];
  const out: MissionDef[] = [];
  const kinds = new Set<MissionKind>();
  while (out.length < 3 && pool.length > 0) {
    const t = pool.splice(Math.floor(rng.next() * pool.length), 1)[0] as Template;
    if (kinds.has(t.kind)) continue;
    kinds.add(t.kind);
    const tierIdx = out.length;
    const target = t.targets[tierIdx] as number;
    out.push({ kind: t.kind, target, single: !!t.single, reward: MISSION_REWARDS[tierIdx] as number, text: t.text(target) });
  }
  return out;
}

function valueFor(kind: MissionKind, r: RunResult): number {
  switch (kind) {
    case 'parcels':
      return r.parcels;
    case 'slides':
      return r.slides;
    case 'jumps':
      return r.jumps;
    case 'distance':
      return r.distance;
    case 'nearMisses':
      return r.nearMisses;
    case 'powerups':
      return r.powerups;
    case 'wallruns':
      return r.wallruns;
    case 'score':
      return r.score;
    case 'runs':
      return 1;
    case 'laneChanges':
      return r.laneChanges;
  }
}

/** Resets mission progress if the day has changed. Returns true if it rolled over. */
export function rollMissions(state: MissionState, today: string): boolean {
  if (state.date === today) return false;
  state.date = today;
  state.progress = [0, 0, 0];
  state.done = [false, false, false];
  state.bonusClaimed = false;
  return true;
}

export interface MissionOutcome {
  /** Indices of missions completed by this run. */
  completed: number[];
  /** Parcels earned from mission rewards (including the daily bonus). */
  reward: number;
  bonus: boolean;
}

/** Applies a finished run to today's missions (mutates `state`). */
export function applyRunToMissions(state: MissionState, run: RunResult, today: string): MissionOutcome {
  rollMissions(state, today);
  const defs = missionsForDate(today);
  const out: MissionOutcome = { completed: [], reward: 0, bonus: false };
  defs.forEach((m, i) => {
    if (state.done[i]) return;
    const v = valueFor(m.kind, run);
    const p = m.single ? Math.max(state.progress[i] ?? 0, v) : (state.progress[i] ?? 0) + v;
    state.progress[i] = Math.min(p, m.target);
    if (p >= m.target) {
      state.done[i] = true;
      out.completed.push(i);
      out.reward += m.reward;
    }
  });
  if (!state.bonusClaimed && state.done.every(Boolean)) {
    state.bonusClaimed = true;
    out.bonus = true;
    out.reward += DAILY_BONUS;
  }
  return out;
}
