import { defineConfig } from '@vite-pwa/assets-generator/config';

// Generates the PWA / iOS icons from public/icon.svg (run `npm run icons`).
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    transparent: { sizes: [64, 192, 512], favicons: [[48, 'favicon.ico']], padding: 0 },
    maskable: { sizes: [512], padding: 0, resizeOptions: { background: '#2a1b5d' } },
    apple: { sizes: [180], padding: 0, resizeOptions: { background: '#2a1b5d' } },
  },
  images: ['public/icon.svg'],
});
