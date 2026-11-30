import type { Action } from '../game/input';
import { SwipeDetector } from './swipe';

/** Binds swipe gestures on `el`. Only the first finger is tracked. */
export function bindTouch(el: HTMLElement, onAction: (a: Action) => void, onTap: () => void = () => {}): () => void {
  const det = new SwipeDetector();
  let id: number | null = null;

  const find = (list: TouchList): Touch | null => {
    for (let i = 0; i < list.length; i++) {
      const t = list.item(i);
      if (t && t.identifier === id) return t;
    }
    return null;
  };

  const onStart = (e: TouchEvent): void => {
    e.preventDefault();
    if (id !== null) return;
    const t = e.changedTouches.item(0);
    if (!t) return;
    id = t.identifier;
    det.start(t.clientX, t.clientY, e.timeStamp);
  };
  const onMove = (e: TouchEvent): void => {
    e.preventDefault();
    const t = find(e.changedTouches);
    if (!t) return;
    const a = det.move(t.clientX, t.clientY, e.timeStamp);
    if (a) onAction(a);
  };
  const onEnd = (e: TouchEvent): void => {
    e.preventDefault();
    const t = find(e.changedTouches);
    if (!t) return;
    id = null;
    const a = det.end(t.clientX, t.clientY, e.timeStamp);
    if (a === 'tap') onTap();
    else if (a) onAction(a);
  };
  const onCancel = (e: TouchEvent): void => {
    if (find(e.changedTouches)) {
      id = null;
      det.cancel();
    }
  };

  const opts: AddEventListenerOptions = { passive: false };
  el.addEventListener('touchstart', onStart, opts);
  el.addEventListener('touchmove', onMove, opts);
  el.addEventListener('touchend', onEnd, opts);
  el.addEventListener('touchcancel', onCancel, opts);

  // Mouse drag also works as a swipe (handy on desktop/devtools emulation).
  let mouseDown = false;
  const md = (e: MouseEvent): void => {
    mouseDown = true;
    det.start(e.clientX, e.clientY, e.timeStamp);
  };
  const mm = (e: MouseEvent): void => {
    if (!mouseDown) return;
    const a = det.move(e.clientX, e.clientY, e.timeStamp);
    if (a) onAction(a);
  };
  const mu = (e: MouseEvent): void => {
    if (!mouseDown) return;
    mouseDown = false;
    const a = det.end(e.clientX, e.clientY, e.timeStamp);
    if (a === 'tap') onTap();
    else if (a) onAction(a);
  };
  el.addEventListener('mousedown', md);
  window.addEventListener('mousemove', mm);
  window.addEventListener('mouseup', mu);

  return () => {
    el.removeEventListener('touchstart', onStart);
    el.removeEventListener('touchmove', onMove);
    el.removeEventListener('touchend', onEnd);
    el.removeEventListener('touchcancel', onCancel);
    el.removeEventListener('mousedown', md);
    window.removeEventListener('mousemove', mm);
    window.removeEventListener('mouseup', mu);
  };
}

/**
 * Stops the browser from scrolling, zooming (pinch / double-tap) or pull-to-refresh.
 * UI elements opt back into normal touch behaviour with the `data-scroll` attribute.
 */
export function preventBrowserGestures(): void {
  const block = (e: Event): void => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-scroll]')) return;
    if (e.cancelable) e.preventDefault();
  };
  document.addEventListener('touchmove', block, { passive: false });
  // iOS Safari pinch gestures.
  document.addEventListener('gesturestart', block as EventListener, { passive: false });
  document.addEventListener('gesturechange', block as EventListener, { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  // Double-tap zoom on iOS: swallow a second touchend within 300ms outside buttons.
  let lastEnd = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = e.timeStamp;
      const target = e.target as HTMLElement | null;
      if (now - lastEnd < 300 && !target?.closest('button, input, label, select, a') && e.cancelable) e.preventDefault();
      lastEnd = now;
    },
    { passive: false },
  );
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}
