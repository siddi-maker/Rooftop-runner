import { ABILITIES, type AbilityId } from '../game/abilities';
import type { Game, GameState } from '../game/game';
import type { PowerKind } from '../game/powerups';
import type { Meta, RunSummary } from '../meta/meta';
import { button, el, toast } from './dom';
import { MenuScreen } from './menu';
import { ResultsScreen } from './results';
import { RewardsScreen } from './rewards';
import { ScoresScreen } from './scores';
import { SettingsScreen, type UpdateHooks } from './settings';
import { ShopScreen } from './shop';

export { setClickSound } from './dom';

const POWER_LABEL: Record<PowerKind, string> = {
  magnet: 'Magnet',
  shield: 'Shield',
  drone: 'Drone',
  x2: '2x',
};

const NEAR_MISS_WORDS = ['NICE!', 'WHOOSH!', 'CLOSE ONE!', 'SWEET!', 'ZOOM!'];
const PICKUP_WORDS: Record<PowerKind, string> = {
  magnet: 'MAGNET!',
  shield: 'SHIELD UP!',
  drone: 'LIFT OFF!',
  x2: 'DOUBLE!',
};

type Overlay = 'shop' | 'scores' | 'settings' | 'rewards' | null;

export interface UIHooks {
  /** First user interaction (audio unlock). */
  interact(): void;
  /** Courier changed in the shop. */
  previewCharacter(id: string): void;
  /** 360° turntable in the shop. */
  showcase(on: boolean): void;
  spin(dx: number): void;
  updates: UpdateHooks;
}

const READY_WORDS: Record<AbilityId, string> = {
  none: '',
  secondWind: 'SECOND WIND READY!',
  superMagnet: 'SUPER MAGNET READY!',
  spareShield: 'SPARE SHIELD READY!',
  spareLife: '',
};

/** HTML overlay: HUD, pause, menu, shop, scores, settings and results. */
export class UI {
  private hud: HTMLElement;
  private pause: HTMLElement;
  private menu: MenuScreen;
  private shop: ShopScreen;
  private scores: ScoresScreen;
  private settings: SettingsScreen;
  private rewards: RewardsScreen;
  private results: ResultsScreen;
  private overlay: Overlay = null;
  private scoreEl: HTMLElement;
  private distEl: HTMLElement;
  private parcelEl: HTMLElement;
  private multEl: HTMLElement;
  private powerEls: Record<PowerKind, { row: HTMLElement; bar: HTMLElement }>;
  private popups: HTMLElement;
  private updateToast: HTMLButtonElement | null = null;
  private pendingUpdate: (() => void) | null = null;
  private lastScore = -1;
  private lastDist = -1;
  private lastParcels = -1;
  private lastMult = -1;
  private abilityBtn: HTMLButtonElement;
  private abilityKey = '';

  constructor(
    private root: HTMLElement,
    private game: Game,
    private meta: Meta,
    private hooks: UIHooks,
  ) {
    const back = (): void => this.setOverlay(null);
    this.menu = new MenuScreen(meta, { play: () => this.play(), open: (s) => this.setOverlay(s) });
    this.shop = new ShopScreen(meta, back, {
      preview: (id) => hooks.previewCharacter(id),
      showcase: (on) => hooks.showcase(on),
      spin: (dx) => hooks.spin(dx),
    });
    this.scores = new ScoresScreen(meta, back);
    this.settings = new SettingsScreen(meta, back, hooks.updates);
    this.rewards = new RewardsScreen(meta, back);
    this.results = new ResultsScreen(meta, () => this.play(), () => game.toMenu());

    // Pause
    this.pause = el('div', 'screen dim');
    this.pause.append(
      el('h2', '', 'Paused'),
      button('Resume', '', () => game.resume()),
      button('Restart', 'secondary', () => this.play()),
      button('Menu', 'secondary', () => game.toMenu()),
    );

    // HUD
    this.hud = el('div', 'hud');
    const scoreBox = el('div', 'score');
    this.scoreEl = el('div', '', '0');
    this.distEl = el('div', 'dist', '0 m');
    this.parcelEl = el('div', 'parcels', '0');
    this.multEl = el('div', 'mult', '');
    scoreBox.append(this.scoreEl, this.distEl, this.parcelEl, this.multEl);
    const pauseBtn = button('II', 'small pause', () => game.pause());
    pauseBtn.setAttribute('aria-label', 'Pause');
    const powers = el('div', 'powers');
    const mkPower = (k: PowerKind): { row: HTMLElement; bar: HTMLElement } => {
      const row = el('div', `power p-${k}`);
      const bar = el('div', 'bar');
      const track = el('div', 'track');
      track.append(bar);
      row.append(el('span', 'label', POWER_LABEL[k]), track);
      powers.append(row);
      return { row, bar };
    };
    this.powerEls = { magnet: mkPower('magnet'), shield: mkPower('shield'), drone: mkPower('drone'), x2: mkPower('x2') };
    this.popups = el('div', 'popups');
    // Courier ability: charges during the run; tap anywhere (or this button) to use it.
    this.abilityBtn = button('', 'ability-btn', () => game.useAbility());
    this.abilityBtn.innerHTML = '<span class="ab-ring"></span><span class="ab-text"></span>';
    this.hud.append(scoreBox, pauseBtn, powers, this.popups, this.abilityBtn);

    root.append(
      this.hud,
      this.menu.root,
      this.pause,
      this.results.root,
      this.shop.root,
      this.scores.root,
      this.settings.root,
      this.rewards.root,
    );

    game.on((e) => {
      switch (e.type) {
        case 'state':
          this.show(e.state);
          break;
        case 'nearMiss': {
          const w = NEAR_MISS_WORDS[(e.combo - 1) % NEAR_MISS_WORDS.length] as string;
          this.popup(e.combo > 1 ? `${w} x${e.combo}` : w, 'near');
          break;
        }
        case 'powerup':
          this.popup(PICKUP_WORDS[e.kind], `pw p-${e.kind}`);
          break;
        case 'shield':
          this.popup('BLOCKED!', 'pw p-shield');
          break;
        case 'wallrun':
          this.popup('WHOOSH!', 'near');
          break;
        case 'hit':
          this.popup(e.cause === 'fall' ? 'AAAAH!' : 'WHAM!', 'hit');
          break;
        case 'abilityReady':
          this.popup(READY_WORDS[e.id], 'pw p-x2');
          break;
        case 'ability':
          this.popup(`${ABILITIES[e.id].name.toUpperCase()}!`, 'pw p-x2');
          break;
        case 'revive':
          this.popup('SPARE LIFE!', 'pw p-magnet');
          break;
      }
    });
    meta.onChange(() => this.applyLayout());
    this.applyLayout();
    this.show(game.state);
  }

  private applyLayout(): void {
    document.body.classList.toggle('left-handed', this.meta.data.settings.leftHanded);
  }

  private play(): void {
    this.hooks.interact();
    this.overlay = null;
    this.game.upgrades = { ...this.meta.data.upgrades };
    this.game.character = this.meta.data.selected;
    this.game.start();
  }

  private setOverlay(o: Overlay): void {
    this.hooks.interact();
    this.overlay = o;
    if (o === 'settings') this.settings.render();
    if (o === 'shop') this.shop.enter();
    this.show(this.game.state);
  }

  /**
   * Shows "Update ready – tap to reload". Never during a run (including paused runs):
   * if one is in progress, the toast waits until it ends.
   */
  offerUpdate(apply: () => void): void {
    this.pendingUpdate = apply;
    this.syncUpdateToast();
  }

  private syncUpdateToast(): void {
    const st = this.game.state;
    const safe = st === 'menu' || st === 'gameover';
    if (this.pendingUpdate && safe && !this.updateToast) {
      const apply = this.pendingUpdate;
      const b = button('Update ready – tap to reload', 'update-toast', () => {
        b.disabled = true;
        b.textContent = 'Updating…';
        apply();
      });
      this.updateToast = b;
      this.root.append(b);
    } else if (this.updateToast && !safe) {
      this.updateToast.remove();
      this.updateToast = null;
    }
  }

  /** Brief message (e.g. "Ready to play offline"). */
  notice(text: string): void {
    toast(this.root, text, 2600);
  }

  /** Called by main once the run has been recorded. */
  showResults(s: RunSummary): void {
    this.results.show(s);
  }

  show(state: GameState): void {
    const menuish = state === 'menu';
    this.menu.root.classList.toggle('active', menuish && this.overlay === null);
    this.shop.root.classList.toggle('active', menuish && this.overlay === 'shop');
    this.scores.root.classList.toggle('active', menuish && this.overlay === 'scores');
    this.settings.root.classList.toggle('active', menuish && this.overlay === 'settings');
    this.rewards.root.classList.toggle('active', menuish && this.overlay === 'rewards');
    this.pause.classList.toggle('active', state === 'paused');
    this.results.root.classList.toggle('active', state === 'gameover');
    this.hud.classList.toggle('active', state === 'playing' || state === 'dying' || state === 'paused');
    if (state !== 'playing' && state !== 'dying') this.popups.replaceChildren();
    this.syncUpdateToast();
  }

  /** Short comic-style text burst over the play area. */
  popup(text: string, cls: string): void {
    const p = el('div', `popup ${cls}`, text);
    p.style.setProperty('--rot', `${(Math.random() * 14 - 7).toFixed(1)}deg`);
    this.popups.append(p);
    while (this.popups.childElementCount > 3) this.popups.firstElementChild?.remove();
    window.setTimeout(() => p.remove(), 900);
  }

  /** Called every frame; only touches the DOM when values change. */
  update(): void {
    const g = this.game;
    const s = g.score;
    if (s !== this.lastScore) {
      this.lastScore = s;
      this.scoreEl.textContent = String(s);
    }
    const d = Math.floor(g.distance);
    if (d !== this.lastDist) {
      this.lastDist = d;
      this.distEl.textContent = `${d} m`;
    }
    if (g.parcels !== this.lastParcels) {
      this.lastParcels = g.parcels;
      this.parcelEl.textContent = String(g.parcels);
    }
    if (g.multiplier !== this.lastMult) {
      this.lastMult = g.multiplier;
      this.multEl.textContent = g.multiplier > 1 ? `x${g.multiplier}` : '';
    }
    const pw = g.power;
    this.setPower('magnet', pw.magnet / pw.total.magnet);
    this.setPower('x2', pw.x2 / pw.total.x2);
    this.setPower('drone', g.player.drone ? Math.max(0.02, pw.drone / pw.total.drone) : 0);
    this.setPower('shield', Math.min(1, pw.shieldTime / pw.total.shield));
    this.updateAbility();
  }

  /** Ability button: hidden for Dash, a charge ring while charging, pulsing when ready. */
  private updateAbility(): void {
    const g = this.game;
    const a = g.ability;
    let key: string;
    let text = '';
    let cls = '';
    if (a.def.id === 'none') key = 'none';
    else if (a.def.id === 'spareLife') {
      key = `life${a.lives}`;
      text = a.lives > 0 ? '♥ Spare life' : '';
      cls = a.lives > 0 ? 'passive' : '';
    } else if (a.used) {
      key = a.boost > 0 ? `boost${Math.ceil(a.boost)}` : 'used';
      text = a.boost > 0 ? `${a.def.name} ${Math.ceil(a.boost)}s` : '';
      cls = a.boost > 0 ? 'active' : '';
    } else if (a.ready) {
      key = 'ready';
      text = `TAP: ${a.def.name}`;
      cls = 'ready';
    } else {
      const pct = Math.floor(g.abilityProgress * 100);
      key = `c${pct}`;
      text = a.def.name;
      cls = 'charging';
      this.abilityBtn.style.setProperty('--charge', `${pct}%`);
    }
    if (key === this.abilityKey) return;
    this.abilityKey = key;
    this.abilityBtn.className = `btn ability-btn ${cls}`;
    this.abilityBtn.style.display = text ? '' : 'none';
    (this.abilityBtn.querySelector('.ab-text') as HTMLElement).textContent = text;
  }

  private powerFrac: Record<PowerKind, number> = { magnet: -1, shield: -1, drone: -1, x2: -1 };

  /** Updates a power-up bar only when it visibly changes (avoids per-frame string work). */
  private setPower(k: PowerKind, frac: number): void {
    const q = frac > 0 ? Math.max(1, Math.round(frac * 100)) : 0;
    if (q === this.powerFrac[k]) return;
    const e = this.powerEls[k];
    const on = q > 0;
    if ((this.powerFrac[k] > 0) !== on) e.row.classList.toggle('on', on);
    this.powerFrac[k] = q;
    if (on) e.bar.style.transform = `scaleX(${q / 100})`;
  }

  get rootEl(): HTMLElement {
    return this.root;
  }
}
