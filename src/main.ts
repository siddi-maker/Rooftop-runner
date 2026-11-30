import './ui/style.css';
import { Game } from './game/game';
import { FixedLoop } from './game/loop';
import { bindKeyboard } from './input/keyboard';
import { bindTouch, preventBrowserGestures } from './input/touch';
import { Renderer } from './render/renderer';
import { UI } from './ui/ui';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

const game = new Game();
const renderer = new Renderer(canvas);
const ui = new UI(uiRoot, game, () => {
  /* audio unlock hooks in here later */
});

preventBrowserGestures();
bindTouch(canvas, (a) => game.input(a));
bindKeyboard(
  (a) => {
    if (game.state === 'playing') game.input(a);
    else if (game.state === 'menu' || game.state === 'gameover') {
      if (a === 'up') game.start();
    }
  },
  () => (game.state === 'playing' ? game.pause() : game.resume()),
);

// Auto-pause when the app is backgrounded.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) game.pause();
});
window.addEventListener('blur', () => game.pause());
window.addEventListener('resize', () => renderer.resize());

// Show a world behind the menu.
game.track.reset(7);
game.track.update(0, 11);

const loop = new FixedLoop(
  (dt) => game.step(dt),
  (alpha, frameDt) => {
    renderer.render(game, alpha, frameDt);
    ui.update();
  },
);
loop.start();

if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
