import '@fontsource/bangers/latin-400.css';
import './ui/style.css';
import { AudioEngine } from './audio/engine';
import { Music } from './audio/music';
import { Sfx } from './audio/sfx';
import { Game } from './game/game';
import { FixedLoop } from './game/loop';
import { bindKeyboard } from './input/keyboard';
import { bindTouch, preventBrowserGestures } from './input/touch';
import { characterById } from './meta/characters';
import { dress } from './meta/rewards';
import { themeById } from './render/themes';
import { Meta } from './meta/meta';
import { APP_VERSION, Updater } from './pwa';
import { Renderer } from './render/renderer';
import { UI, setClickSound } from './ui/ui';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

const game = new Game();
const renderer = new Renderer(canvas);
const audio = new AudioEngine();
const sfx = new Sfx(audio);
const music = new Music(audio);

const meta = new Meta();
await meta.load();

// Updates: found in the background, installed automatically whenever the player is on
// the menu (never mid-run). With auto-update off, an "Update ready" toast is shown instead.
let pendingUpdate: (() => void) | null = null;
const updater = new Updater({
  onUpdateReady: (apply) => {
    pendingUpdate = apply;
    applyUpdateIfSafe();
  },
  onOfflineReady: () => ui.notice('Ready to play offline'),
});

function applyUpdateIfSafe(): void {
  if (!pendingUpdate) return;
  if (meta.data.settings.autoUpdate && game.state === 'menu' && !document.hidden) {
    const apply = pendingUpdate;
    pendingUpdate = null;
    ui.notice('Updating to the latest version…');
    setTimeout(apply, 900);
  } else {
    ui.offerUpdate(pendingUpdate);
  }
}

const ui = new UI(uiRoot, game, meta, {
  interact: () => audio.unlock(),
  updates: { version: APP_VERSION, checkUpdates: () => updater.check(true) },
  previewCharacter: (id) => {
    renderer.setLook(dress(characterById(id).look, meta.data.outfit));
    renderer.faceShowcase();
  },
  showcase: (on) => renderer.setShowcase(on),
  spin: (dx) => renderer.spinShowcase(dx),
});

// Apply settings now and whenever they change.
let appliedLook = '';
let appliedCity = '';
function applySettings(): void {
  const d = meta.data;
  audio.setSfx(d.settings.sound);
  audio.setMusic(d.settings.music);
  renderer.setQuality(d.settings.quality);
  const lookKey = `${d.selected}/${d.outfit}`;
  if (appliedLook !== lookKey) {
    appliedLook = lookKey;
    renderer.setLook(meta.look);
  }
  if (appliedCity !== d.city) {
    appliedCity = d.city;
    renderer.setTheme(themeById(d.city));
  }
}
meta.onChange(applySettings);
applySettings();

function buzz(ms: number | number[]): void {
  if (meta.data.settings.haptics && 'vibrate' in navigator) navigator.vibrate(ms);
}

setClickSound(() => {
  audio.unlock();
  sfx.click();
});

// Unlock audio on the very first touch/key anywhere (iOS requires a user gesture).
const unlockOnce = (): void => audio.unlock();
window.addEventListener('touchend', unlockOnce, { passive: true });
window.addEventListener('pointerdown', unlockOnce, { passive: true });
window.addEventListener('keydown', unlockOnce);

game.on((e) => {
  renderer.onEvent(game, e);
  switch (e.type) {
    case 'state':
      if (e.state === 'gameover') {
        ui.showResults(meta.finishRun(game.result()));
        void updater.check();
      }
      if (e.state === 'menu') {
        applyUpdateIfSafe();
        void updater.check();
      }
      if (e.state === 'playing') {
        if (game.runTime === 0) music.restart();
        else music.start();
      } else {
        music.stop();
      }
      break;
    case 'jump':
      sfx.jump();
      break;
    case 'slide':
      sfx.slide();
      break;
    case 'land':
      sfx.land();
      break;
    case 'lane':
      sfx.lane();
      break;
    case 'bump':
      sfx.bump();
      break;
    case 'parcel':
      sfx.coin();
      break;
    case 'powerup':
      sfx.powerup(e.kind);
      buzz(20);
      break;
    case 'powerdown':
      sfx.powerdown();
      break;
    case 'shield':
      sfx.shield();
      buzz([30, 30, 30]);
      break;
    case 'nearMiss':
      sfx.nearMiss(e.combo);
      buzz(12);
      break;
    case 'wallrun':
      sfx.wallrun();
      break;
    case 'hit':
      sfx.hit();
      buzz(80);
      break;
    case 'abilityReady':
      sfx.powerdown();
      buzz([20, 40, 20]);
      break;
    case 'ability':
      sfx.powerup(e.id === 'superMagnet' ? 'magnet' : e.id === 'spareShield' ? 'shield' : 'x2');
      buzz(30);
      break;
    case 'revive':
      sfx.shield();
      buzz([60, 40, 60]);
      break;
  }
});

preventBrowserGestures();
bindTouch(
  canvas,
  (a) => game.input(a),
  () => game.useAbility(),
);
bindKeyboard(
  (a) => {
    if (game.state === 'playing') game.input(a);
    else if (game.state === 'gameover' && a === 'up') {
      game.upgrades = { ...meta.data.upgrades };
      game.character = meta.data.selected;
      game.start();
    }
  },
  () => (game.state === 'playing' ? game.pause() : game.resume()),
  () => game.useAbility(),
);

// Auto-pause when the app is backgrounded; silence audio while hidden.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    game.pause();
    audio.suspend();
  }
});
window.addEventListener('blur', () => game.pause());
window.addEventListener('resize', () => renderer.resize());

// WebGL can lose its context (e.g. iOS reclaiming GPU memory in the background).
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  game.pause();
});
canvas.addEventListener('webglcontextrestored', () => {
  // Rebuilding every GPU resource by hand isn't worth it: reload, but never mid-run.
  if (game.state === 'menu' || game.state === 'gameover') location.reload();
  else game.on((e) => e.type === 'state' && (e.state === 'menu' || e.state === 'gameover') && location.reload());
});
window.addEventListener('orientationchange', () => setTimeout(() => renderer.resize(), 200));

// Show a world behind the menu.
game.track.reset(7);
game.track.update(0, 11);

const loop = new FixedLoop(
  (dt) => game.step(dt),
  (alpha, frameDt) => {
    music.setSpeed(game.speed);
    renderer.render(game, alpha, frameDt);
    ui.update();
  },
);
loop.start();
document.getElementById('boot')?.remove();

updater.start();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) applyUpdateIfSafe();
});
meta.onChange(() => applyUpdateIfSafe());

if (import.meta.env.DEV) Object.assign(window, { game, renderer, audio, meta });
