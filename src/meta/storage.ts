import { createStore, get, set } from 'idb-keyval';
import { type SaveData, defaultSave, fromExport, migrate, toExport } from './schema';

const KEY = 'save';
const LS_KEY = 'rooftop-runner-save';

/**
 * Persists the save in IndexedDB (falls back to localStorage, then memory, if IndexedDB
 * is unavailable, e.g. some private-browsing modes).
 */
export class SaveStore {
  private store: ReturnType<typeof createStore> | null = null;
  private pending: ReturnType<typeof setTimeout> | null = null;
  persisted = false;

  constructor() {
    try {
      if (typeof indexedDB !== 'undefined') this.store = createStore('rooftop-runner', 'kv');
    } catch {
      this.store = null;
    }
  }

  async load(): Promise<SaveData> {
    try {
      if (this.store) {
        const raw = await get(KEY, this.store);
        if (raw !== undefined) return migrate(raw);
      }
    } catch {
      /* fall through to localStorage */
    }
    try {
      const txt = localStorage.getItem(LS_KEY);
      if (txt) return migrate(JSON.parse(txt));
    } catch {
      /* ignore */
    }
    return defaultSave();
  }

  async saveNow(data: SaveData): Promise<void> {
    if (this.pending !== null) {
      clearTimeout(this.pending);
      this.pending = null;
    }
    const plain = JSON.parse(JSON.stringify(data)) as SaveData;
    try {
      if (this.store) {
        await set(KEY, plain, this.store);
        return;
      }
    } catch {
      /* fall back */
    }
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(plain));
    } catch {
      /* storage full or unavailable: nothing more we can do */
    }
  }

  /** Debounced save for rapid changes (settings toggles, shop taps). */
  save(data: SaveData): void {
    if (this.pending !== null) clearTimeout(this.pending);
    this.pending = globalThis.setTimeout(() => {
      this.pending = null;
      void this.saveNow(data);
    }, 250);
  }

  /** Asks the browser not to evict our storage under pressure. */
  async requestPersistence(): Promise<boolean> {
    try {
      if (navigator.storage?.persisted && (await navigator.storage.persisted())) return (this.persisted = true);
      if (navigator.storage?.persist) this.persisted = await navigator.storage.persist();
    } catch {
      this.persisted = false;
    }
    return this.persisted;
  }
}

/** Triggers a download of the save as a JSON file. */
export function downloadSave(data: SaveData): void {
  const json = JSON.stringify(toExport(data), null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date();
  a.href = url;
  a.download = `rooftop-runner-save-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Opens a file picker and parses the chosen save. Rejects on cancel-less errors. */
export function pickSaveFile(): Promise<SaveData | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return resolve(null);
      file
        .text()
        .then((t) => resolve(fromExport(t)))
        .catch((e: unknown) => reject(e instanceof Error ? e : new Error(String(e))));
    });
    document.body.append(input);
    input.click();
  });
}
