import type { Game, GameState } from '../game/game';
import type { PowerKind } from '../game/powerups';

const POWER_LABEL: Record<PowerKind, string> = {
  magnet: 'Magnet',
  shield: 'Shield',
  drone: 'Drone',
  x2: '2x',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

let clickSound: () => void = () => {};
/** Hook for the UI click sound (set by main once audio exists). */
export function setClickSound(fn: () => void): void {
  clickSound = fn;
}

const NEAR_MISS_WORDS = ['NICE!', 'WHOOSH!', 'CLOSE ONE!', 'SWEET!', 'ZOOM!'];
const PICKUP_WORDS: Record<PowerKind, string> = {
  magnet: 'MAGNET!',
  shield: 'SHIELD UP!',
  drone: 'LIFT OFF!',
  x2: 'DOUBLE!',
};

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', `btn ${cls}`, label);
  b.type = 'button';
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    b.blur();
    clickSound();
    onClick();
  });
  // Don't let a tap on a button also count as a swipe start on the canvas.
  b.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  return b;
}

/** HTML overlay screens. */
export class UI {
  private screens: Record<string, HTMLElement> = {};
  private hud: HTMLElement;
  private scoreEl: HTMLElement;
  private distEl: HTMLElement;
  private resultEl: HTMLElement;
  private parcelEl: HTMLElement;
  private multEl: HTMLElement;
  private powerEls: Record<PowerKind, { row: HTMLElement; bar: HTMLElement }>;
  private popups: HTMLElement;
  private lastScore = -1;
  private lastDist = -1;
  private lastParcels = -1;
  private lastMult = -1;

  constructor(root: HTMLElement, private game: Game, private onFirstInteraction: () => void) {
    // Menu
    const menu = el('div', 'screen menu');
    menu.append(
      el('h1', 'logo', 'Rooftop<br/>Runner'),
      button('Play', '', () => this.play()),
      el('div', 'menu-hint', 'Swipe ← → to switch lanes, ↑ to jump, ↓ to slide.<br/>Keyboard: arrows / WASD, Space, P to pause.'),
    );
    // Pause
    const pause = el('div', 'screen dim');
    pause.append(
      el('h2', '', 'Paused'),
      button('Resume', '', () => game.resume()),
      button('Restart', 'secondary', () => this.play()),
      button('Menu', 'secondary', () => game.toMenu()),
    );
    // Game over
    const over = el('div', 'screen dim');
    this.resultEl = el('div', 'stat');
    over.append(
      el('h2', '', 'Wiped Out!'),
      this.resultEl,
      button('Run Again', '', () => this.play()),
      button('Menu', 'secondary', () => game.toMenu()),
    );
    this.screens = { menu, paused: pause, gameover: over };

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
    this.hud.append(scoreBox, pauseBtn, powers, this.popups);

    root.append(this.hud, menu, pause, over);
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
      }
    });
    this.show(game.state);
  }

  private play(): void {
    this.onFirstInteraction();
    this.game.start();
  }

  show(state: GameState): void {
    for (const [k, s] of Object.entries(this.screens)) s.classList.toggle('active', k === state);
    this.hud.classList.toggle('active', state === 'playing' || state === 'dying' || state === 'paused');
    if (state === 'gameover') {
      const r = this.game.result();
      this.resultEl.innerHTML =
        `Score<br/><b>${r.score.toLocaleString()}</b><br/>${r.distance.toLocaleString()} m · ` +
        `${r.parcels} parcels<br/><small>Near misses ${r.nearMisses} · best combo x${r.bestCombo}</small>`;
    }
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
    const s = this.game.score;
    if (s !== this.lastScore) {
      this.lastScore = s;
      this.scoreEl.textContent = String(s);
    }
    const d = Math.floor(this.game.distance);
    if (d !== this.lastDist) {
      this.lastDist = d;
      this.distEl.textContent = `${d} m`;
    }
    const g = this.game;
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
    this.setPower('shield', pw.shield ? 1 : 0);
  }

  private setPower(k: PowerKind, frac: number): void {
    const e = this.powerEls[k];
    const on = frac > 0;
    if (e.row.classList.contains('on') !== on) e.row.classList.toggle('on', on);
    if (on) e.bar.style.transform = `scaleX(${frac.toFixed(3)})`;
  }
}
