import { characterById } from '../meta/characters';
import type { Meta } from '../meta/meta';
import {
  CITIES,
  OUTFITS,
  REWARD_TRACK,
  type RewardKind,
  dress,
  isUnlocked,
  nextReward,
  rewardName,
  starsNeeded,
} from '../meta/rewards';
import { themeById } from '../render/themes';
import { button, el, escapeHtml, hex, toast } from './dom';

/** Reward track: cities and outfits unlocked with ★ stars from daily deliveries. */
export class RewardsScreen {
  readonly root = el('div', 'screen dim panel-screen');
  private stars = el('div', 'stars-badge');
  private body = el('div', 'panel-body');

  constructor(
    private meta: Meta,
    back: () => void,
  ) {
    const head = el('div', 'panel-head');
    head.append(el('h2', '', 'Rewards'), this.stars);
    this.body.setAttribute('data-scroll', '');
    this.root.append(head, this.body, button('Back', 'secondary small back', back));
    meta.onChange(() => this.render());
    this.render();
  }

  render(): void {
    const d = this.meta.data;
    this.stars.textContent = `★ ${d.stars}`;
    const next = nextReward(d.stars);
    const last = REWARD_TRACK[REWARD_TRACK.length - 1]?.stars ?? 1;
    const intro = el('div', 'reward-intro');
    intro.innerHTML = next
      ? `Complete daily deliveries to earn <b>★ stars</b>: one per mission, plus one for all three.<br/>
         Next: <b>${escapeHtml(rewardName(next))}</b> at ★${next.stars}
         <span class="track"><span style="width:${Math.min(100, (d.stars / last) * 100).toFixed(1)}%"></span></span>`
      : 'Every city and outfit unlocked – legendary courier!';

    this.body.replaceChildren(intro, el('h3', '', 'Cities'), ...CITIES.map((c) => this.card('city', c.id, c.name, c.blurb)));
    this.body.append(el('h3', '', 'Outfits'), ...OUTFITS.map((o) => this.card('outfit', o.id, o.name, o.blurb)));
  }

  private card(kind: RewardKind, id: string, name: string, blurb: string): HTMLElement {
    const d = this.meta.data;
    const unlocked = isUnlocked(d.stars, kind, id);
    const equipped = kind === 'city' ? d.city === id : d.outfit === id;
    const card = el('div', `card reward ${equipped ? 'selected' : ''} ${unlocked ? '' : 'locked'}`);
    let preview: string;
    if (kind === 'city') {
      const t = themeById(id);
      preview = `<span class="city-preview" style="background:linear-gradient(${hex(t.sky.top)},${hex(t.sky.mid)} 45%,${hex(t.sky.low)} 75%,${hex(t.sky.horizon)})">
        <span style="background:${hex(t.skyline[1])}"></span></span>`;
    } else {
      const look = dress(characterById(d.selected).look, id);
      preview = `<span class="swatches">${[look.jacket, look.pants, look.cap, look.bag]
        .map((c) => `<span class="swatch" style="background:${hex(c)}"></span>`)
        .join('')}</span>`;
    }
    card.innerHTML = `${preview}<div class="card-main"><div class="card-title">${escapeHtml(name)}</div>
      <div class="card-desc">${escapeHtml(blurb)}</div></div>`;
    let b: HTMLButtonElement;
    if (equipped) {
      b = button('On', 'small buy', () => {});
      b.disabled = true;
    } else if (unlocked) {
      b = button('Use', 'small buy secondary', () => {
        this.meta.equip(kind, id);
        toast(this.root, kind === 'city' ? `Welcome to ${name}!` : `Looking sharp in ${name}!`);
      });
    } else {
      b = button(`🔒 ★${starsNeeded(kind, id) ?? '?'}`, 'small buy', () => {});
      b.disabled = true;
    }
    card.append(b);
    return card;
  }
}
