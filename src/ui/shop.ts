import { BASE_DURATION, MAX_UPGRADE_LEVEL, POWER_KINDS, type PowerKind, durationFor } from '../game/powerups';
import { CHARACTERS } from '../meta/characters';
import type { Meta } from '../meta/meta';
import { upgradeCost } from '../meta/shop';
import { button, el, escapeHtml, hex, parcelsHtml, toast } from './dom';

const UPGRADE_INFO: Record<PowerKind, { name: string; desc: string }> = {
  magnet: { name: 'Magnet', desc: 'Pulls nearby parcels to you' },
  shield: { name: 'Shield', desc: 'Absorbs one hit or one fall' },
  drone: { name: 'Drone Boost', desc: 'Fly above the rooftops' },
  x2: { name: '2x Multiplier', desc: 'Doubles distance points' },
};

/** Upgrades and couriers. */
export class ShopScreen {
  readonly root = el('div', 'screen dim panel-screen');
  private wallet = el('div', 'wallet');
  private body = el('div', 'panel-body');
  private tab: 'upgrades' | 'couriers' = 'upgrades';
  private tabs: HTMLButtonElement[];

  constructor(
    private meta: Meta,
    back: () => void,
    private onPreview: (id: string) => void,
  ) {
    const head = el('div', 'panel-head');
    const tabs = el('div', 'tabs');
    this.tabs = [
      button('Upgrades', 'tab small', () => this.setTab('upgrades')),
      button('Couriers', 'tab small', () => this.setTab('couriers')),
    ];
    tabs.append(...this.tabs);
    head.append(el('h2', '', 'Shop'), this.wallet);
    this.body.setAttribute('data-scroll', '');
    this.root.append(head, tabs, this.body, button('Back', 'secondary small back', back));
    meta.onChange(() => this.render());
    this.render();
  }

  private setTab(t: 'upgrades' | 'couriers'): void {
    this.tab = t;
    this.render();
  }

  render(): void {
    const d = this.meta.data;
    this.wallet.innerHTML = parcelsHtml(d.parcels);
    this.tabs.forEach((b, i) => b.classList.toggle('active', (i === 0) === (this.tab === 'upgrades')));
    this.body.replaceChildren();
    if (this.tab === 'upgrades') {
      for (const k of POWER_KINDS) {
        const lvl = d.upgrades[k];
        const cost = upgradeCost(lvl);
        const row = el('div', `card p-${k}`);
        const pips = Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) => `<span class="pip ${i < lvl ? 'on' : ''}"></span>`).join('');
        row.innerHTML = `<div class="card-main"><div class="card-title">${UPGRADE_INFO[k].name}</div>
          <div class="card-desc">${UPGRADE_INFO[k].desc} · ${durationFor(k, lvl).toFixed(1)}s</div>
          <div class="pips">${pips}</div></div>`;
        const b = button(cost === null ? 'Max' : parcelsHtml(cost), 'small buy', () => {
          const r = this.meta.buyUpgrade(k);
          if (r === 'poor') toast(this.root, 'Not enough parcels yet!');
          else if (r === 'ok') toast(this.root, `${UPGRADE_INFO[k].name} upgraded!`);
        });
        b.disabled = cost === null || d.parcels < cost;
        row.append(b);
        this.body.append(row);
      }
      this.body.append(el('div', 'hint', `Each level adds ${Math.round(0.2 * 100)}% to the base duration (magnet ${BASE_DURATION.magnet}s).`));
    } else {
      for (const c of CHARACTERS) {
        const owned = d.characters.includes(c.id);
        const selected = d.selected === c.id;
        const row = el('div', `card courier ${selected ? 'selected' : ''}`);
        const sw = [c.look.jacket, c.look.bag, c.look.cap, c.look.pants]
          .map((col) => `<span class="swatch" style="background:${hex(col)}"></span>`)
          .join('');
        row.innerHTML = `<div class="swatches">${sw}</div><div class="card-main">
          <div class="card-title">${escapeHtml(c.name)}</div><div class="card-desc">${escapeHtml(c.blurb)}</div></div>`;
        let b: HTMLButtonElement;
        if (selected) {
          b = button('Using', 'small buy', () => {});
          b.disabled = true;
        } else if (owned) {
          b = button('Use', 'small buy secondary', () => {
            this.meta.selectCharacter(c.id);
            this.onPreview(c.id);
          });
        } else {
          b = button(parcelsHtml(c.price), 'small buy', () => {
            const r = this.meta.buyCharacter(c.id);
            if (r === 'poor') toast(this.root, 'Not enough parcels yet!');
            else if (r === 'ok') {
              toast(this.root, `${c.name} joins the crew!`);
              this.onPreview(c.id);
            }
          });
          b.disabled = d.parcels < c.price;
        }
        row.append(b);
        this.body.append(row);
      }
      this.body.append(el('div', 'hint', 'Couriers are cosmetic: everyone runs the same.'));
    }
  }
}
