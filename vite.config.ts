import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// "1.2.0 (abc1234)" – shown in Settings so you can tell which deployment you're on.
function appVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  let sha = process.env.GITHUB_SHA?.slice(0, 7) ?? '';
  if (!sha) {
    try {
      sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      sha = 'dev';
    }
  }
  return `${pkg.version} (${sha})`;
}

// GitHub Pages serves project sites from /<repo-name>/. The deploy workflow passes the
// real repository name via BASE_PATH so the casing always matches; locally we default
// to /rooftop-runner/.
const base = process.env.BASE_PATH ?? '/rooftop-runner/';

const THEME = '#2a1b3d';

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
  },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
  plugins: [
    VitePWA({
      // We show our own "Update ready" toast instead of reloading mid-run.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: base,
        name: 'Rooftop Runner',
        short_name: 'Rooftop',
        description: 'Parkour across city rooftops at dusk. An original 3D endless runner that works offline.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        display_override: ['fullscreen', 'standalone'],
        orientation: 'portrait',
        theme_color: THEME,
        background_color: THEME,
        categories: ['games', 'entertainment'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache absolutely everything the game needs so it runs in airplane mode.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2,webmanifest,json}'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
