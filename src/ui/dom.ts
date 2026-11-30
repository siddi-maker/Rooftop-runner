export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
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

export function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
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

export function toggle(label: string, value: boolean, onChange: (v: boolean) => void): HTMLLabelElement {
  const l = el('label', 'toggle');
  const span = el('span', 'toggle-label', label);
  const input = el('input');
  input.type = 'checkbox';
  input.checked = value;
  input.addEventListener('change', () => {
    clickSound();
    onChange(input.checked);
  });
  const knob = el('span', 'toggle-knob');
  l.append(span, input, knob);
  return l;
}

/** Formats a parcel amount with the parcel icon. */
export function parcelsHtml(n: number): string {
  return `<span class="pc-icon"></span>${n.toLocaleString('en')}`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Brief non-blocking message at the bottom of the screen. */
export function toast(root: HTMLElement, text: string, ms = 2200): void {
  const t = el('div', 'toast', text);
  root.append(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

export function hex(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}
