import { abilityFor } from '../game/abilities';
import { BASE_DURATION, MAX_UPGRADE_LEVEL, POWER_KINDS, type PowerKind, durationFor } from '../game/powerups';
import { CHARACTERS, characterById } from '../meta/characters';
import type { Meta } from '../meta/meta';
import { upgradeCost } from '../meta/shop';
import { button, el, escapeHtml, hex, parcelsHtml, toast } from './dom';

const UPGRADE_INFO: Record<PowerKind, { name: string; desc: string }> = {
  magnet: { name: 'Magnet', desc: 'Pulls nearby parcels to you' },
  shield: { name: 'Shield', desc: 'Absorbs one hit or one fall' },
  drone: { name: 'Drone Boost', desc: 'Fly above the rooftops' },
  x2: { name: '2x Multiplier', desc: 'Doubles distance points' },
};

export interface ShopHooks {
  /** Show a courier on the turntable (may be locked). */
  preview(id: string): void;
  /** Turn the 360° turntable view on or off. */
  showcase(on: boolean): void;
  /** Rotate the turntable by a horizontal drag (CSS px). */
  spin(dx: number): void;
}

/** Upgrades and couriers (with a 360° turntable preview). */
export class ShopScreen {
  readonly root = el('div', 'screen dim panel-screen');
  private wallet = el('div', 'wallet');
  private body = el('div', 'panel-body');
  private stage = el('div', 'showcase-stage');
  private caption = el('div', 'showcase-caption');
  private tab: 'upgrades' | 'couriers' = 'upgrades';
  private tabs: HTMLButtonElement[];
  /** Courier currently on the turntable. */
  private previewId = '';

  constructor(
    private meta: Meta,
    back: () => void,
    private hooks: ShopHooks,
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
    this.stage.append(el('div', 'showcase-hint', '⟲ drag to spin ⟳'), this.caption);
    this.bindDrag();
    this.root.append(
      head,
      tabs,
      this.stage,
      this.body,
      button('Back', 'secondary small back', () => {
        this.leave();
        back();
      }),
    );
    meta.onChange(() => this.render());
    this.render();
  }

  /** Called when the shop opens. */
  enter(): void {
    this.previewId = this.meta.data.selected;
    this.hooks.showcase(this.tab === 'couriers');
    this.render();
  }

  private leave(): void {
    this.hooks.showcase(false);
    // Put the equipped courier back if we were previewing someone else.
    if (this.previewId !== this.meta.data.selected) this.hooks.preview(this.meta.data.selected);
    this.previewId = this.meta.data.selected;
  }

  private bindDrag(): void {
    let lastX: number | null = null;
    const down = (x: number): void => {
      lastX = x;
    };
    const move = (x: number): void => {
      if (lastX === null) return;
      this.hooks.spin(x - lastX);
      lastX = x;
    };
    const up = (): void => {
      lastX = null;
    };
    this.stage.addEventListener('pointerdown', (e) => {
      this.stage.setPointerCapture(e.pointerId);
      down(e.clientX);
    });
    this.stage.addEventListener('pointermove', (e) => move(e.clientX));
    this.stage.addEventListener('pointerup', up);
    this.stage.addEventListener('pointercancel', up);
    // Keep the browser from treating the drag as a scroll/zoom.
    this.stage.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  }

  private setTab(t: 'upgrades' | 'couriers'): void {
    this.tab = t;
    this.hooks.showcase(t === 'couriers');
    this.render();
  }

  private preview(id: string): void {
    if (id === this.previewId) return;
    this.previewId = id;
    this.hooks.preview(id);
    this.render();
  }

  render(): void {
    const d = this.meta.data;
    if (!this.previewId) this.previewId = d.selected;
    this.wallet.innerHTML = parcelsHtml(d.parcels);
    this.tabs.forEach((b, i) => b.classList.toggle('active', (i === 0) === (this.tab === 'upgrades')));
    this.root.classList.toggle('showcase', this.tab === 'couriers');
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
      return;
    }

    const shown = characterById(this.previewId);
    const ab = abilityFor(shown.id);
    this.caption.innerHTML = `<div class="sc-name">${escapeHtml(shown.name)}</div>
      <div class="sc-ability"><b>${escapeHtml(ab.name)}</b> · ${escapeHtml(ab.text)}</div>`;

    for (const c of CHARACTERS) {
      const owned = d.characters.includes(c.id);
      const selected = d.selected === c.id;
      const ability = abilityFor(c.id);
      const row = el('div', `card courier ${selected ? 'selected' : ''} ${c.id === this.previewId ? 'previewing' : ''}`);
      const sw = [c.look.jacket, c.look.bag, c.look.cap, c.look.pants]
        .map((col) => `<span class="swatch" style="background:${hex(col)}"></span>`)
        .join('');
      row.innerHTML = `<div class="swatches">${sw}</div><div class="card-main">
        <div class="card-title">${escapeHtml(c.name)}</div>
        <div class="card-desc"><b>${escapeHtml(ability.name)}</b> – ${escapeHtml(ability.text)}</div></div>`;
      // Tapping a card spins that courier up on the turntable, owned or not.
      row.addEventListener('click', () => this.preview(c.id));
      let b: HTMLButtonElement;
      if (selected) {
        b = button('Using', 'small buy', () => {});
        b.disabled = true;
      } else if (owned) {
        b = button('Use', 'small buy secondary', () => {
          this.meta.selectCharacter(c.id);
          this.previewId = '';
          this.preview(c.id);
        });
      } else {
        b = button(parcelsHtml(c.price), 'small buy', () => {
          const r = this.meta.buyCharacter(c.id);
          if (r === 'poor') {
            toast(this.root, 'Not enough parcels yet!');
            this.preview(c.id);
          } else if (r === 'ok') {
            toast(this.root, `${c.name} joins the crew!`);
            this.previewId = '';
            this.preview(c.id);
          }
        });
        b.disabled = d.parcels < c.price;
      }
      row.append(b);
      this.body.append(row);
    }
  }
}
