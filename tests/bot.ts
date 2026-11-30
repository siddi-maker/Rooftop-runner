import { LANE_X } from '../src/game/constants';
import type { Game } from '../src/game/game';

/**
 * A simple autopilot that plays using only what is visible on the track. Used to prove,
 * with the real physics, that generated chunks can be survived.
 */
export function botThink(game: Game, opts: { jumpGaps?: boolean } = {}): void {
  const p = game.player;
  const v = game.speed;
  const obs = game.track.obstacles;

  // How far until each lane is blocked by a tank (or anything not dodgeable in place).
  const clear = [Infinity, Infinity, Infinity];
  for (const o of obs) {
    if (!o.active || o.kind !== 'tank') continue;
    const front = o.box.z - o.box.hz - (p.z + 0.3);
    const back = o.box.z + o.box.hz - (p.z - 0.3);
    if (back < 0) continue;
    clear[o.lane] = Math.min(clear[o.lane] as number, Math.max(0, front));
  }
  // Choose the reachable lane that stays clear longest (prefer staying put / nearer).
  if (p.laneT >= 1 && !p.buffered) {
    const cur = p.lane;
    let best = cur;
    let bestScore = -Infinity;
    for (let l = 0; l < 3; l++) {
      // Lanes we'd pass through must be clear for long enough to get there.
      let ok = true;
      const step = l > cur ? 1 : -1;
      for (let k = cur + step; l !== cur && k !== l + step; k += step) {
        if ((clear[k] as number) < v * 0.15 * Math.abs(k - cur)) ok = false;
      }
      if (!ok) continue;
      const score = Math.min(clear[l] as number, 400) - Math.abs(l - cur) * 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = l;
      }
    }
    const urgent = (clear[cur] as number) < v * 0.45;
    const target = best < cur ? cur - 1 : cur + 1;
    if (best !== cur && (clear[cur] as number) < v * 1.2 && (urgent || (!busy(game, cur) && !busy(game, target)))) {
      p.input(best < cur ? 'left' : 'right');
    }
  }

  // Jump / slide decisions for obstacles overlapping our x.
  for (const o of obs) {
    if (!o.active || o.kind === 'tank') continue;
    if (Math.abs(o.box.x - p.x) > o.box.hx + 0.45) continue;
    const front = o.box.z - o.box.hz - (p.z + 0.3);
    if (front < 0) continue;
    if (o.kind === 'sign' || o.kind === 'pipe') {
      if (front < v * 0.12 && !p.sliding && p.grounded) p.input('down');
    } else if (o.kind === 'aircon') {
      if (front < v * 0.2 && p.grounded) p.input('up');
    }
  }

  // Gaps: jump just before the edge.
  if (p.grounded && opts.jumpGaps !== false) {
    const ahead = p.z + v * 0.04;
    if (Number.isNaN(game.track.groundHeight(ahead))) p.input('up');
  }
  void LANE_X;
}

/** True when an obstacle needing a jump/slide is close in `lane` (so don't switch now). */
function busy(game: Game, lane: number): boolean {
  const p = game.player;
  for (const o of game.track.obstacles) {
    if (!o.active || o.kind === 'tank' || o.lane !== lane) continue;
    const front = o.box.z - o.box.hz - (p.z + 0.3);
    const back = o.box.z + o.box.hz - (p.z - 0.3);
    if (back > 0 && front < game.speed * 0.5) return true;
  }
  return !p.grounded || p.sliding;
}
