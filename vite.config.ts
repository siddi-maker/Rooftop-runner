import { defineConfig } from 'vitest/config';

// GitHub Pages serves project sites from /<repo-name>/. The deploy workflow passes the
// real repository name via BASE_PATH so the casing always matches; locally we default
// to /rooftop-runner/.
const base = process.env.BASE_PATH ?? '/rooftop-runner/';

export default defineConfig({
  base,
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
