import { registerSW } from 'virtual:pwa-register';

/** Version shown in Settings: package version + commit (set at build time). */
export const APP_VERSION = __APP_VERSION__;

export type CheckResult = 'latest' | 'found' | 'offline' | 'unsupported';

export interface PwaHooks {
  /** A new version has been downloaded and is waiting. Call `apply` to switch and reload. */
  onUpdateReady(apply: () => void): void;
  /** The game is fully cached and will now work offline. */
  onOfflineReady(): void;
}

/** Check for new versions this often while the app is open. */
const CHECK_INTERVAL = 30 * 60 * 1000;
/** Don't hammer the server when checks are triggered back to back. */
const MIN_GAP = 60 * 1000;

/**
 * Service-worker lifecycle. The worker precaches the whole game; new deployments are
 * found by re-fetching sw.js (browsers bypass the HTTP cache for it), downloaded in the
 * background, and then handed to `onUpdateReady` so the game can switch at a safe moment.
 */
export class Updater {
  private reg: ServiceWorkerRegistration | undefined;
  private lastCheck = 0;
  private apply: ((reload?: boolean) => Promise<void>) | null = null;
  ready = false;

  constructor(private hooks: PwaHooks) {}

  start(): void {
    if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
    this.apply = registerSW({
      immediate: true,
      onNeedRefresh: () => {
        this.ready = true;
        this.hooks.onUpdateReady(() => void this.apply?.(true));
      },
      onOfflineReady: () => this.hooks.onOfflineReady(),
      onRegisteredSW: (_url, reg) => {
        this.reg = reg;
        setInterval(() => void this.check(), CHECK_INTERVAL);
        // Coming back to the app (or back online) is a good time to look for updates.
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) void this.check();
        });
        window.addEventListener('online', () => void this.check());
      },
    });
  }

  /** Asks the server for a newer version. `force` ignores the rate limit (Settings button). */
  async check(force = false): Promise<CheckResult> {
    const reg = this.reg;
    if (!reg) return 'unsupported';
    if (this.ready || reg.waiting) return 'found';
    if (!navigator.onLine) return 'offline';
    const now = Date.now();
    if (!force && now - this.lastCheck < MIN_GAP) return 'latest';
    this.lastCheck = now;
    try {
      await reg.update();
    } catch {
      return 'offline';
    }
    return reg.installing || reg.waiting ? 'found' : 'latest';
  }
}
