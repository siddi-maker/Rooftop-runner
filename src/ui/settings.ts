import type { Meta } from '../meta/meta';
import { downloadSave, pickSaveFile } from '../meta/storage';
import { button, el, toast, toggle } from './dom';

/** Sound, music, haptics, graphics, handedness, and save export/import. */
export class SettingsScreen {
  readonly root = el('div', 'screen dim panel-screen');
  private body = el('div', 'panel-body');

  constructor(private meta: Meta, back: () => void) {
    const head = el('div', 'panel-head');
    head.append(el('h2', '', 'Settings'));
    this.body.setAttribute('data-scroll', '');
    this.root.append(head, this.body, button('Back', 'secondary small back', back));
    this.render();
  }

  render(): void {
    const s = this.meta.data.settings;
    const set = this.meta.setSetting.bind(this.meta);
    this.body.replaceChildren(
      el(
        'div',
        'controls-card',
        '<b>Controls</b><br/>Swipe ← → to switch lanes · ↑ jump · ↓ slide (or drop fast in the air)<br/>' +
          'Keyboard: arrows / WASD, Space to jump, P or Esc to pause',
      ),
      toggle('Sound effects', s.sound, (v) => set('sound', v)),
      toggle('Music', s.music, (v) => set('music', v)),
      toggle('Haptics', s.haptics, (v) => set('haptics', v)),
      toggle('High quality graphics', s.quality === 'high', (v) => set('quality', v ? 'high' : 'low')),
      toggle('Left-handed layout', s.leftHanded, (v) => set('leftHanded', v)),
      el('h3', '', 'Your save'),
      el(
        'div',
        'hint',
        'Progress is stored on this device only. Export a backup file to move it to a new phone or keep it safe if the browser clears storage.',
      ),
      button('Export save', 'small', () => {
        downloadSave(this.meta.data);
        toast(this.root, 'Save exported');
      }),
      button('Import save', 'small secondary', () => {
        pickSaveFile()
          .then((data) => {
            if (!data) return;
            const ok = window.confirm(
              `Replace your current progress with this save?\n\n${data.parcels.toLocaleString('en')} parcels, ${data.stats.runs} runs, best ${data.stats.bestScore.toLocaleString('en')}.`,
            );
            if (!ok) return;
            this.meta.replace(data);
            this.render();
            toast(this.root, 'Save imported!');
          })
          .catch((e: unknown) => toast(this.root, e instanceof Error ? e.message : 'Import failed', 3500));
      }),
      el('div', 'hint small-print', this.meta.store.persisted ? 'Storage: persistent ✔' : 'Storage: best-effort (the browser may clear it if space runs low)'),
    );
  }
}
