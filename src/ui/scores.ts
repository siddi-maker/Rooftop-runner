import { characterById } from '../meta/characters';
import type { Meta } from '../meta/meta';
import { button, el, escapeHtml } from './dom';

function fmtTime(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m ${Math.floor(s % 60)}s`;
}

/** Local top-10 and lifetime stats. */
export class ScoresScreen {
  readonly root = el('div', 'screen dim panel-screen');
  private body = el('div', 'panel-body');

  constructor(private meta: Meta, back: () => void) {
    const head = el('div', 'panel-head');
    head.append(el('h2', '', 'Top Runs'));
    this.body.setAttribute('data-scroll', '');
    this.root.append(head, this.body, button('Back', 'secondary small back', back));
    meta.onChange(() => this.render());
    this.render();
  }

  render(): void {
    const d = this.meta.data;
    const rows = d.highScores.length
      ? d.highScores
          .map(
            (h, i) =>
              `<tr><td>${i + 1}</td><td><b>${h.score.toLocaleString('en')}</b></td><td>${h.distance.toLocaleString('en')}m</td>
              <td>${escapeHtml(characterById(h.character).name)}</td><td>${h.date ? h.date.slice(5) : ''}</td></tr>`,
          )
          .join('')
      : '<tr><td colspan="5">No runs yet – go deliver something!</td></tr>';
    const s = d.stats;
    const stat = (k: string, v: string): string => `<div class="stat-cell"><span>${k}</span><b>${v}</b></div>`;
    this.body.innerHTML = `<table class="scores"><thead><tr><th>#</th><th>Score</th><th>Dist</th><th>Courier</th><th>Date</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <h3>Lifetime</h3>
      <div class="stat-grid">
        ${stat('Runs', s.runs.toLocaleString('en'))}
        ${stat('Distance', `${(s.totalDistance / 1000).toFixed(1)} km`)}
        ${stat('Parcels', s.totalParcels.toLocaleString('en'))}
        ${stat('Best run', `${s.bestDistance.toLocaleString('en')} m`)}
        ${stat('Jumps', s.totalJumps.toLocaleString('en'))}
        ${stat('Slides', s.totalSlides.toLocaleString('en'))}
        ${stat('Near misses', s.nearMisses.toLocaleString('en'))}
        ${stat('Best combo', `x${s.bestCombo}`)}
        ${stat('Power-ups', s.powerups.toLocaleString('en'))}
        ${stat('Wall-runs', s.wallruns.toLocaleString('en'))}
        ${stat('Missions', s.missionsCompleted.toLocaleString('en'))}
        ${stat('Play time', fmtTime(s.playTime))}
      </div>`;
  }
}
