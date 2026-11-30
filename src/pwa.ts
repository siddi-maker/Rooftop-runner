import { registerSW } from 'virtual:pwa-register';

export interface PwaHooks {
  /** A new version is waiting. Call `apply` to activate it and reload. */
  onUpdateReady(apply: () => void): void;
  /** The game is fully cached and will now work offline. */
  onOfflineReady(): void;
}

const CHECK_INTERVAL = 60 * 60 * 1000;

/** Registers the service worker (production builds only) and polls for updates. */
export function setupPwa(hooks: PwaHooks): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      hooks.onUpdateReady(() => void updateSW(true));
    },
    onOfflineReady() {
      hooks.onOfflineReady();
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // Look for new versions periodically and whenever the app comes back to the front.
      const check = (): void => {
        if (navigator.onLine) void reg.update().catch(() => {});
      };
      setInterval(check, CHECK_INTERVAL);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) check();
      });
    },
  });
}
