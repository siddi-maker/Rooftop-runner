import type { Meta } from '../meta/meta';
import { nextReward, rewardName } from '../meta/rewards';
import { button, el, escapeHtml, parcelsHtml } from './dom';

export interface MenuActions {
  play(): void;
  open(screen: 'shop' | 'scores' | 'settings' | 'rewards'): void;
}

/** Title screen: play, wallet, today's missions and navigation. */
export class MenuScreen {
  readonly root = el('div', 'screen menu');
  private wallet = el('div', 'wallet');
  private missions = el('div', 'missions-card');

  constructor(
    private meta: Meta,
    private actions: MenuActions,
  ) {
    const nav = el('div', 'menu-nav');
    nav.append(
      button('Shop', 'secondary small', () => actions.open('shop')),
      button('Rewards', 'secondary small', () => actions.open('rewards')),
      button('Scores', 'secondary small', () => actions.open('scores')),
      button('Settings', 'secondary small', () => actions.open('settings')),
    );
    this.root.append(
      this.wallet,
      el('h1', 'logo', 'Rooftop<br/>Runner'),
      this.missions,
      el('div', 'spacer'),
      button('Play', 'play', () => actions.play()),
      nav,
    );
    meta.onChange(() => this.refresh());
    this.refresh();
  }

  refresh(): void {
    const d = this.meta.data;
    this.wallet.innerHTML = parcelsHtml(d.parcels);
    const defs = this.meta.missions;
    const ms = d.missions;
    const rows = defs
      .map((m, i) => {
        const done = ms.done[i];
        const p = Math.min(m.target, Math.floor(ms.progress[i] ?? 0));
        const pct = Math.round((p / m.target) * 100);
        return `<li class="${done ? 'done' : ''}"><span class="m-text">${m.text}</span>
          <span class="m-bar"><span style="width:${pct}%"></span></span>
          <span class="m-num">${done ? '✔' : `${p.toLocaleString('en')}/${m.target.toLocaleString('en')}`}</span></li>`;
      })
      .join('');
    const bonus = ms.bonusClaimed ? 'Daily bonus claimed!' : 'All three: +1,000 parcels and a bonus ★';
    const next = nextReward(d.stars);
    const reward = next
      ? `<div class="m-reward">★ ${d.stars} · Next unlock: <b>${escapeHtml(rewardName(next))}</b> at ★${next.stars} ›</div>`
      : `<div class="m-reward">★ ${d.stars} · Every reward unlocked!</div>`;
    this.missions.innerHTML = `<div class="m-title">Today's deliveries</div><ul>${rows}</ul><div class="m-bonus">${bonus}</div>${reward}`;
    this.missions.querySelector('.m-reward')?.addEventListener('click', () => this.actions.open('rewards'));
  }
}
