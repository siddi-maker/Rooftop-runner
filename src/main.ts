import '@fontsource/bangers/latin-400.css';
import './ui/style.css';
import { AudioEngine } from './audio/engine';
import { Music } from './audio/music';
import { Sfx } from './audio/sfx';
import { Game } from './game/game';
import { FixedLoop } from './game/loop';
import { bindKeyboard } from './input/keyboard';
import { bindTouch, preventBrowserGestures } from './input/touch';
import { Renderer } from './render/renderer';
import { UI, setClickSound } from './ui/ui';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

const game = new Game();
const renderer = new Renderer(canvas);
const audio = new AudioEngine();
const sfx = new Sfx(audio);
const music = new Music(audio);

const ui = new UI(uiRoot, game, () => audio.unlock());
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
      break;
    case 'powerdown':
      sfx.powerdown();
      break;
    case 'shield':
      sfx.shield();
      break;
    case 'nearMiss':
      sfx.nearMiss(e.combo);
      break;
    case 'wallrun':
      sfx.wallrun();
      break;
    case 'hit':
      sfx.hit();
      break;
  }
});

preventBrowserGestures();
bindTouch(canvas, (a) => game.input(a));
bindKeyboard(
  (a) => {
    if (game.state === 'playing') game.input(a);
    else if ((game.state === 'menu' || game.state === 'gameover') && a === 'up') game.start();
  },
  () => (game.state === 'playing' ? game.pause() : game.resume()),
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

if (import.meta.env.DEV) Object.assign(window, { game, renderer, audio });
