import type { RunSummary } from '../meta/meta';
import type { Meta } from '../meta/meta';
import { button, el, parcelsHtml } from './dom';

/** Game-over results: score, best, earnings and mission progress. */
export class ResultsScreen {
  readonly root = el('div', 'screen dim results');
  private body = el('div', 'results-body');

  constructor(private meta: Meta, again: () => void, menu: () => void) {
    this.root.append(el('h2', '', 'Wiped Out!'), this.body, button('Run Again', '', again), button('Menu', 'secondary', menu));
  }

  show(s: RunSummary): void {
    const r = s.result;
    const defs = this.meta.missions;
    const missionLines = s.missions.completed
      .map((i) => `<div class="mission-done">✔ ${defs[i]?.text ?? ''} <span>+${defs[i]?.reward ?? 0}</span></div>`)
      .join('');
    const bonus = s.missions.bonus ? '<div class="mission-done bonus">★ All deliveries done! <span>+1000</span></div>' : '';
    this.body.innerHTML = `
      ${s.newBest ? '<div class="new-best">NEW BEST!</div>' : s.rank >= 0 ? `<div class="new-best small">#${s.rank + 1} on your board</div>` : ''}
      <div class="stat">Score<br/><b>${r.score.toLocaleString('en')}</b></div>
      <div class="results-grid">
        <div><span>Distance</span><b>${r.distance.toLocaleString('en')} m</b></div>
        <div><span>Parcels</span><b>${r.parcels.toLocaleString('en')}</b></div>
        <div><span>Near misses</span><b>${r.nearMisses}</b></div>
        <div><span>Best combo</span><b>x${r.bestCombo}</b></div>
      </div>
      ${missionLines}${bonus}
      <div class="earned">Earned ${parcelsHtml(s.earned)} · Wallet ${parcelsHtml(this.meta.data.parcels)}</div>`;
  }
}
