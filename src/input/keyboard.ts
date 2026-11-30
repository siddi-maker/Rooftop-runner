import type { Action } from '../game/input';

const MAP: Record<string, Action> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  Space: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
};

export function bindKeyboard(onAction: (a: Action) => void, onPause: () => void, onAbility: () => void = () => {}): void {
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
    if (e.code === 'KeyE' || e.code === 'Enter') {
      onAbility();
      e.preventDefault();
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      onPause();
      e.preventDefault();
      return;
    }
    const a = MAP[e.code];
    if (a) {
      onAction(a);
      e.preventDefault();
    }
  });
}
